# LedgerFlow — Submission

**Track:** Team 3 · Theme 6 · Workflow & Business Automation Agents<br />
**Date:** 2026-12-08<br />
**Current deployment:** none. The former Worker was removed at the user's request; its Cloudflare D1 database remains preserved and unchanged. This branch adds an un-deployed Vercel/Neon adapter.<br />
**Public repository:** [github.com/deepak-c04/niat-ledgerflow](https://github.com/deepak-c04/niat-ledgerflow)<br />
**Demo recording:** [4:01 narrated MP4](outputs/ledgerflow-demo.mp4), recorded before the Worker was removed.

## Problem statement

Finance teams need to check supplier invoices against approved vendors and purchase orders, catch arithmetic errors and duplicates, and route exceptions to a person before deciding. LedgerFlow demonstrates that workflow using only bundled synthetic examples. It cannot initiate payment or write to an accounting ledger.

## Solution and agent behavior

The user goal is to verify an invoice. LedgerFlow shows a visible step-by-step trace and then:

1. Extracts vendor, invoice, PO, date, currency, amount, bank-suffix, and confidence fields from an approved synthetic sample.
2. Reads synthetic vendor and purchase-order records from the persistent database.
3. Applies deterministic rules for required fields, confidence, arithmetic, dates, vendor/tax/bank identity, PO status and amount, and duplicates.
4. Requests a short explanation of any flags. A failed explanation uses a labeled deterministic summary; a failed extraction leaves the sample pending and records the error.
5. Routes exceptions or low confidence to manager review. A manager/admin must choose a decision and enter an audit reason.

Employee, manager, and admin permissions are enforced in the backend using signed JWTs checked against the active user record. The UI is not the security boundary. Decisions only change the demo review status; no payment tool exists.

## Tools and architecture

- **Vercel Node Function:** `api/[...path].ts` serves `/api/*` from the server side.
- **Neon Postgres:** the new adapter maps the existing database interface onto Postgres, uses parameterized numbered bindings, and provides idempotent migrations for all workflow/auth/audit tables and synthetic vendor/PO data.
- **Vercel AI Gateway:** uses OIDC and pins `nvidia/nemotron-3.5-lightning-free` with `providerOptions.gateway.only: ["nvidia"]`. It has no model/provider fallback or SDK retry, and bounds prompts to 12,000 characters and output to 400 tokens.
- **Deterministic rules:** verify the model output and compute totals, flags, and routing.
- **Shared request cap:** the database atomically enforces at most three analysis requests per user and eight globally per minute, in addition to the 20-call daily app limit.
- **Audit trail:** records signup, analysis, role changes, and human decisions.

```mermaid
flowchart LR
  UI[Browser + synthetic sample] -->|JWT| API[Vercel Node Function]
  API -->|auth, queue, records, audit| DB[(Neon Postgres)]
  API -->|Vercel OIDC + fixed model| GW[Vercel AI Gateway]
  GW -->|only NVIDIA provider| NVIDIA[nvidia/nemotron-3.5-lightning-free]
  API --> Rules[Schema validation + deterministic checks]
  Rules -->|route and trace| API
  API --> UI
```

## Hosted AI privacy scope

The official [Vercel model page](https://vercel.com/ai-gateway/models/nvidia/nemotron-3.5-lightning-free) currently marks the exact model Free and says NVIDIA logs prompts and outputs for product improvement, prohibits personal/confidential/sensitive data, and classifies it as trial-only, not for production/business-critical use. The provider has no ZDR availability; no ZDR option is set. The hosted UI discloses this before sign-in and in the workspace. Backend checks allow only the exact built-in synthetic invoice IDs and source text; custom intake is rejected and other records cannot be analyzed. Local unit tests use fake dependencies. No live AI request has been sent, and the current free listing or operational route has not been live-tested.

## Current hosted status and setup manifest

The previous Cloudflare Worker (`ledgerflow-niat-20261208`) was removed by user request on 2026-12-08. Its D1 UUID `32022b01-eb62-4e57-a530-70f3e2270e35` remains present and unchanged. There is no app URL or current deployment to verify.

The adapter is prepared for the following future configuration; no Vercel project or Neon database has been created:

| Setting | Value |
| --- | --- |
| Vercel framework/root | Vite / repository root `.` |
| Install/build/output | `npm ci` / `npm run build` / `dist` |
| Node version | `24.x` |
| API function | `api/[...path].ts`; max duration 300 seconds via `vercel.json` |
| Database | New Neon Postgres project; `npm run migrate:neon` applies idempotent `migrations/neon/*.sql` |
| Runtime variables | `DATABASE_URL`, `JWT_SECRET`, temporary `ADMIN_BOOTSTRAP_SECRET` |
| AI credential | Vercel automatic `VERCEL_OIDC_TOKEN`; no AI Gateway API key |
| Hosted AI input | Exact bundled synthetic invoice samples only |

Neon's [Free tier](https://neon.com/pricing) was verified at $0/no card with 100 CU-hours, 1 GB storage, and 5 GB egress per project; compute suspends at quota. No credentials were added and no resource was created. The Vercel Hobby account currently has an unrelated project that must remain untouched. Recheck model price and route before any later deployment; a free model listing does not guarantee future pricing or successful runtime access. Do not enable credits, paid plans, or paid fallbacks.

## Source reuse and attribution

The assigned references were checked on 2026-12-08: [Docling](https://github.com/docling-project/docling) and [invoice2data](https://github.com/invoice-x/invoice2data) identify MIT licenses. They informed background research only. No code, template, asset, or copied text from either was reused. No code from another team was used. See `package.json` and `package-lock.json` for this project's direct dependencies.

## Automated verification

Final checks on this branch:

- `npm test` — **passed: 22 tests across 4 files**. Coverage includes JWT/admin bootstrap and role/decision audit checks; exact synthetic fixture allowlisting and custom intake rejection; per-user and shared global quotas, including concurrent calls; fixed NVIDIA model/provider, no SDK retry, and AI failure handling; Neon placeholder conversion; repeatable migrations; missing-secret/no-network behavior; and sanitized database failures.
- `npm run typecheck` — **passed** (`tsc --noEmit`).
- `npm run build` — **passed** (Vite emitted the static client bundle). This does not claim a Vercel deployment or runtime function build.
- `git diff --check` — passed after the documentation cleanup.
- `.dev.vars` is ignored by Git; the existing `outputs/ledgerflow-demo.mp4` remains tracked and unchanged.

Tests use in-memory/fake dependencies and make no external network requests. No Cloudflare CLI, migration, remote D1 query, Vercel CLI, Neon connection, or live AI request was used.

## Timed demo script (3–5 minutes)

The existing narration is approximately 4:01 and shows the Worker UI before removal. It does not show this Vercel adapter running.

- **0:00–0:28 — Intro:** “LedgerFlow reviews synthetic invoices from intake through a human decision. There is no payment or ledger-write tool.”
- **0:28–1:00 — Dashboard:** show pending, processed, and escalated counts, plus the synthetic-only safety notice.
- **1:00–1:43 — Clean invoice:** show the extraction trace, vendor/PO match, arithmetic checks, and route to human review.
- **1:43–2:19 — Exception case:** show a total mismatch, bank-suffix discrepancy, visible model explanation, and manager escalation.
- **2:19–2:53 — Roles:** show employee, manager, and admin permissions and explain that the backend verifies each protected request.
- **2:53–3:25 — Human decision:** request information with a reason and show the new review status; no payment occurs.
- **3:25–4:01 — Audit:** show the recorded intake, analysis, role, and decision events. Close with: “AI organizes the evidence; deterministic checks verify it; people decide.”

## Limitations

- No Vercel or Neon resource, deployment URL, live inference, or runtime integration test exists yet.
- Hosted model is a logged, trial-only route; only built-in synthetic samples are allowed.
- The hosted DB must be a separate Neon database; the preserved D1 is not adapted or altered.
- No PDF/image OCR, tenant isolation, SSO, recovery flow, payment, or ledger posting.
- Model outputs can be wrong. Deterministic checks cover known discrepancies, but a human still makes every decision.
