package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	stagews "setlist-builder/backend/ws"
)

func newTestRelay(t *testing.T) (http.HandlerFunc, *gigPackStore, *stagews.StageHub, string) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "gig-pack.json")
	store, err := newGigPackStore(path)
	if err != nil {
		t.Fatalf("create store: %v", err)
	}
	hub := stagews.NewStageHub()
	return gigPackHandler(store, hub), store, hub, path
}

func packJSON(setlistID string) string {
	return fmt.Sprintf(`{"setlist":{"id":%q,"categories":[{"id":"c1","name":"Set","songIds":["s1"]}]},"songs":[{"id":"s1","title":"One"}]}`, setlistID)
}

func TestGigPackHandlerStatusCodes(t *testing.T) {
	tests := []struct {
		name        string
		contentType string
		body        string
		wantStatus  int
	}{
		{name: "valid pack", contentType: "application/json", body: packJSON("gig-1"), wantStatus: http.StatusOK},
		{name: "charset suffix is fine", contentType: "application/json; charset=utf-8", body: packJSON("gig-1"), wantStatus: http.StatusOK},
		{name: "text/plain is refused (cross-site form trick)", contentType: "text/plain", body: packJSON("gig-1"), wantStatus: http.StatusUnsupportedMediaType},
		{name: "broken JSON", contentType: "application/json", body: `{"setlist":`, wantStatus: http.StatusBadRequest},
		{name: "missing song reference", contentType: "application/json", body: `{"setlist":{"id":"g","categories":[{"songIds":["nope"]}]},"songs":[]}`, wantStatus: http.StatusBadRequest},
		{name: "oversized pack", contentType: "application/json", body: `{"setlist":{"id":"` + strings.Repeat("x", maxGigPackBytes) + `"}}`, wantStatus: http.StatusRequestEntityTooLarge},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			handler, _, _, _ := newTestRelay(t)
			request := httptest.NewRequest(http.MethodPost, "/api/stage/gig-pack", strings.NewReader(test.body))
			request.Header.Set("Content-Type", test.contentType)
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != test.wantStatus {
				t.Fatalf("status = %d, want %d (%s)", response.Code, test.wantStatus, response.Body.String())
			}
		})
	}
}

func TestConcurrentUploadsKeepDiskMemoryAndHubInAgreement(t *testing.T) {
	handler, store, hub, path := newTestRelay(t)
	var wg sync.WaitGroup
	for i := range 20 {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			request := httptest.NewRequest(http.MethodPost, "/api/stage/gig-pack", strings.NewReader(packJSON(fmt.Sprintf("gig-%d", i))))
			request.Header.Set("Content-Type", "application/json")
			handler.ServeHTTP(httptest.NewRecorder(), request)
		}(i)
	}
	wg.Wait()

	inMemory, ok := store.Get()
	if !ok {
		t.Fatal("no pack in memory")
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read pack from disk: %v", err)
	}
	var onDisk GigPack
	if err := json.Unmarshal(data, &onDisk); err != nil {
		t.Fatalf("decode pack from disk: %v", err)
	}
	if onDisk.Setlist.ID != inMemory.Setlist.ID || hub.Snapshot().SetlistID != inMemory.Setlist.ID {
		t.Fatalf("disk %q, memory %q and hub %q disagree", onDisk.Setlist.ID, inMemory.Setlist.ID, hub.Snapshot().SetlistID)
	}
}

func TestGigPackStoreLoadsFileWithByteOrderMark(t *testing.T) {
	path := filepath.Join(t.TempDir(), "gig-pack.json")
	if err := os.WriteFile(path, append([]byte{0xEF, 0xBB, 0xBF}, packJSON("gig-bom")...), 0o600); err != nil {
		t.Fatalf("write pack: %v", err)
	}
	store, err := newGigPackStore(path)
	if err != nil {
		t.Fatalf("relay refused a pack saved with a byte order mark: %v", err)
	}
	if pack, ok := store.Get(); !ok || pack.Setlist.ID != "gig-bom" {
		t.Fatalf("unexpected pack %+v", pack)
	}
}
