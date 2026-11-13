# LendLoop

**Borrow what you need. Lend what you don't.** A neighbourhood tool-lending board: neighbours list tools, request to borrow them for a date range, and get notifications and overdue reminders through n8n.

Stack: Next.js 16 (App Router) · Clerk · Convex · n8n · TypeScript

## Contents
1. [What it does](#what-it-does)
2. [Architecture](#architecture)
3. [Roles and access rules](#roles-and-access-rules)
4. [Automation with n8n](#automation-with-n8n)
5. [Security and data minimisation](#security-and-data-minimisation)
6. [Local setup](#local-setup)
7. [Environment variables](#environment-variables)
8. [Testing](#testing)
9. [What I would change for production](#what-i-would-change-for-production)

## What it does

| Area | Behaviour |
|---|---|
| Public page `/` | Name and tagline. Read-only list of available tools from Convex, showing **name and category only** (no owner details, no ids). "Sign in to lend or borrow" opens Clerk. |
| Browse tools `/tools` | All listed tools with availability ("Available" or "On loan until …"), filterable by category. Request to borrow for a date range. Owners show by first name, with a "Trusted Lender" badge. |
| My listings `/listings` | Create, edit and remove your own tools (name, category, condition, short description). |
| My requests `/requests` | Everything you asked to borrow, with status, an overdue flag, latest automation activity (for example "Reminder sent 2 days ago"), and cancel while pending. |
| Incoming requests `/incoming` | Requests for your tools: approve, decline, mark returned. |
| Admin `/admin` | All loans, mark lenders as Trusted Lender, and automation health: failed deliveries (with retry) and failed n8n runs. Admins can remove any listing from Browse tools. |

Loan lifecycle: `pending → approved (on loan) → returned`, or `pending → declined | cancelled`. A tool has at most one active loan. Loans last 1 to 30 days and cannot start in the past.

## Architecture

```
 Browser: Next.js App Router + Clerk UI
   │  Clerk session JWT ("convex" template), verified by Convex on every call
   ▼
 Convex  queries / mutations ── all access rules enforced here (convex/lib/auth.ts)
   │
   │ status change ─► outbox row (same transaction) ─► scheduled action
   │                                                     │ HMAC-signed POST, retries with backoff
   │                                                     ▼
   │                                    n8n  1. request notifications (webhook)
   │
   ▲ HMAC-signed HTTP: GET /n8n/overdue-loans · POST /n8n/reminders · POST /n8n/failures
   │
 n8n  2. overdue reminders (daily 09:00 UTC)   3. error handler (any failed run)
```

| Path | Contents |
|---|---|
| `convex/schema.ts` | Tables: users, tools, loans, outbox, automationEvents, automationFailures |
| `convex/lib/auth.ts` | `getViewer`, `requireViewer`, `requireAdmin`: the only place access is decided |
| `convex/tools.ts`, `convex/loans.ts`, `convex/admin.ts` | Public API used by the UI |
| `convex/notifications.ts` | Transactional outbox and delivery to n8n |
| `convex/http.ts`, `convex/automation.ts` | Signed endpoints for n8n, and their internal functions |
| `convex/lib/hmac.ts` | Signing and verification, shared logic for both directions |
| `app/`, `components/`, `lib/ui.tsx` | Next.js pages and UI |
| `proxy.ts` | Clerk middleware (Next.js 16 calls it Proxy): redirects signed-out visitors |
| `n8n/workflows/*.json` | Exported workflows |
| `docker-compose.yml` | Self-hosted n8n |

## Roles and access rules

Every rule is enforced in Convex functions. The UI only hides buttons for convenience, and `proxy.ts` only redirects signed-out visitors.

| Action | user | admin |
|---|---|---|
| See available tools (name, category) | yes, also when signed out | yes |
| Create a listing | yes | yes |
| Edit a listing | own only | own only |
| Remove a listing | own only, and not while on loan | any listing, any time |
| Request to borrow | any tool except their own; one open request per tool | same |
| Approve, decline, mark returned | requests for their own tools | requests for their own tools |
| Cancel a request | their own pending requests | their own pending requests |
| View all loans, set Trusted Lender, retry deliveries | no | yes |

- **Where the role comes from.** Roles are set on the server from the `ADMIN_EMAILS` Convex environment variable, and only for a verified email. They are re-evaluated at every sign-in. The client can never set a role.
- **Errors don't reveal what exists.** A missing record and someone else's record return the same error, so ids cannot be probed.
- **No double booking.** Approval checks that the tool is not already on loan. Convex mutations are serialisable transactions, so two concurrent approvals cannot both succeed.

## Automation with n8n

### 1. Request notifications (Convex → n8n)
1. **Trigger.** Every status change (request created, approved, declined, cancelled, returned) inserts an **outbox** row in the same mutation. The notification therefore cannot be lost or sent for a change that rolled back.
2. **Delivery.** A scheduled action signs the payload and POSTs it to the n8n webhook.
3. **Verification in n8n.** n8n checks the signature with a constant-time comparison and rejects anything else with `401`. It then sends the notification (a logged mock channel) and answers `{"ok": true}`.
4. **Explicit acknowledgement.** Convex counts a delivery only when n8n answers with that acknowledgement. While testing I found that n8n returns `200` with an empty body when a workflow crashes before its Respond node, so a bare `200` is not enough.
5. **Retries.** Failed deliveries retry after 30 s, 2 min, 10 min and 1 h. After the last attempt they are marked `failed`, shown on the admin page, and can be retried by hand.
6. **Idempotency.** The event id is `${loanId}:${event}`, and each event happens at most once per loan. n8n remembers recently notified event ids, so a retry after a lost response never messages a user twice.
7. **Payload.** It contains only what the message needs: event id and type, the recipient's first name and email, the tool name, and the dates and status.

### 2. Overdue reminders (n8n → Convex)
1. **Schedule.** Runs daily at 09:00 UTC. A "Run now" manual trigger exists for testing.
2. **Fetch.** A signed `GET /n8n/overdue-loans` returns loans past their end date, with only the fields a reminder needs. Each loan carries a `remindedToday` flag.
3. **Remind and write back.** n8n sends one reminder per loan not yet reminded today, then writes the result back with a signed `POST /n8n/reminders`.
4. **Idempotent write-back.** Convex derives the idempotency key itself from (loan, date, outcome), so HTTP retries or a second run on the same day record the reminder once.
5. **Visible in the app.** The reminder appears on the loan as "Reminder sent … ago".

### 3. Error handling
- **Retries.** Every HTTP node retries (3 tries, 5 s apart).
- **Error workflow.** Workflows 1 and 2 name workflow 3 as their error workflow. It logs the failure and reports it with a signed `POST /n8n/failures`. Failed runs then appear on the admin page; one record is kept per execution.
- **Convex side.** Failures there are visible too: failed outbox deliveries appear on the admin page and in the loan's activity.

## Security and data minimisation

**Authentication and authorisation**
- **Identity.** Clerk issues the JWT and Convex verifies it (`convex/auth.config.ts`). User records are keyed by the token identifier from the verified JWT.
- **Access rules.** Every function checks the viewer and the rules in the table above.

**Signed requests, both directions**
- **Algorithm.** HMAC-SHA256 over `${timestamp}.${METHOD}.${path}.${body}`, sent in the `X-LendLoop-Timestamp` and `X-LendLoop-Signature: sha256=<hex>` headers.
- **Replay and cross-endpoint protection.** Timestamps are accepted within a 5-minute window. Binding the method and path stops a captured signature being replayed on another endpoint.
- **Verification.** Comparisons are constant-time. A rejected request gets `401` with no detail; the reason goes to the server log only.
- **Separate secrets per direction:**
  - `CONVEX_TO_N8N_SECRET`: Convex signs, n8n verifies.
  - `N8N_TO_CONVEX_SECRET`: n8n signs, Convex verifies.

  A leak on one side cannot forge calls in the other direction.
- **Body limit.** Request bodies over 10 KB are rejected.

**Secrets**
- **Storage.** Secrets live only in environment variables: Convex deployment env, `n8n/.env` and `.env.local`.
- **Exported workflows.** They reference variable names (`$env.CONVEX_TO_N8N_SECRET`), never values. Example files hold placeholders only.

**Input validation**
- **Server-side checks.** Convex validators cover all arguments. The server also checks name and description length, real calendar dates, the date range and the maximum loan length.

**Data minimisation**
- **Public page.** Tool name and category only.
- **Other users.** They see a first name only. Emails are visible only to admins and to n8n, for addressing messages.
- **n8n payloads.** Only the fields each message needs. No user ids, no descriptions, and no borrower identity in owner messages.
- **Auditability.** Listings are soft-deleted so loan history stays auditable. Automation activity is recorded per loan.

## Local setup

Prerequisites: Node.js 20+, Docker (for n8n), and a free Clerk account.

### 1. Install
```bash
npm install
```

### 2. Clerk
1. Create an application in the Clerk dashboard.
2. Activate the **Convex integration** (Dashboard → Integrations → Convex), or create a JWT template named `convex`.
3. Copy the **Frontend API URL**, for example `https://your-app.clerk.accounts.dev`. This is `CLERK_JWT_ISSUER_DOMAIN`.
4. Copy the publishable and secret keys into `.env.local` (see `.env.example`).

### 3. Convex
```bash
npx convex dev            # choose a local deployment: n8n must be able to reach it
```
In a second terminal:
```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://your-app.clerk.accounts.dev
npx convex env set ADMIN_EMAILS you@example.com
npx convex env set CONVEX_TO_N8N_SECRET "$(openssl rand -hex 32)"
npx convex env set N8N_TO_CONVEX_SECRET "$(openssl rand -hex 32)"
npx convex env set N8N_NOTIFY_WEBHOOK_URL http://localhost:5678/webhook/lendloop-request
```

A local Convex deployment serves HTTP actions at `http://127.0.0.1:3211`. With a cloud deployment, n8n needs a public URL (n8n Cloud or a tunnel), because Convex cloud cannot call `localhost`.

### 4. n8n
```bash
cp n8n/.env.example n8n/.env      # use the same two secret values as in Convex
                                  # CONVEX_SITE_URL=http://host.docker.internal:3211
docker compose up -d
docker compose exec n8n n8n import:workflow --separate --input=/workflows
docker compose exec n8n n8n publish:workflow --id=LLrequestNotify1
docker compose exec n8n n8n publish:workflow --id=LLoverdueRemind1
docker compose exec n8n n8n publish:workflow --id=LLerrorHandler01
docker compose restart n8n
```
You can also import the three files from `n8n/workflows/` in the editor at http://localhost:5678 and publish each one. The workflows keep their ids on import, so the error-workflow setting already points at "LendLoop: error handler". If your import assigns new ids, select it again under each workflow's Settings → Error workflow.

### 5. Run
```bash
npm run dev     # http://localhost:3000
```
Sign in with the email listed in `ADMIN_EMAILS` to see the Admin page. To see a reminder without waiting for a loan to become overdue, open "LendLoop: overdue reminders" and use **Run now**.

## Environment variables

| Where | Variable | Purpose |
|---|---|---|
| `.env.local` | `NEXT_PUBLIC_CONVEX_URL`, `CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_SITE_URL` | Written by `npx convex dev` |
| `.env.local` | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Clerk keys |
| Convex env | `CLERK_JWT_ISSUER_DOMAIN` | Clerk issuer that Convex trusts |
| Convex env | `ADMIN_EMAILS` | Comma-separated admin emails (verified emails only) |
| Convex env | `CONVEX_TO_N8N_SECRET` | Signs Convex → n8n requests |
| Convex env | `N8N_TO_CONVEX_SECRET` | Verifies n8n → Convex requests |
| Convex env | `N8N_NOTIFY_WEBHOOK_URL` | n8n production webhook URL for notifications |
| `n8n/.env` | `CONVEX_TO_N8N_SECRET`, `N8N_TO_CONVEX_SECRET` | Same values as in Convex |
| `n8n/.env` | `CONVEX_SITE_URL` | Convex HTTP actions URL |
| `n8n/.env` | `N8N_ENCRYPTION_KEY` | Encrypts n8n credentials at rest |

## Testing

`npm test` runs unit tests for request signing (including a cross-check against Node's `crypto`, as the n8n Code nodes use) and the date rules.

I also verified against a local Convex backend and a real n8n 2.35.7 instance:

**Access rules.** Each of these was refused:
- editing someone else's listing
- borrowing your own tool
- past dates and loans over 30 days
- a duplicate request
- approving as the borrower
- cancelling or approving as a stranger
- approving twice
- removing a tool while it is on loan
- calling admin mutations as a user

Admin queries return nothing for non-admins.

**Signed endpoints.** Unsigned requests, a wrong secret, a stale timestamp, a signature made for another path and a tampered body were all rejected with `401`. Repeated reminder and failure write-backs were recorded once.

**End to end:**
1. **Notifications.** A request and its approval reached n8n with valid signatures, and the activity appeared on the loan. Deliveries that failed while n8n was unconfigured were retried and delivered later.
2. **Duplicates and signatures in n8n.** Sending the same event twice notified once. An unsigned request got `401` from n8n.
3. **Overdue reminders.** The workflow found the overdue loan, sent the reminder and wrote it back. A second run that day sent nothing.
4. **Error handler.** A workflow crash triggered the error workflow, and the failure appeared on the admin page.

## What I would change for production
- **Notifications.**
  - Use a real channel (transactional email through SES or Resend) with per-user preferences and unsubscribe.
  - Use the user's local timezone for due dates and reminder times.
- **Secrets.**
  - Rotate secrets by accepting two active secrets during a rotation window.
  - In n8n, move secrets from `$env` to n8n credentials or an external secrets store, and set `N8N_BLOCK_ENV_ACCESS_IN_NODE=true`.
- **n8n.**
  - Run in queue mode with Postgres, pin and patch the version, serve over HTTPS only, and restrict webhook access by IP.
  - Keep notification de-duplication in a database rather than workflow static data.
- **Roles and audit.**
  - Manage roles in Clerk (organisation roles or public metadata synced by a verified Clerk webhook) instead of an env list.
  - Keep an audit log of admin actions.
- **Scale.**
  - Paginate lists.
  - Denormalise tool availability instead of looking up the active loan per tool.
  - Rate-limit mutations (for example the Convex rate-limiter component).
- **Observability.**
  - Sentry in Next.js and Convex log streams to Datadog.
  - Alerts when failed deliveries or failed n8n runs are above zero.
- **Privacy.**
  - A retention policy (for example, anonymise loans after 12 months).
  - Data export and deletion on request.
- **Tests.**
  - `convex-test` suites for every function.
  - Playwright end-to-end tests in CI.
