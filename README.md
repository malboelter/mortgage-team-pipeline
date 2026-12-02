# Mortgage Pipeline

A small, self-hosted pipeline and referral-partner CRM for a **mortgage team** (one loan officer, one loan officer assistant, one processor). It runs on **Cloudflare Workers + D1** with **Microsoft Entra ID** sign-in, and it is built to sit next to a loan origination system such as Arive: loan updates arrive by webhook and the board, to-dos and email helpers are built on top of them.

> **This is not a product for sale.** It is a source-code example shared as-is under the MIT license, with no support and no warranty. It was extracted from an internal tool; everything company- or person-specific has been removed or replaced with configuration. **All sample data in this repository is fictional** (people, emails, phone numbers, addresses, partners, lenders, servicers). Any resemblance to real people or companies is coincidental. Do not put real borrower data anywhere you have not secured it and are not allowed to store it.

## Screenshots

These images were taken from a local run of this repository using only the fictional demo seed (`schema/seed-demo.sql` and, for partner stats and closed-loan history, `schema/vouchers-example.sql`). They show the default example team (Example Mortgage Co., Sample Team, Alex Morgan, Sam Rivera, and Pat Kim). **All names, emails, phone numbers, addresses, partners, lenders, and loan figures in these screenshots are made up.**

> **This is not a product for sale.** It is a source-code example shared as-is under the MIT license, with no support and no warranty. **All sample data in this repository is fictional.** Any resemblance to real people or companies is coincidental.

![Today view with to-dos and calendar](docs/screenshots/today.png)
*Today — open to-dos, a Chicago-time calendar, and a year-to-date closed-volume snapshot.*

![Pipeline board, Loans In Process](docs/screenshots/pipeline.png)
*Pipeline — the live board, here on Loans In Process, with stage counts across the other tabs.*

![Referral Partners tab](docs/screenshots/referral-partners.png)
*Referral Partners — who has sent business, closed volume, and last close date (from the optional funded-loan / vouchers data).*

![Closed Loans with post-close action items](docs/screenshots/closed-loans.png)
*Closed Loans — funded loans with post-close action items such as the day-after email, first-payment email, six-month check-in, and anniversary.*

![Today calendar swim lanes](docs/screenshots/calendar.png)
*Calendar — the loan officer assistant and loan officer calendars for the day, with times in America/Chicago.*

![Weekly Tracker](docs/screenshots/weekly-tracker.png)
*Weekly Tracker — shared team activity for the week (face-to-face, calls, thank-you cards, and more) against goals.*

![Weekly Scorecard](docs/screenshots/scorecard.png)
*Scorecard — a weekly view of activity, applications, closings, and volume.*

![CRM client list](docs/screenshots/crm.png)
*CRM — every client (people, not loans), with search, tags, and duplicate review.*

## What it does

- **Pipeline board.** Loans grouped into tabs (Applications Sent, Pre-Approvals, Loan Setup, Loans In Process, Construction, Closed, Hold, Refi, Dead, Referral Partners). Arive stages map to tabs automatically and can be overridden by hand. Loan drawer with notes, milestone trackers (needs list, appraisal, title, HOI, CD, lock), co-borrower, buyer's agent, servicer info.
- **Today view.** Persistent to-dos by owner (assistant / loan officer / processor / team), smart alerts, post-close action items (day-after email, first-payment email, 6-month check-in, yearly anniversaries, birthdays), "Remind me later".
- **Weekly Tracker and Weekly Scorecard.** Goal-based weekly tracking of partner touches, calendar-derived closings and closed volume.
- **CRM tab.** Past clients, import (CSV/XLSX), duplicate detection and merge, partner list with aliases, exclusions and "no follow-up" flags.
- **Email helpers (never sends).** Template emails with merge fields, "Write Email" drafting via Workers AI, per-sender voice/signature, and "Create Outlook Draft" through Microsoft Graph (drafts only; a person always presses Send).
- **Post-close.** First-payment email with servicer directory, review-request link slots, birthday and anniversary notes.
- **Optional integrations.** A read-only second D1 of funded loans ("vouchers") for closed-loan history, partner stats and refi alerts; `/api/sync/*` endpoints that external jobs you run yourself can POST to (Outlook metadata, rate sheets, smart alerts, birthdays).

