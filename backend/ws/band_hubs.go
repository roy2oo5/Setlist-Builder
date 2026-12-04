package ws

import "sync"

// BandHubs keeps one StageHub per band for the hosted API, so each band's
// devices share a live position that no other band sees. The stage relay
// serves a single gig and uses one StageHub directly.
//
// A hub stays for as long as the process runs, keeping the leader's song for
// devices that reconnect. Hubs are small and there is one per band that has
// opened Stage View since the API started.
type BandHubs struct {
	mu   sync.Mutex
	hubs map[string]*StageHub
}

func NewBandHubs() *BandHubs {
	return &BandHubs{hubs: make(map[string]*StageHub)}
}

// Hub returns the band's hub, creating it on first use.
func (b *BandHubs) Hub(bandID string) *StageHub {
	b.mu.Lock()
	defer b.mu.Unlock()
	hub, ok := b.hubs[bandID]
	if !ok {
		hub = NewStageHub()
		b.hubs[bandID] = hub
	}
	return hub
}

// MarkContentChanged tells the band's devices to download the gig again. A
// band with no hub has no devices to tell, so none is created.
func (b *BandHubs) MarkContentChanged(bandID string) {
	b.mu.Lock()
	hub, ok := b.hubs[bandID]
	b.mu.Unlock()
	if ok {
		hub.MarkContentChanged()
	}
}
