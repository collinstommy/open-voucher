# Open Voucher

## Features

- **TypeScript** - For type safety and improved developer experience
- **TanStack Start** - SSR framework with TanStack Router
- **TailwindCSS** - Utility-first CSS for rapid UI development
- **shadcn/ui** - Reusable UI components
- **Convex** - Reactive backend-as-a-service platform
- **Turborepo** - Optimized monorepo build system

## Getting Started

Run `bun install`, then choose one development command:

```bash
bun run dev       # Ireland
bun run dev:ni    # Northern Ireland
```

Turbo starts Vite at [localhost:3001](http://localhost:3001) and runs `convex dev` for the selected project. Convex watches backend changes, generates types, checks TypeScript and syncs changes automatically. Sign in to Convex when prompted. Keep Telegram credentials on the deployment.

The web app in `apps/web` serves the landing page, Mini Apps and admin. The URL selects the region. The command selects which backend watches your changes.

| Region | Mini App | Admin | Convex project | Development deployment |
|---|---|---|---|---|
| Ireland | `/app` | `/admin` | `open-voucher` | `fastidious-okapi-116` |
| Northern Ireland | `/ni/app` | `/ni/admin` | `open-voucher-ni` | `unique-hamster-81` |

`bun run dev:web` starts Vite alone. `bun run dev:server` and `bun run dev:server:ni` start the respective backend watchers alone.

The backend scripts pass `packages/backend/ie.env` or `ni.env` to the Convex CLI. Each file contains only a development deployment name. Convex can update its ignored `.env.local` when you switch regions. The scripts explicitly select a project on every run.

On `localhost:3001`, the Mini App signs in as the account identified by `DEV_TELEGRAM_CHAT_ID` on the selected development deployment. That account must already exist. Convex reads `REGION`, `ENVIRONMENT` and `JWT_JWKS` by name when loading auth configuration. Both regions can use the same JWT key pair (`JWT_PRIVATE_KEY`, matching `JWT_JWKS`, `JWT_KEY_ID`); token region/environment claims keep the deployments isolated.

## Deployments

`bun run deploy:web:dev` publishes the website to `dev.openvouchers.org` for testing in Telegram. It builds with `VITE_DEPLOYMENT=dev` and updates the `open-voucher-web-dev` Cloudflare Worker. Both regions use that Worker. The local Vite server needs no deployment.

`bun run deploy:all` is the combined production command. It requires release approval and stops before deployment while NI production endpoints are unset. Once configured, it runs `convex deploy` for Ireland and Northern Ireland in sequence, then builds and publishes the website once. Convex uses each selector to identify the project and deploys to that project's production deployment. A failure stops subsequent steps. Earlier steps are not rolled back.

`bun run deploy:backend` covers both production backends. `bun run deploy:ni` deploys the Northern Ireland production backend only. `bun run deploy:web` publishes the shared production website. Telegram registration is separate; for NI production run `bun run webhooks:prod:ni` and `bun run register-commands:prod:ni`.

## Environment Setup

Secrets are managed in [Doppler](https://www.doppler.com/) and set on each Convex deployment separately.

### Prerequisites

1. Install the [Doppler CLI](https://docs.doppler.com/docs/install-cli).
2. Log in to Doppler:
   ```bash
   doppler login
   doppler setup
   ```
3. A Google AI API key from [Google AI Studio](https://aistudio.google.com/app/apikey)
4. Telegram bot tokens from [@BotFather](https://t.me/botfather). Use a separate bot per region and environment.
5. A Convex account with access to the selected project

### Required Secrets (in Doppler)

| Secret | Description | Get From |
|--------|-------------|----------|
| `TELEGRAM_TOKEN` | Telegram bot authentication | [@BotFather](https://t.me/botfather) |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Gemini API access | [Google AI Studio](https://aistudio.google.com/app/apikey) |
| `TELEGRAM_WEBHOOK_SECRET` | Webhook verification | Generate a random string |
| `ADMIN_PASSWORD` | Admin panel access | Set your own secure password |
| `CONVEX_WEBHOOK_URL` | Your Convex webhook URL | From Convex dashboard |

### Development bots

Set the Mini App URL in BotFather to `https://dev.openvouchers.org/app` for IE or `https://dev.openvouchers.org/ni/app` for NI. Set `TELEGRAM_BOT_TOKEN` on the corresponding Convex development deployment. IE expects `@DEVDunnesVoucherBot`. NI expects `@DunnesVoucherNIDevBot`.

Run these from `packages/backend` when configuring the bot or changing its commands. The Convex actions check bot identity before registration.

```bash
bun run webhooks:dev
bun run register-commands:dev

bun run webhooks:dev:ni
bun run register-commands:dev:ni
```

### Sample/Test Voucher Setup

To set up the sample voucher image shown to users:

1. Go to your [Convex Dashboard](https://dashboard.convex.dev)
2. Upload `config/sample-voucher.png` and `config/test-voucher.png` to Storage. Note the storage IDs.
3. Navigate to: **Functions**
4. Run the function: `settings.setSetting`
5. Arguments: `{"key": "sample-voucher-image", "value": "<storage-id>"}`. For NI use `sample-voucher-image-ni`.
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

From the repository root, `bun run seed:dev` seeds seven Irish EUR vouchers. `bun run seed:dev:ni` seeds seven Northern Ireland GBP vouchers with the same offers. Seeded vouchers use the deployment's currency and skip existing barcodes. Use `--reset` to replace the seeds or `--chat-id <id>` to override `DEV_TELEGRAM_CHAT_ID`.

## Todo

- [ ] update landing page with faq
- [ ] cron job to clean up old vouchers and failed uploads

## Community

This project is open source under the AGPL-3.0 license. Contributions are welcome!

- [Contributing Guide](./CONTRIBUTING.md)
- [License](./LICENSE)

Please open an issue for bug reports or feature requests.
