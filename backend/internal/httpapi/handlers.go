package httpapi

import (
	"errors"
	"net/http"

	"setlist-builder/backend/internal/database"
	"setlist-builder/backend/internal/httpx"
)

// NewAPIHandler serves the account and Stage View routes. The sign-in routes
// are rate limited per client IP to slow password and team-code guessing.
func NewAPIHandler(db *database.MongoDB, authLimiter *httpx.IPRateLimiter) http.Handler {
	mux := http.NewServeMux()
	mux.Handle("POST /api/auth/register", authLimiter.Middleware(registerLeaderHandler(db)))
	mux.Handle("POST /api/auth/login", authLimiter.Middleware(leaderLoginHandler(db)))
	mux.Handle("POST /api/auth/join", authLimiter.Middleware(joinBandHandler(db)))
	mux.HandleFunc("GET /api/auth/me", currentUserHandler(db))
	mux.HandleFunc("POST /api/auth/logout", logoutHandler(db))
	mux.HandleFunc("GET /api/stage/gig-pack", bandGigPackHandler(db))
	return mux
}

func currentUserHandler(db *database.MongoDB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user, ok := userFromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, errors.New("authentication required"))
			return
		}
		band, err := db.GetBand(r.Context(), user.BandID)
		if errors.Is(err, database.ErrNotFound) {
			writeError(w, http.StatusUnauthorized, errors.New("this account's band no longer exists"))
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"user": user, "band": band})
	}
}
