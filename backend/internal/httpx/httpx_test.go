package httpx

import (
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestGzipCompressesWhenAccepted(t *testing.T) {
	body := strings.Repeat(`{"title":"Amazing Grace","content":"[G]Amazing grace"}`, 200)
	handler := Gzip(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = io.WriteString(w, body)
	}))

	tests := []struct {
		name           string
		acceptEncoding string
		wantGzip       bool
	}{
		{name: "gzip accepted", acceptEncoding: "gzip, deflate, br", wantGzip: true},
		{name: "gzip with quality value", acceptEncoding: "br;q=1.0, gzip;q=0.8", wantGzip: true},
		{name: "gzip not accepted", acceptEncoding: "br", wantGzip: false},
		{name: "gzip explicitly refused", acceptEncoding: "gzip;q=0, br", wantGzip: false},
		{name: "gzip refused with decimals", acceptEncoding: "gzip; q=0.000", wantGzip: false},
		{name: "low but positive quality", acceptEncoding: "gzip;q=0.1", wantGzip: true},
		{name: "no header", acceptEncoding: "", wantGzip: false},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodGet, "/api/stage/gig-pack", nil)
			request.Header.Set("Accept-Encoding", test.acceptEncoding)
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)

			gotGzip := response.Header().Get("Content-Encoding") == "gzip"
			if gotGzip != test.wantGzip {
				t.Fatalf("Content-Encoding gzip = %v, want %v", gotGzip, test.wantGzip)
			}
			reader := io.Reader(response.Body)
			if gotGzip {
				if response.Body.Len() >= len(body)/2 {
					t.Fatalf("compressed size %d is not smaller than half of %d", response.Body.Len(), len(body))
				}
				gz, err := gzip.NewReader(response.Body)
				if err != nil {
					t.Fatalf("open gzip body: %v", err)
				}
				reader = gz
			}
			decoded, err := io.ReadAll(reader)
			if err != nil {
				t.Fatalf("read body: %v", err)
			}
			if string(decoded) != body {
				t.Fatal("decoded body does not match the original")
			}
		})
	}
}

func TestGzipSkipsSmallBodiesAndKeepsStatus(t *testing.T) {
	handler := Gzip(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusCreated)
		_, _ = io.WriteString(w, `{"id":"abc"}`)
	}))
	request := httptest.NewRequest(http.MethodPost, "/api/admin/songs", nil)
	request.Header.Set("Accept-Encoding", "gzip")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)

	if response.Code != http.StatusCreated {
		t.Fatalf("status = %d, want 201", response.Code)
	}
	if response.Header().Get("Content-Encoding") != "" || response.Body.String() != `{"id":"abc"}` {
		t.Fatalf("small body was altered: encoding %q body %q", response.Header().Get("Content-Encoding"), response.Body.String())
	}
}

func TestGzipCompressesBodyBuiltFromSmallWrites(t *testing.T) {
	handler := Gzip(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		for range 200 {
			_, _ = io.WriteString(w, "chunk-of-json,")
		}
	}))
	request := httptest.NewRequest(http.MethodGet, "/api/stage/gig-pack", nil)
	request.Header.Set("Accept-Encoding", "gzip")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)

	if response.Code != http.StatusOK || response.Header().Get("Content-Encoding") != "gzip" {
		t.Fatalf("status %d encoding %q, want 200 gzip", response.Code, response.Header().Get("Content-Encoding"))
	}
	gz, err := gzip.NewReader(response.Body)
	if err != nil {
		t.Fatalf("open gzip body: %v", err)
	}
	decoded, _ := io.ReadAll(gz)
	if string(decoded) != strings.Repeat("chunk-of-json,", 200) {
		t.Fatal("decoded body does not match what the handler wrote")
	}
}

func TestGzipSkipsRangeRequests(t *testing.T) {
	handler := Gzip(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusPartialContent)
		_, _ = io.WriteString(w, strings.Repeat("x", 4096))
	}))
	request := httptest.NewRequest(http.MethodGet, "/assets/app.js", nil)
	request.Header.Set("Accept-Encoding", "gzip")
	request.Header.Set("Range", "bytes=0-4095")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Header().Get("Content-Encoding") != "" {
		t.Fatal("a range response was gzip encoded")
	}
}

