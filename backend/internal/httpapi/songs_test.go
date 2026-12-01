package httpapi

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"

	"setlist-builder/backend/internal/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

func TestSongListFilterMatchesSearchTextLiterally(t *testing.T) {
	tests := []struct {
		query       string
		title       string
		shouldMatch bool
	}{
		{query: "(Live)", title: "Highway (Live)", shouldMatch: true},
		{query: "C++", title: "C++ Blues", shouldMatch: true},
		{query: "[", title: "Song [demo]", shouldMatch: true},
		{query: "*", title: "Star * Song", shouldMatch: true},
		{query: ".", title: "No dots here", shouldMatch: false},
		{query: "grace", title: "Amazing Grace", shouldMatch: true},
	}
	for _, test := range tests {
		t.Run(test.query, func(t *testing.T) {
			filter, err := songListFilter("band-1", test.query, "")
			if err != nil {
				t.Fatalf("songListFilter: %v", err)
			}
			pattern := filter["$and"].(bson.A)[1].(bson.M)["$or"].(bson.A)[0].(bson.M)["title"].(primitive.Regex)
			compiled, err := regexp.Compile("(?i)" + pattern.Pattern)
			if err != nil {
				t.Fatalf("pattern %q does not compile: %v", pattern.Pattern, err)
			}
			if got := compiled.MatchString(test.title); got != test.shouldMatch {
				t.Fatalf("pattern %q on %q matched=%v, want %v", pattern.Pattern, test.title, got, test.shouldMatch)
			}
		})
	}
}

func TestSongListFilterScopesToBandAndKey(t *testing.T) {
	filter, err := songListFilter("band-7", "", "G")
	if err != nil {
		t.Fatalf("songListFilter: %v", err)
	}
	conditions := filter["$and"].(bson.A)
	if conditions[0].(bson.M)["bandId"] != "band-7" {
		t.Fatalf("first condition = %v, want band scope", conditions[0])
	}
	if conditions[1].(bson.M)["defaultKey"] != "G" {
		t.Fatalf("second condition = %v, want key filter", conditions[1])
	}
	if _, err := songListFilter("band-7", strings.Repeat("a", maxSearchQueryChars+1), ""); err == nil {
		t.Fatal("overlong search text was accepted")
	}
}

func TestValidateSongInput(t *testing.T) {
	tests := []struct {
		name    string
		song    models.Song
		wantErr bool
	}{
		{name: "instrumental without lyrics is valid", song: models.Song{Title: "Interlude"}},
		{name: "150-character Malayalam title is valid", song: models.Song{Title: strings.Repeat("മ", 150)}},
		{name: "201-character title is too long", song: models.Song{Title: strings.Repeat("മ", maxSongTitleChars+1)}, wantErr: true},
		{name: "missing title", song: models.Song{Title: "  "}, wantErr: true},
		{name: "huge lyrics", song: models.Song{Title: "x", Content: strings.Repeat("y", maxSongContentBytes+1)}, wantErr: true},
		{name: "negative bpm", song: models.Song{Title: "x", BPM: -1}, wantErr: true},
		{name: "long artist", song: models.Song{Title: "x", Artist: strings.Repeat("a", maxSongShortChars+1)}, wantErr: true},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if err := validateSongInput(test.song); (err != nil) != test.wantErr {
				t.Fatalf("validateSongInput error = %v, wantErr %v", err, test.wantErr)
			}
		})
	}
}

func TestAssembleGigPackSkipsDeletedSongs(t *testing.T) {
	kept := primitive.NewObjectID()
	encore := primitive.NewObjectID()
	deleted := primitive.NewObjectID()
	setlist := models.Setlist{
		GigName: "Friday",
		SongIDs: []primitive.ObjectID{kept, deleted, encore},
		Categories: []models.SetlistCategory{
			{ID: "set-1", Name: "Set 1", SongIDs: []primitive.ObjectID{kept, deleted}},
			{ID: "encore", Name: "Encore", SongIDs: []primitive.ObjectID{encore, kept}},
		},
	}
	songs := []models.Song{{ID: encore, Title: "Encore"}, {ID: kept, Title: "Opener"}}

	packSetlist, packSongs := assembleGigPack(setlist, songs)

	if len(packSongs) != 2 || packSongs[0].ID != kept || packSongs[1].ID != encore {
		t.Fatalf("songs = %v, want [Opener Encore] in category order", packSongs)
	}
	if got := packSetlist.Categories[0].SongIDs; len(got) != 1 || got[0] != kept {
		t.Fatalf("set 1 song ids = %v, want only the surviving song", got)
	}
	if got := packSetlist.Categories[1].SongIDs; len(got) != 2 {
		t.Fatalf("encore keeps a repeated song, got %v", got)
	}
	if got := packSetlist.SongIDs; len(got) != 2 || got[0] != kept || got[1] != encore {
		t.Fatalf("top-level song ids = %v, want them to match the songs list", got)
	}
}

func TestWithEmptySetlistSlicesReplacesNil(t *testing.T) {
	setlist := withEmptySetlistSlices(models.Setlist{Categories: []models.SetlistCategory{{ID: "a"}}})
	encoded, err := json.Marshal(setlist)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if strings.Contains(string(encoded), "null") {
		t.Fatalf("setlist JSON still contains null: %s", encoded)
	}
}

func TestWriteErrorStatusAndMessages(t *testing.T) {
	tests := []struct {
		name        string
		status      int
		err         error
		wantStatus  int
		wantMessage string
	}{
		{name: "client error passes through", status: http.StatusBadRequest, err: errors.New("title is required"), wantStatus: 400, wantMessage: "title is required"},
		{name: "oversized body becomes 413", status: http.StatusBadRequest, err: errBodyTooLarge, wantStatus: 413, wantMessage: errBodyTooLarge.Error()},
		{name: "server error is hidden", status: http.StatusInternalServerError, err: errors.New("find auth session: server selection error: topology"), wantStatus: 500, wantMessage: "something went wrong on the server, please try again"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			response := httptest.NewRecorder()
			writeError(response, test.status, test.err)
			var body map[string]string
			if err := json.NewDecoder(response.Body).Decode(&body); err != nil {
				t.Fatalf("decode: %v", err)
			}
			if response.Code != test.wantStatus || body["error"] != test.wantMessage {
				t.Fatalf("got %d %q, want %d %q", response.Code, body["error"], test.wantStatus, test.wantMessage)
			}
		})
	}
}

func TestLimitRequestBodyRejectsOversizedJSON(t *testing.T) {
	handler := limitRequestBody(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var input map[string]string
		if err := decodeJSON(r, &input); err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	oversized := `{"name":"` + strings.Repeat("x", maxRequestBodyBytes) + `"}`
	request := httptest.NewRequest(http.MethodPost, "/api/auth/register", strings.NewReader(oversized))
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("status = %d, want 413", response.Code)
	}
}

func TestEmbeddedScalesCatalogIsValidJSON(t *testing.T) {
	if len(scalesCatalog) == 0 || !json.Valid(scalesCatalog) {
		t.Fatal("embedded scales catalog is empty or not valid JSON")
	}
}
