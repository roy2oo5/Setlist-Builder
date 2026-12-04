# Deploying Bandbook

Bandbook is live at **[bandbook.co](https://bandbook.co)**. This guide covers how it is hosted, how to ship changes, and how to set it up from nothing.

- [How it is hosted](#how-it-is-hosted)
- [What it costs](#what-it-costs)
- [Shipping a change](#shipping-a-change)
- [First-time setup](#first-time-setup)
- [Secrets](#secrets)
- [Logs and health](#logs-and-health)
- [Trying the Cloudflare setup locally](#trying-the-cloudflare-setup-locally)
- [Troubleshooting](#troubleshooting)

## How it is hosted

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as Cloudflare Worker<br/>bandbook.co
    participant F as Go API<br/>Fly.io, Singapore
    participant M as MongoDB Atlas<br/>Mumbai
    B->>W: GET /admin/songs
    W-->>B: the app (static files, no Worker code runs)
    B->>W: GET /api/admin/songs
    W->>F: same request, plus the visitor's address and the proxy secret
    F->>M: query
    M-->>F: songs
    F-->>W: JSON
    W-->>B: JSON
```

| Part | Where | Configured in |
| --- | --- | --- |
| **Web app** | Cloudflare Workers static assets, custom domain `bandbook.co` | `wrangler.jsonc`, `public/_headers`, `.env.cloudflare` |
| **Worker** | Same Cloudflare Worker. Runs only for `/api/*` and forwards it to Fly | `cloudflare/worker.js` |
| **API** | Fly.io app `bandbook-api`, one 256 MB Machine in Singapore | `backend/fly.toml`, `backend/Dockerfile` |
| **Database** | MongoDB Atlas, AWS Mumbai (`ap-south-1`) | Atlas dashboard |

Things worth knowing:

- **One address.** The browser only talks to bandbook.co, so there is no port to configure and no cross-site (CORS) setup. The `workers.dev` address is turned off on purpose: sign-in, the offline copy and the installed app all belong to one address.
- **The API sleeps when nobody is using it.** The first request after a quiet spell takes about **4 seconds** while it wakes and reconnects to the database. After that, requests take about **0.3 seconds**.
- **Why Singapore?** It is the nearest region on Fly's Free plan to the database in Mumbai. Fly's Mumbai region (`bom`) needs the Pay As You Go plan; switching is one line in `backend/fly.toml`.
- **Live sync runs in the API.** On bandbook.co, members' Stage View follows the Leader or Admin who has a setlist open in the stage player, over a WebSocket (`/api/stage/live`) that the Worker passes on to Fly. Each open Stage View holds a connection, which keeps the Fly Machine awake while anyone has it open; it can sleep again once no device is connected. For venues without internet, the stage relay runs on the phone hosting the hotspot ([docs/stage-relay.md](stage-relay.md)).

## What it costs

For a band with a couple of admins and a handful of members:

| Service | Plan | Expected cost |
| --- | --- | --- |
| Cloudflare Workers | Free: static files are free, plus 100,000 Worker requests a day | $0 |
| Fly.io | Free plan: $5 of usage a month once a card is added | A sleeping Machine costs a few cents; the image is about 21 MB |
| MongoDB Atlas | Free M0 cluster | $0 |
| Domain | bandbook.co | Your registrar's yearly fee |

> [!WARNING]
> Fly has no spending cap. If a month's usage ever went over $5, the whole month would be billed, not just the part over. At this scale that is very unlikely; the Fly dashboard shows current usage.

## Shipping a change

Run the tests, then deploy whichever half changed.

```bash
npm test && (cd backend && go test ./...)

npm run deploy:web            # web app: builds with --mode cloudflare, then deploys
cd backend && fly deploy      # API
```

> [!TIP]
> `fly deploy --local-only` builds the image with your own Docker instead of Fly's remote builder.

Installed apps pick up a new web build on their next start. The service worker revalidates `index.html` and `service-worker.js` on every visit, and build files have unique names.

## First-time setup

You need accounts on [Cloudflare](https://dash.cloudflare.com), [Fly.io](https://fly.io) and [MongoDB Atlas](https://www.mongodb.com/atlas), and the commands below run in **bash** (Git Bash on Windows).

### 1. Sign in

```bash
# Fly.io: install flyctl first, see https://fly.io/docs/flyctl/install/
fly auth login
npx wrangler login
```

Then add a card in the Fly dashboard. Without one, the Free plan is only a one-time $1 credit for 7 days.

### 2. Let Fly reach the database

In Atlas, under **Network Access**, allow `0.0.0.0/0`. Fly's outgoing addresses change, and the database password and TLS protect the connection. If you prefer a fixed address, Fly sells a static outgoing IP (about $3.60 a month).

### 3. Create the API app and give it its settings

```bash
cd backend
fly apps create bandbook-api
```

If the name is taken, choose another and change `app` in `backend/fly.toml` and `API_ORIGIN` in `wrangler.jsonc` to match.

Send the API its settings straight from `backend/.env`, without printing them. The `tr` and `sed` steps remove Windows line endings and quotes, which would otherwise become part of the values:

```bash
grep -E '^(MONGODB_URI|MONGODB_USERNAME|MONGODB_PASSWORD|MONGODB_DATABASE|TEAM_CODE_ENCRYPTION_KEY)=' .env \
  | tr -d '\r' \
  | sed -E "s/^([A-Z_]+)=\"(.*)\"\$/\1=\2/; s/^([A-Z_]+)='(.*)'\$/\1=\2/" \
  | fly secrets import --stage
```

`SERVER_PORT` is left out on purpose: `fly.toml` sets it to 8080.

### 4. Point the domain at the Worker

`wrangler.jsonc` already lists `bandbook.co` as the Worker's custom domain; Cloudflare creates the DNS record and the certificate on the first deploy. The domain must be on the same Cloudflare account.

In the Cloudflare dashboard, for bandbook.co, turn on **SSL/TLS → Edge Certificates → Always Use HTTPS**, so `http://` links open the secure site (offline mode and installing need HTTPS).

### 5. Deploy both halves with a shared secret

From the repository root, in one bash session. The secret lives only in a shell variable: never in a file, on a command line, or in your shell history.

```bash
npm run deploy:web
SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
echo "$SECRET" | npx wrangler secret put PROXY_SECRET
(cd backend && echo "TRUSTED_PROXY_SECRET=$SECRET" | fly secrets import --stage && fly deploy --ha=false)
unset SECRET
```

`--ha=false` keeps the API on a single Machine. The sign-in rate limit is kept in memory, so a second Machine would give everyone a second allowance.

### 6. Check it

```bash
curl https://bandbook-api.fly.dev/health
# {"database":"connected","status":"ok"}

curl https://bandbook.co/api/auth/me
# {"error":"bearer token is required"}   (the API answering through the Worker)
```

Then open https://bandbook.co and sign in.

## Secrets

| Name | Where | What it is |
| --- | --- | --- |
| `MONGODB_URI`, `MONGODB_USERNAME`, `MONGODB_PASSWORD`, `MONGODB_DATABASE` | Fly | The database connection |
| `TEAM_CODE_ENCRYPTION_KEY` | Fly | Encrypts team codes. Must match the key the data was created with |
| `TRUSTED_PROXY_SECRET` | Fly | Proves a request came through the Worker |
| `PROXY_SECRET` | Cloudflare | The same value as `TRUSTED_PROXY_SECRET` |

List the names (never the values) with `fly secrets list` and `npx wrangler secret list`.

**Why the proxy secret exists.** Every request reaches the API from Cloudflare, so without help the API would see Cloudflare's address for everyone, and one person's failed sign-ins would lock out the whole band. The Worker passes the visitor's real address along with the secret, and the API believes that address only when the secret matches.

**Rotating it.** Run the same pair of commands with a new value:

```bash
SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
echo "$SECRET" | npx wrangler secret put PROXY_SECRET
(cd backend && echo "TRUSTED_PROXY_SECRET=$SECRET" | fly secrets import)
unset SECRET
```

Without `--stage`, Fly restarts the API with the new value straight away.

## Logs and health

```bash
fly status -a bandbook-api          # is the Machine running or asleep?
fly logs -a bandbook-api            # API output
npx wrangler tail                   # live Worker logs
```

The Fly dashboard shows usage and costs; the Cloudflare dashboard (*Workers & Pages → bandbook*) shows requests and errors.

## Trying the Cloudflare setup locally

`npm run preview:cloudflare` builds the Cloudflare version and serves it through the same Worker at http://localhost:8787. Run the API first, then create a git-ignored `.dev.vars` in the repository root:

```bash
API_ORIGIN=http://localhost:8090
PROXY_SECRET=any-long-value-for-local-testing
```

The API only uses the forwarded address if its own `TRUSTED_PROXY_SECRET` matches; locally that is optional.

## Troubleshooting

<details>
<summary><b>Signing in on bandbook.co says "Bandbook is not set up to reach its server yet"</b></summary>

<br>

The Worker has no `PROXY_SECRET` (or no `API_ORIGIN`). Set the secret as in [step 5](#5-deploy-both-halves-with-a-shared-secret).

</details>

<details>
<summary><b>The API log says "TRUSTED_PROXY_SECRET is not set"</b></summary>

<br>

The API cannot tell visitors apart behind the Worker, so everyone shares one sign-in allowance. Set the secret on both sides as in [Rotating it](#secrets).

</details>

<details>
<summary><b>The deploy fails because the health check never passes</b></summary>

<br>

The API cannot reach MongoDB. Check Atlas *Network Access* (step 2) and the `MONGODB_*` secrets. `fly logs` shows the exact error.

</details>

<details>
<summary><b>Fly refuses a region "not included in the Free plan"</b></summary>

<br>

Some regions, including Mumbai (`bom`), need Pay As You Go. Use a Free plan region (run `fly platform regions`) or change plans in the Fly dashboard.

</details>

<details>
<summary><b>Sign-in shows "Could not reach the Bandbook server"</b></summary>

<br>

The Worker could not reach Fly. Check `fly status -a bandbook-api` and `fly logs`; a failed deploy can leave the app without a running Machine.

</details>
