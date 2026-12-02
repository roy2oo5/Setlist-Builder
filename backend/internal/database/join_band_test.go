package database

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"os"
	"testing"
	"time"

	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

// These tests need a real MongoDB. They run only when BANDBOOK_TEST_MONGO_URI
// is set (for example mongodb://localhost:27017) and each test works in its
// own throwaway database, dropped afterwards.
func newTestDB(t *testing.T) *MongoDB {
	t.Helper()
	uri := os.Getenv("BANDBOOK_TEST_MONGO_URI")
	if uri == "" {
		t.Skip("set BANDBOOK_TEST_MONGO_URI to run MongoDB integration tests")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	client, err := mongo.Connect(ctx, options.Client().ApplyURI(uri).SetServerSelectionTimeout(3*time.Second))
	if err != nil {
		t.Fatalf("connect to test MongoDB: %v", err)
	}
	suffix := make([]byte, 6)
	if _, err := rand.Read(suffix); err != nil {
		t.Fatalf("generate test database name: %v", err)
	}
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		t.Fatalf("generate test encryption key: %v", err)
	}
	db := &MongoDB{
		Client:                client,
		Database:              client.Database("bandbook_test_" + hex.EncodeToString(suffix)),
		TeamCodeEncryptionKey: key,
		PhoneRegion:           "IN",
	}
	if err := db.EnsureCollections(ctx); err != nil {
		t.Fatalf("prepare test database: %v", err)
	}
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		_ = db.Database.Drop(cleanupCtx)
		_ = client.Disconnect(cleanupCtx)
	})
	return db
}

const (
	testLeaderPhone = "+91 98450 00001"
	testMemberPhone = "+91 98450 00002"
)

func newTestBand(t *testing.T, db *MongoDB) (bandID, teamCode string) {
	t.Helper()
	_, band, code, err := db.RegisterLeader(context.Background(), "Leader", "The Testers", testLeaderPhone, "leader-password")
	if err != nil {
		t.Fatalf("RegisterLeader() error = %v", err)
	}
	return band.ID, code
}

func TestJoinBandLetsAReturningMemberBackIn(t *testing.T) {
	db := newTestDB(t)
	ctx := context.Background()
	_, code := newTestBand(t, db)

	first, _, err := db.JoinBand(ctx, "Riya", testMemberPhone, code)
	if err != nil {
		t.Fatalf("first JoinBand() error = %v", err)
	}
	again, _, err := db.JoinBand(ctx, "Riya", testMemberPhone, code)
	if err != nil {
		t.Fatalf("returning JoinBand() error = %v", err)
	}
	if again.ID != first.ID {
		t.Fatalf("returning member got a new account %q, want the original %q", again.ID, first.ID)
	}
}

func TestJoinBandLetsAReturningMemberInWithARotatedCode(t *testing.T) {
	db := newTestDB(t)
	ctx := context.Background()
	bandID, code := newTestBand(t, db)

	first, _, err := db.JoinBand(ctx, "Riya", testMemberPhone, code)
	if err != nil {
		t.Fatalf("first JoinBand() error = %v", err)
	}
	newCode, err := db.RotateTeamCode(ctx, bandID)
	if err != nil {
		t.Fatalf("RotateTeamCode() error = %v", err)
	}
	again, _, err := db.JoinBand(ctx, "Riya", testMemberPhone, newCode)
	if err != nil {
		t.Fatalf("JoinBand() with the rotated code error = %v", err)
	}
	if again.ID != first.ID {
		t.Fatalf("returning member got a new account %q, want the original %q", again.ID, first.ID)
	}
}

func TestJoinBandWithAnAdminsPhoneAsksForPasswordSignIn(t *testing.T) {
	db := newTestDB(t)
	ctx := context.Background()
	bandID, code := newTestBand(t, db)

	member, _, err := db.JoinBand(ctx, "Riya", testMemberPhone, code)
	if err != nil {
		t.Fatalf("first JoinBand() error = %v", err)
	}
	if err := db.SetBandAdminPassword(ctx, bandID, "shared-admin-password"); err != nil {
		t.Fatalf("SetBandAdminPassword() error = %v", err)
	}
	if _, err := db.SetBandMemberRole(ctx, bandID, member.ID, "admin"); err != nil {
		t.Fatalf("SetBandMemberRole() error = %v", err)
	}

	// The team code is shared with every member, so it must never open an
	// Admin account; the refusal has to point the person at Log in instead.
	_, _, err = db.JoinBand(ctx, "Riya", testMemberPhone, code)
	if !errors.Is(err, ErrPasswordSignInRequired) {
		t.Fatalf("JoinBand() for a promoted Admin error = %v, want ErrPasswordSignInRequired", err)
	}
}

func TestJoinBandWithTheLeadersPhoneAsksForPasswordSignIn(t *testing.T) {
	db := newTestDB(t)
	_, code := newTestBand(t, db)

	_, _, err := db.JoinBand(context.Background(), "Leader", testLeaderPhone, code)
	if !errors.Is(err, ErrPasswordSignInRequired) {
		t.Fatalf("JoinBand() with the Leader's phone error = %v, want ErrPasswordSignInRequired", err)
	}
}

func TestJoinBandMatchesAReturningMemberWhoseNumberIsFormattedDifferently(t *testing.T) {
	db := newTestDB(t)
	ctx := context.Background()
	_, code := newTestBand(t, db)

	first, _, err := db.JoinBand(ctx, "Riya", "+91 98450 00002", code)
	if err != nil {
		t.Fatalf("first JoinBand() error = %v", err)
	}
	for _, typed := range []string{"98450-00002", "098450 00002", "0091 98450 00002"} {
		again, _, err := db.JoinBand(ctx, "Riya", typed, code)
		if err != nil {
			t.Fatalf("JoinBand(%q) error = %v", typed, err)
		}
		if again.ID != first.ID {
			t.Fatalf("JoinBand(%q) made a second account %q, want the original %q", typed, again.ID, first.ID)
		}
	}
}

// Typing the Leader's number in another format must still be refused, not
// slip through as a new member account.
func TestJoinBandRecognisesTheLeadersNumberInAnyFormat(t *testing.T) {
	db := newTestDB(t)
	_, code := newTestBand(t, db)

	_, _, err := db.JoinBand(context.Background(), "Leader", "98450 00001", code)
	if !errors.Is(err, ErrPasswordSignInRequired) {
		t.Fatalf("JoinBand() with the Leader's national number error = %v, want ErrPasswordSignInRequired", err)
	}
}

func TestLeaderLogsInWithTheirNumberInAnyFormat(t *testing.T) {
	db := newTestDB(t)
	ctx := context.Background()
	if _, _, _, err := db.RegisterLeader(ctx, "Leader", "The Testers", "98450 00001", "leader-password"); err != nil {
		t.Fatalf("RegisterLeader() error = %v", err)
	}
	if _, err := db.AuthenticateLeader(ctx, "+91 98450 00001", "leader-password"); err != nil {
		t.Fatalf("AuthenticateLeader() with the international form error = %v", err)
	}
	if _, _, _, err := db.RegisterLeader(ctx, "Leader", "Second Band", "+91 98450 00001", "leader-password"); !errors.Is(err, ErrAlreadyExists) {
		t.Fatalf("RegisterLeader() again in another format error = %v, want ErrAlreadyExists", err)
	}
}
