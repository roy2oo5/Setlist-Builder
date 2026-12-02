package httpx

import (
	"encoding/json"
	"math"
	"net"
	"net/http"
	"strconv"
	"sync"
	"time"

	"golang.org/x/time/rate"
)

// IPRateLimiter hands out one token bucket per client IP. Idle buckets are
// evicted so the map cannot grow without bound; when it is full, unknown
// clients share a single overflow bucket.
type IPRateLimiter struct {
	mu         sync.Mutex
	visitors   map[string]*visitor
	overflow   *rate.Limiter
	limit      rate.Limit
	burst      int
	idleAfter  time.Duration
	maxClients int
	lastSweep  time.Time
	now        func() time.Time
	clientIP   func(*http.Request) string
}

// LimiterOption adjusts a new IPRateLimiter.
type LimiterOption func(*IPRateLimiter)

// WithClientIP sets how the middleware finds a request's client address. The
// default is ClientIP, the TCP peer; behind a proxy pass ProxyTrust.ClientIP.
func WithClientIP(clientIP func(*http.Request) string) LimiterOption {
	return func(l *IPRateLimiter) { l.clientIP = clientIP }
}

type visitor struct {
	limiter  *rate.Limiter
	lastSeen time.Time
}

// NewIPRateLimiter allows burst requests at once, refilling one token every
// interval for each client IP.
func NewIPRateLimiter(interval time.Duration, burst int, options ...LimiterOption) *IPRateLimiter {
	limiter := &IPRateLimiter{
		visitors:   make(map[string]*visitor),
		overflow:   rate.NewLimiter(rate.Every(interval), burst),
		limit:      rate.Every(interval),
		burst:      burst,
		idleAfter:  10 * time.Minute,
		maxClients: maxTrackedClients,
		now:        time.Now,
		clientIP:   ClientIP,
	}
	for _, option := range options {
		option(limiter)
	}
	return limiter
}

// maxTrackedClients bounds memory if an attacker cycles through addresses.
const maxTrackedClients = 50_000

// Allow reports whether the client may proceed and, if not, how long to wait.
func (l *IPRateLimiter) Allow(clientIP string) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	l.sweepLocked(now, false)
	key := limiterKey(clientIP)
	entry, ok := l.visitors[key]
	if !ok {
		if len(l.visitors) >= l.maxClients {
			l.sweepLocked(now, true)
		}
		if len(l.visitors) >= l.maxClients && !l.evictUnthrottledLocked(now) {
			// Every tracked client is mid-throttle, which takes thousands of
			// attacking addresses. Keep their limits (nobody can reset their
			// own throttle) and let new clients share one strict bucket;
			// an attack this size needs network-level protection.
			return reserve(l.overflow, now)
		}
		entry = &visitor{limiter: rate.NewLimiter(l.limit, l.burst)}
		l.visitors[key] = entry
	}
	entry.lastSeen = now
	return reserve(entry.limiter, now)
}

// evictUnthrottledLocked frees one slot by forgetting a client whose bucket
// is full. That loses nothing (a new bucket starts full too), so eviction can
// never hand a throttled client a fresh allowance.
func (l *IPRateLimiter) evictUnthrottledLocked(now time.Time) bool {
	for key, entry := range l.visitors {
		if entry.limiter.TokensAt(now) >= float64(l.burst) {
			delete(l.visitors, key)
			return true
		}
	}
	return false
}

func reserve(limiter *rate.Limiter, now time.Time) (bool, time.Duration) {
	reservation := limiter.ReserveN(now, 1)
	if delay := reservation.DelayFrom(now); delay > 0 {
		reservation.CancelAt(now)
		return false, delay
	}
	return true, 0
}

func (l *IPRateLimiter) sweepLocked(now time.Time, force bool) {
	if !force && now.Sub(l.lastSweep) < time.Minute {
		return
	}
	l.lastSweep = now
	for ip, entry := range l.visitors {
		if now.Sub(entry.lastSeen) > l.idleAfter {
			delete(l.visitors, ip)
		}
	}
}

// Middleware rejects over-limit requests with 429 and a Retry-After header.
func (l *IPRateLimiter) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		allowed, wait := l.Allow(l.clientIP(r))
		if !allowed {
			seconds := int(math.Ceil(wait.Seconds()))
			w.Header().Set("Retry-After", strconv.Itoa(seconds))
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusTooManyRequests)
			_ = json.NewEncoder(w).Encode(map[string]string{
				"error": "too many attempts, try again in " + strconv.Itoa(seconds) + " seconds",
			})
			return
		}
		next.ServeHTTP(w, r)
	})
}

// limiterKey groups IPv6 clients by their /64 network: one household or one
// attacker usually controls a whole /64 and could otherwise rotate addresses
// to dodge the limit.
func limiterKey(clientIP string) string {
	ip := net.ParseIP(clientIP)
	if ip == nil || ip.To4() != nil {
		return clientIP
	}
	return ip.Mask(net.CIDRMask(64, 128)).String() + "/64"
}

// ClientIP returns the TCP peer address. Forwarded headers are deliberately
// ignored because clients can forge them. Behind a reverse proxy every user
// would share the proxy's address, so use ProxyTrust.ClientIP there, which
// believes only the proxies it is told about (clientip.go).
func ClientIP(r *http.Request) string {
	return ProxyTrust{}.ClientIP(r)
}
