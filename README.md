<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/bandbook-logo-on-dark.svg">
  <img alt="Bandbook" src="docs/images/bandbook-logo.svg" width="300">
</picture>

### The book your band plays from

Songs, chord charts and setlists in one place, and a stage view that keeps working when the venue Wi-Fi doesn't.

[**bandbook.co**](https://bandbook.co) &nbsp;·&nbsp; [Quick start](#quick-start) &nbsp;·&nbsp; [How it works](#how-it-works) &nbsp;·&nbsp; [Deploy](docs/deploy.md) &nbsp;·&nbsp; [Play a gig offline](docs/stage-relay.md)

![React 18](https://img.shields.io/badge/React-18-574738?style=flat-square&logo=react&logoColor=white)
![Vite 5](https://img.shields.io/badge/Vite-5-574738?style=flat-square&logo=vite&logoColor=white)
![Go 1.22+](https://img.shields.io/badge/Go-1.22+-574738?style=flat-square&logo=go&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-574738?style=flat-square&logo=mongodb&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-956843?style=flat-square&logo=cloudflare&logoColor=white)
![Fly.io](https://img.shields.io/badge/API-Fly.io-956843?style=flat-square&logo=flydotio&logoColor=white)
![Installable app](https://img.shields.io/badge/PWA-installable-956843?style=flat-square&logo=pwa&logoColor=white)

</div>

<br>

![The Setlist Builder on a laptop, beside the stage player on a phone in Dark mode](docs/images/hero.webp)

## Contents

- [What Bandbook does](#what-bandbook-does)
- [A quick tour](#a-quick-tour)
- [How it works](#how-it-works)
- [Quick start](#quick-start)
- [Everyday commands](#everyday-commands)
- [Project layout](#project-layout)
- [Testing](#testing)
- [Deploying](#deploying)
- [Troubleshooting](#troubleshooting)
- [More documentation](#more-documentation)

## What Bandbook does

Bandbook is a private workspace for one band. The leader keeps the song library and builds the setlists; on the night, everyone has the same setlist, with chords, on their own phone.

<table>
<tr>
<th width="50%">Before the gig: the console</th>
<th width="50%">At the gig: Stage View</th>
</tr>
<tr>
<td valign="top">

- **Song library** with key, tempo and meter, search, a tempo filter, and lyrics lookup.
- **Chord Builder**: tap a word, pick a chord. Charts are stored as ChordPro, so they transpose cleanly.
- **Setlist Builder**: sections such as *Opening* and *Slow Set*, reorder songs, save once.
- **View Setlist**: print to PDF, or export a gig pack for playing offline.
- **Team**: members join with a team code; trusted members can be given Admin access.
- **Appearance**: Light, Dark, or follow the device.

</td>
<td valign="top">

- **Large lyrics with chords** above the right words.
- **Transpose** per song (the leader's key change reaches everyone), text size and auto-scroll.
- **A view for each player**: chords and lyrics, chords only, or lyrics for vocalists.
- **Stage-ready**: true black Dark mode, and the screen stays awake.
- **Installs like an app** and keeps working offline.
- **Live sync**: open a setlist in the stage player and every member's Stage View follows your song, key and scroll, and picks up song edits as you save them. Without internet, a phone hotspot runs the [stage relay](docs/stage-relay.md) for the same thing.

</td>
</tr>
</table>

## A quick tour

<table>
<tr>
<td width="50%"><img src="docs/images/library-light.webp" alt="Song Library: every song with its key, tempo and meter"></td>
<td width="50%"><img src="docs/images/chords-light.webp" alt="Chord Builder: chords placed above the words of Amazing Grace"></td>
</tr>
<tr>
<td align="center"><b>Song Library</b><br><sub>Key, tempo and meter at a glance; edit chords or lyrics in one click.</sub></td>
<td align="center"><b>Chord Builder</b><br><sub>Pick a chord from the song's scale, then tap the word it belongs on.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/view-light.webp" alt="View Setlist: the gig's sections and songs, with Export PDF and Export Gig Pack"></td>
<td width="50%"><img src="docs/images/members-light.webp" alt="Team Members: joined members, their phone numbers and Admin access"></td>
</tr>
<tr>
<td align="center"><b>View Setlist</b><br><sub>The running order, ready to print or take offline.</sub></td>
<td align="center"><b>Team Members</b><br><sub>Who has joined, and who can edit.</sub></td>
</tr>
</table>

**On a phone**: the stage player in Light and Dark, and the console with its bottom tab bar.

![The stage player in Light and Dark mode, View Setlist and Song Library on phones](docs/images/phones.webp)

**Dark mode** follows the device, or can be set under *Appearance* in the sidebar.

![View Setlist in Dark mode](docs/images/view-dark.webp)

<sub>The band, people and phone numbers in these screenshots are made up, and every song is traditional or in the public domain.</sub>

## How it works

Bandbook is three small programs. In production the browser only ever talks to one address, [bandbook.co](https://bandbook.co):

```mermaid
flowchart LR
    subgraph devices["Phones and laptops"]
        app["Bandbook app<br/>React, installable, works offline"]
    end
    subgraph cloud["Hosted"]
        worker["Cloudflare Worker<br/>bandbook.co"]
        api["Go API<br/>Fly.io, Singapore"]
        db[("MongoDB Atlas<br/>Mumbai")]
    end
    subgraph venue["At the venue, no internet needed"]
        relay["Stage relay<br/>on the hotspot phone"]
        band["Band members' phones"]
    end
    app -- "pages and /api" --> worker
    worker -- "/api, with the visitor's address" --> api
    api --> db
    app -. "gig pack, exported before the gig" .-> relay
    relay <-- "live sync" --> band
```

| Piece | What it does | Where it lives |
| --- | --- | --- |
| **Web app** | The console and Stage View. A React app that installs as an app and saves Stage View for offline use. | `src/`, served by Cloudflare at bandbook.co |
| **API** | Accounts, songs, setlists and members, stored in MongoDB. Every record belongs to one band, enforced on the server. | `backend/cmd/server`, on Fly.io |
| **Stage relay** | A tiny server for the gig itself. It serves the app over the phone's hotspot and keeps every device on the same song. | `backend/cmd/stage-relay`, on an Android phone |

**Who can do what**

| Role | Signs in with | Can use |
| --- | --- | --- |
| **Leader** | phone number and password | Everything, including Team Members and Admin access |
| **Admin** | their own phone number and the band's shared Admin password | The whole console except Team Members (roles and the shared password stay with the Leader) |
| **Member** | name, phone number and the band's team code (no password) | Stage View |

Details on accounts, security and every API route are in [docs/api.md](docs/api.md).

## Quick start

Run the whole app on your own computer in about ten minutes.

### Prerequisites

| Tool | Version | Used for |
| --- | --- | --- |
| [Node.js](https://nodejs.org) | 20 or newer | The web app and its tests |
| [Go](https://go.dev/dl/) | 1.22 or newer | The API and the stage relay |
| [Docker](https://www.docker.com/products/docker-desktop/) | any recent | A local MongoDB (or use a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster instead) |
| [Git](https://git-scm.com) | any recent | Getting the code. On Windows, run the commands below in **Git Bash** |

### 1. Get the code

```bash
git clone https://github.com/roy2oo5/Setlist-Builder.git
cd Setlist-Builder
npm install
```

### 2. Start MongoDB

```bash
docker run -d --name bandbook-mongo -p 27017:27017 mongo:7
```

The API creates its collections and indexes on first start, so there is nothing else to set up.

### 3. Configure the API

```bash
cp backend/.env.example backend/.env
```

Then put a key in `TEAM_CODE_ENCRYPTION_KEY`. The API uses it to encrypt team codes so a leader can see their code later. Generate one with either command:

```bash
openssl rand -hex 32
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

> [!IMPORTANT]
> Keep a copy of this key somewhere safe. Without it, existing team codes can no longer be shown (a leader can still create a new one).

The other values in `backend/.env.example` already point at the local MongoDB. Every setting is described in [docs/configuration.md](docs/configuration.md).

### 4. Run the API

```bash
cd backend
go run ./cmd/server
```

You should see `API listening on http://localhost:8080`. In another terminal, check that it can reach the database:

```bash
curl http://localhost:8080/health
# {"database":"connected","status":"ok"}
```

### 5. Run the web app

From the repository root, in a new terminal:

```bash
npm run dev
```

Open **http://localhost:5173/admin/login**.

### 6. Create your band

Choose **Create band**, enter your name, the band's name, a phone number and a password. Bandbook shows the band's **team code**: share it with your bandmates, who join from **Join band** with their name and phone number.

<details>
<summary><b>Port 8080 is already taken on my computer</b></summary>

<br>

Some machines already run a server on 8080 (Apache on Windows, for example). Run the API on another port instead:

1. In `backend/.env`, set `SERVER_PORT=8090`.
2. In the repository root, create `.env.development.local` (git ignores it) containing:

   ```bash
   VITE_ADMIN_API_BASE_URL=http://localhost:8090
   ```

3. Restart `go run ./cmd/server` and `npm run dev`.

</details>

<details>
<summary><b>Try it on your phone over Wi-Fi</b></summary>

<br>

Start the web app so other devices on your network can reach it:

```bash
npm run dev -- --host 0.0.0.0
```

Then open `http://<your-computer's-IP>:5173/admin/login` on the phone. The app calls the API on the same computer, on port 8080 (or on the address in `VITE_ADMIN_API_BASE_URL`, which then needs your computer's IP instead of `localhost`). Your firewall may ask to allow Node and the API.

</details>

## Everyday commands

From the repository root:

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the web app at http://localhost:5173, reloading as you edit |
| `npm test` | Run the frontend and Cloudflare Worker tests (Vitest) |
| `npm run build` | Production build into `dist/` |
| `npm run build:stage-relay` | Build the app into the stage relay. Run it before building the relay |
| `npm run build:cloudflare` | Build for bandbook.co, where the app calls `/api` on its own address |
| `npm run preview:cloudflare` | Build the Cloudflare version and serve it locally at http://localhost:8787 |
| `npm run deploy:web` | Build and deploy the web app to Cloudflare |
| `make build-android` | Build the stage relay for an Android phone (`backend/bin/stage-relay-arm64`) |

From `backend/`:

| Command | What it does |
| --- | --- |
| `go run ./cmd/server` | Run the API |
| `go run ./cmd/stage-relay` | Run the stage relay on this computer |
| `go test ./...` | Run the API and relay tests |
| `fly deploy` | Deploy the API to Fly.io |

## Project layout

```text
Setlist-Builder/
├── src/                      The React app
│   ├── admin/                Console pages: Setlist Builder, Song Library, Chord Builder, Team Members…
│   ├── pages/StageView.jsx   Stage View for band members
│   ├── api/                  API client, and where the API lives (apiBase.js)
│   ├── components/           Shared pieces: the logo, notices, the error screen
│   ├── db/                   Offline storage on the device (IndexedDB)
│   ├── hooks/                Live sync, appearance, navigation
│   └── utils/                ChordPro parsing and transposing, gig packs, undo
├── public/                   Icons, app manifests, the service worker, Cloudflare headers
├── cloudflare/               The Worker behind bandbook.co: serves the app, forwards /api
├── backend/
│   ├── cmd/server/           The API
│   ├── cmd/stage-relay/      The offline stage relay (it embeds the web app)
│   ├── internal/             Configuration, database, HTTP handlers, rate limiting
│   ├── ws/                   Live sync hub (WebSocket)
│   └── Dockerfile, fly.toml  The API's image and Fly.io settings
├── docs/                     Guides and the images in this README
├── DESIGN.md                 Design system: colours, type, components, brand
├── wrangler.jsonc            Cloudflare settings
└── vite.config.js            Build, code splitting, and the offline file list
```

## Testing

```bash
npm test                      # React app, utilities, app manifests, Cloudflare Worker
cd backend && go test ./...   # API, accounts, rate limiting, stage relay
```

> [!NOTE]
> On Windows, `go test -race` needs a C compiler (cgo). Run the tests without `-race` unless you have one installed.

## Deploying

The live app runs on **Cloudflare** (the web app, at bandbook.co) and **Fly.io** (the API), with the data on **MongoDB Atlas**. For a band-sized app this fits in Cloudflare's free tier and Fly.io's Free plan.

Once everything is set up, shipping a change is two commands:

```bash
npm run deploy:web              # web app, from the repository root
cd backend && fly deploy        # API
```

The first-time setup (accounts, secrets, the domain, the database's network access) is in **[docs/deploy.md](docs/deploy.md)**.

## Troubleshooting

<details>
<summary><b>Signing in says "Could not reach Bandbook"</b></summary>

<br>

The app could not reach the API.

1. Check the API is running: `curl http://localhost:8080/health` (or your `SERVER_PORT`).
2. Check where the app is looking. `npm run dev` uses `VITE_ADMIN_API_BASE_URL` from `.env.development.local`; a production build or `vite preview` does not read that file and uses the same computer on port 8080.
3. If you changed the API's port, make sure `.env.development.local` matches it, and restart `npm run dev`.

</details>

<details>
<summary><b>The API stops with "TEAM_CODE_ENCRYPTION_KEY must be 64 hexadecimal characters"</b></summary>

<br>

Generate a key as in [step 3](#3-configure-the-api) and put it in `backend/.env`. Run the API from the `backend/` folder so it finds that file.

</details>

<details>
<summary><b>The API stops with "connect to MongoDB"</b></summary>

<br>

MongoDB is not reachable. Start the container (`docker start bandbook-mongo`), or check `MONGODB_URI`. For Atlas, also check that your current IP address is allowed under *Network Access*.

</details>

<details>
<summary><b>The stage relay shows an old version of the app</b></summary>

<br>

The relay serves the copy of the app that was built into it. Run `npm run build:stage-relay` before building or running the relay.

</details>

<details>
<summary><b>The app looks out of date after a change</b></summary>

<br>

Bandbook saves itself for offline use. Reload once more, or in the browser's developer tools open *Application → Service workers* and choose *Update* (or *Unregister* while developing).

</details>

## More documentation

| Guide | What's in it |
| --- | --- |
| [docs/deploy.md](docs/deploy.md) | Hosting on Cloudflare and Fly.io: first-time setup, redeploying, secrets, costs, logs |
| [docs/stage-relay.md](docs/stage-relay.md) | Playing a gig without internet: the relay on an Android hotspot, live sync |
| [docs/api.md](docs/api.md) | Accounts and roles, security, and every API route |
| [docs/configuration.md](docs/configuration.md) | Every setting for the API, the web app, the Worker and the relay |
| [DESIGN.md](DESIGN.md) | The design system: colours, type, components and the brand |

## Credits

- Lyrics lookups use [LRCLIB](https://lrclib.net) and [lyrics.ovh](https://lyrics.ovh).
- Icons are from [Lucide](https://lucide.dev). The logo's wordmark is set in [Outfit](https://fonts.google.com/specimen/Outfit).

No open-source licence is granted: all rights are reserved, so please ask before copying or reusing this code.
