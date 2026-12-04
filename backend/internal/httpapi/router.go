package httpapi

import (
	"context"
	"encoding/json"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"

	"setlist-builder/backend/internal/database"
	"setlist-builder/backend/internal/httpx"
	stagews "setlist-builder/backend/ws"
)

const healthCheckTimeout = 2 * time.Second

// RouterOptions tunes the API. A zero value uses safe defaults.
type RouterOptions struct {
	// AuthAttemptBurst sign-in attempts are allowed per client IP at once,
	// then one more every AuthAttemptInterval.
	AuthAttemptBurst    int
	AuthAttemptInterval time.Duration
	// ProxyTrust names the proxies in front of the API that may say who the
	// client is. The zero value trusts none (the API is reached directly).
	ProxyTrust httpx.ProxyTrust
}

func NewRouter(db *database.MongoDB, options RouterOptions) http.Handler {
	if options.AuthAttemptBurst < 1 {
		options.AuthAttemptBurst = 10
	}
	if options.AuthAttemptInterval <= 0 {
		options.AuthAttemptInterval = 6 * time.Second
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", healthHandler(db))
	authLimiter := httpx.NewIPRateLimiter(options.AuthAttemptInterval, options.AuthAttemptBurst,
		httpx.WithClientIP(options.ProxyTrust.ClientIP))
	api := NewAPIHandler(db, authLimiter)
	mux.Handle("/api/", authenticationMiddleware(db, api))
	// Live sync checks the sign-in itself (a WebSocket cannot carry the
	// Authorization header), so it sits outside authenticationMiddleware.
	// Attempts are limited per client IP, so one visitor cannot hold the
	// sign-in slots everyone shares. A venue's phones often share one IP, and
	// they reconnect together after a Wi-Fi drop: the burst allows for that.
	stageHubs := stagews.NewBandHubs()
	liveLimiter := httpx.NewIPRateLimiter(stageLiveAttemptInterval, stageLiveAttemptBurst,
		httpx.WithClientIP(options.ProxyTrust.ClientIP))
	mux.Handle("GET /api/stage/live", liveLimiter.Middleware(stageLiveHandler(db.GetSessionUser, stageHubs)))
	adminMux := http.NewServeMux()
	registerAdminRoutes(adminMux, db)
	mux.Handle("/api/admin/", authenticationMiddleware(db, requireAdmin(notifyStageOnContentChange(stageHubs, adminMux))))
	return httpx.SecurityHeaders(httpx.Gzip(corsMiddleware(noStoreAPI(limitRequestBody(mux)))))
}

// noStoreAPI keeps band data out of shared browser and proxy caches.
func noStoreAPI(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			w.Header().Set("Cache-Control", "no-store")
		}
		next.ServeHTTP(w, r)
	})
}

func corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if isAllowedOrigin(origin, r.Host) {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Add("Vary", "Origin")
		}
		w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func isAllowedOrigin(origin, requestHost string) bool {
	if origin == "" {
		return false
	}

	parsedOrigin, err := url.Parse(origin)
	if err != nil || (parsedOrigin.Scheme != "http" && parsedOrigin.Scheme != "https") || parsedOrigin.Hostname() == "" ||
		parsedOrigin.User != nil || parsedOrigin.Path != "" || parsedOrigin.RawQuery != "" ||
		parsedOrigin.Fragment != "" {
		return false
	}

	requestHostname, _, err := net.SplitHostPort(requestHost)
	if err != nil {
		requestHostname = strings.Trim(requestHost, "[]")
	}

	originHostname := parsedOrigin.Hostname()
	if originHostname == "localhost" || originHostname == "127.0.0.1" {
		return parsedOrigin.Port() == "5173"
	}
	return strings.EqualFold(originHostname, requestHostname)
}

func healthHandler(db *database.MongoDB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), healthCheckTimeout)
		defer cancel()
		err := db.Client.Ping(ctx, nil)
		status := http.StatusOK
		response := map[string]string{"status": "ok", "database": "connected"}
		if err != nil {
			status = http.StatusServiceUnavailable
			response = map[string]string{"status": "error", "database": "unavailable"}
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		if encodeErr := json.NewEncoder(w).Encode(response); encodeErr != nil {
			http.Error(w, "encode health response", http.StatusInternalServerError)
		}
	}
}
