package httpapi

import (
	"errors"
	"net/http"
	"strings"

	"setlist-builder/backend/internal/database"
	"setlist-builder/backend/internal/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

func registerLeaderHandler(db *database.MongoDB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var input struct {
			Name     string `json:"name"`
			BandName string `json:"bandName"`
			Phone    string `json:"phone"`
			Password string `json:"password"`
		}
		if err := decodeJSON(r, &input); err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		input.Name = strings.TrimSpace(input.Name)
		input.BandName = strings.TrimSpace(input.BandName)
		if input.Name == "" || input.BandName == "" {
			writeError(w, http.StatusBadRequest, errors.New("leader name and band name are required"))
			return
		}
		if len(input.Name) > 80 || len(input.BandName) > 100 {
			writeError(w, http.StatusBadRequest, errors.New("name is too long"))
			return
		}
		if _, err := database.NormalizePhone(input.Phone); err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		if len(input.Password) < 8 || len(input.Password) > 72 {
			writeError(w, http.StatusBadRequest, errors.New("password must be between 8 and 72 bytes"))
			return
		}

		user, band, teamCode, err := db.RegisterLeader(r.Context(), input.Name, input.BandName, input.Phone, input.Password)
		if errors.Is(err, database.ErrAlreadyExists) {
			writeError(w, http.StatusConflict, err)
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		writeAuthSession(w, r, db, user, band, teamCode, http.StatusCreated)
	}
}

func leaderLoginHandler(db *database.MongoDB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var input struct {
			Phone    string `json:"phone"`
			Password string `json:"password"`
		}
		if err := decodeJSON(r, &input); err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		if strings.TrimSpace(input.Phone) == "" || input.Password == "" {
			writeError(w, http.StatusBadRequest, errors.New("phone number and password are required"))
			return
		}
		user, err := db.AuthenticateLeader(r.Context(), input.Phone, input.Password)
		if errors.Is(err, database.ErrInvalidCredentials) {
			user, err = db.AuthenticateBandAdmin(r.Context(), input.Phone, input.Password)
		}
		if errors.Is(err, database.ErrInvalidCredentials) {
			writeError(w, http.StatusUnauthorized, err)
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		band, err := db.GetBand(r.Context(), user.BandID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		writeAuthSession(w, r, db, user, band, "", http.StatusOK)
	}
}

func joinBandHandler(db *database.MongoDB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var input struct {
			Name     string `json:"name"`
			Phone    string `json:"phone"`
			TeamCode string `json:"teamCode"`
		}
		if err := decodeJSON(r, &input); err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		input.Name = strings.TrimSpace(input.Name)
		if input.Name == "" || len(input.Name) > 80 {
			writeError(w, http.StatusBadRequest, errors.New("name is required and must be at most 80 characters"))
			return
		}
		if _, err := database.NormalizePhone(input.Phone); err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		if strings.TrimSpace(input.TeamCode) == "" {
			writeError(w, http.StatusBadRequest, errors.New("team code is required"))
			return
		}

		user, band, err := db.JoinBand(r.Context(), input.Name, input.Phone, input.TeamCode)
		if errors.Is(err, database.ErrInvalidTeamCode) {
			writeError(w, http.StatusUnauthorized, err)
			return
		}
		if errors.Is(err, database.ErrAlreadyExists) {
			writeError(w, http.StatusConflict, err)
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		writeAuthSession(w, r, db, user, band, "", http.StatusOK)
	}
}

func writeAuthSession(w http.ResponseWriter, r *http.Request, db *database.MongoDB, user models.User, band models.Band, teamCode string, status int) {
	token, expiresAt, err := db.CreateSession(r.Context(), user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	response := map[string]interface{}{
		"token":     token,
		"expiresAt": expiresAt,
		"user":      user,
		"band":      band,
	}
	if teamCode != "" {
		response["teamCode"] = teamCode
	}
	writeJSON(w, status, response)
}

func logoutHandler(db *database.MongoDB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		token, ok := sessionTokenFromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, errors.New("authentication required"))
			return
		}
		if err := db.DeleteSession(r.Context(), token); err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

func bandGigPackHandler(db *database.MongoDB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user, ok := userFromContext(r.Context())
		if !ok || user.BandID == "" {
			writeError(w, http.StatusUnauthorized, errors.New("band membership is required"))
			return
		}

		var setlist models.Setlist
		filter := bson.M{"bandId": user.BandID, "isActive": true}
		err := db.Database.Collection("setlists").FindOne(r.Context(), filter,
			options.FindOne().SetSort(bson.D{{Key: "updatedAt", Value: -1}})).Decode(&setlist)
		if errors.Is(err, mongo.ErrNoDocuments) {
			err = db.Database.Collection("setlists").FindOne(r.Context(), bson.M{"bandId": user.BandID},
				options.FindOne().SetSort(bson.D{{Key: "updatedAt", Value: -1}})).Decode(&setlist)
		}
		if errors.Is(err, mongo.ErrNoDocuments) {
			writeError(w, http.StatusNotFound, errors.New("this band has no setlists yet"))
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}

		songIDs := make([]primitive.ObjectID, 0)
		seen := make(map[primitive.ObjectID]struct{})
		for _, category := range setlist.Categories {
			for _, songID := range category.SongIDs {
				if _, exists := seen[songID]; exists {
					continue
				}
				seen[songID] = struct{}{}
				songIDs = append(songIDs, songID)
			}
		}

		songsByID := make(map[primitive.ObjectID]models.Song, len(songIDs))
		if len(songIDs) > 0 {
			cursor, err := db.Database.Collection("songs").Find(r.Context(), bson.M{
				"bandId": user.BandID,
				"_id":    bson.M{"$in": songIDs},
			})
			if err != nil {
				writeError(w, http.StatusInternalServerError, err)
				return
			}
			var songs []models.Song
			if err := cursor.All(r.Context(), &songs); err != nil {
				_ = cursor.Close(r.Context())
				writeError(w, http.StatusInternalServerError, err)
				return
			}
			_ = cursor.Close(r.Context())
			for _, song := range songs {
				songsByID[song.ID] = song
			}
		}
		songs := make([]models.Song, 0, len(songIDs))
		for _, songID := range songIDs {
			song, exists := songsByID[songID]
			if !exists {
				writeError(w, http.StatusConflict, errors.New("setlist references a song outside this band's library"))
				return
			}
			songs = append(songs, song)
		}

		writeJSON(w, http.StatusOK, map[string]interface{}{
			"version": 1,
			"setlist": setlist,
			"songs":   songs,
		})
	}
}
