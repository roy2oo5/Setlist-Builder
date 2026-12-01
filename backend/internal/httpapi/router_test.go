package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCorsAllowsLocalFrontendOnSameLanHost(t *testing.T) {
	handler := corsMiddleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	request := httptest.NewRequest(http.MethodOptions, "http://192.168.1.114:8080/api/admin/songs", nil)
	request.Host = "192.168.1.114:8080"
	request.Header.Set("Origin", "http://192.168.1.114:5173")

	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)

	if got := response.Header().Get("Access-Control-Allow-Origin"); got != "http://192.168.1.114:5173" {
		t.Fatalf("Access-Control-Allow-Origin = %q, want LAN frontend origin", got)
	}
}

func TestCorsRejectsDifferentHost(t *testing.T) {
	handler := corsMiddleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	request := httptest.NewRequest(http.MethodOptions, "http://192.168.1.114:8080/api/admin/songs", nil)
	request.Host = "192.168.1.114:8080"
	request.Header.Set("Origin", "http://192.168.1.115:5173")

	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)

	if got := response.Header().Get("Access-Control-Allow-Origin"); got != "" {
		t.Fatalf("Access-Control-Allow-Origin = %q, want no CORS permission", got)
	}
}

func TestIsAllowedOriginSchemes(t *testing.T) {
	tests := []struct {
		origin string
		host   string
		want   bool
	}{
		{origin: "https://setlists.example.com", host: "setlists.example.com", want: true},
		{origin: "https://localhost:5173", host: "localhost:8080", want: true},
		{origin: "ftp://setlists.example.com", host: "setlists.example.com", want: false},
		{origin: "https://evil.example", host: "setlists.example.com", want: false},
	}
	for _, test := range tests {
		if got := isAllowedOrigin(test.origin, test.host); got != test.want {
			t.Errorf("isAllowedOrigin(%q, %q) = %v, want %v", test.origin, test.host, got, test.want)
		}
	}
}

func TestCorsKeepsLocalhostDevelopmentOrigins(t *testing.T) {
	for _, origin := range []string{"http://localhost:5173", "http://127.0.0.1:5173"} {
		if !isAllowedOrigin(origin, "localhost:8080") {
			t.Errorf("isAllowedOrigin(%q) = false, want true", origin)
		}
	}
}
