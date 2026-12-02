package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
)

// maxRequestBodyBytes bounds every API request body. The largest legitimate
// payload is one song (see maxSongContentBytes) or a setlist of IDs.
const maxRequestBodyBytes = 1 << 20

var errBodyTooLarge = errors.New("request body is too large")

// limitRequestBody stops oversized bodies while they are read, so an
// unauthenticated client cannot make the server buffer gigabytes.
func limitRequestBody(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Body != nil {
			r.Body = http.MaxBytesReader(w, r.Body, maxRequestBodyBytes)
		}
		next.ServeHTTP(w, r)
	})
}

func decodeJSON(r *http.Request, target any) error {
	if r.Body == nil {
		return errors.New("request body is required")
	}
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(target); err != nil {
		return normalizeDecodeError(err)
	}
	var extra any
	if err := decoder.Decode(&extra); err == nil {
		return errors.New("request body must contain one JSON value")
	} else if !errors.Is(err, io.EOF) {
		return normalizeDecodeError(err)
	}
	return nil
}

func normalizeDecodeError(err error) error {
	var maxBytesErr *http.MaxBytesError
	if errors.As(err, &maxBytesErr) {
		return errBodyTooLarge
	}
	return err
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		log.Printf("encode JSON response: %v", err)
	}
}

// writeError sends a JSON error. Server-side failures are logged with full
// detail and replaced by a generic message so database internals never reach
// the browser.
func writeError(w http.ResponseWriter, status int, err error) {
	if errors.Is(err, errBodyTooLarge) {
		status = http.StatusRequestEntityTooLarge
	}
	message := err.Error()
	if status >= http.StatusInternalServerError {
		log.Printf("internal error (HTTP %d): %v", status, err)
		message = "something went wrong on the server, please try again"
	}
	writeJSON(w, status, map[string]string{"error": message})
}

// errorCodePasswordSignIn tells the login screen that Join band was refused
// because the number signs in with a password (a Leader or an Admin).
const errorCodePasswordSignIn = "password_sign_in"

// writeErrorWithCode sends a client error with a stable code beside the
// message, so the app can react to one failure without matching its wording.
// Only for 4xx errors, whose messages are safe to show.
func writeErrorWithCode(w http.ResponseWriter, status int, code string, err error) {
	writeJSON(w, status, map[string]string{"error": err.Error(), "code": code})
}
