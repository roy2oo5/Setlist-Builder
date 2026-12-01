package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"setlist-builder/backend/internal/database"
	"setlist-builder/backend/internal/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

var errSetlistSongOutsideBand = errors.New("setlists can only include songs from this band's library")

func registerAdminRoutes(mux *http.ServeMux, db *database.MongoDB) {
	mux.Handle("GET /api/admin/members", requireLeader(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		user, ok := userFromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, errors.New("authentication required"))
			return
		}
		members, err := db.ListBandMembers(r.Context(), user.BandID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		band, err := db.GetBand(r.Context(), user.BandID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"members":                 members,
			"adminPasswordConfigured": band.AdminPasswordHash != "",
		})
	})))
	mux.Handle("PUT /api/admin/admin-password", requireLeader(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var input struct {
			Password string `json:"password"`
		}
		if err := decodeJSON(r, &input); err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		if len(input.Password) < 8 || len(input.Password) > 72 {
			writeError(w, http.StatusBadRequest, errors.New("Admin password must be between 8 and 72 bytes"))
			return
		}
		user, ok := userFromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, errors.New("authentication required"))
			return
		}
		if err := db.SetBandAdminPassword(r.Context(), user.BandID, input.Password); err != nil {
			if errors.Is(err, database.ErrNotFound) {
				writeError(w, http.StatusNotFound, err)
				return
			}
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]bool{"configured": true})
	})))
	mux.Handle("PUT /api/admin/members/{id}/role", requireLeader(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var input struct {
			Role string `json:"role"`
		}
		if err := decodeJSON(r, &input); err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		if input.Role != "member" && input.Role != "admin" {
			writeError(w, http.StatusBadRequest, errors.New("role must be member or admin"))
			return
		}
		user, ok := userFromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, errors.New("authentication required"))
			return
		}
		member, err := db.SetBandMemberRole(r.Context(), user.BandID, r.PathValue("id"), input.Role)
		if errors.Is(err, database.ErrNotFound) {
			writeError(w, http.StatusNotFound, err)
			return
		}
		if errors.Is(err, database.ErrAdminPasswordNotSet) {
			writeError(w, http.StatusConflict, err)
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		writeJSON(w, http.StatusOK, member)
	})))
	mux.HandleFunc("GET /api/admin/team-code", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		user, ok := userFromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, errors.New("authentication required"))
			return
		}
		teamCode, err := db.GetTeamCode(r.Context(), user.BandID)
		if errors.Is(err, database.ErrTeamCodeUnavailable) {
			writeJSON(w, http.StatusOK, map[string]bool{"available": false})
			return
		}
		if errors.Is(err, database.ErrNotFound) {
			writeError(w, http.StatusNotFound, err)
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"available": true, "teamCode": teamCode})
	})
	mux.HandleFunc("POST /api/admin/team-code", func(w http.ResponseWriter, r *http.Request) {
		user, ok := userFromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, errors.New("authentication required"))
			return
		}
		teamCode, err := db.RotateTeamCode(r.Context(), user.BandID)
		if errors.Is(err, database.ErrNotFound) {
			writeError(w, http.StatusNotFound, err)
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"teamCode": teamCode})
	})
	mux.HandleFunc("GET /api/admin/scales", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "private, max-age=3600")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(scalesCatalog)
	})
	mux.HandleFunc("GET /api/admin/songs", func(w http.ResponseWriter, r *http.Request) {
		user, ok := userFromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, errors.New("authentication required"))
			return
		}
		query := r.URL.Query()
		filter, err := songListFilter(user.BandID, query.Get("q"), query.Get("key"))
		if err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		findOptions := options.Find().SetSort(bson.D{{Key: "title", Value: 1}})
		if query.Get("view") == "summary" {
			findOptions.SetProjection(bson.M{"content": 0})
		}
		cursor, err := db.Database.Collection("songs").Find(r.Context(), filter, findOptions)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		defer cursor.Close(r.Context())
		songs := make([]models.Song, 0)
		if err := cursor.All(r.Context(), &songs); err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		writeJSON(w, http.StatusOK, songs)
	})

	mux.HandleFunc("GET /api/admin/songs/{id}", func(w http.ResponseWriter, r *http.Request) {
		user, ok := userFromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, errors.New("authentication required"))
			return
		}
		song, err := findAdminSong(r.Context(), db, r.PathValue("id"), user.BandID)
		if err != nil {
			writeAdminSongError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, song)
	})

	mux.HandleFunc("POST /api/admin/songs", func(w http.ResponseWriter, r *http.Request) {
		user, ok := userFromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, errors.New("authentication required"))
			return
		}
		var input models.Song
		if err := decodeJSON(r, &input); err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		if err := validateSongInput(input); err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		input.ID = primitive.NewObjectID()
		input.BandID = user.BandID
		input.UpdatedAt = time.Now().UTC()
		if _, err := db.Database.Collection("songs").InsertOne(r.Context(), input); err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		writeJSON(w, http.StatusCreated, input)
	})

	mux.HandleFunc("PUT /api/admin/songs/{id}", func(w http.ResponseWriter, r *http.Request) {
		user, ok := userFromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, errors.New("authentication required"))
			return
		}
		objectID, err := primitive.ObjectIDFromHex(r.PathValue("id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, errors.New("invalid song id"))
			return
		}
		var input models.Song
		if err := decodeJSON(r, &input); err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		if err := validateSongInput(input); err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		update := bson.M{"$set": bson.M{
			"title": input.Title, "artist": input.Artist, "defaultKey": input.DefaultKey,
			"bpm": input.BPM, "timeSignature": input.TimeSignature,
			"content": input.Content, "updatedAt": time.Now().UTC(),
		}}
		result, err := db.Database.Collection("songs").UpdateOne(r.Context(), bson.M{
			"_id": objectID, "bandId": user.BandID,
		}, update)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		if result.MatchedCount == 0 {
			writeError(w, http.StatusNotFound, database.ErrNotFound)
			return
		}
		input.ID = objectID
		input.BandID = user.BandID
		input.UpdatedAt = time.Now().UTC()
		writeJSON(w, http.StatusOK, input)
	})

	mux.HandleFunc("DELETE /api/admin/songs/{id}", func(w http.ResponseWriter, r *http.Request) {
		user, ok := userFromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, errors.New("authentication required"))
			return
		}
		objectID, err := primitive.ObjectIDFromHex(r.PathValue("id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, errors.New("invalid song id"))
			return
		}
		result, err := db.Database.Collection("songs").DeleteOne(r.Context(), bson.M{
			"_id": objectID, "bandId": user.BandID,
		})
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		if result.DeletedCount == 0 {
			writeError(w, http.StatusNotFound, database.ErrNotFound)
			return
		}
		if err := removeSongFromSetlists(r.Context(), db, user.BandID, objectID); err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})

	mux.HandleFunc("GET /api/admin/setlists", func(w http.ResponseWriter, r *http.Request) {
		user, ok := userFromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, errors.New("authentication required"))
			return
		}
		cursor, err := db.Database.Collection("setlists").Find(r.Context(), bson.M{"bandId": user.BandID},
			options.Find().SetSort(bson.D{{Key: "updatedAt", Value: -1}}))
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		defer cursor.Close(r.Context())
		setlists := make([]models.Setlist, 0)
		if err := cursor.All(r.Context(), &setlists); err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		writeJSON(w, http.StatusOK, setlists)
	})

	mux.HandleFunc("POST /api/admin/setlists", func(w http.ResponseWriter, r *http.Request) {
		user, ok := userFromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, errors.New("authentication required"))
			return
		}
		var input models.Setlist
		if err := decodeJSON(r, &input); err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		input.GigName = strings.TrimSpace(input.GigName)
		if input.GigName == "" || characters(input.GigName) > maxSongTitleChars {
			writeError(w, http.StatusBadRequest, errors.New("setlist name is required and must be at most 200 characters"))
			return
		}
		input = withEmptySetlistSlices(input)
		if err := validateSetlistSongOwnership(r.Context(), db, input, user.BandID); err != nil {
			if errors.Is(err, errSetlistSongOutsideBand) {
				writeError(w, http.StatusBadRequest, err)
			} else {
				writeError(w, http.StatusInternalServerError, err)
			}
			return
		}
		input.UpdatedAt = time.Now().UTC()
		input.BandID = user.BandID
		if input.ID.IsZero() {
			input.ID = primitive.NewObjectID()
			if _, err := db.Database.Collection("setlists").InsertOne(r.Context(), input); err != nil {
				writeError(w, http.StatusInternalServerError, err)
				return
			}
			writeJSON(w, http.StatusCreated, input)
			return
		}
		result, err := db.Database.Collection("setlists").ReplaceOne(r.Context(),
			bson.M{"_id": input.ID, "bandId": user.BandID}, input)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		if result.MatchedCount == 0 {
			writeError(w, http.StatusNotFound, database.ErrNotFound)
			return
		}
		writeJSON(w, http.StatusOK, input)
	})

	mux.HandleFunc("GET /api/admin/fetch-lyrics", fetchLyricsHandler())
}

