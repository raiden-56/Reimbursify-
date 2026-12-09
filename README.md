# Reimbursify

Smart reimbursement and expense management for Indian organizations and teams.

**Capture receipt → understand the expense → check eligibility → generate claim → submit → approval → reimbursement → payment confirmation.**

Employees photograph or upload a receipt. Reimbursify reads it with OCR, fills in the claim, checks it against the organization's policy, and routes it through approval to finance. Finance records the payment with its UTR. At every step the employee can see who the claim is waiting on and for how long.

---

## Quick start

Requirements: Node 20+ (tested on 24), Docker (for PostgreSQL).

```powershell
npm install
npm run setup      # starts Postgres in Docker, runs migrations, loads demo data
npm run dev        # API on :4100, web app on :5280
```

Open http://localhost:5280.

> Ports 4100 and 5280 were chosen to avoid clashing with other local projects. Change them in `apps/api/.env` (`PORT`, `APP_URL`) and `apps/web/vite.config.ts`.

If `npm install` reports skipped install scripts (npm 11), the needed ones are already approved in `package.json` → `allowScripts`. Run `npm rebuild @prisma/engines prisma esbuild sharp` if Prisma or Vite can't find their binaries.

### Demo accounts

Every demo account uses the password **`Demo@12345`**. All demo organizations are flagged `isDemo` and the UI labels them as sample data. Nothing is paid or sent to a bank.

| Role | Email |
|---|---|
| Employee | `priya@demo.reimbursify.test` (also a member of a second org, to show org switching) |
| Employee | `rohan@demo.reimbursify.test`, `kavya@…`, `farhan@…` |
| Manager | `arjun@demo.reimbursify.test` (approval limit ₹50,000; escalates to Sanjay) |
| Finance | `vikram@demo.reimbursify.test`, `meera@…` |
| Organization admin | `ananya@demo.reimbursify.test` |
| Platform (super) admin | `admin@reimbursify.test` (no organization) |

Sample receipts for testing uploads are in `samples/receipts/` as PNG photos and digital PDFs. Regenerate them with `npx tsx src/dev/generateSamples.ts` from `apps/api`.

Re-seed the demo data at any time with `npm run db:seed`. It only replaces demo organizations and users.

### Hosted demo (GitHub Pages)

**https://raiden-56.github.io/Reimbursify-/** is a static, read-only build of the web app. GitHub Pages can't run the API or database, so this build (`VITE_DEMO=1`) answers API calls in the browser from a snapshot of the seeded demo data in `apps/web/public/demo/`. Sign in with any demo account above. Browsing, search, filters, org switching, receipt previews and the policy assistant's suggested questions work. Anything that would change data (submitting, approving, uploading, exports) shows a "read-only demo" message instead of pretending to succeed.

