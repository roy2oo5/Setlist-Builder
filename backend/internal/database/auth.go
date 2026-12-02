package database

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"sync"
	"time"

	"setlist-builder/backend/internal/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
	"golang.org/x/crypto/bcrypt"
)

const sessionLifetime = 30 * 24 * time.Hour
const teamCodeAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
const teamCodeLength = 10

var (
	ErrInvalidCredentials = errors.New("invalid phone number or password")
	ErrInvalidTeamCode    = errors.New("invalid team code")
	ErrAlreadyExists      = errors.New("an account with this phone number already exists")
	// ErrPasswordSignInRequired refuses Join band for a number that is this
	// band's Leader or an Admin. The team code is shared with every member,
	// so it must never open an account that a password protects.
	ErrPasswordSignInRequired = errors.New("this number is a Leader or Admin of this band, so it signs in with a password on the Log in tab")
	ErrTeamCodeUnavailable    = errors.New("team code has not been encrypted for display")
	ErrAdminPasswordNotSet    = errors.New("set the shared Admin password before granting Admin access")
	legacyDataMu              sync.Mutex
	// timingEqualizerHash is compared against when no account matches, so a
	// login for an unknown phone takes as long as one for a known phone and
	// response time does not reveal which numbers are registered.
	timingEqualizerHash = mustHashPassword("timing-equalizer-not-a-real-password")
)

func mustHashPassword(password string) []byte {
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		panic(fmt.Sprintf("hash timing equalizer password: %v", err))
	}
	return hash
}

func spendPasswordCheckTime(password string) {
	_ = bcrypt.CompareHashAndPassword(timingEqualizerHash, []byte(password))
}

func (db *MongoDB) RegisterLeader(ctx context.Context, name, bandName, phone, password string) (models.User, models.Band, string, error) {
	phoneNormalized, err := db.NormalizePhone(phone)
	if err != nil {
		return models.User{}, models.Band{}, "", err
	}
	lookupKeys, err := db.phoneLookupKeys(phone)
	if err != nil {
		return models.User{}, models.Band{}, "", err
	}
	var existing models.User
	err = db.Database.Collection("users").FindOne(ctx, bson.M{
		"role":            "leader",
		"phoneNormalized": bson.M{"$in": lookupKeys},
	}).Decode(&existing)
	if err == nil {
		return models.User{}, models.Band{}, "", ErrAlreadyExists
	}
	if !errors.Is(err, mongo.ErrNoDocuments) {
		return models.User{}, models.Band{}, "", fmt.Errorf("check existing leader: %w", err)
	}

	passwordHash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return models.User{}, models.Band{}, "", fmt.Errorf("hash leader password: %w", err)
	}
	teamCode, err := generateTeamCode()
	if err != nil {
		return models.User{}, models.Band{}, "", fmt.Errorf("generate team code: %w", err)
	}

	now := time.Now().UTC()
	band := models.Band{ID: newID(), Name: strings.TrimSpace(bandName), CreatedAt: now}
	encryptedTeamCode, err := encryptTeamCode(db.TeamCodeEncryptionKey, band.ID, teamCode)
	if err != nil {
		return models.User{}, models.Band{}, "", fmt.Errorf("encrypt team code: %w", err)
	}
	if _, err := db.Database.Collection("bands").InsertOne(ctx, bson.M{
		"_id": band.ID, "name": band.Name, "teamCodeHash": hashTeamCode(teamCode),
		"teamCodeCiphertext": encryptedTeamCode, "createdAt": now,
	}); err != nil {
		return models.User{}, models.Band{}, "", fmt.Errorf("create band: %w", err)
	}

	user := models.User{
		ID:              newID(),
		Username:        "leader:" + phoneNormalized,
		Name:            strings.TrimSpace(name),
		Phone:           strings.TrimSpace(phone),
		PhoneNormalized: phoneNormalized,
		PasswordHash:    string(passwordHash),
		Role:            "leader",
		BandID:          band.ID,
		CreatedAt:       now,
		UpdatedAt:       now,
	}
	if _, err := db.Database.Collection("users").InsertOne(ctx, user); err != nil {
		if mongo.IsDuplicateKeyError(err) {
			_, _ = db.Database.Collection("bands").DeleteOne(ctx, bson.M{"_id": band.ID})
			return models.User{}, models.Band{}, "", ErrAlreadyExists
		}
		return models.User{}, models.Band{}, "", fmt.Errorf("create leader account: %w", err)
	}

	legacyDataMu.Lock()
	err = db.adoptLegacyBandData(ctx, band.ID)
	legacyDataMu.Unlock()
	if err != nil {
		return models.User{}, models.Band{}, "", err
	}
	return user, band, teamCode, nil
}

