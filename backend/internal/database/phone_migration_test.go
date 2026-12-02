package database

import (
	"context"
	"errors"
	"testing"
	"time"

	"setlist-builder/backend/internal/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
)

// legacyUser stores a user the way the old digits-only normalization did:
// phoneNormalized is just the digits that were typed.
func legacyUser(id, bandID, role, phone, legacyNormalized string, createdAt time.Time) models.User {
	return models.User{
		ID: id, Username: role + ":" + bandID + ":" + legacyNormalized, Name: id,
		Phone: phone, PhoneNormalized: legacyNormalized, Role: role, BandID: bandID,
		CreatedAt: createdAt, UpdatedAt: createdAt,
	}
}

func seedLegacyUsers(t *testing.T, db *MongoDB, users ...models.User) {
	t.Helper()
	for _, user := range users {
		if _, err := db.Database.Collection("users").InsertOne(context.Background(), user); err != nil {
			t.Fatalf("seed user %s: %v", user.ID, err)
		}
	}
}

func seedSession(t *testing.T, db *MongoDB, userID string) {
	t.Helper()
	if _, err := db.Database.Collection("auth_sessions").InsertOne(context.Background(), models.AuthSession{
		ID: "session-" + userID, UserID: userID, TokenHash: "hash-" + userID,
		ExpiresAt: time.Now().Add(time.Hour), CreatedAt: time.Now(),
	}); err != nil {
		t.Fatalf("seed session for %s: %v", userID, err)
	}
}

func storedUser(t *testing.T, db *MongoDB, id string) (models.User, bool) {
	t.Helper()
	var user models.User
	err := db.Database.Collection("users").FindOne(context.Background(), bson.M{"_id": id}).Decode(&user)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return models.User{}, false
	}
	if err != nil {
		t.Fatalf("find user %s: %v", id, err)
	}
	return user, true
}

func sessionCount(t *testing.T, db *MongoDB, userID string) int64 {
	t.Helper()
	count, err := db.Database.Collection("auth_sessions").CountDocuments(context.Background(), bson.M{"userId": userID})
	if err != nil {
		t.Fatalf("count sessions for %s: %v", userID, err)
	}
	return count
}

