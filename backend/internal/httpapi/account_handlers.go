package httpapi

import (
	"context"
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
		if _, err := db.NormalizePhone(input.Phone); err != nil {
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
		if _, err := db.NormalizePhone(input.Phone); err != nil {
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
		if errors.Is(err, database.ErrPasswordSignInRequired) {
			writeErrorWithCode(w, http.StatusConflict, errorCodePasswordSignIn, err)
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

// findGigSetlist returns the band's setlist with the given id or, for a zero
// id, the most recently saved active setlist (then any setlist). It returns
// mongo.ErrNoDocuments when there is none.
func findGigSetlist(ctx context.Context, db *database.MongoDB, bandID string, id primitive.ObjectID) (models.Setlist, error) {
	var setlist models.Setlist
	setlists := db.Database.Collection("setlists")
	if !id.IsZero() {
		err := setlists.FindOne(ctx, bson.M{"_id": id, "bandId": bandID}).Decode(&setlist)
		return setlist, err
	}
	newest := options.FindOne().SetSort(bson.D{{Key: "updatedAt", Value: -1}})
	err := setlists.FindOne(ctx, bson.M{"bandId": bandID, "isActive": true}, newest).Decode(&setlist)
	if errors.Is(err, mongo.ErrNoDocuments) {
		err = setlists.FindOne(ctx, bson.M{"bandId": bandID}, newest).Decode(&setlist)
	}
	return setlist, err
}

func bandGigPackHandler(db *database.MongoDB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user, ok := userFromContext(r.Context())
		if !ok || user.BandID == "" {
			writeError(w, http.StatusUnauthorized, errors.New("band membership is required"))
			return
		}

		// setlistId names the gig the band's leader is on; without it the
		// newest setlist opens.
		var requestedID primitive.ObjectID
		if requested := strings.TrimSpace(r.URL.Query().Get("setlistId")); requested != "" {
			id, err := primitive.ObjectIDFromHex(requested)
			if err != nil {
				writeError(w, http.StatusBadRequest, errors.New("setlistId is not a valid setlist id"))
				return
			}
			requestedID = id
		}
		setlist, err := findGigSetlist(r.Context(), db, user.BandID, requestedID)
		if errors.Is(err, mongo.ErrNoDocuments) {
			message := "this band has no setlists yet"
			if !requestedID.IsZero() {
				message = "that setlist no longer exists"
			}
			writeError(w, http.StatusNotFound, errors.New(message))
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}

		referencedIDs := make([]primitive.ObjectID, 0)
		for _, category := range setlist.Categories {
			referencedIDs = append(referencedIDs, category.SongIDs...)
		}
		bandSongs := make([]models.Song, 0)
		if len(referencedIDs) > 0 {
			cursor, err := db.Database.Collection("songs").Find(r.Context(), bson.M{
				"bandId": user.BandID,
				"_id":    bson.M{"$in": referencedIDs},
			})
			if err != nil {
				writeError(w, http.StatusInternalServerError, err)
				return
			}
			if err := cursor.All(r.Context(), &bandSongs); err != nil {
				writeError(w, http.StatusInternalServerError, err)
				return
			}
		}
		packSetlist, songs := assembleGigPack(setlist, bandSongs)

		writeJSON(w, http.StatusOK, map[string]any{
			"version": 1,
			"setlist": packSetlist,
			"songs":   songs,
		})
	}
}
