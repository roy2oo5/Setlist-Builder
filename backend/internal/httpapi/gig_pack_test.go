package httpapi

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"

	"setlist-builder/backend/internal/database"
	"setlist-builder/backend/internal/models"
)

func gigPackRequest(query string, user models.User) *http.Request {
	request := httptest.NewRequest(http.MethodGet, "/api/stage/gig-pack"+query, nil)
	return request.WithContext(context.WithValue(request.Context(), userContextKey{}, user))
}

func TestGigPackRefusesAMalformedSetlistID(t *testing.T) {
	// Answered before any database call, so a zero MongoDB is enough.
	handler := bandGigPackHandler(&database.MongoDB{})
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, gigPackRequest("?setlistId=not-an-id", models.User{BandID: "band-1"}))
	if response.Code != http.StatusBadRequest {
		t.Fatalf("malformed setlistId answered %d, want 400", response.Code)
	}
}

// newGigPackTestDB needs a real MongoDB, like the database package's
// integration tests: set BANDBOOK_TEST_MONGO_URI to run it.
func newGigPackTestDB(t *testing.T) *database.MongoDB {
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
	db := &database.MongoDB{Client: client, Database: client.Database("bandbook_test_" + hex.EncodeToString(suffix))}
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		_ = db.Database.Drop(cleanupCtx)
		_ = client.Disconnect(cleanupCtx)
	})
	return db
}

func TestGigPackServesTheSetlistTheLeaderIsOn(t *testing.T) {
	db := newGigPackTestDB(t)
	ctx := context.Background()
	song := models.Song{ID: primitive.NewObjectID(), BandID: "band-1", Title: "Opener", Content: "[G]Hello"}
	if _, err := db.Database.Collection("songs").InsertOne(ctx, song); err != nil {
		t.Fatalf("insert song: %v", err)
	}
	category := []models.SetlistCategory{{ID: "main", Name: "Main", SongIDs: []primitive.ObjectID{song.ID}}}
	older := models.Setlist{ID: primitive.NewObjectID(), BandID: "band-1", GigName: "Older gig", Categories: category, IsActive: true, UpdatedAt: time.Now().Add(-time.Hour)}
	newest := models.Setlist{ID: primitive.NewObjectID(), BandID: "band-1", GigName: "Newest gig", Categories: category, IsActive: true, UpdatedAt: time.Now()}
	otherBand := models.Setlist{ID: primitive.NewObjectID(), BandID: "band-2", GigName: "Not yours", IsActive: true, UpdatedAt: time.Now()}
	for _, setlist := range []models.Setlist{older, newest, otherBand} {
		if _, err := db.Database.Collection("setlists").InsertOne(ctx, setlist); err != nil {
			t.Fatalf("insert setlist: %v", err)
		}
	}
	member := models.User{Role: "member", BandID: "band-1"}
	handler := bandGigPackHandler(db)

	cases := []struct {
		name     string
		query    string
		status   int
		wantName string
	}{
		{"no setlist named: the newest", "", http.StatusOK, "Newest gig"},
		{"the setlist the leader is on", "?setlistId=" + older.ID.Hex(), http.StatusOK, "Older gig"},
		{"another band's setlist", "?setlistId=" + otherBand.ID.Hex(), http.StatusNotFound, ""},
		{"a deleted setlist", "?setlistId=" + primitive.NewObjectID().Hex(), http.StatusNotFound, ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, gigPackRequest(tc.query, member))
			if response.Code != tc.status {
				t.Fatalf("status %d, want %d: %s", response.Code, tc.status, response.Body.String())
			}
			if tc.wantName == "" {
				return
			}
			var pack struct {
				Setlist models.Setlist `json:"setlist"`
				Songs   []models.Song  `json:"songs"`
			}
			if err := json.Unmarshal(response.Body.Bytes(), &pack); err != nil {
				t.Fatalf("decode gig pack: %v", err)
			}
			if pack.Setlist.GigName != tc.wantName || len(pack.Songs) != 1 {
				t.Fatalf("got %q with %d songs, want %q with 1", pack.Setlist.GigName, len(pack.Songs), tc.wantName)
			}
		})
	}
}
