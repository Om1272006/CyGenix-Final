# CyGenix MVP

The exported screen designs remain the user interface. The server serves each screen at `/<screen-folder>` and resolves legacy in-screen links to the matching screen. A shared, fixed paper-texture stylesheet is injected across portal screens; both the stylesheet and texture use immutable browser caching so page navigation reuses the same assets. The behavior bridge supplies shared navigation and popup behavior; the business and contributor messaging screens are backed by the application database.

The project-wide CyGenix AI Advisor is available from the floating chat button and the AI analysis screen. Its company facts and behavior instructions are maintained in [`ai-assistant.md`](./ai-assistant.md). It uses the open-weight Llama 3.1 8B model through Cloudflare Workers AI; the free Workers plan currently includes 10,000 Neurons per day, after which requests fail until the daily reset. Check [Cloudflare's current pricing and limits](https://developers.cloudflare.com/workers-ai/platform/pricing/) before deployment. User prompts are sent to Cloudflare; do not enter credentials or confidential personal/payment information.

The backend currently supports:

- Business and contributor registration and sign-in.
- Requirement publication, applications, selection, submissions, and reviews.
- Direct connections to contributors with completed work, with profiles limited to completed project titles and categories. Portfolio eligibility means at least one completed CyGenix project; it is not an identity/KYC verification claim.
- Connected-only inboxes with persistent text messages and file sharing (10 MB maximum; downloads are restricted to conversation participants).
- A responsive inbox that refreshes conversations periodically. It does not use a WebSocket or promise instant delivery.
- A database-backed business category catalog seeded idempotently from `category-seed.json` (16 categories, 149 subcategories, and 343 listed problems). Published-template counts come only from published database templates.

The category catalog is available without sign-in at `GET /api/categories` (`?q=` searches category, subcategory, and problem text; `?category_id=` filters a category). Category management has no admin UI: write endpoints under `/api/admin/` require the server-side `CYGENIX_CATEGORY_ADMIN_TOKEN` as a Bearer token. Configure a long, unique secret in the deployment secret manager; do not expose it in browser code. Supported endpoints create/update/deactivate categories, subcategories, and problems, manage custom options, and create/publish/archive templates.

The business discovery flow drills down from category to subcategory to a specific problem. Its template gallery shows only published templates attached to that exact problem; each template opens a data-driven preview modal over the same gallery, and empty galleries offer the related requirement/AI/contributor paths.

For local visual testing only, set `CYGENIX_ENABLE_SAMPLE_TEMPLATES=1` outside production. This adds two visibly labeled sample cards to every active problem gallery. The flag is ignored when `NODE_ENV=production`; leave it unset or `0` for normal runs.

The Find Contributors flow offers direct connect or requirement posting. Each contributor card opens the detailed profile page or starts an inbox conversation. Demo profile chats are browser-local previews and are not delivered to a real person; real contributors use persistent, connected-only conversations. Notification popups stay over the current screen, and portal sign-out is available from the account menu or sidebar.

## Run locally

Requires Node.js 22.13+; the backend uses Node's built-in HTTP server and SQLite modules, with no npm dependencies. Node 22 currently marks `node:sqlite` experimental; pin and validate your runtime, or replace it with a supported managed database before launch.

```powershell
npm start
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000) for the original welcome page. Data is stored in `data/cygenix.sqlite3`. To use another database path, set `CYGENIX_DATABASE`. To change the local port, set `CYGENIX_PORT` or `PORT`.

Run the API and end-to-end workflow tests with:

```powershell
npm run check
```

## Production configuration

Do not run this server directly on the public internet. Deploy it behind a TLS-terminating reverse proxy or managed HTTPS platform. Set `NODE_ENV=production`; production mode binds to `0.0.0.0`, enables secure session cookies, and adds HSTS. Copy `.env.example` as a starting point and set at least:

- `PORT` or `CYGENIX_PORT`: listening port.
- `CYGENIX_DATABASE`: a persistent, backed-up SQLite file on writable storage.
- `CYGENIX_ALLOWED_ORIGINS`: comma-separated public origins allowed to call mutation endpoints.
- `CYGENIX_SECURE_COOKIE=1` and `CYGENIX_HSTS=1`: explicit HTTPS-only cookies and HSTS when TLS is required.
- `CYGENIX_RATE_LIMIT_MAX` and `CYGENIX_RATE_LIMIT_WINDOW_MS`: in-memory API request limits. Replace or supplement this per-instance limiter with edge or shared-store rate limiting for multi-replica deployments.
- `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`: Cloudflare Workers AI credentials. Create a Workers AI API token with Workers AI read/edit permissions; keep it only in `.env` locally or the deployment secret manager.
- `CYGENIX_AI_MODEL` (defaults to `@cf/meta/llama-3.1-8b-instruct`), `CYGENIX_AI_RATE_LIMIT_MAX`, and `CYGENIX_AI_RATE_LIMIT_WINDOW_MS`: model and per-IP chat limits.
- `CYGENIX_CATEGORY_ADMIN_TOKEN`: long, unique Bearer token required for category administration API writes. If unset, category management writes are disabled.

For local development, copy `.env.example` to `.env`, add your Cloudflare account ID and token, then run `npm start`. The `.env` file is ignored by Git. Without provider credentials, the AI chat responds with a setup message rather than pretending to generate an answer.

The `/health` endpoint verifies database connectivity and is suitable for liveness checks. Run periodic backups of the SQLite database and keep both the database and deployment data outside the public document root. The process handles `SIGINT` and `SIGTERM` with a bounded graceful shutdown.

## MVP boundaries

This is a functional MVP, not a production launch. It does not process payments, escrow, credit purchases, contributor payouts, tax invoices, KYC/identity checks, or admin moderation. The AI Advisor requires Cloudflare Workers AI credentials and is subject to the provider's free quota and rate limits; its instructions are a prompt, not custom model training. Voice and video calls remain disabled until a calling provider is configured. File uploads are stored in the application database; configure storage and retention limits appropriate to the deployment before launch. The exported screens still load Tailwind from its CDN; bundle and self-host the generated CSS before public release. Budget values are proposals only; no money moves. Some non-messaging screens still contain static sample content.

Before a public launch, move to a production deployment architecture and complete security and operational work: HTTPS and secure cookie configuration, CSRF and rate limiting, email verification and account recovery, migrations/backups/monitoring, privacy and retention policies, abuse controls, and provider-backed payment/KYC/AI integrations with their required compliance reviews. Do not expose the development server directly to the public internet.

The database, authentication flow, and web application are intended as an MVP foundation only. Keep real provider credentials in the deployment platform's secret manager; do not put them in the browser or source tree.