func (db *MongoDB) adoptLegacyBandData(ctx context.Context, bandID string) error {
	migrations := db.Database.Collection("system_migrations")
	_, err := migrations.InsertOne(ctx, bson.M{
		"_id":    "legacy-content-owner",
		"bandId": bandID,
	})
	if err != nil && !mongo.IsDuplicateKeyError(err) {
		return fmt.Errorf("claim existing unassigned content: %w", err)
	}
	var owner struct {
		BandID string `bson:"bandId"`
	}
	if err := migrations.FindOne(ctx, bson.M{"_id": "legacy-content-owner"}).Decode(&owner); err != nil {
		return fmt.Errorf("find existing content owner: %w", err)
	}
	if owner.BandID != bandID {
		return nil
	}

	for _, collectionName := range []string{
		"songs", "chord_charts", "setlists", "setlist_entries", "stage_snapshots",
	} {
		_, err := db.Database.Collection(collectionName).UpdateMany(ctx,
			bson.M{"$or": bson.A{
				bson.M{"bandId": bson.M{"$exists": false}},
				bson.M{"bandId": ""},
			}},
			bson.M{"$set": bson.M{"bandId": bandID}},
		)
		if err != nil {
			return fmt.Errorf("assign existing %s to the first band: %w", collectionName, err)
		}
	}
	return nil
}

// AuthenticateLeader tries the number as typed first, then its international
// form (phoneLookupKeys), so a Leader the phone migration had to leave in the
// old form still reaches their own band, not one whose Leader holds the new
// form.
func (db *MongoDB) AuthenticateLeader(ctx context.Context, phone, password string) (models.User, error) {
	lookupKeys, err := db.phoneLookupKeys(phone)
	if err != nil {
		return models.User{}, ErrInvalidCredentials
	}
	found := false
	for _, key := range lookupKeys {
		var user models.User
		err := db.Database.Collection("users").FindOne(ctx, bson.M{
			"role":            "leader",
			"phoneNormalized": key,
		}).Decode(&user)
		if errors.Is(err, mongo.ErrNoDocuments) {
			continue
		}
		if err != nil {
			return models.User{}, fmt.Errorf("find leader account: %w", err)
		}
		found = true
		if bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(password)) != nil {
			continue
		}
		if err := db.adoptLegacyBandData(ctx, user.BandID); err != nil {
			return models.User{}, err
		}
		return user, nil
	}
	if !found {
		spendPasswordCheckTime(password)
	}
	return models.User{}, ErrInvalidCredentials
}

func (db *MongoDB) AuthenticateBandAdmin(ctx context.Context, phone, password string) (models.User, error) {
	lookupKeys, err := db.phoneLookupKeys(phone)
	if err != nil {
		return models.User{}, ErrInvalidCredentials
	}
	cursor, err := db.Database.Collection("users").Find(ctx, bson.M{
		"role":            "admin",
		"phoneNormalized": bson.M{"$in": lookupKeys},
	})
	if err != nil {
		return models.User{}, fmt.Errorf("find band admin accounts: %w", err)
	}
	defer cursor.Close(ctx)
	var candidates []models.User
	if err := cursor.All(ctx, &candidates); err != nil {
		return models.User{}, fmt.Errorf("decode band admin accounts: %w", err)
	}
	if len(candidates) == 0 {
		spendPasswordCheckTime(password)
		return models.User{}, ErrInvalidCredentials
	}
	var authenticated models.User
	for _, candidate := range candidates {
		band, err := db.GetBand(ctx, candidate.BandID)
		if err != nil {
			return models.User{}, err
		}
		if band.AdminPasswordHash == "" ||
			bcrypt.CompareHashAndPassword([]byte(band.AdminPasswordHash), []byte(password)) != nil {
			continue
		}
		if authenticated.ID != "" {
			return models.User{}, ErrInvalidCredentials
		}
		authenticated = candidate
	}
	if authenticated.ID == "" {
		return models.User{}, ErrInvalidCredentials
	}
	return authenticated, nil
}

