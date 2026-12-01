package httpapi

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"setlist-builder/backend/internal/models"
)

func TestRequireLeader(t *testing.T) {
	tests := []struct {
		name       string
		role       string
		wantStatus int
	}{
		{name: "leader is allowed", role: "leader", wantStatus: http.StatusNoContent},
		{name: "member is forbidden", role: "member", wantStatus: http.StatusForbidden},
		{name: "admin is forbidden from managing roles", role: "admin", wantStatus: http.StatusForbidden},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			next := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(http.StatusNoContent)
			})
			request := httptest.NewRequest(http.MethodGet, "/api/admin/songs", nil)
			ctx := context.WithValue(request.Context(), userContextKey{}, models.User{Role: test.role})
			response := httptest.NewRecorder()

			requireLeader(next).ServeHTTP(response, request.WithContext(ctx))

			if response.Code != test.wantStatus {
				t.Fatalf("status = %d, want %d", response.Code, test.wantStatus)
			}
		})
	}
}

func TestRequireAdmin(t *testing.T) {
	tests := []struct {
		name       string
		role       string
		wantStatus int
	}{
		{name: "leader is allowed", role: "leader", wantStatus: http.StatusNoContent},
		{name: "admin is allowed", role: "admin", wantStatus: http.StatusNoContent},
		{name: "member is forbidden", role: "member", wantStatus: http.StatusForbidden},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			next := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(http.StatusNoContent)
			})
			request := httptest.NewRequest(http.MethodGet, "/api/admin/songs", nil)
			ctx := context.WithValue(request.Context(), userContextKey{}, models.User{Role: test.role})
			response := httptest.NewRecorder()

			requireAdmin(next).ServeHTTP(response, request.WithContext(ctx))

			if response.Code != test.wantStatus {
				t.Fatalf("status = %d, want %d", response.Code, test.wantStatus)
			}
		})
	}
}