Everything about *who the team is* comes from configuration (see below), so the same code can be deployed for any three-person team.

## Stack

- Cloudflare Workers (plain ES modules, no framework) and D1 (SQLite)
- Workers AI binding for the optional email-writing helpers
- A single-page UI assembled from `scripts/*.js` + `scripts/*.css` + `templates/*.txt` by `scripts/build-ui.cjs` into `src/ui.js`
- Microsoft Entra ID (OAuth code flow with PKCE) and HMAC-signed session cookies; fail-closed email allowlist

## Setup

Requirements: Node 20+, a Cloudflare account, a Microsoft Entra tenant where you can register an app.

```bash
npm install

# 1. Create the D1 database and copy its id into wrangler.jsonc ("YOUR_D1_DATABASE_ID")
npx wrangler d1 create mortgage-pipeline

# 2. Edit wrangler.jsonc: ALLOWED_EMAILS, AZURE_TENANT_ID and the team/company vars (table below)

# 3. Create the schema: schema.sql first, then every migration in order
npm run db:schema:remote
npm run db:migrate:remote        # applies schema/migrations/*.sql in order, once (see note)

# 4. Secrets
npx wrangler secret put SESSION_SECRET            # openssl rand -hex 32
npx wrangler secret put AZURE_CLIENT_ID
npx wrangler secret put AZURE_CLIENT_SECRET
npx wrangler secret put ZAPIER_WEBHOOK_SECRET     # if you use the Arive/Zapier webhook
npx wrangler secret put OUTLOOK_SYNC_SECRET       # only if you run external sync jobs

# 5. Build the UI bundle and deploy
npm run deploy
```

Migration note: `schema/schema.sql` is the baseline and `schema/migrations/002…039` build on it. Run each migration **once**, in file order, on a fresh database (SQLite has no `ADD COLUMN IF NOT EXISTS`). They are intentionally additive. The app also creates a few small helper tables lazily.

### Microsoft Entra app registration

1. Entra admin center → App registrations → New registration (single tenant).
2. Redirect URI (Web): `https://<your-origin>/api/auth/microsoft/callback`. Add the `http://localhost:8787/api/auth/microsoft/callback` URI too if you will test locally against Entra.
3. API permissions (delegated): `openid`, `profile`, `email`, `User.Read`. For "Create Outlook Draft" also `Mail.ReadWrite`, and `Mail.ReadWrite.Shared` if the assistant writes drafts in the loan officer's mailbox. Grant admin consent.
4. Create a client secret; store it with `wrangler secret put AZURE_CLIENT_SECRET`.

### Local development

```bash
cp .dev.vars.example .dev.vars        # set SESSION_SECRET; ENVIRONMENT=development enables DEV_BYPASS_USER
npm run db:schema:local && npm run db:migrate:local && npm run db:seed:local
npm run build:ui && npx wrangler dev
```

`npm run db:seed:local` loads fictional demo loans from `schema/seed-demo.sql` (they use the default `lo@/loa@/processor@example.com` team). With `ENVIRONMENT=development` and `DEV_BYPASS_USER` set, the sign-in screen offers a dev bypass; **never set these in production.**

```bash
npm run check    # rebuilds the UI and syntax-checks every module
npm test         # unit tests (plain node scripts, no framework)
```

## Configuration

Set in `wrangler.jsonc` → `vars` (non-secret) or as secrets. Defaults are fictional placeholders (`src/team.js`).