func (db *MongoDB) JoinBand(ctx context.Context, name, phone, teamCode string) (models.User, models.Band, error) {
	phoneNormalized, err := db.NormalizePhone(phone)
	if err != nil {
		return models.User{}, models.Band{}, err
	}
	normalizedCode := normalizeTeamCode(teamCode)
	if len(normalizedCode) != teamCodeLength {
		return models.User{}, models.Band{}, ErrInvalidTeamCode
	}

	var storedBand struct {
		ID   string `bson:"_id"`
		Name string `bson:"name"`
	}
	err = db.Database.Collection("bands").FindOne(ctx, bson.M{
		"teamCodeHash": hashTeamCode(normalizedCode),
	}).Decode(&storedBand)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return models.User{}, models.Band{}, ErrInvalidTeamCode
	}
	if err != nil {
		return models.User{}, models.Band{}, fmt.Errorf("find band by team code: %w", err)
	}

	band := models.Band{ID: storedBand.ID, Name: storedBand.Name}
	accounts, err := db.findBandAccounts(ctx, band.ID, phone)
	if err != nil {
		return models.User{}, models.Band{}, err
	}
	for _, account := range accounts {
		if account.Role != "member" {
			return models.User{}, models.Band{}, ErrPasswordSignInRequired
		}
	}
	if len(accounts) == 0 {
		user, err := db.createMember(ctx, band.ID, name, phone, phoneNormalized)
		return user, band, err
	}
	user := accounts[0]
	user.Name = strings.TrimSpace(name)
	user.Phone = strings.TrimSpace(phone)
	user.UpdatedAt = time.Now().UTC()
	if _, err := db.Database.Collection("users").UpdateOne(ctx,
		bson.M{"_id": user.ID, "bandId": band.ID, "role": "member"},
		bson.M{"$set": bson.M{"name": user.Name, "phone": user.Phone, "updatedAt": user.UpdatedAt}},
	); err != nil {
		return models.User{}, models.Band{}, fmt.Errorf("update member profile: %w", err)
	}
	return user, band, nil
}

// findBandAccounts finds every account in a band under the typed number,
// in its old or its international form, oldest first.
func (db *MongoDB) findBandAccounts(ctx context.Context, bandID, phone string) ([]models.User, error) {
	lookupKeys, err := db.phoneLookupKeys(phone)
	if err != nil {
		return nil, err
	}
	cursor, err := db.Database.Collection("users").Find(ctx,
		bson.M{"bandId": bandID, "phoneNormalized": bson.M{"$in": lookupKeys}},
		options.Find().SetSort(bson.D{{Key: "createdAt", Value: 1}, {Key: "_id", Value: 1}}))
	if err != nil {
		return nil, fmt.Errorf("find existing band member: %w", err)
	}
	defer cursor.Close(ctx)
	accounts := make([]models.User, 0)
	if err := cursor.All(ctx, &accounts); err != nil {
		return nil, fmt.Errorf("decode existing band member: %w", err)
	}
	return accounts, nil
}

func (db *MongoDB) createMember(ctx context.Context, bandID, name, phone, phoneNormalized string) (models.User, error) {
	now := time.Now().UTC()
	user := models.User{
		ID:              newID(),
		Username:        "member:" + bandID + ":" + phoneNormalized,
		Name:            strings.TrimSpace(name),
		Phone:           strings.TrimSpace(phone),
		PhoneNormalized: phoneNormalized,
		Role:            "member",
		BandID:          bandID,
		CreatedAt:       now,
		UpdatedAt:       now,
	}
	if _, err := db.Database.Collection("users").InsertOne(ctx, user); err != nil {
		if mongo.IsDuplicateKeyError(err) {
			return models.User{}, ErrAlreadyExists
		}
		return models.User{}, fmt.Errorf("join band: %w", err)
	}
	return user, nil
}

