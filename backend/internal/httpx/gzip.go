// Package httpx holds HTTP middleware shared by the API server and the Stage Relay.
package httpx

import (
	"compress/gzip"
	"net/http"
	"strconv"
	"strings"
	"sync"
)

// gzipMinBytes is the smallest body worth compressing. Tiny JSON replies
// (session checks, errors) cost more CPU to compress than they save.
const gzipMinBytes = 1024

var gzipWriters = sync.Pool{
	New: func() any {
		writer, _ := gzip.NewWriterLevel(nil, gzip.BestSpeed)
		return writer
	},
}

// Gzip compresses response bodies of at least gzipMinBytes for clients that
// accept gzip. Gig packs and song lists are large, repetitive JSON, so this
// cuts transfer size several times over on a phone hotspot at a venue.
func Gzip(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Add("Vary", "Accept-Encoding")
		// Range responses must be byte ranges of the original file, so they
		// are never compressed.
		if !acceptsGzip(r) || isWebSocketUpgrade(r) || r.Header.Get("Range") != "" {
			next.ServeHTTP(w, r)
			return
		}
		writer := &gzipResponseWriter{ResponseWriter: w, status: http.StatusOK}
		defer writer.finish()
		next.ServeHTTP(writer, r)
	})
}

func acceptsGzip(r *http.Request) bool {
	for _, part := range strings.Split(r.Header.Get("Accept-Encoding"), ",") {
		coding, params, _ := strings.Cut(part, ";")
		if !strings.EqualFold(strings.TrimSpace(coding), "gzip") {
			continue
		}
		return gzipQualityAllowed(params)
	}
	return false
}

// gzipQualityAllowed reads the q-value of an Accept-Encoding entry;
// "gzip;q=0" means the client refuses gzip.
func gzipQualityAllowed(params string) bool {
	for _, param := range strings.Split(params, ";") {
		name, value, found := strings.Cut(strings.TrimSpace(param), "=")
		if found && strings.EqualFold(strings.TrimSpace(name), "q") {
			quality, err := strconv.ParseFloat(strings.TrimSpace(value), 64)
			return err == nil && quality > 0
		}
	}
	return true
}

func isWebSocketUpgrade(r *http.Request) bool {
	return strings.EqualFold(r.Header.Get("Upgrade"), "websocket")
}

// gzipResponseWriter holds back the status line until it knows whether the
// body is large enough to compress, because Content-Encoding must be decided
// before headers are sent.
type gzipResponseWriter struct {
	http.ResponseWriter
	status        int
	headerPending bool
	decided       bool
	buffer        []byte
	compressor    *gzip.Writer
}

func (w *gzipResponseWriter) WriteHeader(status int) {
	if status >= 100 && status < 200 {
		// Informational responses (e.g. 103 Early Hints) precede the real one.
		w.ResponseWriter.WriteHeader(status)
		return
	}
	if w.decided || w.headerPending {
		return
	}
	w.status = status
	w.headerPending = true
	if !bodyAllowed(status) || w.Header().Get("Content-Encoding") != "" {
		w.sendHeaders(false)
	}
}

func (w *gzipResponseWriter) Write(data []byte) (int, error) {
	if !w.headerPending && !w.decided {
		w.WriteHeader(http.StatusOK)
	}
	if w.decided {
		if w.compressor != nil {
			return w.compressor.Write(data)
		}
		return w.ResponseWriter.Write(data)
	}
	w.buffer = append(w.buffer, data...)
	if len(w.buffer) < gzipMinBytes {
		return len(data), nil
	}
	w.sendHeaders(true)
	if err := w.flushBuffer(); err != nil {
		return 0, err
	}
	return len(data), nil
}

func (w *gzipResponseWriter) sendHeaders(compress bool) {
	w.decided = true
	if compress {
		w.Header().Del("Content-Length")
		w.Header().Set("Content-Encoding", "gzip")
		w.compressor = gzipWriters.Get().(*gzip.Writer)
		w.compressor.Reset(w.ResponseWriter)
	}
	w.ResponseWriter.WriteHeader(w.status)
}

func (w *gzipResponseWriter) flushBuffer() error {
	if len(w.buffer) == 0 {
		return nil
	}
	var err error
	if w.compressor != nil {
		_, err = w.compressor.Write(w.buffer)
	} else {
		_, err = w.ResponseWriter.Write(w.buffer)
	}
	w.buffer = nil
	return err
}

func (w *gzipResponseWriter) finish() {
	if !w.decided {
		if !w.headerPending {
			return
		}
		w.sendHeaders(false)
		_ = w.flushBuffer()
	}
	if w.compressor == nil {
		return
	}
	_ = w.compressor.Close()
	gzipWriters.Put(w.compressor)
	w.compressor = nil
}

func bodyAllowed(status int) bool {
	return status >= http.StatusOK && status != http.StatusNoContent && status != http.StatusNotModified
}

// SecurityHeaders sets conservative defaults for every response.
func SecurityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := w.Header()
		header.Set("X-Content-Type-Options", "nosniff")
		header.Set("Referrer-Policy", "no-referrer")
		header.Set("X-Frame-Options", "DENY")
		next.ServeHTTP(w, r)
	})
}
