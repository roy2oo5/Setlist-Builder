package database

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"time"

	"setlist-builder/backend/internal/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

// phoneMigrationPrefix names the system_migrations record saying the stored
// phone numbers were rewritten for a region, so the rewrite runs once.
const phoneMigrationPrefix = "phone-numbers-e164-"

// phoneBackupCollection keeps every account exactly as it was before the
// phone migration rewrote or removed it, so any change can be put back.
const phoneBackupCollection = "phone_migration_backup"

// roleRank orders the accounts one person may hold in a band: the one with
// the most access is the one to keep.
var roleRank = map[string]int{"leader": 3, "admin": 2, "member": 1}

// PhoneMigrationReport says what MigratePhoneNumbers changed. It names
// accounts by ID only, never by phone number, so it is safe to log.
type PhoneMigrationReport struct {
	// Updated counts accounts whose stored number moved to the new form.
	Updated int
	// Merged lists "removed-id->kept-id" for every duplicate account removed.
	Merged []string
	// Skipped lists accounts left on their old form because another band's
	// Leader already holds the new one (Leader numbers are unique).
	Skipped []string
}

// Changed reports whether the migration did anything worth logging.
func (r PhoneMigrationReport) Changed() bool {
	return r.Updated > 0 || len(r.Merged) > 0 || len(r.Skipped) > 0
}

func (r PhoneMigrationReport) plus(other PhoneMigrationReport) PhoneMigrationReport {
	return PhoneMigrationReport{
		Updated: r.Updated + other.Updated,
		Merged:  append(append([]string{}, r.Merged...), other.Merged...),
		Skipped: append(append([]string{}, r.Skipped...), other.Skipped...),
	}
}

type phoneAccount struct {
	user      models.User
	canonical string
}

// MigratePhoneNumbers rewrites every stored phone number into the current
// form (NormalizePhone), once per region. Accounts that turn out to be one
// person in one band (one number typed two ways) are merged: the Leader or
// an Admin account is kept, otherwise the oldest, and the rest are deleted
// with their sessions. Sessions are never moved onto the kept account: a
// duplicate member account was opened with only the team code and must not
// inherit a Leader's or an Admin's access.
func (db *MongoDB) MigratePhoneNumbers(ctx context.Context) (PhoneMigrationReport, error) {
	region := db.phoneRegion()
	markerID := phoneMigrationPrefix + region
	migrations := db.Database.Collection("system_migrations")
	err := migrations.FindOne(ctx, bson.M{"_id": markerID}).Err()
	if err == nil {
		return PhoneMigrationReport{}, nil
	}
	if !errors.Is(err, mongo.ErrNoDocuments) {
		return PhoneMigrationReport{}, fmt.Errorf("check the phone number migration: %w", err)
	}

	groups, err := db.phoneGroups(ctx, region)
	if err != nil {
		return PhoneMigrationReport{}, err
	}
	report := PhoneMigrationReport{}
	for _, group := range groups {
		groupReport, err := db.migratePhoneGroup(ctx, group)
		if err != nil {
			return report, err
		}
		report = report.plus(groupReport)
	}
	if _, err := migrations.InsertOne(ctx, bson.M{
		"_id": markerID, "region": region, "completedAt": time.Now().UTC(),
		"updated": report.Updated, "merged": len(report.Merged), "skipped": len(report.Skipped),
	}); err != nil && !mongo.IsDuplicateKeyError(err) {
		return report, fmt.Errorf("record the phone number migration: %w", err)
	}
	return report, nil
}

// phoneGroups loads every account that has a phone number and groups the
// accounts that are one person in one band, in the age order of the account
// each group keeps. When two bands' Leaders turn out to share a number, the
// one already stored in the new form keeps it, otherwise the older one; the
// other stays in its old form and still signs in by it (phoneLookupKeys).
func (db *MongoDB) phoneGroups(ctx context.Context, region string) ([][]phoneAccount, error) {
	cursor, err := db.Database.Collection("users").Find(ctx,
		bson.M{"phone": bson.M{"$type": "string", "$ne": ""}},
		options.Find().SetSort(bson.D{{Key: "createdAt", Value: 1}, {Key: "_id", Value: 1}}))
	if err != nil {
		return nil, fmt.Errorf("list accounts for the phone number migration: %w", err)
	}
	defer cursor.Close(ctx)
	var users []models.User
	if err := cursor.All(ctx, &users); err != nil {
		return nil, fmt.Errorf("decode accounts for the phone number migration: %w", err)
	}

	positions := map[string]int{}
	groups := make([][]phoneAccount, 0)
	for _, user := range users {
		canonical, err := NormalizePhone(user.Phone, region)
		if err != nil {
			// Stored before today's checks existed: leave it exactly as it is.
			continue
		}
		key := user.BandID + "\x00" + canonical
		position, seen := positions[key]
		if !seen {
			position = len(groups)
			positions[key] = position
			groups = append(groups, nil)
		}
		groups[position] = append(groups[position], phoneAccount{user: user, canonical: canonical})
	}
	sort.SliceStable(groups, func(i, j int) bool {
		return groups[i][keeperIndex(groups[i])].user.CreatedAt.Before(groups[j][keeperIndex(groups[j])].user.CreatedAt)
	})
	return groups, nil
}

