# Open Voucher

## Features

- **TypeScript** - For type safety and improved developer experience
- **TanStack Start** - SSR framework with TanStack Router
- **TailwindCSS** - Utility-first CSS for rapid UI development
- **shadcn/ui** - Reusable UI components
- **Convex** - Reactive backend-as-a-service platform
- **Turborepo** - Optimized monorepo build system

## Getting Started

Then, run the development server for an explicit region:

```bash
bun run dev:ie   # shared dev web + IE dev backend
bun run dev:ni   # shared dev web + NI dev backend
bun run dev:all  # shared dev web once + both dev backends
```

This will start:

- Shared dev website at [http://localhost:3001](http://localhost:3001) (routes for both `/app` and `/ni/app`)
- One-shot pushes to the selected Convex dev backend(s) (`convex dev --once --env-file <isolated>` from an isolated temporary project root with explicit `CONVEX_DEPLOYMENT=dev:<name>`; shared `.env.local` is never written)

`bun run dev` without a region is rejected. Regional commands preflight the Convex team (`thomas-collins`), project, deployment name, `ENVIRONMENT=development`, remote `REGION`, and remote bot identity (remote `TELEGRAM_BOT_TOKEN` must match the configured per-region token and resolve to the expected bot) before running any side effect. Child processes use sanitized environments; frontend children receive no credentials. Development tooling never writes shared env files or accepts production targets/deployment overrides.

## Project Structure

```
open-voucher/
├── apps/
│   └── web/         # Frontend (React + TanStack Start) on Cloudflare Workers
├── packages/
│   └── backend/     # Convex backend functions and schema
```

## Available Scripts

| Script | Description |
|--------|-------------|
| `bun run dev:ie` / `dev:ni` / `dev:all` | Start shared web + selected dev backend(s) |
| `bun run dev:web` | Shared web only (localhost:3001) |
| `bun run dev:server:ie` / `:ni` / `:all` | Safe one-shot dev backend push via `convex dev --once --env-file <isolated>` |
| `bun run push:dev:ie` / `:ni` / `:all` | Explicit one-shot dev backend push (isolated temp project root, no shared env file) |
| `bun run register-commands:dev:ie` / `:ni` | Preflight + register bot commands on selected dev deployment |
| `bun run webhooks:dev:ie` / `:ni` | Preflight + register dev webhook via `telegram:registerWebhook` |
| `bun run seed:dev:ie` / `:ni` / `:all` | Seed region-correct fixtures one image per command (idempotent; optional `--reset`, `--chat-id`) |
| `bun run build` | Production build (all packages) |
| `bun run check-types` | TypeScript across the monorepo |
| `bun run deploy:web` | Deploy **production** web worker |
| `bun run deploy:web:dev` | Build + deploy shared **dev** web worker |
| `bun run deploy:dev:ie` / `:ni` / `:all` | Build shared dev web once, deploy it, register selected dev bot commands |
| `bun run deploy:backend` | Deploy Convex **production** + register prod bot commands |
| `bun run deploy:backend:dev:ie` / `:ni` / `:all` | Preflight + register commands on selected dev deployment |
| `bun run deploy:all` | Production web + backend deploy |

Legacy ambiguous scripts (`dev`, `dev:server`, `dev:setup`, `seed:dev`, `deploy:dev`, `deploy:backend:dev`, `register-commands:dev`) fail with a message listing the explicit region command.

### Regional dev tooling configuration

| Region | Team / project | Dev deployment | `CONVEX_DEPLOYMENT` | Dev bot |
|--------|----------------|----------------|---------------------|---------|
| IE | `thomas-collins` / `open-voucher` | `fastidious-okapi-116` | `dev:fastidious-okapi-116` | `DEV_IE_TELEGRAM_BOT_USERNAME` (independently configured; no guessed handle) + `DEV_IE_TELEGRAM_BOT_TOKEN` |
| NI | `thomas-collins` / `open-voucher-ni` | `unique-hamster-81` | `dev:unique-hamster-81` | `@DunnesVoucherNIDevBot` + `DEV_NI_TELEGRAM_BOT_TOKEN` |

Tokens and usernames are read from the invoking process environment only; they are never written to `.env` files or printed. Preflight invokes the installed Convex CLI with Node and an isolated temporary env file (no Bun `bunx` autoload or repo `.env` deploy-key reads), reads `convex deployments` metadata from stderr, checks remote `ENVIRONMENT` and `REGION`, securely compares the captured remote `TELEGRAM_BOT_TOKEN` to the configured per-region token without exposing either, and calls Telegram `getMe` with that remote token. Any mismatch aborts before child commands run. Retry a failed target with its single-region command (for example `bun run seed:dev:ni`).

## Deployments

| Environment | Web | Convex | Telegram |
|-------------|-----|--------|----------|
| **Local** | `localhost:3001` | Dev deployment via one-shot regional push | Optional dev bot |
| **Dev** | `dev.openvouchers.org` (CF Worker `open-voucher-web-dev`) | Dev deployment | Separate **dev bot** (Doppler `dev`) |
| **Production** | `openvouchers.org` (CF Worker `open-voucher-web`) | Production deployment | Production bot (Doppler `prd`) |

The dev web worker is built with `VITE_DEPLOYMENT=dev` and always talks to the dev Convex deployment. The admin environment switcher is hidden on that host.

**Convex note:** the safe development commands run `convex dev --once --env-file <isolated>` from a disposable temporary project root symlinked to `convex/`, `src/` and `node_modules/`, so configure.ts env-file writes stay in temp and clean up; they never target a personal dev deployment, production, or the shared `.env.local`. Use `bun run push:dev:ni` or `bun run dev:server:ni` to push backend changes one-shot.

### Dev mini app (first-time setup)

1. **Cloudflare** — Deploy the dev worker once, then attach the custom domain:
   ```bash
   bun run deploy:web:dev
   ```
   In the Cloudflare dashboard: **Workers & Pages** → `open-voucher-web-dev` → **Settings** → **Domains & Routes** → add `dev.openvouchers.org`.

2. **Convex dev deployment + webhook** — Set deployment secrets outside this tooling, then register the development webhook for one region:
   ```bash
   ./manageWebhooks.sh ie
   ./manageWebhooks.sh ni
   ```
   The script refuses `dev`, `prd`, production and unknown targets. It preflights the region's dev deployment and bot identity, then calls `telegram:registerWebhook` using the deployment's configured token and webhook secret.

3. **BotFather** — On the selected dev bot, register the mini app URL (`https://dev.openvouchers.org/app` for IE, `https://dev.openvouchers.org/ni/app` for NI) and the bot username configured for IE dev.

4. **Bot commands** — After backend or command changes:
   ```bash
   bun run register-commands:dev:ie
   bun run register-commands:dev:ni
   ```
   Or build/deploy the shared dev website once and register both selected bots:
   ```bash
   bun run deploy:dev:all
   ```

### Day-to-day mini app development

```bash
# Push functions/schema one-shot to one dev Convex deployment
bun run push:dev:ni

# Terminal 2 — shared web (optional; serves IE and NI routes)
bun run dev:web

# When testing in Telegram on dev.openvouchers.org
bun run deploy:dev:ni
```

### Production deploy

Production deployment is separate from the development tooling and requires owner approval:

```bash
bun run deploy:all        # production web + convex deploy + prod commands
```

## Environment Setup

Secrets are managed in [Doppler](https://www.doppler.com/) and set on each Convex deployment separately. Development webhook tooling never reads Doppler, prints credentials or edits Convex env vars.

### Prerequisites

1. **Install Doppler CLI** — See [Doppler CLI documentation](https://docs.doppler.com/docs/install-cli)
2. **Login to Doppler:**
   ```bash
   doppler login
   doppler setup
   ```
3. A Google AI API key from [Google AI Studio](https://aistudio.google.com/app/apikey)
4. Telegram bot token(s) from [@BotFather](https://t.me/botfather) — use a **separate bot** for dev and production
5. A Convex account and project

### Required Secrets (in Doppler)

| Secret | Description | Get From |
|--------|-------------|----------|
| `TELEGRAM_TOKEN` | Telegram bot authentication | [@BotFather](https://t.me/botfather) |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Gemini API access | [Google AI Studio](https://aistudio.google.com/app/apikey) |
| `TELEGRAM_WEBHOOK_SECRET` | Webhook verification | Generate a random string |
| `ADMIN_PASSWORD` | Admin panel access | Set your own secure password |
| `CONVEX_WEBHOOK_URL` | Your Convex webhook URL | From Convex dashboard |

### Development Webhook Script

After deployment env vars are configured, register a development webhook for one explicit region:

```bash
./manageWebhooks.sh ie
./manageWebhooks.sh ni
```

The script refuses `dev`, `prd`, production and unknown targets. It preflights the selected dev deployment and bot identity, then calls `telegram:registerWebhook` through the region-explicit tooling.

### Register Telegram Bot Commands

| Environment | Command |
|-------------|---------|
| Dev | `bun run register-commands:dev:ie` / `bun run register-commands:dev:ni` |
| Production | `bun run deploy:backend` (runs after `convex deploy`) |

This enables the command menu in Telegram with:

- `/help` — Show help menu
- `/balance` — Check your coin balance
- `/donate` — Support the project

### Sample/Test Voucher Setup

To set up the sample voucher image shown to users:

1. Go to your [Convex Dashboard](https://dashboard.convex.dev)
2. Upload `config/sample-voucher.png` and `config/test-voucher.png` to Storage. Note the storage IDs.
3. Navigate to: **Functions**
4. Run the function: `settings.setSetting`
5. Arguments: `{"key": "sample-voucher-image", "value": "<storage-id>"}`
6. Run the function: `settings.setSetting`
7. Arguments: `{"key": "test-voucher-image", "value": "<storage-id>"}`

## Admin CLI Tools

### Message analytics

Classify and analyze inbound Telegram messages (known commands vs free text).

**Backfill intent tags** on existing messages (run after deploy):

```bash
bunx convex run messages:backfillMessageIntents
```

**Export unknown / free-text messages** for analysis:

```bash
# All unknown messages (all time)
bunx convex run messages:getUnknownInboundMessages

# Last 30 days only
bunx convex run messages:getUnknownInboundMessages --args '{"since": 1735689600000}'
```

View counts and browse unknown messages in the admin UI under **Messages** (`/admin/messages`).

## Backups

Daily backups of Convex table data and file storage (voucher images) can be run locally via the included backup script.

### Running a Backup

```bash
# Backup dev deployment
./scripts/backup.sh dev

# Backup production deployment
./scripts/backup.sh prd
```

Backups are saved to `~/backups/open-voucher/` with human-readable names like:

- `open-voucher-backup-dev-2026-05-04.zip`
- `open-voucher-backup-prd-2026-05-04.zip`

Logs are written to `~/backups/open-voucher/logs/backup-YYYY-MM-DD-{dev|prd}.log`.

### Automated Daily Backups

Add to your crontab (`crontab -e`). Make sure `PATH` includes your Node.js binaries:

```cron
0 3 * * * /path-to-script prod
```

- Runs daily at **03:00 UTC**
- Keeps **7 days** of backups and logs (older ones auto-deleted)
- Includes all table data and file storage images

## Ban Rules

### Reporter Ban

If a user reports **3 or more of their last 5 claims**, they get banned for abuse.

### Uploader Ban

If **3 or more of an uploader's last 5 uploads** are reported as not working, they get banned. Reports from banned users are ignored to prevent retaliatory bans.

## Rate Limits

| Action | Limit |
|--------|-------|
| Reports | 1 per day |
| Uploads | 10 per 24 hours |
| Claims | 5 per 24 hours |

## Seed dev data

`bun run seed:dev:ie` and `bun run seed:dev:ni` seed their own dev Convex deployments with fixed, identifiable fixtures:

- IE (`fastidious-okapi-116`): 7 EUR vouchers (`2707169469301`-`2707169469307`) across existing offers/statuses.
- NI (`unique-hamster-81`): 5 GBP fixtures (`2707999000001`-`2707999000005`) all £10 off £50, the only confirmed NI offer.

Each command preflights the deployment and bot before writing. Fixtures run as one command per image (each argv entry is validated below the Linux 128 KiB limit) and split image payloads per fixture. The seed action validates currency/offer against the deployment region, uploads images only for missing barcodes, reuses existing storage ids, and skips duplicate rows, so reruns add no duplicate stock. `--reset` clears and re-seeds only that region's fixture barcodes via an explicit clear command; a failed multi-region run can be retried with the single-region command.

Flags: `--region <ie|ni|all>` (required), `--chat-id <id>` (defaults to `DEV_TELEGRAM_CHAT_ID` on the deployment), `--reset`. `--deployment` and production targets are rejected.

## Todo

- [ ] update landing page with faq
- [ ] cron job to clean up old vouchers and failed uploads

## Community

This project is open source under the AGPL-3.0 license. Contributions are welcome!

- [Contributing Guide](./CONTRIBUTING.md)
- [License](./LICENSE)

Please open an issue for bug reports or feature requests.