func (db *MongoDB) RotateTeamCode(ctx context.Context, bandID string) (string, error) {
	teamCode, err := generateTeamCode()
	if err != nil {
		return "", fmt.Errorf("generate team code: %w", err)
	}
	encryptedTeamCode, err := encryptTeamCode(db.TeamCodeEncryptionKey, bandID, teamCode)
	if err != nil {
		return "", fmt.Errorf("encrypt team code: %w", err)
	}
	result, err := db.Database.Collection("bands").UpdateOne(ctx,
		bson.M{"_id": bandID},
		bson.M{"$set": bson.M{
			"teamCodeHash":       hashTeamCode(teamCode),
			"teamCodeCiphertext": encryptedTeamCode,
		}},
	)
	if err != nil {
		return "", fmt.Errorf("rotate team code: %w", err)
	}
	if result.MatchedCount == 0 {
		return "", ErrNotFound
	}
	return teamCode, nil
}

func (db *MongoDB) GetTeamCode(ctx context.Context, bandID string) (string, error) {
	band, err := db.GetBand(ctx, bandID)
	if err != nil {
		return "", err
	}
	if band.EncryptedTeamCode == "" {
		return "", ErrTeamCodeUnavailable
	}
	teamCode, err := decryptTeamCode(db.TeamCodeEncryptionKey, bandID, band.EncryptedTeamCode)
	if err != nil {
		return "", fmt.Errorf("decrypt team code: %w", err)
	}
	return teamCode, nil
}

func (db *MongoDB) GetBand(ctx context.Context, bandID string) (models.Band, error) {
	var band models.Band
	err := db.Database.Collection("bands").FindOne(ctx, bson.M{"_id": bandID}).Decode(&band)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return models.Band{}, ErrNotFound
	}
	if err != nil {
		return models.Band{}, fmt.Errorf("find band: %w", err)
	}
	return band, nil
}

func (db *MongoDB) SetBandAdminPassword(ctx context.Context, bandID, password string) error {
	passwordHash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return fmt.Errorf("hash shared Admin password: %w", err)
	}
	result, err := db.Database.Collection("bands").UpdateOne(ctx,
		bson.M{"_id": bandID},
		bson.M{"$set": bson.M{"adminPasswordHash": string(passwordHash)}},
	)
	if err != nil {
		return fmt.Errorf("set shared Admin password: %w", err)
	}
	if result.MatchedCount == 0 {
		return ErrNotFound
	}
	return nil
}

func (db *MongoDB) ListBandMembers(ctx context.Context, bandID string) ([]models.User, error) {
	cursor, err := db.Database.Collection("users").Find(ctx, bson.M{
		"bandId": bandID,
		"role":   bson.M{"$in": bson.A{"member", "admin"}},
	}, options.Find().SetSort(bson.D{{Key: "createdAt", Value: 1}}))
	if err != nil {
		return nil, fmt.Errorf("list band members: %w", err)
	}
	defer cursor.Close(ctx)
	members := make([]models.User, 0)
	if err := cursor.All(ctx, &members); err != nil {
		return nil, fmt.Errorf("decode band members: %w", err)
	}
	return members, nil
}

func (db *MongoDB) SetBandMemberRole(ctx context.Context, bandID, memberID, role string) (models.User, error) {
	if role != "member" && role != "admin" {
		return models.User{}, errors.New("role must be member or admin")
	}
	if role == "admin" {
		band, err := db.GetBand(ctx, bandID)
		if err != nil {
			return models.User{}, err
		}
		if band.AdminPasswordHash == "" {
			return models.User{}, ErrAdminPasswordNotSet
		}
	}
	memberFilter := bson.M{
		"_id":    memberID,
		"bandId": bandID,
		"role":   bson.M{"$in": bson.A{"member", "admin"}},
	}
	var existing models.User
	if err := db.Database.Collection("users").FindOne(ctx, memberFilter).Decode(&existing); errors.Is(err, mongo.ErrNoDocuments) {
		return models.User{}, ErrNotFound
	} else if err != nil {
		return models.User{}, fmt.Errorf("find band member before role change: %w", err)
	}
	if _, err := db.Database.Collection("auth_sessions").DeleteMany(ctx, bson.M{"userId": memberID}); err != nil {
		return models.User{}, fmt.Errorf("revoke member sessions before changing role: %w", err)
	}
	result, err := db.Database.Collection("users").UpdateOne(ctx,
		memberFilter,
		bson.M{"$set": bson.M{"role": role, "updatedAt": time.Now().UTC()}},
	)
	if err != nil {
		return models.User{}, fmt.Errorf("update band member role: %w", err)
	}
	if result.MatchedCount == 0 {
		return models.User{}, ErrNotFound
	}
	var member models.User
	if err := db.Database.Collection("users").FindOne(ctx, bson.M{
		"_id": memberID, "bandId": bandID,
	}).Decode(&member); err != nil {
		return models.User{}, fmt.Errorf("find updated band member: %w", err)
	}
	return member, nil
}

