# LedgerFlow — Submission

**Track:** Team 3 · Theme 6 · Workflow & Business Automation Agents<br />
**Date:** 2026-12-08<br />
**Current deployment:** [ledgerflow-niat.vercel.app](https://ledgerflow-niat.vercel.app), latest production deployment `dpl_AQp47SeN3zYXbkJQbL2JzHMd2cnp` on the existing Vercel Hobby project. Root and health return 200; synthetic employee signup returns 200 and the API lists four synthetic fixtures. One hosted analysis request returned 503 at the pinned NVIDIA route and produced no invoice result. The latest deployment disables hosted retries. The former Worker was removed at the user's request; its Cloudflare D1 remains preserved and unchanged.<br />
**Public repository:** [github.com/deepak-c04/niat-ledgerflow](https://github.com/deepak-c04/niat-ledgerflow)<br />
**Historical local UI walkthrough:** [3:06 narrated MP4](outputs/ledgerflow-ui-demo.mp4), captured before the current deployment from the actual rendered LedgerFlow page with Playwright at 1280×720. It shows synthetic intake, local Qwen extraction, near-duplicate evidence, manager approval and audit, then an exact replay of new invoice `bd3c785e-0a5d-4223-9963-a0052c886574` returning HTTP 409 with one approval audit event. It uses local Ollama and in-memory SQLite with loopback requests only; it is not a hosted demo. See [DEMO_SCRIPT.md](DEMO_SCRIPT.md) for timecodes.
**Supporting visual overview:** [five-card explainer MP4](outputs/ledgerflow-supporting-explainer.mp4). This presentation-style summary is not product UI or live-inference evidence.
**Historical Worker recording:** [4:01 narrated MP4](outputs/ledgerflow-demo.mp4), recorded before the Worker was removed. It does not show this branch's near-duplicate behavior.

## Problem statement

Finance teams need to check supplier invoices against approved vendors and purchase orders, catch arithmetic errors and duplicates, and route exceptions to a person before deciding. LedgerFlow demonstrates that workflow using only bundled synthetic examples. It cannot initiate payment or write to an accounting ledger.

## Solution and agent behavior

The user goal is to verify an invoice. LedgerFlow shows a visible step-by-step trace and then:

1. Extracts vendor, invoice, PO, date, currency, amount, bank-suffix, and confidence fields from an approved synthetic sample.
2. Reads synthetic vendor and purchase-order records from the persistent database.
3. Applies deterministic rules for required fields, confidence, arithmetic, dates, vendor/tax/bank identity, PO status and amount, exact duplicates, and corroborated near-duplicates. Exceptions carry invoice/reference field evidence and a human-review reason.
4. Requests a short explanation of any flags. A failed explanation uses a labeled deterministic summary; a failed extraction leaves the sample pending and records the error.
5. Routes exceptions or low confidence to manager review. A manager/admin must choose a decision and enter an audit reason.

Employee, manager, and admin permissions are enforced in the backend using signed JWTs checked against the active user record. The UI is not the security boundary. Decisions only change the demo review status; no payment tool exists.

## Tools and architecture

- **Vercel Node Function:** `api/handler.ts` serves nested `/api/*` routes through the rewrite in `vercel.json`.
- **Neon Postgres:** the new adapter maps the existing database interface onto Postgres, uses parameterized numbered bindings, and provides idempotent migrations for all workflow/auth/audit tables and synthetic vendor/PO data.
- **Vercel AI Gateway:** uses request-scoped OIDC and pins `nvidia/nemotron-3.5-lightning-free` with `providerOptions.gateway.only: ["nvidia"]`. Hosted requests have no model/provider fallback and no application or SDK retry; prompts are capped at 12,000 characters and output at 400 tokens.
- **Deterministic rules:** verify the model output and compute totals, flags, and routing.
- **Shared request cap:** the database atomically enforces at most three analysis requests per user and eight globally per minute, in addition to the 20-call daily app limit.
- **Race and retry controls:** analysis claims are atomic per invoice for ten minutes; completed analysis is served from storage; reviewer status changes use compare-and-set so concurrent decisions cannot both win.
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

The official [Vercel model page](https://vercel.com/ai-gateway/models/nvidia/nemotron-3.5-lightning-free) currently marks the exact model Free and says NVIDIA logs prompts and outputs for product improvement, prohibits personal/confidential/sensitive data, and classifies it as trial-only, not for production/business-critical use. The provider has no ZDR availability; no ZDR option is set. The hosted UI discloses this before sign-in and in the workspace. Backend checks allow only the exact built-in synthetic invoice IDs and source text; custom intake is rejected and other records cannot be analyzed. The live test submitted one HTTP analysis request for bundled invoice `demo-invoice-001`; the first deployment returned HTTP 503 with a pinned-provider-unavailable failure, no invoice extraction result, and no fallback model/provider. That deployment allowed a bounded same-provider application retry for transient errors; the upstream attempt count is not available in its sanitized response. The latest deployment disables hosted retries. No further AI request was made. Since the app cannot show whether upstream processing received the request, treat the synthetic prompt as potentially logged. The recorded walkthrough uses local Ollama only.

## Current hosted status and setup manifest

The previous Cloudflare Worker (`ledgerflow-niat-20261208`) was removed by user request on 2026-12-08. Its D1 UUID `32022b01-eb62-4e57-a530-70f3e2270e35` remains present and unchanged. The current public production alias is [https://ledgerflow-niat.vercel.app](https://ledgerflow-niat.vercel.app). Verified live: root 200, `/api/health` 200 (`authConfigured: true`, `aiConfigured: true`, synthetic-only true, admin bootstrap false), signup 200 with employee role, and invoice listing 200 with four built-in samples. One analyze request returned 503; end-to-end hosted extraction is not working. No hosted manager/admin account is provisioned.

The existing Vercel project uses the following configuration:

| Setting | Value |
| --- | --- |
| Vercel framework/root | Vite / repository root `.` |
| Install/build/output | `npm ci` / `npm run build` / `dist` |
| Node version | `24.x` |
| API function | `api/handler.ts`, with nested `/api/:path*` rewrite; max duration 300 seconds |
| Database | Isolated Claimable Neon Postgres; migration applied and four synthetic invoices listed |
| Runtime values | `DATABASE_URL` and `JWT_SECRET`; no `ADMIN_BOOTSTRAP_SECRET` |
| AI authentication | Vercel request-scoped OIDC header; no AI Gateway API key or provider fallback |
| Hosted AI input | Exact bundled synthetic invoice samples only |

This unclaimed temporary Neon database expires **2026-12-11 14:25:31 UTC** and is capped at 100 MB storage and 1 GB transfer under [Neon's Claimable Neon terms](https://neon.com/claimable-neon). It is separate from the preserved Cloudflare D1. The existing unrelated Vercel project was left untouched. The model listing is currently Free, but the live request failed and its actual upstream/billing status is not proven by the application response. No paid model/provider fallback was configured.

## Source reuse and attribution

The assigned references were checked on 2026-12-08: [Docling](https://github.com/docling-project/docling) and [invoice2data](https://github.com/invoice-x/invoice2data) identify MIT licenses. They informed background research only. No code, template, asset, or copied text from either was reused. No code from another team was used. See `package.json` and `package-lock.json` for this project's direct dependencies.

## Judge pack

### 30-second pitch

LedgerFlow turns synthetic invoices into a reviewable decision packet. A server-side model extracts fields, deterministic rules compare vendor, purchase order, arithmetic, dates, and prior invoices, and the UI shows the evidence and reason for every exception. Backend roles control who can decide; a human approval is audited. The app has no payment or ledger-write action.

### Three-minute reliable demo path

The [3:06 narrated recording](outputs/ledgerflow-ui-demo.mp4) demonstrates the local app UI on synthetic data before the current deployment. It runs local `qwen3.5:9b` through Ollama, the real API handler, and in-memory SQLite. It makes no external or hosted inference calls. The timecoded interaction is in [DEMO_SCRIPT.md](DEMO_SCRIPT.md); its narration is historical and not current service status.

1. **0:00–0:18 — Scope.** Explain that the clip was captured before deployment and uses local services; point to the synthetic-data notice.
2. **0:18–0:38 — Intake.** Sign in as an employee, open the dashboard, and submit the synthetic Oak & Ember invoice. The API returns 201 and generates a new ID.
3. **0:38–1:05 — Tools and extraction.** Show the local Qwen fields and visible trace for vendor/PO database reads and deterministic checks.
4. **1:05–1:22 — Duplicate evidence.** Compare vendor, invoice number, issue date, currency, and total against the synthetic prior record; show the human-review reason and manager route.
5. **1:22–1:46 — Approval.** Show the employee role gate, then manager review with a required reason and the recorded outcome.
6. **1:46–2:24 — Audit and replay.** Show the actor, reason, and ID. Resubmitting the same decision for `bd3c785e-0a5d-4223-9963-a0052c886574` returns 409 and leaves exactly one approval audit row.
7. **2:24–3:06 — Honest status.** Close with the source revision, test count, local-only inference and storage, preserved D1, and no-payment disclosure.

### Three evidence-backed differentiators

- **Corroborated duplicate review:** the deterministic fixture matrix flags four authored positive patterns (normalized exact match, one-character change, adjacent digit transposition, and same-date/same-amount match) and leaves two controls unflagged. This is a small test matrix, not a general accuracy benchmark.
- **Evidence before action:** exception UI includes invoice/reference values, match/near/mismatch status, and a deterministic review reason. Tests cover total arithmetic, issue/due date ordering, PO limits, and prior-invoice comparison.
- **No AI approval or race to decide:** parsed model output accepts only fields and confidence; employee approval is denied; manager approval requires a reason and audit event; cached analysis, per-invoice locking, and atomic reviewer updates have API tests, including concurrent calls.

### Likely judge questions

**“How do you avoid rejecting legitimate repeat invoices?”** A possible duplicate is a high-severity review flag, not an automatic rejection. The matcher normalizes vendor and invoice identifiers and requires corroborating date/amount signals for near matches; the UI exposes the comparison. The test matrix covers four constructed positive patterns and two controls only. Real-world false-positive and recall rates have not been measured.

**“Can a prompt or model approve and pay an invoice?”** No. The parser drops model-suggested decisions, deterministic code assigns the route, backend role checks protect the decision endpoint, manager decisions require an audit reason, and no payment endpoint exists. The recording uses local Qwen. The current deployment's one synthetic AI analysis request returned 503; no invoice result or manager decision was verified live.

## Automated verification

- `npm test -- --reporter=dot` — **passed: 36 tests across 4 files**. Includes normalized exact and near-duplicate cases with negative controls; field evidence for amount/date/PO differences; model approval metadata rejection; prompt-injection boundary; hosted failure no-retry; rejected-invoice duplicate history; employee denial; manager reason and audit; cached results; concurrent analysis claim and reviewer-decision races; role/bootstrap, quota, synthetic-only, Neon migration, missing-secret/offline, Vercel rewrite/OIDC, and sanitized-error coverage.
- `npm run typecheck` — **passed** (`tsc --noEmit`).
- `npm run build` — **passed** (Vite emitted the static client bundle).
- `npx vercel build --prod` — **passed**; the Node function artifact imports successfully and the generated route matches nested `/api/...` paths.
- `npx vercel deploy --prebuilt --prod --yes --scope deepak-c` — **passed** for latest deployment `dpl_AQp47SeN3zYXbkJQbL2JzHMd2cnp`, alias `https://ledgerflow-niat.vercel.app`.
- Live smoke (2026-12-08): public root 200; `/api/health` 200 with `ok`, auth and AI configured, synthetic-only true, custom intake false, admin bootstrap false; `/api/auth/register` 200 with an employee role; `GET /api/invoices` 200 with four synthetic fixtures; one `POST /api/invoices/demo-invoice-001/analyze` returned 503, classified by the application as the pinned NVIDIA route unavailable. No extracted invoice or manager decision was returned, no alternate provider was used, and no further AI endpoint request was made. The latest code disables hosted retries; only non-AI GET checks were repeated after redeploy.
- `npm run demo:rehearsal` — **passed**. The deterministic synthetic case reported `near_duplicate_invoice`, five field comparisons, manager review required, `route: escalated`, and `paymentAction: none`; the script identifies itself as offline with no AI inference.
- `git diff --check` — **passed**.
- Duplicate fixture evidence is bounded: four authored positive patterns (normalized exact, one-character change, adjacent transposition, same date/amount) and two negative controls. These tests do not establish a real-world error rate.
- Playwright page-level UI recording — **passed on a fresh local database**: new invoice `bd3c785e-0a5d-4223-9963-a0052c886574` returned intake 201, analysis 200, and manager decision 200; replay of that same ID returned 409 and showed one approval audit event. UI assertions confirmed a one-digit invoice-number near match, issue dates `2026-11-04` versus `2026-11-03` labeled `near`, and matching vendor, currency, and total. Local Ollama `qwen3.5:9b` and in-memory SQLite were used; the capture observed no non-loopback requests.
- `outputs/ledgerflow-ui-demo.mp4` — **passed media review**: 185.94576 seconds, 1280×720 H.264/AAC, full decode passed, and fresh start/middle/end plus field, decision, audit, and replay frames were inspected. A preliminary capture attempt stopped before intake because of an overly strict dashboard text locator; after replacing it with the dashboard stat-card selector and restarting from a fresh database, the complete workflow passed.
- `.dev.vars` remains ignored by Git; the historical Worker MP4 remains unchanged. Automated tests use fakes and make no external calls. The separate browser capture used only loopback HTTP and local Ollama. The live deployment did not access or modify Cloudflare D1.

Automated tests use in-memory/fake dependencies where an API or database is needed. The separate live smoke verifies basic hosting, auth routing and synthetic fixture persistence; it did not verify successful hosted inference or manager approval.

## Limitations

- The public Vercel deployment is partial: one hosted analysis request returned 503. The temporary Neon database expires 2026-12-11 14:25:31 UTC; manager/admin signup is unavailable because no bootstrap secret is configured.
- Hosted model is a logged, trial-only route; only built-in synthetic samples are allowed.
- The hosted DB must be a separate Neon database; the preserved D1 is not adapted or altered.
- No PDF/image OCR, tenant isolation, SSO, recovery flow, payment, or ledger posting.
- Model outputs can be wrong. Deterministic checks cover known discrepancies, but a human still makes every decision.
