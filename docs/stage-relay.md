# Playing a gig without internet

Venue Wi-Fi is unreliable and mobile data in a basement often doesn't exist. Bandbook doesn't need either: one Android phone shares a **hotspot** and runs the **stage relay**, a small program that serves the app to every device on that hotspot and keeps them all on the same song.

```mermaid
flowchart LR
    leader["Leader's phone<br/>role: Leader"] <-- "live sync" --> relay
    subgraph host["Android phone with the hotspot"]
        relay["Stage relay<br/>port 8080"]
    end
    relay <-- "live sync" --> a["Guitarist<br/>Follower"]
    relay <-- "live sync" --> b["Vocalist<br/>Follower"]
    relay <-- "live sync" --> c["Keys<br/>Follower"]
```

- No laptop and no internet are needed during the gig.
- Every device keeps its own copy of the setlist and songs, so a phone that drops off the hotspot keeps working.
- The relay doesn't touch MongoDB or the hosted API. It only serves the gig pack you give it.

## Before the gig

### 1. Export the gig pack

In the console, open **View Setlist**, choose the gig, and press **Export Gig Pack (.json)**. This file holds the setlist and every song in it.

### 2. Build the relay for Android

From the repository root (bash; Git Bash on Windows):

```bash
make build-android
```

This builds the web app, embeds it in the relay, and cross-compiles the relay for 64-bit Android. The result is `backend/bin/stage-relay-arm64`.

### 3. Put both files on the hotspot phone

Copy `stage-relay-arm64` and the gig pack to the phone's **Downloads**. Install [Termux](https://termux.dev), open it, and move the files into Termux's own storage, where Android allows running programs:

```bash
termux-setup-storage
mkdir -p ~/stage-relay
cp ~/storage/downloads/stage-relay-arm64 ~/stage-relay/
cp ~/storage/downloads/your-gig-pack.json ~/stage-relay/gig-pack.json
cd ~/stage-relay
chmod +x stage-relay-arm64
```

## At the gig

### 1. Start the hotspot and the relay

Turn on the phone's hotspot, then in Termux:

```bash
cd ~/stage-relay
./stage-relay-arm64
```

The relay listens on port 8080 and reads `gig-pack.json` from the same folder.

> [!TIP]
> Keep Termux open, and exempt it from Android's battery optimisation for the length of the gig, so the relay isn't paused when the screen turns off.

### 2. Connect every device

Join each phone, tablet or laptop to the hotspot and open:

```text
http://<hotspot-ip>:8080/stage
```

The hotspot's address is in the connected device's Wi-Fi details. It is often `192.168.43.1`, but phones differ.

### 3. Choose roles

On each device, open **Gig Setup / Sync** in Stage View and pick a role:

| Role | What it does |
| --- | --- |
| **Leader** | Moves through the setlist. Every follower turns the page with them. |
| **Follower** (default) | Follows the leader. Turn on **Free Browse** to look ahead without moving anyone else; turn it off to rejoin the leader. |

Each player sets their own view (chords and lyrics, chords only, or lyrics for vocalists), text size, auto-scroll speed, and Light or Dark; those stay on that device.

**Changing key:** when the leader transposes the song they are on, every follower gets the new key. Anyone can still change their own key afterwards, for example a singer who prefers it lower.

### Loading a different gig on the night

Anyone can load a gig pack from **Gig Setup / Sync → Import Gig Pack (.json)**. It replaces the gig pack on the relay and starts the live position from the top; devices that connect or reload get the new setlist.

## iPhones and iPads

Safari can open the relay's address and play along, but iOS limits apps served over plain `http://` on a local network: installing to the home screen, reopening offline, and keeping the screen awake may not work. Open the page before the gig and keep it in the foreground.

## Running the relay on a computer

Useful for testing, or if a laptop hosts the hotspot instead of a phone:

```bash
npm run build:stage-relay           # embed the current web app in the relay
cd backend
go run ./cmd/stage-relay            # or: go build ./cmd/stage-relay
```

| Setting | Default | Purpose |
| --- | --- | --- |
| `STAGE_RELAY_ADDR` | `0.0.0.0:8080` | The address and port the relay listens on |
| `STAGE_GIG_PACK_PATH` | `gig-pack.json` beside the program | Where the gig pack is read from and saved |

> [!IMPORTANT]
> Always run `npm run build:stage-relay` before building or running the relay. The relay serves the copy of the app that was built into it, so skipping this serves an old version.

## What the relay serves

| Route | Purpose |
| --- | --- |
| `GET /stage` (and other pages) | The Bandbook app |
| `GET /api/stage/gig-pack` | The current gig pack |
| `POST /api/stage/gig-pack` | Replace the gig pack (Import Gig Pack) |
| `/api/stage/live` | Live sync (WebSocket): the leader's position, shared with followers. The hosted API serves the same messages per band |
| `/ws` | The same live sync, for pages built before `/api/stage/live` |