func (db *MongoDB) CreateSession(ctx context.Context, userID string) (string, time.Time, error) {
	rawToken := make([]byte, 32)
	if _, err := rand.Read(rawToken); err != nil {
		return "", time.Time{}, fmt.Errorf("generate session token: %w", err)
	}
	token := hex.EncodeToString(rawToken)
	expiresAt := time.Now().UTC().Add(sessionLifetime)
	session := models.AuthSession{
		ID:        newID(),
		UserID:    userID,
		TokenHash: hashToken(token),
		ExpiresAt: expiresAt,
		CreatedAt: time.Now().UTC(),
	}
	if _, err := db.Database.Collection("auth_sessions").InsertOne(ctx, session); err != nil {
		return "", time.Time{}, fmt.Errorf("create auth session: %w", err)
	}
	return token, expiresAt, nil
}

func (db *MongoDB) DeleteSession(ctx context.Context, token string) error {
	_, err := db.Database.Collection("auth_sessions").DeleteOne(ctx, bson.M{"tokenHash": hashToken(token)})
	if err != nil {
		return fmt.Errorf("delete auth session: %w", err)
	}
	return nil
}

func (db *MongoDB) GetSessionUser(ctx context.Context, token string) (models.User, error) {
	var session models.AuthSession
	err := db.Database.Collection("auth_sessions").FindOne(ctx, bson.M{
		"tokenHash": hashToken(token),
		"expiresAt": bson.M{"$gt": time.Now().UTC()},
	}).Decode(&session)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return models.User{}, ErrNotFound
	}
	if err != nil {
		return models.User{}, fmt.Errorf("find auth session: %w", err)
	}
	var user models.User
	err = db.Database.Collection("users").FindOne(ctx, bson.M{"_id": session.UserID}).Decode(&user)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return models.User{}, ErrNotFound
	}
	if err != nil {
		return models.User{}, fmt.Errorf("find session user: %w", err)
	}
	return user, nil
}

func generateTeamCode() (string, error) {
	var code strings.Builder
	for range teamCodeLength {
		index, err := rand.Int(rand.Reader, big.NewInt(int64(len(teamCodeAlphabet))))
		if err != nil {
			return "", err
		}
		code.WriteByte(teamCodeAlphabet[index.Int64()])
	}
	value := code.String()
	return value[:5] + "-" + value[5:], nil
}

func encryptTeamCode(key []byte, bandID, teamCode string) (string, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", fmt.Errorf("create AES cipher: %w", err)
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", fmt.Errorf("create AES-GCM: %w", err)
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", fmt.Errorf("generate encryption nonce: %w", err)
	}
	ciphertext := gcm.Seal(nonce, nonce, []byte(teamCode), []byte(bandID))
	return base64.RawStdEncoding.EncodeToString(ciphertext), nil
}

func decryptTeamCode(key []byte, bandID, encrypted string) (string, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", fmt.Errorf("create AES cipher: %w", err)
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", fmt.Errorf("create AES-GCM: %w", err)
	}
	ciphertext, err := base64.RawStdEncoding.DecodeString(encrypted)
	if err != nil {
		return "", fmt.Errorf("decode encrypted team code: %w", err)
	}
	if len(ciphertext) < gcm.NonceSize() {
		return "", errors.New("encrypted team code is too short")
	}
	nonce, ciphertext := ciphertext[:gcm.NonceSize()], ciphertext[gcm.NonceSize():]
	plaintext, err := gcm.Open(nil, nonce, ciphertext, []byte(bandID))
	if err != nil {
		return "", fmt.Errorf("authenticate encrypted team code: %w", err)
	}
	return string(plaintext), nil
}

func normalizeTeamCode(code string) string {
	code = strings.ToUpper(strings.TrimSpace(code))
	code = strings.ReplaceAll(code, "-", "")
	code = strings.ReplaceAll(code, " ", "")
	return code
}

func hashTeamCode(code string) string {
	sum := sha256.Sum256([]byte(normalizeTeamCode(code)))
	return hex.EncodeToString(sum[:])
}

func hashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}
