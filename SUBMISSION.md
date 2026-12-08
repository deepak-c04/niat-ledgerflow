# LedgerFlow — Submission

**Track:** Team 3 · Theme 6 · Workflow & Business Automation Agents

**Date:** 2026-12-08

**Hosted application:** Not currently deployed. The Worker was removed at the user's request on 2026-12-08; the D1 database is preserved and unchanged.

**Public source repository:** [github.com/deepak-c04/niat-ledgerflow](https://github.com/deepak-c04/niat-ledgerflow)

**Demo video:** [4:01 narrated recording](outputs/ledgerflow-demo.mp4), captured before Worker removal

## Problem statement

Finance teams need to verify supplier invoices against approved vendors and purchase orders, catch arithmetic errors and duplicates, and route exceptions to a human before a decision. This MVP demonstrates that workflow using synthetic data only. It does not initiate payments or write to a ledger.

## Solution

LedgerFlow accepts an invoice-review goal, shows a plan, and executes the following sequence:

1. Extract supplier, invoice, PO, date, currency, amount, bank-suffix, and confidence fields with server-side Workers AI.
2. Read the vendor and PO records from D1.
3. Deterministically check required fields, confidence, arithmetic, dates, vendor identity, tax ID, bank suffix, PO match/status/amount, and duplicates.
4. Ask the model for a short exception explanation, with a clearly marked deterministic fallback if that explanation call is unavailable.
5. Route flagged or low-confidence invoices to manager review. A manager or admin must provide a reason to approve, reject, or request information.

Every stage displays its tool, status, and observation in the UI. Each intake, analysis, role change, and human decision is recorded in the D1 audit trail.

## Agent tools and data

- **Cloudflare Workers AI:** `@cf/zai-org/glm-4.7-flash` runs only in the Worker. No API key is sent to the browser.
- **Cloudflare D1:** stores users, synthetic vendors, purchase orders, invoices, AI call counts, and audit events.
- **Deterministic rules engine:** calculates subtotal + tax, checks vendor/PO consistency, dates, duplicates, and confidence.
- **JWT authorization:** HS256 bearer tokens are checked against the active D1 account and role for every protected route. Passwords use salted PBKDF2-SHA-256 with 100,000 iterations.

Employee accounts can intake and analyze. Managers and admins can view audit history and decide. Admins can promote/demote roles. A runtime-only bootstrap code is required to create an admin when no active admin exists; open signups start as employees.

### Architecture

```mermaid
flowchart LR
  UI[Browser UI] -->|JWT| API[Cloudflare Worker]
  API --> AUTH[JWT verify + current D1 role]
  API -->|prompt with synthetic invoice text| AI[Workers AI]
  API -->|vendor / PO / duplicate reads| D1[(Cloudflare D1)]
  AI --> API
  D1 --> API
  API --> RULES[Deterministic checks]
  RULES --> ROUTE[Processed or escalated queue]
  ROUTE -->|manager/admin reason| AUDIT[(D1 audit trail)]
  API --> UI
```

## Reuse and attribution

The requested GitHub foundations were verified on 2026-12-08. [Docling’s repository license](https://github.com/docling-project/docling/blob/main/LICENSE) is MIT. [invoice2data’s repository license](https://github.com/invoice-x/invoice2data/blob/master/LICENSE.md) is MIT. Neither codebase was copied or adapted; both were read-only research references. No other team’s source was used.

## Setup

See [README.md](README.md) for prerequisites, local setup, secret handling, migrations, and deployment cost status. No password, JWT secret, API token, or account credential is included in the repository.

## Automated checks and actual evidence

The initial implementation checks on 2026-12-08 produced:

- `npm test`: **13 tests passed** across extraction parsing, deterministic rules, mutually exclusive queue counts, JWT signing/expiry/tampering, salted password verification, protected admin bootstrap, backend role enforcement, manager/admin decisions, and required audit reasons.
- `npm run typecheck`: passed with no TypeScript errors.
- `npm run build`: passed; Vite emitted the static app bundle.
- `npx wrangler d1 migrations apply ledgerflow-niat-20261208 --local`: 14 SQL commands executed; migration passed.
- `npx wrangler d1 migrations apply ledgerflow-niat-20261208 --remote`: 14 SQL commands executed; migration passed in the APAC D1 database.
- `npx wrangler deploy --dry-run`: passed; Wrangler resolved D1, Workers AI, and static asset bindings and packaged the Worker.
- Local Worker/D1 smoke check: health endpoint, first-admin bootstrap, synthetic sample seeding, employee audit denial, admin promotion, stale-JWT rejection, manager sign-in, and pre-analysis decision guard all passed.
- Local AI inference was not run: Wrangler reports that Workers AI is not supported by the local runtime. Live inference was verified on the deployed Worker using synthetic samples only.

## Deployment and live verification

Former Worker URL (removed): `https://ledgerflow-niat-20261208.laxmideepakc.workers.dev`

**Deployment status:** The Worker was removed at the user's request on 2026-12-08; no app is currently deployed. The D1 database `ledgerflow-niat-20261208` remains preserved and was not changed or deleted.

**Cost status before removal:** Cloudflare reported `standard` for both the account default and the Worker’s usage model. Current [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) says Standard is available to Workers Paid accounts, whose minimum is $5/month per account. The subscriptions API returned no entries, which is inconclusive; no-cost deployment was **not verified**, and possible paid metering remained unresolved. No billing, plan, or usage-model change was made.

Full live verification before Worker removal on version `c50814d7-085c-403c-b46f-47f3ab20055e`: health and auth; synthetic Oak & Ember and BluePeak extraction/explanation; deterministic total and bank-suffix flags; D1-backed duplicate escalation; first-admin bootstrap; employee registration and authorization denial; manager promotion; stale-token rejection; required decision reason; and a persisted audit event. The manager approved a clean invoice and requested information on an exception. No payment action exists.

After the recording, temporary test accounts and their 30 audit events were removed, and all four synthetic invoices were reset to pending. The bootstrap secret was deleted. The last deployed Worker version `8adb3650-9a6d-409f-afd2-35f3ab368f6e` returned `authConfigured: true`, `aiConfigured: true`, `adminBootstrapConfigured: false`, and model `@cf/zai-org/glm-4.7-flash`. A smoke check on that version returned 200 for employee registration, login, and synthetic Oak & Ember extraction (processed; invoice `OES-2026-1042`; PO `PO-4102`; total 561.60; zero exceptions). An employee approval attempt returned 403. The temporary user/invoice were removed afterward. At the last pre-removal health check, 9 app-level model calls remained for the UTC day. The last reported D1 counts were 0 users, 4 invoices (all pending), 3 vendors, 3 purchase orders, 0 audit events, 0 auth-attempt rows, and 1 retained AI-usage row (11 calls used). D1 was preserved when the Worker was removed.

## Timed demo script (3–5 minutes)

**Actual length: 4:00.6.** The recording shows the app as it appeared before Worker removal, with narration and on-screen captions. Temporary account names are masked; passwords, tokens, and runtime secrets are not shown.

- **0:00–0:28 — Intro:** “LedgerFlow reviews synthetic invoices from intake through a human decision. There is no payment or ledger-write tool.”
- **0:28–1:00 — Dashboard:** Sign in to the temporary demo account and show pending, processed, and escalated counts with the synthetic-only notice.
- **1:00–1:43 — Clean invoice:** Open Oak & Ember. Show server-side extraction, D1 vendor/PO reads, arithmetic checks, and the clean route. Clean means ready for review, not auto-approved.
- **1:43–2:19 — Exception case:** Open BluePeak Freight. Show the total mismatch, bank-suffix discrepancy, model explanation, visible trace, and manager-review route.
- **2:19–2:53 — Backend roles:** Show the employee, manager, and admin role table and explain that each protected request checks the JWT and current D1 role.
- **2:53–3:25 — Human decision:** Sign in as manager, request information with a written reason, and show the status change without a payment action.
- **3:25–4:01 — Audit and close:** Show the recorded intake, model, role, and decision events. Close with: “AI organizes the evidence; deterministic checks verify it; people decide.”

## Limitations

- Text intake only; no PDF/image OCR.
- Synthetic vendor/PO data and a single shared demo workspace; no real business records or tenant isolation.
- Public admin bootstrap requires a private runtime code; without it, all open registrations remain employees.
- No app is currently deployed. The D1 database remains preserved. If the Worker is redeployed, open registrations are employee-only until the owner configures a new private runtime bootstrap secret.
- No account recovery, SSO, production secrets rotation, payments, or ledger posting.
- Model outputs can be wrong; deterministic checks catch defined discrepancies, but do not replace a human reviewer.