func findAdminSong(ctx context.Context, db *database.MongoDB, id, bandID string) (models.Song, error) {
	objectID, err := primitive.ObjectIDFromHex(id)
	if err != nil {
		return models.Song{}, database.ErrNotFound
	}
	var song models.Song
	err = db.Database.Collection("songs").FindOne(ctx, bson.M{
		"_id": objectID, "bandId": bandID,
	}).Decode(&song)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return models.Song{}, database.ErrNotFound
	}
	return song, err
}

func validateSetlistSongOwnership(ctx context.Context, db *database.MongoDB, setlist models.Setlist, bandID string) error {
	uniqueIDs := make(map[primitive.ObjectID]struct{})
	for _, songID := range setlist.SongIDs {
		uniqueIDs[songID] = struct{}{}
	}
	for _, category := range setlist.Categories {
		for _, songID := range category.SongIDs {
			uniqueIDs[songID] = struct{}{}
		}
	}
	if len(uniqueIDs) == 0 {
		return nil
	}

	songIDs := make([]primitive.ObjectID, 0, len(uniqueIDs))
	for songID := range uniqueIDs {
		songIDs = append(songIDs, songID)
	}
	count, err := db.Database.Collection("songs").CountDocuments(ctx, bson.M{
		"bandId": bandID,
		"_id":    bson.M{"$in": songIDs},
	})
	if err != nil {
		return fmt.Errorf("validate setlist songs: %w", err)
	}
	if count != int64(len(uniqueIDs)) {
		return errSetlistSongOutsideBand
	}
	return nil
}

