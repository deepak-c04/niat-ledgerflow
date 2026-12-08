# LedgerFlow

LedgerFlow is a review-first invoice workflow for a small finance team. A server-side model extracts fields from synthetic invoice text, Cloudflare D1 supplies the vendor and purchase-order records, deterministic rules check the facts, and an authorized human records the outcome. Payments and ledger writes are not connected.

**Hosted app:** No app is currently deployed. The LedgerFlow Worker was removed at the user's request on 2026-12-08. The D1 database `ledgerflow-niat-20261208` remains preserved and was not changed.

**Source repository:** [deepak-c04/niat-ledgerflow](https://github.com/deepak-c04/niat-ledgerflow)

**Demo recording:** [4:01 narrated MP4](outputs/ledgerflow-demo.mp4), recorded against the Worker before its removal

## Problem and solution

Invoice review often spreads supplier identity, purchase-order checks, arithmetic, duplicate detection, and approvals across separate tools. LedgerFlow puts one invoice through a visible, auditable path: intake → extraction → record lookup → deterministic checks → exception explanation → human decision.

The workflow accepts synthetic invoice text and a goal (“verify this invoice”). Its execution trace records the plan, the Cloudflare Workers AI call, D1 vendor and PO reads, the duplicate lookup, the rules result, any explanation fallback, and the final queue route.

## What the MVP does

- Includes four synthetic invoices and synthetic vendor/PO records.
- Uses Cloudflare Workers AI (`@cf/zai-org/glm-4.7-flash`) on the server to return invoice fields and confidence scores.
- Parses and validates the model response before using it.
- Checks required fields, confidence, supplier and tax ID, bank suffix, purchase-order match and status, PO amount, invoice arithmetic, date order, and duplicates.
- Routes any flagged or low-confidence case to an escalation queue; clean cases remain processed and still require a person’s decision.
- Requires a manager or admin role plus a written reason for approve, reject, or request-information decisions.
- Stores users, invoices, vendors, purchase orders, AI usage counts, and audit events in D1.
- Shows pending, processed, and escalated counts, plus a step-by-step execution trace and audit history.
- Includes employee, manager, and admin roles enforced by the Worker using signed JWTs. Only a signup with the runtime-only admin bootstrap code can become admin, and only when no active admin exists. Open signups are employees and can be promoted by an admin.

## Architecture

```mermaid
flowchart LR
  Browser[Responsive review UI] -->|JWT bearer token| Worker[Cloudflare Worker API]
  Worker -->|HS256 verify + current role| Users[(D1 users)]
  Worker -->|Synthetic invoice text| AI[Workers AI GLM-4.7-Flash]
  Worker -->|Vendor, PO, duplicate reads| Records[(D1 vendors + purchase_orders + invoices)]
  Worker -->|Deterministic checks| Rules[Rules engine]
  Rules -->|Exceptions + route| Worker
  Worker -->|AI explanation, or labeled deterministic fallback| AI
  Worker -->|Decision, reason, trace, audit event| Audit[(D1 audit_events)]
  Worker -->|Vite-built static assets| Browser
```

### Main data flow

1. An employee signs in and selects a bundled sample or enters synthetic invoice text.
2. The Worker sends that text to Workers AI and validates the JSON-shaped response and confidence values.
3. The Worker reads the vendor and purchase-order records from D1 and queries prior analyzed invoices for duplicates.
4. Deterministic rules calculate totals and compare fields, dates, vendor records, and PO terms.
5. The model explains the resulting flags. If that explanation call fails, the app marks the fallback and keeps the deterministic evidence visible.
6. A manager or admin signs in, reviews the evidence, and records a reasoned decision. No payment tool is available.

## AI behavior and safeguards

- The model receives only the synthetic text entered for this demo. Do not paste real financial information.
- The prompt treats invoice content as untrusted data and says not to follow instructions found inside it.
- Reasoning output is disabled for these short structured calls, so invoice fields and reviewer explanations stay in the normal text response instead of spending the output budget on hidden reasoning.
- The Worker parses a JSON object into a fixed field set; missing or malformed values become null and are sent through validation.
- Low confidence is a review signal. The AI never approves, rejects, changes a vendor record, or initiates payment.
- Transient extraction errors retry once. Quota, billing, and permission failures do not retry. An unavailable exception-explanation call falls back to a labeled deterministic summary.
- A Worker-side cap limits the app to 20 model calls per UTC day. Workers AI has its own free allocation and pricing rules; that allocation does not establish whether the Worker itself is running under a free plan. See [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) and the [model page](https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/).

## Authentication and roles

- JWTs use HS256 and expire after four hours. Each protected request verifies the signature, expiry, account status, and current D1 role.
- Passwords are PBKDF2-SHA-256 hashes with per-user random salts and 100,000 iterations; plaintext passwords are not stored.
- Login attempts are limited to eight per username per UTC day.
- Employees can create and analyze invoices. Managers and admins can view audit history and record decisions. Admins can change roles.
- When an account role changes, tokens carrying the previous role stop working and the user must sign in again.
- `JWT_SECRET` must be supplied as a runtime secret, never in source or the browser. This demo has no organization-level data isolation and is not ready for real finance data.
- `ADMIN_BOOTSTRAP_SECRET` is also runtime-only. A registration with that code can create an admin only when there is no active admin. Once the owner creates the first admin, remove the bootstrap secret; later open registrations remain employees.
- Before Worker removal, the hosted demo had no provisioned user accounts and no bootstrap secret. If redeployed, open registration creates employees; the owner must set a new private bootstrap secret to create the first admin, then remove it.

## Local development

Requirements: Node.js 24+, npm, and a Cloudflare account for D1/Workers AI deployment.

```bash
npm ci
npm test
npm run typecheck
npm run build
```

To run the Worker and local D1 together, create an ignored `.dev.vars` file containing throwaway local `JWT_SECRET` and `ADMIN_BOOTSTRAP_SECRET` values of at least 32 characters, apply migrations locally, then run:

```bash
npx wrangler d1 migrations apply ledgerflow-niat-20261208 --local
npm run build
npx wrangler dev --local
```

Wrangler’s local runtime does not provide Workers AI inference. Do not use the local `AI` binding for inference checks; the live Worker uses the configured Cloudflare binding.

## Deployment cost status and setup

The Worker was removed at the user's request on 2026-12-08; no app is currently deployed. The D1 database `ledgerflow-niat-20261208` remains preserved and was not changed or deleted. Before removal, Cloudflare reported `standard` as both the account default and the Worker’s usage model. Cloudflare’s current [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) says the Standard usage model is available to Workers Paid accounts, and the Workers Paid plan has a $5/month account minimum. No-cost status was **not verified**; possible paid plan or usage metering remained unresolved. The subscriptions API returned no entries, but that result did not establish a free plan. No billing, plan, or usage-model changes were made.

The [D1 free allocation](https://developers.cloudflare.com/d1/platform/pricing/) and [Workers Free limits](https://developers.cloudflare.com/workers/platform/limits/) are separate; they do not settle this Worker’s billing status. Confirm the Cloudflare account plan and billing in the dashboard before assuming this deployment is free or continuing it for a no-cost requirement.

For a future deployment, first verify the intended account’s plan and billing. The previous Worker’s no-cost status was not cleared. The existing D1 is preserved; inspect and reuse it where appropriate instead of creating a duplicate. Only deploy after the account’s cost status is confirmed and approved.

If setting up a separate environment after those checks, the general steps are:

1. Authenticate Wrangler with the intended Cloudflare account and verify its Workers plan in the dashboard.
2. Create the D1 database named `ledgerflow-niat-20261208`, then place its ID in `wrangler.jsonc`.
3. Apply the migration: `npx wrangler d1 migrations apply ledgerflow-niat-20261208 --remote`.
4. Set runtime secrets with `npx wrangler secret put JWT_SECRET` and `npx wrangler secret put ADMIN_BOOTSTRAP_SECRET`. Generate distinct values of at least 32 characters; do not commit or share them.
5. Deploy: `npm run deploy`.
6. Register the first admin with the bootstrap code. Signups without it become employees; there are no default credentials.
7. Remove the one-time bootstrap code with `npx wrangler secret delete ADMIN_BOOTSTRAP_SECRET`. Existing admins remain active and can manage later roles.

For any future hosted deployment, the private bootstrap value must not be included in the repository or recording. If no active admin exists, the project owner must set a fresh `ADMIN_BOOTSTRAP_SECRET` with Wrangler and enter it once during registration; after an admin is created, remove that secret. Until then, open registrations can only create employee accounts.

Do not approve a paid plan, add credits, change billing, or switch usage models as part of this setup without explicit owner review.

## Test and deployment evidence

Evidence collected for this build is recorded in [SUBMISSION.md](SUBMISSION.md). That file distinguishes automated tests, local Worker/D1 smoke checks, remote deployment checks, and live model inference.

The Worker no longer exists and no app is currently deployed. Before removal, the last reported D1 state was four bundled synthetic invoices (all pending), three synthetic vendors, three purchase orders, no demo users, and no audit events; the database was preserved when the Worker was removed.

## Reuse and attribution

The requested foundations were checked on 2026-12-08:

- [Docling](https://github.com/docling-project/docling) — GitHub `LICENSE` identifies the MIT License.
- [invoice2data](https://github.com/invoice-x/invoice2data) — GitHub `LICENSE.md` identifies the MIT License.

Both projects were reviewed as research foundations only. No code, templates, assets, or copied text from either project was reused. No other team’s source was used. Direct dependencies are listed in `package.json` and `package-lock.json`; their own licenses remain with their respective authors.

## Current limitations

- Intake is synthetic text, not PDF/image OCR. Real-document OCR was left out to keep the app small and avoid sending real financial documents to an external model.
- Vendor and PO records are synthetic examples; they do not represent a real procurement policy or tax calculation.
- This is a single shared demo workspace, not a multi-tenant accounting system. Use only synthetic content.
- JWT authentication and role checks are implemented, but production deployment would still need organization isolation, account recovery, monitoring, retention controls, and a reviewed operational policy.
- The model can misread fields. Human review remains mandatory, and no financial action is performed.