func TestMigratePhoneNumbersRewritesNumbersAndMergesDuplicates(t *testing.T) {
	db := newTestDB(t)
	ctx := context.Background()
	start := time.Date(2026, 12, 2, 9, 0, 0, 0, time.UTC)
	at := func(minutes int) time.Time { return start.Add(time.Duration(minutes) * time.Minute) }

	leader := legacyUser("leader", "band-one", "leader", "98450 00001", "9845000001", at(0))
	leader.PasswordHash = string(mustHashPassword("leader-password"))
	seedLegacyUsers(t, db,
		// Band one: the Leader (registered with the national form), plus
		// three accounts that are really two people.
		leader,
		legacyUser("riya-first", "band-one", "member", "98450 00002", "9845000002", at(1)),
		legacyUser("riya-again", "band-one", "member", "+91 98450 00002", "919845000002", at(2)),
		// The Leader's own number typed another way used to slip in as a member.
		legacyUser("leader-as-member", "band-one", "member", "+91 98450 00001", "919845000001", at(3)),
		legacyUser("sam-admin", "band-one", "admin", "098450 00003", "09845000003", at(4)),
		// Band two: the same number as Riya is a different membership there.
		legacyUser("riya-band-two", "band-two", "member", "98450 00002", "9845000002", at(5)),
	)
	for _, id := range []string{"riya-first", "riya-again", "leader-as-member", "riya-band-two"} {
		seedSession(t, db, id)
	}

	report, err := db.MigratePhoneNumbers(ctx)
	if err != nil {
		t.Fatalf("MigratePhoneNumbers() error = %v", err)
	}

	wantNumbers := map[string]string{
		"leader":        "919845000001",
		"riya-first":    "919845000002",
		"sam-admin":     "919845000003",
		"riya-band-two": "919845000002",
	}
	for id, want := range wantNumbers {
		user, ok := storedUser(t, db, id)
		if !ok {
			t.Fatalf("user %s was removed, want it kept", id)
		}
		if user.PhoneNormalized != want {
			t.Errorf("user %s phoneNormalized = %q, want %q", id, user.PhoneNormalized, want)
		}
	}
	for _, id := range []string{"riya-again", "leader-as-member"} {
		if _, ok := storedUser(t, db, id); ok {
			t.Errorf("duplicate account %s still exists, want it merged away", id)
		}
		if n := sessionCount(t, db, id); n != 0 {
			t.Errorf("duplicate account %s still has %d sessions, want them signed out", id, n)
		}
	}
	if n := sessionCount(t, db, "riya-first"); n != 1 {
		t.Errorf("kept account riya-first has %d sessions, want its own session kept", n)
	}
	if len(report.Merged) != 2 || report.Updated != 4 || len(report.Skipped) != 0 {
		t.Errorf("report = %+v, want 4 updated, 2 merged, none skipped", report)
	}

	// The Leader, who registered with the national form, still signs in,
	// whichever way they type the number.
	for _, typed := range []string{"98450 00001", "+91 98450 00001"} {
		if _, err := db.AuthenticateLeader(ctx, typed, "leader-password"); err != nil {
			t.Fatalf("AuthenticateLeader(%q) after the migration error = %v", typed, err)
		}
	}
	if _, _, err := db.JoinBand(ctx, "Riya", "98450 00002", mustTeamCode(t, db, "band-one")); err != nil {
		t.Fatalf("JoinBand() after the migration error = %v", err)
	}
	// Sam, an Admin stored as "09845000003", signs in in the international form.
	if err := db.SetBandAdminPassword(ctx, "band-one", "shared-admin-pass"); err != nil {
		t.Fatalf("SetBandAdminPassword() error = %v", err)
	}
	if admin, err := db.AuthenticateBandAdmin(ctx, "+91 98450 00003", "shared-admin-pass"); err != nil || admin.ID != "sam-admin" {
		t.Fatalf("AuthenticateBandAdmin() = %q, %v; want sam-admin", admin.ID, err)
	}

	// Every account is copied as it was before being rewritten or removed.
	backups, err := db.Database.Collection("phone_migration_backup").CountDocuments(ctx, bson.M{})
	if err != nil {
		t.Fatalf("count backups: %v", err)
	}
	if backups != 6 {
		t.Errorf("backed up %d accounts, want 6 (4 rewritten, 2 merged)", backups)
	}
	var riyaAgain struct {
		Action string      `bson:"action"`
		KeptID string      `bson:"keptId"`
		User   models.User `bson:"user"`
	}
	if err := db.Database.Collection("phone_migration_backup").FindOne(ctx, bson.M{"_id": "riya-again"}).Decode(&riyaAgain); err != nil {
		t.Fatalf("find the backup of a merged account: %v", err)
	}
	if riyaAgain.Action != "merged" || riyaAgain.KeptID != "riya-first" || riyaAgain.User.Phone != "+91 98450 00002" {
		t.Errorf("backup of riya-again = %+v, want the whole account, merged into riya-first", riyaAgain)
	}
}

func TestMigratePhoneNumbersRunsOncePerRegion(t *testing.T) {
	db := newTestDB(t)
	ctx := context.Background()
	if _, err := db.MigratePhoneNumbers(ctx); err != nil {
		t.Fatalf("first MigratePhoneNumbers() error = %v", err)
	}
	seedLegacyUsers(t, db, legacyUser("late", "band-one", "member", "98450 00009", "9845000009", time.Now()))

	report, err := db.MigratePhoneNumbers(ctx)
	if err != nil {
		t.Fatalf("second MigratePhoneNumbers() error = %v", err)
	}
	if report.Updated != 0 || len(report.Merged) != 0 {
		t.Fatalf("second run report = %+v, want nothing done once the migration is recorded", report)
	}

	// A new region is a new rule, so it rewrites once more.
	db.PhoneRegion = "US"
	report, err = db.MigratePhoneNumbers(ctx)
	if err != nil {
		t.Fatalf("MigratePhoneNumbers() for a new region error = %v", err)
	}
	if report.Updated != 1 {
		t.Fatalf("new region report = %+v, want the late account rewritten", report)
	}
}

