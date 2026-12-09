# CyGenix MVP

The original exported screen designs remain the user interface. The server serves each existing `code.html` screen at `/<screen-folder>` and resolves legacy in-screen links to the matching exported screen. It adds a small behavior bridge at response time; the source HTML, CSS classes, layout, and design files are not changed.

The connected backend currently supports account creation, sign-in, and requirement publication from the existing screens:

1. A business owner or contributor creates an account and signs in.
2. A business publishes a requirement using the original requirement form.
3. Authenticated application, selection, submission, and review endpoints are available for the workflow backend, but those screens still contain static sample content and are not yet wired to these endpoints.

The behavior bridge also resolves category → subcategory → template navigation, contributor profiles, and requirement workspaces to the matching exported screens. The Notifications sidebar item is replaced by Messages, the bell opens the designed notification popup, and message links open the business or contributor message-centre screen. Sign-out is available from the account menu (or the portal sidebar when needed). These navigation changes do not edit the exported screen designs.

## Run locally

Requires Node.js 22.13+; the backend uses Node's built-in HTTP server and SQLite modules, with no npm dependencies. Node 22 currently marks `node:sqlite` experimental; pin and validate your runtime, or replace it with a supported managed database before launch.

```powershell
npm start
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000) for the original welcome page. Data is stored in `data/cygenix.sqlite3`. To use another database path, set `CYGENIX_DATABASE`. To change the local port, set `CYGENIX_PORT` or `PORT`.

Run the API and end-to-end workflow tests with:

```powershell
npm test
```

## MVP boundaries

This is a functional MVP, not a production launch. It does not process payments, escrow, credit purchases, contributor payouts, tax invoices, KYC/identity checks, AI analysis, file uploads, live messaging, or admin moderation. The message-centre pages are connected by navigation but still show static sample conversations. Budget values are proposals only; no money moves. Existing screen mock data is retained as designed; only account creation, sign-in, and requirement publication are currently wired to the backend.

Before a public launch, move to a production deployment architecture and complete security and operational work: HTTPS and secure cookie configuration, CSRF and rate limiting, email verification and account recovery, migrations/backups/monitoring, privacy and retention policies, abuse controls, and provider-backed payment/KYC/AI integrations with their required compliance reviews. Do not expose the development server directly to the public internet.

The database, authentication flow, and web application are intended as an MVP foundation only. Keep real provider credentials in the deployment platform's secret manager; do not put them in the browser or source tree.
