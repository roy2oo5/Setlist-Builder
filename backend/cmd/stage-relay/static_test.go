package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

func TestStaticHandlerServesAppRoutesAndRejectsMissingAssets(t *testing.T) {
	frontend := fstest.MapFS{
		"index.html":        {Data: []byte("<!doctype html><title>app</title>")},
		"assets/app-abc.js": {Data: []byte("console.log('app')")},
		"service-worker.js": {Data: []byte("self.addEventListener('fetch', () => {})")},
	}
	handler := staticHandler(frontend)

	tests := []struct {
		name        string
		path        string
		status      int
		contentType string
		cache       string
		bodyHas     string
	}{
		{"existing asset", "/assets/app-abc.js", http.StatusOK, "javascript", "immutable", "console.log"},
		// A missing build file must not come back as the HTML page: the
		// service worker would cache it under the script's name.
		{"missing asset", "/assets/gone-123.js", http.StatusNotFound, "", "", ""},
		{"missing stylesheet", "/assets/gone-123.css", http.StatusNotFound, "", "", ""},
		{"app route falls back to the page", "/stage", http.StatusOK, "text/html", "no-cache", "<title>app</title>"},
		{"root", "/", http.StatusOK, "text/html", "no-cache", "<title>app</title>"},
		{"api is never the page", "/api/unknown", http.StatusNotFound, "", "", ""},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			recorder := httptest.NewRecorder()
			handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, tc.path, nil))
			if recorder.Code != tc.status {
				t.Fatalf("status = %d, want %d", recorder.Code, tc.status)
			}
			if tc.contentType != "" && !strings.Contains(recorder.Header().Get("Content-Type"), tc.contentType) {
				t.Errorf("content type = %q, want it to contain %q", recorder.Header().Get("Content-Type"), tc.contentType)
			}
			if tc.cache != "" && !strings.Contains(recorder.Header().Get("Cache-Control"), tc.cache) {
				t.Errorf("cache control = %q, want it to contain %q", recorder.Header().Get("Cache-Control"), tc.cache)
			}
			if tc.bodyHas != "" && !strings.Contains(recorder.Body.String(), tc.bodyHas) {
				t.Errorf("body = %q, want it to contain %q", recorder.Body.String(), tc.bodyHas)
			}
		})
	}
}
