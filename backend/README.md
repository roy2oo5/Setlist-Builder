# Bandbook backend

Two Go programs share this module:

| Program | Path | What it does |
| --- | --- | --- |
| **API** | `cmd/server` | Accounts, songs, setlists and members, stored in MongoDB. Runs on Fly.io in production |
| **Stage relay** | `cmd/stage-relay` | Serves the app over a phone's hotspot at a gig and keeps every device on the same song. No database, no internet |

New here? Start with the main [README](../README.md#quick-start), which runs the whole app locally.

## Run the API

```bash
cp .env.example .env        # then set TEAM_CODE_ENCRYPTION_KEY (openssl rand -hex 32)
go run ./cmd/server
curl http://localhost:8080/health
```

## Run the stage relay

```bash
(cd .. && npm run build:stage-relay)   # embed the current web app first
go run ./cmd/stage-relay
```

Open `http://localhost:8080/stage`. To run it on an Android phone at a gig, see [docs/stage-relay.md](../docs/stage-relay.md).

## Test

```bash
go test ./...
```

On Windows, `-race` needs a C compiler (cgo); run without it unless one is installed.

## Code map

| Package | Responsibility |
| --- | --- |
| `internal/config` | Reads settings from the environment and `.env` |
| `internal/database` | MongoDB connection, collections and indexes, accounts and sessions |
| `internal/httpapi` | Routes and handlers, authentication, CORS |
| `internal/httpx` | Shared HTTP middleware: gzip, security headers, the sign-in rate limit and who the client is behind a proxy |
| `internal/models` | Songs, setlists, chord charts and stage data |
| `ws` | The relay's live sync hub (WebSocket) |

## Deploy

`Dockerfile` and `fly.toml` deploy the API to Fly.io:

```bash
fly deploy
```

## More

- [docs/api.md](../docs/api.md): accounts, roles, security and every route
- [docs/configuration.md](../docs/configuration.md): every setting
- [docs/deploy.md](../docs/deploy.md): hosting on Cloudflare and Fly.io
