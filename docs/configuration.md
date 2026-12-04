# Configuration

Every setting Bandbook reads, grouped by the program that reads it.

- [API](#api) (`backend/.env` locally, Fly secrets in production)
- [Web app](#web-app) (Vite, at build time)
- [Cloudflare Worker](#cloudflare-worker)
- [Stage relay](#stage-relay)

## API

Locally the API reads `backend/.env` (start from `backend/.env.example`). Real environment variables win over the file, so you can override a value for one run:

```bash
SERVER_PORT=8090 go run ./cmd/server
```

| Variable | Required | Default | What it does |
| --- | --- | --- | --- |
| `MONGODB_URI` | **yes** | | MongoDB connection string, for example `mongodb://localhost:27017` or an Atlas `mongodb+srv://` URI |
| `MONGODB_USERNAME` | no | | Database user, if it is not already in the URI |
| `MONGODB_PASSWORD` | no | | That user's password |
| `MONGODB_DATABASE` | no | `setlist_builder` | Database name. Kept from before the rename so existing data stays put |
| `TEAM_CODE_ENCRYPTION_KEY` | **yes** | | 64 hexadecimal characters (32 bytes). Encrypts team codes so the console can show them. Generate with `openssl rand -hex 32`, and keep a backup |
| `SERVER_PORT` | no | `8080` | Port the API listens on |
| `DEFAULT_PHONE_REGION` | no | `IN` | Country (ISO 3166 code, such as `IN` or `US`) assumed for phone numbers typed without a country code, so `98450 00002`, `098450 00002` and `+91 98450 00002` are one person. Changing it rewrites stored numbers once, at the next start |
| `AUTH_RATE_LIMIT_BURST` | no | `10` | Sign-in, registration and join attempts allowed at once per visitor |
| `AUTH_RATE_LIMIT_INTERVAL_SECONDS` | no | `6` | After the burst, one more attempt every this many seconds |
| `TRUSTED_PROXY_SECRET` | production | | Shared with the Cloudflare Worker (`PROXY_SECRET`). At least 32 characters. Lets the rate limit tell visitors apart behind the Worker |
| `FLY_APP_NAME` | | | Set by Fly.io itself. When present, the API trusts Fly's `Fly-Client-IP` header |

> [!CAUTION]
> `backend/.env` holds the database password and the encryption key. It is git-ignored and kept out of the Docker image (`backend/.dockerignore`); keep it that way.

## Web app

Vite reads these when it starts or builds, from `.env` files in the repository root or the environment.

| Variable | Default | What it does |
| --- | --- | --- |
| `VITE_ADMIN_API_BASE_URL` | not set | Where the console finds the API. **Not set**: the same computer on port 8080 (how the stage relay and a single server work). **Set but empty**: this site itself, which the Cloudflare build uses. **A URL**: that address, for example `http://localhost:8090` |
| `VITE_STAGE_RELAY_URL` | the API's address (`VITE_ADMIN_API_BASE_URL`), else the page's own | Where Stage View and the admin stage player find live sync and gig packs. The API and the stage relay both serve them, so this is only needed to point at a relay on another address |
| `VITE_STAGE_GIG_PACK_URL` | `<relay>/api/stage/gig-pack` | Where Stage View loads and saves the gig pack |

Which file is read depends on the command:

| File | Used by | In git? |
| --- | --- | --- |
| `.env.development.local` | `npm run dev` on your machine, for example a different API port | no |
| `.env.cloudflare` | `npm run build:cloudflare` and `npm run deploy:web` | yes (no secrets in it) |

> [!NOTE]
> A production build (`npm run build`, `vite preview`) does **not** read `.env.development.local`. That is the usual cause of "Could not reach Bandbook" when previewing a build.

## Cloudflare Worker

Set in `wrangler.jsonc` (plain values) or with `npx wrangler secret put` (secrets).

| Name | Kind | What it does |
| --- | --- | --- |
| `API_ORIGIN` | variable | The API's address, `https://bandbook-api.fly.dev` |
| `PROXY_SECRET` | secret | The same value as the API's `TRUSTED_PROXY_SECRET` |

For `npm run preview:cloudflare`, put both in a git-ignored `.dev.vars` file in the repository root.

## Stage relay

| Variable | Default | What it does |
| --- | --- | --- |
| `STAGE_RELAY_ADDR` | `0.0.0.0:8080` | Address and port the relay listens on |
| `STAGE_GIG_PACK_PATH` | `gig-pack.json` beside the relay program | Where the gig pack is read from and saved |
