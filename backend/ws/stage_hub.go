package ws

import (
	"encoding/json"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

const (
	writeWait      = 5 * time.Second
	pongWait       = 45 * time.Second
	pingPeriod     = 15 * time.Second
	maxMessageSize = 4096
	// maxClients is far above any band's device count but stops a flood of
	// connections from exhausting the phone hosting the hotspot.
	maxClients     = 64
	maxTranspose   = 12
	minScrollSpeed = 0.5
	maxScrollSpeed = 3
)

type StageState struct {
	Type      string `json:"type"`
	SetlistID string `json:"setlistId"`
	SongID    string `json:"songId"`
	// CategoryID tells followers which occurrence of a song the leader is on
	// when a song appears twice (for example a reprise in the Encore).
	CategoryID   string  `json:"categoryId,omitempty"`
	Transpose    int     `json:"transpose"`
	AutoScroll   bool    `json:"autoScroll"`
	ScrollSpeed  float64 `json:"scrollSpeed"`
	ScrollLine   int     `json:"scrollLine"`
	ScrollOffset float64 `json:"scrollOffset"`
	UpdatedAt    int64   `json:"updatedAt"`
	// ContentVersion changes whenever the band's songs or setlists change
	// (or the relay gets a new gig pack): devices that see a new value
	// download the gig again. Zero means no change since the hub started.
	ContentVersion int64 `json:"contentVersion,omitempty"`
}

type command struct {
	Type         string   `json:"type"`
	SetlistID    string   `json:"setlistId"`
	SongID       string   `json:"songId"`
	CategoryID   string   `json:"categoryId"`
	Transpose    *int     `json:"transpose"`
	AutoScroll   *bool    `json:"autoScroll"`
	ScrollSpeed  *float64 `json:"scrollSpeed"`
	ScrollLine   *int     `json:"scrollLine"`
	ScrollOffset *float64 `json:"scrollOffset"`
}

type stageClient struct {
	connection *websocket.Conn
	outbound   chan []byte
	done       chan struct{}
	// canLead is false for devices that may only follow (band members on
	// the hosted app): their commands are read and dropped.
	canLead bool
}

type StageHub struct {
	mu    sync.RWMutex
	state StageState
	// pending counts connections reserved but still upgrading, so the
	// client cap holds even when many devices connect at the same moment.
	pending  int
	clients  map[*stageClient]struct{}
	upgrader websocket.Upgrader
}

func NewStageHub() *StageHub {
	return &StageHub{
		state: StageState{
			Type:        "STATE_UPDATE",
			ScrollSpeed: 1,
			UpdatedAt:   time.Now().Unix(),
		},
		clients: make(map[*stageClient]struct{}),
		upgrader: websocket.Upgrader{
			ReadBufferSize:  1024,
			WriteBufferSize: 1024,
			CheckOrigin:     sameHostOrigin,
		},
	}
}

func sameHostOrigin(r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	parsed, err := url.Parse(origin)
	return err == nil &&
		(parsed.Scheme == "http" || parsed.Scheme == "https") &&
		strings.EqualFold(parsed.Hostname(), requestHostname(r))
}

func requestHostname(r *http.Request) string {
	if hostname, _, err := net.SplitHostPort(r.Host); err == nil {
		return hostname
	}
	return r.Host
}

func (h *StageHub) Snapshot() StageState {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return h.state
}

func (h *StageHub) SetState(state StageState) {
	state.Type = "STATE_UPDATE"
	if state.ScrollSpeed < minScrollSpeed || state.ScrollSpeed > maxScrollSpeed {
		state.ScrollSpeed = 1
	}
	if state.Transpose < -maxTranspose || state.Transpose > maxTranspose {
		state.Transpose = 0
	}
	if state.ScrollOffset < 0 || state.ScrollOffset > 1 {
		state.ScrollOffset = 0
	}
	state.UpdatedAt = time.Now().Unix()
	h.mu.Lock()
	// A new gig pack is new content, even for the same setlist.
	state.ContentVersion = nextContentVersion(h.state.ContentVersion)
	h.state = state
	h.broadcastLocked(state)
	h.mu.Unlock()
}

// MarkContentChanged tells every device that the band's songs or setlists
// changed, so they download the gig again.
func (h *StageHub) MarkContentChanged() {
	h.mu.Lock()
	h.state.ContentVersion = nextContentVersion(h.state.ContentVersion)
	h.state.UpdatedAt = time.Now().Unix()
	h.broadcastLocked(h.state)
	h.mu.Unlock()
}

// nextContentVersion is newer than previous. Using the clock keeps versions
// increasing across restarts of the hub, so a device that saw a version
// before a restart still notices the next change.
func nextContentVersion(previous int64) int64 {
	return max(previous+1, time.Now().UnixMilli())
}

// ServeHTTP is the stage relay's endpoint: on the hotspot every device may
// lead, as the band chooses roles in Stage View.
func (h *StageHub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if !h.reserve() {
		http.Error(w, "too many Stage View devices are connected", http.StatusServiceUnavailable)
		return
	}
	connection, err := h.upgrader.Upgrade(w, r, nil)
	if err != nil {
		h.release()
		return
	}
	h.serve(connection, true)
}

// Attach serves a connection the caller already upgraded and authenticated,
// until it closes. canLead false makes it follow-only. A full hub closes the
// connection with "try again later" and returns false.
func (h *StageHub) Attach(connection *websocket.Conn, canLead bool) bool {
	if !h.reserve() {
		message := websocket.FormatCloseMessage(websocket.CloseTryAgainLater, "too many Stage View devices are connected")
		_ = connection.WriteControl(websocket.CloseMessage, message, time.Now().Add(writeWait))
		_ = connection.Close()
		return false
	}
	h.serve(connection, canLead)
	return true
}

// reserve holds a place for a connection that is still upgrading, so the
// client cap holds even when many devices connect at the same moment.
func (h *StageHub) reserve() bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.clients)+h.pending >= maxClients {
		return false
	}
	h.pending++
	return true
}