func writeAdminSongError(w http.ResponseWriter, err error) {
	if errors.Is(err, database.ErrNotFound) {
		writeError(w, http.StatusNotFound, err)
		return
	}
	writeError(w, http.StatusInternalServerError, err)
}

func fetchLyricsHandler() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		artist := strings.TrimSpace(r.URL.Query().Get("artist"))
		title := strings.TrimSpace(r.URL.Query().Get("title"))
		if artist == "" || title == "" {
			writeError(w, http.StatusBadRequest, errors.New("artist and title are required"))
			return
		}
		lrclibURL := "https://lrclib.net/api/get?" + url.Values{
			"artist_name": {artist},
			"track_name":  {title},
		}.Encode()
		response, err := lyricsGet(r.Context(), lrclibURL)
		lyrics := ""
		if err == nil {
			defer response.Body.Close()
			if response.StatusCode == http.StatusOK {
				var payload struct {
					Artist string `json:"artistName"`
					Title  string `json:"trackName"`
					Plain  string `json:"plainLyrics"`
				}
				if json.NewDecoder(io.LimitReader(response.Body, maxLyricsResponseBytes)).Decode(&payload) == nil {
					lyrics = payload.Plain
					artist = firstNonEmpty(payload.Artist, artist)
					title = firstNonEmpty(payload.Title, title)
				}
			}
		}
		if strings.TrimSpace(lyrics) == "" {
			fallbackURL := fmt.Sprintf("https://api.lyrics.ovh/v1/%s/%s",
				url.PathEscape(artist), url.PathEscape(title))
			fallback, fallbackErr := lyricsGet(r.Context(), fallbackURL)
			if fallbackErr == nil {
				defer fallback.Body.Close()
				if fallback.StatusCode == http.StatusOK {
					var payload struct {
						Lyrics string `json:"lyrics"`
					}
					if json.NewDecoder(io.LimitReader(fallback.Body, maxLyricsResponseBytes)).Decode(&payload) == nil {
						lyrics = payload.Lyrics
					}
				}
			}
		}
		lyrics = strings.ReplaceAll(lyrics, "\r\n", "\n")
		writeJSON(w, http.StatusOK, map[string]string{"title": title, "artist": artist, "lyrics": lyrics})
	}
}

const maxLyricsResponseBytes = 1 << 20

// lyricsClient is shared so connections to the lyrics services are reused.
var lyricsClient = &http.Client{Timeout: 8 * time.Second}

// lyricsGet ties the upstream call to the caller's request, so a user who
// navigates away does not keep the lookup running.
func lyricsGet(ctx context.Context, target string) (*http.Response, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
	if err != nil {
		return nil, fmt.Errorf("build lyrics request: %w", err)
	}
	return lyricsClient.Do(request)
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return value
		}
	}
	return ""
}
