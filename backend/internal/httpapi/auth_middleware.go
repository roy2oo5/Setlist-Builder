package httpapi

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"setlist-builder/backend/internal/database"
	"setlist-builder/backend/internal/models"
)

type userContextKey struct{}
type sessionTokenContextKey struct{}

func authenticationMiddleware(db *database.MongoDB, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost && (r.URL.Path == "/api/auth/register" ||
			r.URL.Path == "/api/auth/login" || r.URL.Path == "/api/auth/join") {
			next.ServeHTTP(w, r)
			return
		}
		const prefix = "Bearer "
		header := r.Header.Get("Authorization")
		if !strings.HasPrefix(header, prefix) {
			writeError(w, http.StatusUnauthorized, errors.New("bearer token is required"))
			return
		}
		token := strings.TrimSpace(strings.TrimPrefix(header, prefix))
		if token == "" {
			writeError(w, http.StatusUnauthorized, errors.New("bearer token is required"))
			return
		}
		user, err := db.GetSessionUser(r.Context(), token)
		if errors.Is(err, database.ErrNotFound) {
			writeError(w, http.StatusUnauthorized, errors.New("invalid or expired session"))
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		ctx := context.WithValue(r.Context(), userContextKey{}, user)
		ctx = context.WithValue(ctx, sessionTokenContextKey{}, token)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func requireLeader(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, ok := userFromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, errors.New("authentication required"))
			return
		}
		if user.Role != "leader" {
			writeError(w, http.StatusForbidden, errors.New("leader access required"))
			return
		}
		next.ServeHTTP(w, r)
	})
}

func requireAdmin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, ok := userFromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, errors.New("authentication required"))
			return
		}
		if user.Role != "leader" && user.Role != "admin" {
			writeError(w, http.StatusForbidden, errors.New("Admin Console access required"))
			return
		}
		next.ServeHTTP(w, r)
	})
}

func userFromContext(ctx context.Context) (models.User, bool) {
	user, ok := ctx.Value(userContextKey{}).(models.User)
	return user, ok
}

func sessionTokenFromContext(ctx context.Context) (string, bool) {
	token, ok := ctx.Value(sessionTokenContextKey{}).(string)
	return token, ok
}
