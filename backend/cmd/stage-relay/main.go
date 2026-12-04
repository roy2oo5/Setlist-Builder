package main

import (
	"bytes"
	"context"
	"embed"
	"encoding/json"
	"errors"
	"io/fs"
	"log"
	"mime"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"path"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"syscall"
	"time"

	"setlist-builder/backend/internal/httpx"
	stagews "setlist-builder/backend/ws"
)

//go:embed web/dist
var embeddedFrontend embed.FS

const (
	maxGigPackBytes   = 32 << 20
	defaultListenAddr = "0.0.0.0:8080"
)

func main() {
	gigPackPath := os.Getenv("STAGE_GIG_PACK_PATH")
	if gigPackPath == "" {
		gigPackDirectory := ""
		if runtime.GOOS == "android" {
			workingDirectory, err := os.Getwd()
			if err != nil {
				log.Fatalf("locate current directory for gig pack: %v", err)
			}
			gigPackDirectory = workingDirectory
		} else {
			executable, err := os.Executable()
			if err != nil {
				log.Fatalf("locate stage relay binary: %v", err)
			}
			gigPackDirectory = filepath.Dir(executable)
		}
		gigPackPath = filepath.Join(gigPackDirectory, "gig-pack.json")
	}
	packStore, err := newGigPackStore(gigPackPath)
	if err != nil {
		log.Fatalf("load local gig pack: %v", err)
	}
	hub := stagews.NewStageHub()
	if pack, ok := packStore.Get(); ok {
		hub.SetState(initialStageState(pack))
	}

	frontend, err := fs.Sub(embeddedFrontend, "web/dist")
	if err != nil {
		log.Fatalf("open embedded Stage View frontend: %v", err)
	}
	mux := relayRoutes(packStore, hub, frontend)

	listenAddr := os.Getenv("STAGE_RELAY_ADDR")
	if listenAddr == "" {
		listenAddr = defaultListenAddr
	}
	server := &http.Server{
		Addr:              listenAddr,
		Handler:           httpx.SecurityHeaders(httpx.Gzip(localCORS(mux))),
		ReadHeaderTimeout: 5 * time.Second,
		// Generous enough for a 32 MB gig pack over a weak hotspot. No
		// WriteTimeout: websocket connections stay open for the whole gig.
		ReadTimeout: 60 * time.Second,
		IdleTimeout: 120 * time.Second,
	}
	serverErrors := make(chan error, 1)
	go func() {
		log.Printf("Local Stage Relay listening on http://%s (gig pack: %s)", listenAddr, gigPackPath)
		serverErrors <- server.ListenAndServe()
	}()

	shutdown := make(chan os.Signal, 1)
	signal.Notify(shutdown, os.Interrupt, syscall.SIGTERM)
	select {
	case err := <-serverErrors:
		if !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("stage relay HTTP server: %v", err)
		}
	case <-shutdown:
		ctxServer, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		if err := server.Shutdown(ctxServer); err != nil {
			log.Printf("shut down stage relay: %v", err)
		}
		cancel()
	}
}

func relayRoutes(packStore *gigPackStore, hub *stagews.StageHub, frontend fs.FS) *http.ServeMux {
	mux := http.NewServeMux()
	// /api/stage/live is the path the app uses, here and on the hosted API;
	// /ws stays for pages built before it.
	mux.Handle("/api/stage/live", hub)
	mux.Handle("/ws", hub)
	mux.HandleFunc("/api/stage/gig-pack", gigPackHandler(packStore, hub))
	mux.Handle("/", staticHandler(frontend))
	return mux
}