| Variable | Meaning |
|---|---|
| `ALLOWED_EMAILS` | Comma-separated sign-in allowlist. Empty = nobody can sign in. |
| `ADMIN_EMAILS` | Optional comma-separated admins. If unset, the assistant (`LOA_EMAIL`) is the admin. |
| `LO_EMAIL`, `LO_NAME`, `LO_TITLE` | The loan officer. Loans only show on the board when the LO, LOA and processor on the loan match the three team emails. |
| `LOA_EMAIL`, `LOA_NAME`, `LOA_TITLE` | The loan officer assistant. May write email as the loan officer ("Send As"). |
| `PROCESSOR_EMAIL`, `PROCESSOR_NAME`, `PROCESSOR_TITLE` | The loan processor. |
| `COMPANY_NAME`, `TEAM_NAME`, `APP_TITLE` | Branding strings used in the UI and email text. |
| `PUBLIC_ORIGIN`, `INTERNAL_EMAIL_DOMAIN` | Public URL, and the company email domain (never matched as a client). |
| `ARIVE_SUBDOMAIN` | Builds deep links `https://<subdomain>.myarive.com/app/loans/<id>`. |
| `APPLY_URL` | The loan officer's online-application link used in the "finish your application" email. |
| `GOOGLE_REVIEW_URL`, `ZILLOW_REVIEW_URL`, `FACEBOOK_REVIEW_URL` | Review links for the post-close emails. |
| `LO_VOUCHER_NAME` | Loan-officer name as it appears in the optional vouchers DB (default `LO_NAME`). |
| `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` | Entra app registration. |
| `SESSION_SECRET` | Signs session cookies. Secret. |
| `ZAPIER_WEBHOOK_SECRET` | Shared secret for `POST /api/webhooks/zapier` (header `X-Webhook-Secret`). |
| `OUTLOOK_SYNC_SECRET` | Shared secret for the optional `/api/sync/*` endpoints. |
| `ENVIRONMENT`, `DEV_BYPASS_USER` | Development only. |

Roles inside the app are `officer`, `assistant`, `processor` and `team` (stored on to-dos, calendar mailboxes, etc.).

### Webhook (loan updates)

`POST /api/webhooks/zapier` accepts a JSON body from Arive (through Zapier or any automation tool). Many field aliases are accepted; see `FIELD_ALIASES` in `src/webhook.js`. Loans whose LO/LOA/processor emails do not match the team are stored with `team_match = 0` and stay hidden.

### Optional: vouchers D1 (funded-loan history)

Uncomment the `VOUCHERS_DB` binding in `wrangler.jsonc` and point it at a D1 that has a `loans` table shaped like `schema/vouchers-example.sql`. The app only ever runs `SELECT` against it. Without it, the closed-loan history, partner closing stats and refi alerts are simply empty.

### Optional: external sync jobs (not included)

The original deployment ran a few small scripts outside the Worker (Outlook mailbox/calendar metadata sync, lender rate-sheet parsing, morning smart-alert classification). Those scripts are **not** part of this repository because they depend on private mailboxes and pricing. The Worker side is included: authenticate with `OUTLOOK_SYNC_SECRET` and POST to `/api/sync/outlook`, `/api/sync/rates`, `/api/sync/smart-alerts`, `/api/sync/birthdays`, `/api/sync/post-close`, `/api/sync/realtor-updates`. Rate snapshots use the lender keys `lender_a` and `lender_b`. Read the matching handlers in `src/index.js` for payload shapes.

## Project layout

```
src/            Worker modules (index.js is the entry point; team.js holds all team/company config)
src/ui.js       GENERATED by scripts/build-ui.cjs (do not edit by hand)
scripts/        UI sources: loan-dashboard.js, crm.js, weekly-tracker.js, CSS, build-ui.cjs
templates/      Example email templates (plain text, merge fields in [Brackets] and {{TOKENS}})
schema/         schema.sql, migrations/, seed-demo.sql (fictional), vouchers-example.sql
wrangler.jsonc  Worker config with placeholders
```

### Email templates and tokens

Templates in `templates/` are generic examples. `{{LO_FIRST}}`, `{{LOA_FIRST}}`, `{{PROC_FIRST}}`, `{{COMPANY}}`, `{{TEAM_NAME}}` and similar tokens are filled from the configuration when the page is served; `[First Name]`, `[Payment Date]`, `[Servicer Name]` etc. are merge fields filled per loan in the UI. They are written in the loan officer's voice and re-worded automatically when the assistant or processor sends. Edit them freely to match your own voice.

## Security notes

- Sign-in is a hard allowlist and fails closed. Review `ALLOWED_EMAILS` before deploying.
- Nothing in this repo sends email on its own. Drafts are created in Outlook or copied to the clipboard.
- Keep `.dev.vars` and all secrets out of git (see `.gitignore`).
- Mortgage data is sensitive (GLBA and state privacy rules may apply). You are responsible for how you deploy and operate this code.

## License

MIT. See [LICENSE](LICENSE).