func TestGzipHandlerThatWritesNothing(t *testing.T) {
	handler := Gzip(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	request := httptest.NewRequest(http.MethodGet, "/", nil)
	request.Header.Set("Accept-Encoding", "gzip")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK || response.Body.Len() != 0 {
		t.Fatalf("status %d with %d bytes, want an empty 200", response.Code, response.Body.Len())
	}
}

func TestGzipLeavesEmptyResponsesAlone(t *testing.T) {
	handler := Gzip(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	request := httptest.NewRequest(http.MethodPost, "/api/auth/logout", nil)
	request.Header.Set("Accept-Encoding", "gzip")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)

	if response.Code != http.StatusNoContent {
		t.Fatalf("status = %d, want 204", response.Code)
	}
	if response.Header().Get("Content-Encoding") != "" || response.Body.Len() != 0 {
		t.Fatalf("204 response was encoded: header %q, %d body bytes",
			response.Header().Get("Content-Encoding"), response.Body.Len())
	}
}

func TestIPRateLimiterBlocksBurstThenRecovers(t *testing.T) {
	clock := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	limiter := NewIPRateLimiter(6*time.Second, 10)
	limiter.now = func() time.Time { return clock }

	for attempt := 1; attempt <= 10; attempt++ {
		if allowed, _ := limiter.Allow("10.0.0.1"); !allowed {
			t.Fatalf("attempt %d was blocked inside the burst", attempt)
		}
	}
	allowed, wait := limiter.Allow("10.0.0.1")
	if allowed || wait <= 0 {
		t.Fatalf("11th attempt allowed=%v wait=%v, want blocked with a wait", allowed, wait)
	}
	if allowed, _ := limiter.Allow("10.0.0.2"); !allowed {
		t.Fatal("a different IP was blocked by another client's usage")
	}

	clock = clock.Add(6 * time.Second)
	if allowed, _ := limiter.Allow("10.0.0.1"); !allowed {
		t.Fatal("client was still blocked after a token refilled")
	}
}

func TestIPRateLimiterGroupsIPv6ByNetwork(t *testing.T) {
	limiter := NewIPRateLimiter(time.Hour, 1)
	if allowed, _ := limiter.Allow("2001:db8:1:2::10"); !allowed {
		t.Fatal("first address in the /64 was blocked")
	}
	if allowed, _ := limiter.Allow("2001:db8:1:2:ffff::99"); allowed {
		t.Fatal("a second address in the same /64 dodged the limit")
	}
	if allowed, _ := limiter.Allow("2001:db8:1:3::10"); !allowed {
		t.Fatal("a different /64 was blocked")
	}
}

func TestIPRateLimiterFullTableEvictsOnlyUnthrottledClients(t *testing.T) {
	clock := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	limiter := NewIPRateLimiter(time.Hour, 2)
	limiter.now = func() time.Time { return clock }
	limiter.maxClients = 3
	limiter.idleAfter = 24 * time.Hour // keep the idle sweep out of this test
	for range 2 {
		limiter.Allow("10.0.0.1") // bucket drained to 0 tokens
		limiter.Allow("10.0.0.2") // bucket drained to 0 tokens
	}
	limiter.Allow("10.0.0.3") // 1 of 2 tokens left
	// One refill: 10.0.0.3 is back to a full bucket, the others are not.
	clock = clock.Add(time.Hour)

	if allowed, _ := limiter.Allow("10.0.0.4"); !allowed {
		t.Fatal("a new client was refused although an unthrottled entry could be freed")
	}
	if _, kept := limiter.visitors["10.0.0.3"]; kept {
		t.Fatal("the client with a full bucket should have been the one forgotten")
	}
	if len(limiter.visitors) != 3 {
		t.Fatalf("table holds %d clients, want it capped at 3", len(limiter.visitors))
	}
}

func TestIPRateLimiterThrottledClientsCannotFlushTheirLimit(t *testing.T) {
	clock := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	limiter := NewIPRateLimiter(time.Hour, 1)
	limiter.now = func() time.Time { return clock }
	limiter.maxClients = 3
	for _, ip := range []string{"10.0.0.1", "10.0.0.2", "10.0.0.3"} {
		limiter.Allow(ip) // every tracked client is now throttled
	}
	for _, ip := range []string{"10.0.0.4", "10.0.0.5", "10.0.0.6"} {
		limiter.Allow(ip) // flood of new addresses
	}
	if allowed, _ := limiter.Allow("10.0.0.1"); allowed {
		t.Fatal("a throttled client got a fresh bucket after a flood of new addresses")
	}
	if len(limiter.visitors) != 3 {
		t.Fatalf("table holds %d clients, want it capped at 3", len(limiter.visitors))
	}
}

func TestIPRateLimiterEvictsIdleClients(t *testing.T) {
	clock := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	limiter := NewIPRateLimiter(time.Second, 1)
	limiter.now = func() time.Time { return clock }
	limiter.Allow("10.0.0.1")

	clock = clock.Add(11 * time.Minute)
	limiter.Allow("10.0.0.2")

	if _, exists := limiter.visitors["10.0.0.1"]; exists {
		t.Fatal("idle client was not evicted")
	}
}

func TestRateLimitMiddlewareReturns429(t *testing.T) {
	limiter := NewIPRateLimiter(time.Minute, 1)
	handler := limiter.Middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	codes := make([]int, 0, 2)
	for range 2 {
		request := httptest.NewRequest(http.MethodPost, "/api/auth/login", nil)
		request.RemoteAddr = "192.168.1.20:51515"
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		codes = append(codes, response.Code)
		if response.Code == http.StatusTooManyRequests && response.Header().Get("Retry-After") == "" {
			t.Fatal("429 response is missing Retry-After")
		}
	}
	if codes[0] != http.StatusOK || codes[1] != http.StatusTooManyRequests {
		t.Fatalf("status codes = %v, want [200 429]", codes)
	}
}
