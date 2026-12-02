package httpx

import (
	"crypto/subtle"
	"net"
	"net/http"
	"strings"
)

// Headers the Cloudflare Worker in front of the hosted API adds to every
// request it passes on (cloudflare/worker.js in the repository root).
const (
	ProxySecretHeader   = "X-Bandbook-Proxy-Secret"
	ProxyClientIPHeader = "X-Bandbook-Client-IP"
	// flyClientIPHeader is set by Fly.io's edge proxy on every request it
	// forwards, replacing any value the client sent.
	flyClientIPHeader = "Fly-Client-IP"
)

// ProxyTrust says which proxies in front of the API may name the visitor's
// address. Behind a proxy every request arrives from the proxy, so without
// this the rate limiter would count all visitors as one. The zero value
// trusts nobody: the TCP peer is the visitor, which is right when the API is
// reached directly.
type ProxyTrust struct {
	// Secret is shared with the Cloudflare Worker. Only a request carrying it
	// in ProxySecretHeader is believed about ProxyClientIPHeader; anyone else
	// could set that header to dodge the limit.
	Secret string
	// Fly trusts Fly-Client-IP. Set it only when the API runs on Fly.io,
	// where Fly's proxy is the only way in.
	Fly bool
}

// ClientIP returns the address to rate-limit: the one the Cloudflare Worker
// names, else the one Fly's proxy names, else the TCP peer.
func (t ProxyTrust) ClientIP(r *http.Request) string {
	if t.Secret != "" && subtle.ConstantTimeCompare([]byte(r.Header.Get(ProxySecretHeader)), []byte(t.Secret)) == 1 {
		if ip := parseIP(r.Header.Get(ProxyClientIPHeader)); ip != "" {
			return ip
		}
	}
	if t.Fly {
		if ip := parseIP(r.Header.Get(flyClientIPHeader)); ip != "" {
			return ip
		}
	}
	return peerIP(r)
}

// parseIP returns a single address in canonical form, or "" if the value is
// anything else (empty, a list, a host name).
func parseIP(value string) string {
	ip := net.ParseIP(strings.TrimSpace(value))
	if ip == nil {
		return ""
	}
	return ip.String()
}

func peerIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}