// keeperIndex picks the account to keep among one person's accounts in a
// band: the one with the most access, and among equals the oldest (accounts
// arrive oldest first).
func keeperIndex(accounts []phoneAccount) int {
	best := 0
	for i := 1; i < len(accounts); i++ {
		if roleRank[accounts[i].user.Role] > roleRank[accounts[best].user.Role] {
			best = i
		}
	}
	return best
}

// migratePhoneGroup removes the duplicates in one group first, so the number
// they hold is free, then moves the kept account to the new form.
func (db *MongoDB) migratePhoneGroup(ctx context.Context, group []phoneAccount) (PhoneMigrationReport, error) {
	keep := keeperIndex(group)
	kept := group[keep]
	merged := make([]string, 0)
	for i, account := range group {
		if i == keep {
			continue
		}
		if err := db.backupAccount(ctx, account.user, "merged", kept.user.ID); err != nil {
			return PhoneMigrationReport{Merged: merged}, err
		}
		if _, err := db.Database.Collection("auth_sessions").DeleteMany(ctx, bson.M{"userId": account.user.ID}); err != nil {
			return PhoneMigrationReport{Merged: merged}, fmt.Errorf("sign out duplicate account %s: %w", account.user.ID, err)
		}
		if _, err := db.Database.Collection("users").DeleteOne(ctx, bson.M{"_id": account.user.ID}); err != nil {
			return PhoneMigrationReport{Merged: merged}, fmt.Errorf("remove duplicate account %s: %w", account.user.ID, err)
		}
		merged = append(merged, account.user.ID+"->"+kept.user.ID)
	}
	if kept.user.PhoneNormalized == kept.canonical {
		return PhoneMigrationReport{Merged: merged}, nil
	}
	if err := db.backupAccount(ctx, kept.user, "rewritten", ""); err != nil {
		return PhoneMigrationReport{Merged: merged}, err
	}
	_, err := db.Database.Collection("users").UpdateOne(ctx,
		bson.M{"_id": kept.user.ID},
		bson.M{"$set": bson.M{"phoneNormalized": kept.canonical}})
	if mongo.IsDuplicateKeyError(err) {
		if _, err := db.Database.Collection(phoneBackupCollection).UpdateOne(ctx,
			bson.M{"_id": kept.user.ID}, bson.M{"$set": bson.M{"action": "left as it was"}}); err != nil {
			return PhoneMigrationReport{Merged: merged}, fmt.Errorf("note skipped account %s in the backup: %w", kept.user.ID, err)
		}
		return PhoneMigrationReport{Merged: merged, Skipped: []string{kept.user.ID}}, nil
	}
	if err != nil {
		return PhoneMigrationReport{Merged: merged}, fmt.Errorf("rewrite the phone number of account %s: %w", kept.user.ID, err)
	}
	return PhoneMigrationReport{Updated: 1, Merged: merged}, nil
}

// backupAccount copies an account, exactly as it is now, into the backup
// collection before the migration changes or removes it. A copy already there
// comes from a run that stopped part way; it is the older, truer one, so it
// is kept.
func (db *MongoDB) backupAccount(ctx context.Context, user models.User, action, keptID string) error {
	_, err := db.Database.Collection(phoneBackupCollection).InsertOne(ctx, bson.M{
		"_id": user.ID, "user": user, "action": action, "keptId": keptID, "backedUpAt": time.Now().UTC(),
	})
	if err != nil && !mongo.IsDuplicateKeyError(err) {
		return fmt.Errorf("back up account %s before changing it: %w", user.ID, err)
	}
	return nil
}