// One person who led two bands, registering each with the number typed a
// different way, cannot keep both in the new form (Leader numbers are
// unique). Whichever order they were made in, both Leaders must survive and
// each must still sign in to their own band by typing the number as before.
func TestMigratePhoneNumbersKeepsCollidingLeadersSigningIn(t *testing.T) {
	start := time.Date(2026, 12, 2, 9, 0, 0, 0, time.UTC)
	for _, order := range []struct {
		name                   string
		nationalAt, plusFormAt time.Time
	}{
		{name: "national form registered first", nationalAt: start, plusFormAt: start.Add(time.Hour)},
		{name: "plus form registered first", nationalAt: start.Add(time.Hour), plusFormAt: start},
	} {
		t.Run(order.name, func(t *testing.T) {
			db := newTestDB(t)
			ctx := context.Background()
			national := legacyUser("national-leader", "band-national", "leader", "98450 00001", "9845000001", order.nationalAt)
			plusForm := legacyUser("plus-leader", "band-plus", "leader", "+91 98450 00001", "919845000001", order.plusFormAt)
			// The same person, so most likely the same password.
			national.PasswordHash = string(mustHashPassword("same-password"))
			plusForm.PasswordHash = national.PasswordHash
			seedLegacyUsers(t, db, national, plusForm)

			report, err := db.MigratePhoneNumbers(ctx)
			if err != nil {
				t.Fatalf("MigratePhoneNumbers() error = %v", err)
			}
			if len(report.Skipped) != 1 || report.Skipped[0] != "national-leader" {
				t.Errorf("report.Skipped = %v, want [national-leader]", report.Skipped)
			}
			for typed, wantBand := range map[string]string{"98450 00001": "band-national", "+91 98450 00001": "band-plus"} {
				leader, err := db.AuthenticateLeader(ctx, typed, "same-password")
				if err != nil {
					t.Fatalf("AuthenticateLeader(%q) error = %v", typed, err)
				}
				if leader.BandID != wantBand {
					t.Errorf("AuthenticateLeader(%q) signed in to %s, want %s", typed, leader.BandID, wantBand)
				}
			}
		})
	}
}

// An account the migration cannot rewrite (here, no typed number was kept)
// stays as it is and still signs in by its old form.
func TestMigratePhoneNumbersLeavesAccountsWithoutATypedNumberSigningIn(t *testing.T) {
	db := newTestDB(t)
	ctx := context.Background()
	leader := legacyUser("no-raw-phone", "band-one", "leader", "", "9845000077", time.Now())
	leader.PasswordHash = string(mustHashPassword("leader-password"))
	seedLegacyUsers(t, db, leader)

	if _, err := db.MigratePhoneNumbers(ctx); err != nil {
		t.Fatalf("MigratePhoneNumbers() error = %v", err)
	}
	if _, err := db.AuthenticateLeader(ctx, "98450 00077", "leader-password"); err != nil {
		t.Fatalf("AuthenticateLeader() error = %v, want the old form to keep working", err)
	}
}

func TestKeeperIndexPrefersMostAccessThenOldest(t *testing.T) {
	account := func(role string) phoneAccount { return phoneAccount{user: models.User{Role: role}} }
	tests := []struct {
		name  string
		roles []string
		want  int
	}{
		{name: "oldest of equals", roles: []string{"member", "member"}, want: 0},
		{name: "an Admin over an older member", roles: []string{"member", "admin"}, want: 1},
		{name: "the Leader over an Admin", roles: []string{"admin", "leader", "member"}, want: 1},
	}
	for _, test := range tests {
		accounts := make([]phoneAccount, 0, len(test.roles))
		for _, role := range test.roles {
			accounts = append(accounts, account(role))
		}
		if got := keeperIndex(accounts); got != test.want {
			t.Errorf("%s: keeperIndex() = %d, want %d", test.name, got, test.want)
		}
	}
}

// mustTeamCode gives a seeded band a fresh team code to join with.
func mustTeamCode(t *testing.T, db *MongoDB, bandID string) string {
	t.Helper()
	if _, err := db.Database.Collection("bands").InsertOne(context.Background(), bson.M{"_id": bandID, "name": bandID}); err != nil && !mongo.IsDuplicateKeyError(err) {
		t.Fatalf("seed band %s: %v", bandID, err)
	}
	code, err := db.RotateTeamCode(context.Background(), bandID)
	if err != nil {
		t.Fatalf("RotateTeamCode(%s) error = %v", bandID, err)
	}
	return code
}