func (h *StageHub) release() {
	h.mu.Lock()
	h.pending--
	h.mu.Unlock()
}

// serve takes over a reserved place and runs the connection until it closes.
func (h *StageHub) serve(connection *websocket.Conn, canLead bool) {
	client := &stageClient{
		connection: connection,
		outbound:   make(chan []byte, 8),
		done:       make(chan struct{}),
		canLead:    canLead,
	}
	h.mu.Lock()
	h.pending--
	h.clients[client] = struct{}{}
	initialState, marshalErr := json.Marshal(h.state)
	if marshalErr == nil {
		client.outbound <- initialState
	}
	h.mu.Unlock()
	if marshalErr != nil {
		h.removeClient(client)
		return
	}

	go client.writePump(h)
	client.readPump(h)
}

func (h *StageHub) broadcastLocked(state StageState) {
	message, err := json.Marshal(state)
	if err != nil {
		return
	}
	for client := range h.clients {
		select {
		case client.outbound <- message:
		default:
			select {
			case <-client.outbound:
			default:
			}
			select {
			case client.outbound <- message:
			default:
			}
		}
	}
}

func (h *StageHub) removeClient(client *stageClient) {
	h.mu.Lock()
	if _, exists := h.clients[client]; exists {
		delete(h.clients, client)
		close(client.done)
	}
	h.mu.Unlock()
	_ = client.connection.Close()
}

func (c *stageClient) readPump(h *StageHub) {
	defer h.removeClient(c)
	c.connection.SetReadLimit(maxMessageSize)
	_ = c.connection.SetReadDeadline(time.Now().Add(pongWait))
	c.connection.SetPongHandler(func(string) error {
		return c.connection.SetReadDeadline(time.Now().Add(pongWait))
	})
	for {
		_, payload, err := c.connection.ReadMessage()
		if err != nil {
			return
		}
		if !c.canLead {
			continue
		}
		var incoming command
		if err := json.Unmarshal(payload, &incoming); err != nil {
			continue
		}
		h.applyCommand(incoming)
	}
}

func (c *stageClient) writePump(h *StageHub) {
	ticker := time.NewTicker(pingPeriod)
	defer ticker.Stop()
	defer h.removeClient(c)
	for {
		select {
		case <-c.done:
			return
		case payload, ok := <-c.outbound:
			if !ok {
				_ = c.connection.WriteControl(websocket.CloseMessage, []byte{}, time.Now().Add(writeWait))
				return
			}
			_ = c.connection.SetWriteDeadline(time.Now().Add(writeWait))
			if err := c.connection.WriteMessage(websocket.TextMessage, payload); err != nil {
				return
			}
		case <-ticker.C:
			if err := c.connection.WriteControl(websocket.PingMessage, nil, time.Now().Add(writeWait)); err != nil {
				return
			}
		}
	}
}

func (h *StageHub) applyCommand(incoming command) {
	h.mu.Lock()
	changed := false
	switch incoming.Type {
	case "CHANGE_SONG":
		if incoming.SetlistID == "" || incoming.SongID == "" {
			h.mu.Unlock()
			return
		}
		h.state.SetlistID = incoming.SetlistID
		h.state.SongID = incoming.SongID
		h.state.CategoryID = incoming.CategoryID
		// Each song of a gig keeps its own key. Clients send it with the song
		// change so followers never see the new song in the previous key.
		if incoming.Transpose != nil && *incoming.Transpose >= -maxTranspose && *incoming.Transpose <= maxTranspose {
			h.state.Transpose = *incoming.Transpose
		}
		h.state.ScrollLine = 0
		h.state.ScrollOffset = 0
		changed = true
	case "TRANSPOSE":
		if incoming.Transpose == nil || *incoming.Transpose < -maxTranspose || *incoming.Transpose > maxTranspose {
			h.mu.Unlock()
			return
		}
		h.state.Transpose = *incoming.Transpose
		changed = true
	case "AUTO_SCROLL":
		if incoming.AutoScroll == nil || incoming.ScrollSpeed == nil ||
			*incoming.ScrollSpeed < minScrollSpeed || *incoming.ScrollSpeed > maxScrollSpeed {
			h.mu.Unlock()
			return
		}
		h.state.AutoScroll = *incoming.AutoScroll
		h.state.ScrollSpeed = *incoming.ScrollSpeed
		changed = true
	case "SCROLL_POSITION":
		if incoming.ScrollLine == nil || incoming.ScrollOffset == nil ||
			*incoming.ScrollLine < 0 || *incoming.ScrollOffset < 0 || *incoming.ScrollOffset > 1 {
			h.mu.Unlock()
			return
		}
		h.state.ScrollLine = *incoming.ScrollLine
		h.state.ScrollOffset = *incoming.ScrollOffset
		changed = true
	default:
		h.mu.Unlock()
		return
	}
	if changed {
		h.state.Type = "STATE_UPDATE"
		h.state.UpdatedAt = time.Now().Unix()
	}
	state := h.state
	if changed {
		h.broadcastLocked(state)
	}
	h.mu.Unlock()
}