func gigPackHandler(store *gigPackStore, hub *stagews.StageHub) http.HandlerFunc {
	// publishMu keeps disk, memory and the live hub state in the same order
	// when two devices upload a gig pack at the same moment.
	var publishMu sync.Mutex
	return func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			w.Header().Set("Cache-Control", "no-store")
			pack, ok := store.Get()
			if !ok {
				writeJSON(w, http.StatusNotFound, map[string]string{"error": "no gig pack has been installed"})
				return
			}
			writeJSON(w, http.StatusOK, pack)
		case http.MethodPost:
			// Requiring JSON forces a CORS preflight, so a web page opened on
			// a bandmate's phone cannot silently overwrite the gig pack.
			if mediaType, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); mediaType != "application/json" {
				writeJSON(w, http.StatusUnsupportedMediaType, map[string]string{"error": "send the gig pack as application/json"})
				return
			}
			r.Body = http.MaxBytesReader(w, r.Body, maxGigPackBytes)
			var pack GigPack
			if err := json.NewDecoder(r.Body).Decode(&pack); err != nil {
				var maxBytesErr *http.MaxBytesError
				if errors.As(err, &maxBytesErr) {
					writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "gig pack is larger than 32 MB"})
					return
				}
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid gig pack JSON"})
				return
			}
			publishMu.Lock()
			saved, err := store.Save(pack)
			if err == nil {
				hub.SetState(initialStageState(saved))
			}
			publishMu.Unlock()
			if errors.Is(err, errInvalidGigPack) {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
				return
			}
			if err != nil {
				log.Printf("save gig pack: %v", err)
				writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "the relay could not save the gig pack"})
				return
			}
			writeJSON(w, http.StatusOK, saved)
		default:
			w.Header().Set("Allow", "GET, POST, OPTIONS")
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		}
	}
}

func initialStageState(pack GigPack) stagews.StageState {
	songID := ""
	categoryID := ""
	for _, category := range pack.Setlist.Categories {
		if len(category.SongIDs) > 0 {
			songID = category.SongIDs[0]
			categoryID = category.ID
			break
		}
	}
	if songID == "" && len(pack.Songs) > 0 {
		songID = pack.Songs[0].ID
	}
	return stagews.StageState{
		Type:        "STATE_UPDATE",
		SetlistID:   pack.Setlist.ID,
		SongID:      songID,
		CategoryID:  categoryID,
		Transpose:   0,
		ScrollSpeed: 1,
		UpdatedAt:   time.Now().Unix(),
	}
}

func staticHandler(frontend fs.FS) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.NotFound(w, r)
			return
		}
		name := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		if name == "." || name == "" {
			name = "index.html"
		}
		if strings.HasPrefix(name, "api/") || name == "ws" {
			http.NotFound(w, r)
			return
		}
		data, err := fs.ReadFile(frontend, name)
		if err != nil && strings.HasPrefix(name, "assets/") {
			// A missing build file must be a 404: answering with index.html
			// would get the page cached under a script's name by the
			// service worker and break Stage View, even offline.
			http.NotFound(w, r)
			return
		}
		if err != nil {
			data, err = fs.ReadFile(frontend, "index.html")
			if err != nil {
				http.Error(w, "embedded frontend is unavailable", http.StatusInternalServerError)
				return
			}
			name = "index.html"
		}
		contentType := mime.TypeByExtension(filepath.Ext(name))
		if contentType == "" {
			contentType = "application/octet-stream"
		}
		w.Header().Set("Content-Type", contentType)
		// Vite fingerprints everything under /assets, so those files never
		// change; the HTML must always be revalidated to pick up new builds.
		if strings.HasPrefix(name, "assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(data))
	})
}

func localCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if sameOriginHost(origin, r.Host) {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Add("Vary", "Origin")
		}
		w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func sameOriginHost(origin, requestHost string) bool {
	if origin == "" {
		return false
	}
	parsed, err := url.Parse(origin)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		return false
	}
	originHost := parsed.Hostname()
	requestHostname, _, err := net.SplitHostPort(requestHost)
	if err != nil {
		requestHostname = requestHost
	}
	return strings.EqualFold(originHost, requestHostname)
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		log.Printf("write JSON response: %v", err)
	}
}
