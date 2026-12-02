package httpx

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

const testProxySecret = "0123456789abcdef0123456789abcdef"

func TestProxyTrustClientIP(t *testing.T) {
	tests := []struct {
		name    string
		trust   ProxyTrust
		headers map[string]string
		want    string
	}{
		{
			name:    "no trust uses the TCP peer even when headers name someone else",
			trust:   ProxyTrust{},
			headers: map[string]string{ProxyClientIPHeader: "203.0.113.9", flyClientIPHeader: "203.0.113.8"},
			want:    "192.0.2.1",
		},
		{
			name:    "the Worker's header is believed with the right secret",
			trust:   ProxyTrust{Secret: testProxySecret, Fly: true},
			headers: map[string]string{ProxySecretHeader: testProxySecret, ProxyClientIPHeader: "203.0.113.9", flyClientIPHeader: "198.51.100.7"},
			want:    "203.0.113.9",
		},
		{
			name:    "a wrong secret falls back to Fly's header",
			trust:   ProxyTrust{Secret: testProxySecret, Fly: true},
			headers: map[string]string{ProxySecretHeader: "guess", ProxyClientIPHeader: "203.0.113.9", flyClientIPHeader: "198.51.100.7"},
			want:    "198.51.100.7",
		},
		{
			name:    "a missing secret is not trusted",
			trust:   ProxyTrust{Secret: testProxySecret},
			headers: map[string]string{ProxyClientIPHeader: "203.0.113.9"},
			want:    "192.0.2.1",
		},
		{
			name:    "an unset secret never matches an empty header",
			trust:   ProxyTrust{},
			headers: map[string]string{ProxySecretHeader: "", ProxyClientIPHeader: "203.0.113.9"},
			want:    "192.0.2.1",
		},
		{
			name:    "a trusted header that is not an address falls back",
			trust:   ProxyTrust{Secret: testProxySecret},
			headers: map[string]string{ProxySecretHeader: testProxySecret, ProxyClientIPHeader: "203.0.113.9, 10.0.0.1"},
			want:    "192.0.2.1",
		},
		{
			name:    "on Fly, Fly-Client-IP names the visitor",
			trust:   ProxyTrust{Fly: true},
			headers: map[string]string{flyClientIPHeader: "198.51.100.7"},
			want:    "198.51.100.7",
		},
		{
			name:    "off Fly, Fly-Client-IP is ignored",
			trust:   ProxyTrust{},
			headers: map[string]string{flyClientIPHeader: "198.51.100.7"},
			want:    "192.0.2.1",
		},
		{
			name:    "IPv6 addresses are written in one canonical form",
			trust:   ProxyTrust{Fly: true},
			headers: map[string]string{flyClientIPHeader: " 2001:DB8:0:0::1 "},
			want:    "2001:db8::1",
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodPost, "/api/auth/login", nil)
			request.RemoteAddr = "192.0.2.1:41234"
			for name, value := range tc.headers {
				request.Header.Set(name, value)
			}
			if got := tc.trust.ClientIP(request); got != tc.want {
				t.Errorf("ClientIP() = %q, want %q", got, tc.want)
			}
		})
	}
}

// Behind a proxy every request arrives from the proxy's address. The limiter
// must count visitors by the address the trusted proxy names, or one person's
// failed sign-ins would lock everyone out.
func TestIPRateLimiterCountsVisitorsBehindTrustedProxy(t *testing.T) {
	trust := ProxyTrust{Secret: testProxySecret}
	limiter := NewIPRateLimiter(time.Hour, 1, WithClientIP(trust.ClientIP))
	handler := limiter.Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	attempt := func(visitor string) int {
		request := httptest.NewRequest(http.MethodPost, "/api/auth/login", nil)
		request.RemoteAddr = "198.51.100.200:443" // the proxy, for every visitor
		request.Header.Set(ProxySecretHeader, testProxySecret)
		request.Header.Set(ProxyClientIPHeader, visitor)
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, request)
		return recorder.Code
	}

	if code := attempt("203.0.113.1"); code != http.StatusNoContent {
		t.Fatalf("first visitor's first attempt = %d, want %d", code, http.StatusNoContent)
	}
	if code := attempt("203.0.113.1"); code != http.StatusTooManyRequests {
		t.Fatalf("first visitor's second attempt = %d, want %d", code, http.StatusTooManyRequests)
	}
	if code := attempt("203.0.113.2"); code != http.StatusNoContent {
		t.Fatalf("second visitor was throttled by the first one: got %d", code)
	}
}