- Every push to `main` rebuilds the site (`.github/workflows/pages.yml` → `gh-pages` branch).
- To refresh the snapshot after changing the seed, run the API, then: `npm run db:seed` and `npx tsx src/dev/recordDemo.ts` (from `apps/api`). Commit `apps/web/public/demo/`.
- Build and preview it locally with `npm run build:demo -w @reimbursify/web` and `npm run preview:demo -w @reimbursify/web` (http://localhost:5290/Reimbursify-/).

### Connecting a hosted API later

Build the web app with `VITE_API_URL=https://your-api.example.com/api` (and without `--mode demo`). On the API, set `APP_URL` to the web app's origin for CORS. Sign-in keeps its refresh token in a `SameSite=Strict` cookie, so serve the web app and API from the **same site** (for example `app.example.com` and `api.example.com`, or one host with the API under `/api`). A `github.io` page talking to an API on another domain would lose the session on every reload.

---

## What's in the box

### Roles and screens

| Area | Screens |
|---|---|
| Public | Landing, Features, How it works, Pricing, Contact, Login, Register, Forgot / reset password, Email verification, Invitation acceptance |
| Employee | Dashboard, Capture (upload, drag-and-drop, live camera), Scan and review, Claims list, Claim detail with timeline, Manual and mileage claims, Check eligibility before spending, Expense reports, Receipt vault (gallery and table), Analytics, Notifications, Policy assistant, Recurring expenses, Policy, Profile, Settings (notifications, bank account, password, data export and deletion), Help and support |
| Manager | Overview, Pending approvals (bulk approve), Approval review (approve, partially approve, reject, request info, internal notes), Team (members, claims, analytics), Delegation and approval limit, Approval history |
| Finance | Overview, Verification and payouts, Record payment (UTR, proof upload), Settle initiated payments, Failed payments and retry, Payment history, Reconciliation, Reports and exports |
| Org admin | Overview, Employees and invitations, Departments, Teams, Roles and permissions, Reimbursement policies (rule editor and live tester), Categories, Approval workflow builder, Budgets, Payment settings (cycle, cut-off, mileage rates), Integrations, Audit log, Organization settings |
| Platform admin | Global dashboard, Organizations, Users, Subscriptions, Platform analytics, AI and OCR usage, System health, Support tickets, Global configuration (feature flags) |

### End-to-end workflows

| Workflow | How it works |
|---|---|
| A. Normal | Upload → OCR → review → eligibility → submit → manager → finance verify → payment recorded → reimbursed |
| B. Policy violation | The eligibility panel shows the limit and the eligible vs non-reimbursable split. The employee can still submit; the approver sees the findings. |
| C. Missing document | The approver requests info, the employee replies and attaches, and approval resumes at the same step |
| D. Partial approval | The approver (or finance) approves less with a mandatory reason. The employee sees the difference and why. |
| E. Payment failure | Finance records a failed payment with the bank's reason. Employee and finance are notified. Finance retries and records success. |
| F. Duplicate receipt | Matched on file hash, image similarity (dHash), invoice number, merchant, date and amount. The employee must explain before submitting; the approver sees the explanation. |

### Highlights

- **Receipt capture in a few taps.** Rear-camera capture with a framing guide and a fallback to the OS camera. Upload shows real byte progress. Each processing stage is persisted by the server and shown as it actually happens.
- **Honest AI.** Every extracted field carries its own confidence, and "not found" is shown as not found. Eligibility is labelled advisory everywhere. Approvers and finance make the decisions.
- **Eligibility before spending.** The same engine answers "would this be covered?" without creating a claim.
- **Deadline tracker.** Every claim shows who it's waiting on and for how long against the organization's SLA. Hourly reminders cover stale drafts, the monthly cut-off, slow approvals, late payments and recurring bills.
- **Policy assistant.** It is grounded in the organization's rules and the user's own claims only. Without an AI key it uses deterministic answers. With Gemini configured, the model may only answer from those facts.
- **India-ready.** INR with Indian digit grouping and DD Mon YYYY dates. GSTIN extraction with checksum validation. CGST/SGST/IGST. Configurable financial year (April default). NEFT/IMPS/RTGS/UPI with UTR references. IFSC validation and Indian mobile numbers. Tax is kept separate from eligibility.

---

## Architecture

```
packages/shared   Domain logic shared by API and web (pure TypeScript, unit-tested)
  eligibility.ts    Advisory policy engine (per-claim, monthly, annual limits; receipt, GST, purpose rules; submission window)
  duplicates.ts     Duplicate scoring (hash, perceptual hash, invoice, merchant similarity, date, amount)
  workflow.ts       Claim state machine, approval routing, 8-step timeline
  receiptParser.ts  OCR text → structured fields with per-field confidence; categorisation
  gst.ts            GSTIN checksum and state codes
  scheduling.ts     Payment cycles, mileage, SLA
  schemas.ts        Zod schemas used by API validation and web forms

apps/api          Express 5 + Prisma 6 + PostgreSQL
  prisma/schema.prisma   30 models; money stored as integer paise; every org-owned row carries orgId
  src/middleware/auth.ts JWT access tokens (15 min, memory only) + rotating httpOnly refresh cookie with reuse detection
  src/services/          claims workflow, receipt pipeline (background queue), policy, assistant, documents (PDF/XLSX/CSV), scheduler
  src/services/ai/       OCR providers (Tesseract, PDF text layer) and extractors (rules, Gemini) behind interfaces
  src/routes/            auth, me, receipts, claims, approvals, finance, workspace, admin, platform, exports, public

apps/web          React 19 + Vite + MUI 7 + Redux Toolkit / RTK Query + React Router 7 + Motion + RHF + Zod + Recharts + TanStack Table
  src/theme              Design tokens and MUI theme
  src/components         Shared UI: layout shell, data table, charts, timeline, scanner, money field
  src/features/<area>    Feature folders, each with its own api.ts (RTK Query injectEndpoints) and pages
```

Tailwind was left out on purpose. MUI's theme and `sx` cover the styling, and a second styling system would add weight without adding capability.

### Receipt pipeline

`upload → magic-byte validation → private storage → SHA-256 + perceptual hash → OCR (Tesseract for images, text layer for PDFs) → structured extraction (rules, or Gemini if configured; schema-validated) → duplicate check → READY / NEEDS_MANUAL`

- Runs on an in-process queue with retries. Receipts interrupted by a restart are re-queued on boot. For several API instances, swap in BullMQ or a managed queue behind `enqueueReceipt`.
- **HEIC** files are stored but can't be read locally. They need an AI provider or manual entry, and the UI says so. **Scanned PDFs** without a text layer go to manual entry too.
- The first Tesseract run downloads English language data (about 10 MB) into `apps/api/.tesseract-cache`.

### AI configuration (`apps/api/.env`)

| Variable | Default | Notes |
|---|---|---|
| `OCR_PROVIDER` | `tesseract` | Free and local. `none` disables image OCR. |
| `AI_PROVIDER` | `none` | `gemini` enables image-based extraction and AI-written assistant answers |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | `gemini-2.5-flash` | **Check the current model names, free-tier quotas and pricing in Google AI Studio before enabling.** These change often, and this build has not checked them. |

Keys are only read on the server. If AI is unavailable or fails, extraction falls back to the rules-based parser and the UI says so.

---

## Security and privacy

- Passwords are hashed with bcrypt (cost 12). Logins run in near-constant time and give the same error whether or not the email exists. Auth routes are rate limited.
- Access tokens live in memory only. Refresh tokens are rotating, httpOnly, `SameSite=Strict` cookies. Reusing a rotated token revokes the whole session family.
- Roles and permissions are checked on the server for every request, and membership is re-read each time so role changes and suspensions apply immediately.
- **Tenant isolation:** every query is scoped by `orgId`. Cross-tenant or unauthorised IDs return **404**, not 403, so they don't confirm the record exists. This is covered by `apps/api/test/access.test.ts`.
- Receipts are stored outside any public path and streamed only after authorisation, with `no-store` caching. File types are checked by content, not by name or MIME type.
- Bank account numbers are encrypted with AES-256-GCM. Finance sees only the last four digits.
- An audit log covers sign-ins, approvals, payments, policy and settings changes, and exports.
- CSV exports are protected against formula injection.
- Users can export their own data and delete their account. Claims are kept per the organization's retention setting.
- **Malware scanning:** a hook exists (`scanForMalware`) but no scanner is bundled. Files are recorded as `NOT_SCANNED`, not as clean.

Before production: set real secrets in `.env` (the API refuses the placeholder encryption key when `NODE_ENV=production`), serve over HTTPS, and plug in an email provider and object storage.

---

## Testing

```powershell
npm test                 # shared domain tests + API tests
npm run typecheck        # all workspaces
npm run build            # production build of the web app
```

- `packages/shared/test`: eligibility, duplicates, GSTIN, receipt parsing, workflow, money/dates. Runs without a database.
- `apps/api/test/unit.test.ts`: file sniffing, encryption, CSV safety. No database needed.
- `apps/api/test/access.test.ts`: authentication, role access and tenant isolation over HTTP. **Needs Postgres running with the demo seed.**

---

## Integrations and honest limitations

- **Integrations** (Gmail, Outlook, Slack, Teams, Drive, OneDrive, Zoho Books, Tally): the architecture and admin UI are in place. "Request connection" records intent only, because no OAuth apps are configured, and nothing is simulated. CSV and Excel accounting exports work today.
- **Payments** are recorded by hand (method, UTR, date, proof). There is no bank API integration, and the app never claims money moved on its own.
- **Email** is written to the `EmailOutbox` table and the console (the `log` provider). Add an SMTP or SES provider behind `EmailProvider` in `src/lib/notify.ts`. In development, verification, reset and invite links are shown in the UI and clearly labelled.
- **Feature flags** (platform admin → Global configuration) are enforced by the API and hide the matching UI. `emailReceiptForwarding` is reserved until an email integration exists.
- **Larger organizations:** admin dropdowns load the first 100 members. Add a member search endpoint for bigger tenants. Bulk reconciliation sends one request per payment.
- **Not yet built:** dark mode, i18n, a native mobile app, S3 storage driver, SSO.

## Scripts

| Command | What it does |
|---|---|
| `npm run setup` | Start Postgres, migrate, seed |
| `npm run dev` | API (watch) + web |
| `npm run db:seed` | Reload demo data |
| `npm run db:migrate` | Create/apply migrations |
| `npm run db:reset` | Drop and recreate the database (Prisma asks for confirmation) |
| `npm run db:down` | Stop Postgres |
