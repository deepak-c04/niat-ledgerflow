# LedgerFlow

**Problem:** Finance teams manually cross-check invoices with vendor and purchase-order records, catch duplicates and mismatches, and route exceptions for approval.

**Solution:** LedgerFlow uses AI to extract synthetic invoice fields, deterministic checks to show evidence-backed exceptions, and role-gated human review—never payment execution.

**Hosted app:** [ledgerflow-niat.vercel.app](https://ledgerflow-niat.vercel.app), deployed to the existing Vercel Hobby project on 2026-12-08. The public root and `/api/health` return HTTP 200; hosted signup returns 200 as employee-only and the API lists four synthetic fixtures. One analysis request for the built-in sample returned HTTP 503 because the pinned NVIDIA route was unavailable; no invoice extraction result was returned and no fallback provider was used. The hosted deployment is partial, not a verified end-to-end AI workflow. The former Cloudflare Worker was removed at the user's request; its D1 database remains preserved and unchanged.

**Source repository:** [deepak-c04/niat-ledgerflow](https://github.com/deepak-c04/niat-ledgerflow)

**Local UI walkthrough (historical):** [3:06 narrated MP4](outputs/ledgerflow-ui-demo.mp4), captured from the rendered LedgerFlow page with Playwright at 1280×720 before the current Vercel deployment. It shows a synthetic intake, local Ollama extraction, near-duplicate evidence, manager approval and audit, then a replay of the newly created invoice (`bd3c785e-0a5d-4223-9963-a0052c886574`) returning HTTP 409 with one approval audit event. The recording used `qwen3.5:9b`, local in-memory SQLite, and loopback requests only; it is not a hosted demo. See [DEMO_SCRIPT.md](DEMO_SCRIPT.md) for timecodes and the narrated path.

**Supporting visual overview:** [five-card explainer MP4](outputs/ledgerflow-supporting-explainer.mp4). This is a presentation-style summary, not a capture of the app UI or live inference.

**Historical Worker recording:** [4:01 narrated MP4](outputs/ledgerflow-demo.mp4), recorded before the Worker was removed. It shows the earlier hosted Worker path and does not show this branch's near-duplicate review behavior.

## Problem and solution

Invoice review often spreads supplier identity, purchase-order checks, arithmetic, duplicate detection, and approvals across separate tools. LedgerFlow puts one invoice through a visible path: synthetic sample → AI extraction → vendor/PO lookup → deterministic checks → exception explanation → human decision.

The dashboard shows pending, processed, and escalated counts. Its trace records the plan, tools, observations, errors and fallback status. Each analysis and approval decision is stored in the audit trail. A manager or admin must provide a reason to approve, reject, or request information.

## Judge pack

### 30-second pitch

LedgerFlow turns synthetic invoices into a reviewable decision packet. A server-side model extracts fields, deterministic rules compare vendor, purchase order, arithmetic, dates, and prior invoices, and the UI shows the evidence and reason for every exception. Backend roles control who can decide; a human approval is audited. The app has no payment or ledger-write action.

### Three-minute UI walkthrough

The [3:06 recording](outputs/ledgerflow-ui-demo.mp4) is a page-level Playwright capture of the actual app UI, recorded before deployment. It uses synthetic invoice text, local Qwen through Ollama, the real API handler, and an in-memory SQLite database. The timecodes and talk track are in [DEMO_SCRIPT.md](DEMO_SCRIPT.md). No hosted service or external inference was used in the recording; the current hosted status is partial as described above.

1. **0:00–0:18 — State the scope.** Point out the synthetic-data notice and explain that the hosted Worker was removed, D1 is preserved, and this walkthrough is local.
2. **0:18–0:38 — Employee intake.** Show the dashboard and the synthetic Oak & Ember invoice. Intake creates a new invoice ID rather than reusing the bundled sample.
3. **0:38–1:05 — Extraction and tools.** Show local Qwen field extraction and the trace observations from SQLite vendor/PO reads and deterministic checks.
4. **1:05–1:22 — Near-duplicate evidence.** Point to the matching vendor, currency, and total, the one-digit invoice-number difference, the date comparison, and the human-review reason.
5. **1:22–1:46 — Role gate and decision.** Show the employee restriction, sign in as manager, and record a reasoned approval. This is a review outcome only.
6. **1:46–2:24 — Audit and replay.** Show the manager, reason, and invoice ID in the audit trail. The local developer control resubmits the exact approved action; the API returns HTTP 409 and the approval count stays at one.
7. **2:24–3:06 — Close on service status.** Read the test count, source commit, local inference/database scope, preserved D1 status, and absence of payment actions from the end card.

### Evidence-backed differentiators

- **Corroborated duplicate review:** the deterministic fixture matrix flags four authored positive patterns (normalized exact match, one-character change, adjacent digit transposition, and same-date/same-amount match) and leaves two negative controls unflagged. This is a small test matrix, not a general accuracy benchmark.
- **Evidence attached to exceptions:** the UI displays invoice/reference values and match/near/mismatch status, plus a deterministic review reason. Tests cover amount arithmetic, date ordering, PO limits, and duplicate comparisons.
- **A model cannot decide or race the reviewer:** the schema parser drops model-suggested approval/payment metadata; employee approval is denied; manager approval needs a reason and creates an audit event. Cached analysis, a per-invoice analysis claim, and compare-and-set reviewer updates are covered by API tests, including concurrent requests.

### Likely judge questions

**“How do you avoid rejecting legitimate repeat invoices?”** A possible duplicate is a high-severity human-review flag, not an automatic rejection. Matching uses normalized vendor identity plus a corroborating invoice/date/amount signal, and shows the compared fields. The tests cover four constructed positive patterns and two controls only; real-world false-positive and recall rates have not been measured.

**“Can a prompt or model approve and pay an invoice?”** No. Parsed model output is limited to invoice fields and confidence; deterministic code assigns route/status, backend roles authorize decisions, manager decisions require an audit reason, and there is no payment endpoint. The recording uses local Qwen. The current public deployment has verified root, health, signup and fixture listing, but its one synthetic hosted analysis request returned HTTP 503 before producing an invoice result.

## Architecture

```mermaid
flowchart LR
  Browser[Responsive review UI] -->|JWT + built-in sample| Vercel[ Vercel Node Function API ]
  Vercel -->|HS256 + current role| Neon[(Neon Postgres)]
  Vercel -->|OIDC token; pinned model| Gateway[Vercel AI Gateway]
  Gateway -->|provider allowlist: NVIDIA| Model[nvidia/nemotron-3.5-lightning-free]
  Vercel -->|vendor, PO, duplicate reads| Neon
  Vercel --> Rules[Deterministic validation]
  Rules -->|route + explanation| Vercel
  Vercel -->|audit event + decision| Neon
  Vercel --> Browser
```

The existing Cloudflare Worker/D1 implementation and recording remain in the repository as the local demo history. The hosted adapter is a separate Node Function and Neon database path; it does not connect to or alter the preserved Cloudflare D1.

## MVP behavior

- Bundles four synthetic invoices plus synthetic vendor and purchase-order records.
- Extracts invoice fields and per-field confidence using server-side AI.
- Parses the response into the expected schema, then checks required fields, confidence, supplier/tax identity, bank suffix, PO match/status/amount, arithmetic, date order, and exact or corroborated near-duplicates deterministically. Exception cards include field-level invoice/reference values, comparison status, and a human-review reason.
- Routes any flagged or low-confidence case to review. AI can explain deterministic exceptions but cannot approve, reject, change records, or initiate a payment.
- Enforces employee, manager, and admin permissions in the backend. JWT roles are checked against the current user record for protected requests.
- Keeps an audit record for account activity, analysis, role changes, and reviewer decisions.

## Hosted AI privacy and limits

The adapter uses the exact Gateway model `nvidia/nemotron-3.5-lightning-free` and a hard provider allowlist (`only: ["nvidia"]`), supported by Vercel's [provider option docs](https://vercel.com/docs/ai-gateway/models-and-providers/provider-options). Vercel Functions use [OIDC authentication](https://vercel.com/docs/ai-gateway/authentication-and-byok); this branch does not use an API key or paid-model/alternate-provider fallback. SDK and application retries are disabled for hosted synthetic-only requests; local Worker extraction retains its one transient retry, while hosted explanations get one attempt. A missing Vercel OIDC token leaves AI unavailable; a route failure is surfaced without switching providers or models. Prompt size is capped at 12,000 characters, output at 400 tokens, and model requests are capped at three per user and eight globally per minute plus the existing 20-call daily application limit.

The [official model page](https://vercel.com/ai-gateway/models/nvidia/nemotron-3.5-lightning-free) currently lists the pinned NVIDIA model as Free and says prompts and outputs are logged to improve NVIDIA products; it advises against personal, confidential, or sensitive input and labels the route trial-only, unsuitable for production or business-critical systems. The hosted UI discloses this before sign-in and in the workspace. The backend accepts only exact bundled synthetic invoice IDs and source text; custom intake is rejected. During the 2026-12-08 live smoke, one HTTP analysis request for `demo-invoice-001` returned HTTP 503 with the pinned-provider-unavailable failure; the API returned no extracted invoice, and no alternate provider was used. The first deployment allowed at most one transient retry to the same provider, but its sanitized response does not reveal whether that retry occurred. No further analysis request was submitted. The latest deployment disables hosted retries. Because upstream processing is not visible from the app response, treat the synthetic prompt as potentially received/logged. Do not use this hosted path for real customer, vendor, or finance data.

## Authentication and roles

- JWTs use HS256 and expire after four hours. Each protected request verifies the signature, expiry, account status, and current database role.
- Passwords are PBKDF2-SHA-256 hashes with per-user random salts and 100,000 iterations; plaintext passwords are not stored.
- Login failures are limited to eight per username per UTC day.
- Employees can review synthetic samples. Managers and admins can see audit history and make reasoned decisions. Admins can change roles.
- A hosted per-invoice analysis claim prevents concurrent duplicate extraction; a conditional status update lets only one concurrent reviewer decision win. Repeated completed analysis returns the stored result.
- `JWT_SECRET` and `ADMIN_BOOTSTRAP_SECRET` are server-only runtime variables. The bootstrap secret creates an admin only while no active admin exists; remove it after bootstrapping. There are no default accounts.
- The current deployment has no admin bootstrap secret or manager/admin account. Public signup is employee-only; hosted manager decisions and audit views were not exercised.
- This is a single shared demo workspace, not a tenant-isolated accounting system.

## Local checks and preserved Worker demo

Install and run the automated checks:

```bash
npm ci
npm test
npm run typecheck
npm run build
npm run demo:rehearsal
```

`npm run demo:rehearsal` runs the offline synthetic near-duplicate case and prints the field evidence, review reason, escalation route, and absence of payment action. `npm run dev` serves the Vite UI only. `api/handler.ts` runs as a Vercel Node Function, with the `/api/:path*` rewrite in `vercel.json`; build and unit tests make no live AI/database calls. Without `DATABASE_URL` and a request-scoped Vercel OIDC token, the hosted adapter fails closed. No Vercel credentials or database connection string are committed.

The recorded UI walkthrough used a temporary local capture harness that is not part of the repository. It served the app's real API handler over loopback, called local Ollama, and used an in-memory SQLite database; it made no external requests. The recording demonstrates local behavior only and cannot be replayed by opening `npm run dev` alone.

To run the preserved Worker/D1 demo locally, add ignored `.dev.vars` values for `JWT_SECRET` and `ADMIN_BOOTSTRAP_SECRET`, apply the local migration, then start Wrangler:

```bash
npx wrangler d1 migrations apply ledgerflow-niat-20261208 --local
npx wrangler dev --local
```

The local Wrangler runtime does not provide Workers AI inference. These commands are local-only; the Vercel deployment did not recreate the Worker or access or change the preserved remote D1.

## Deployment manifest and live status

The app is deployed to the existing Vercel Hobby project `ledgerflow-niat`; the unrelated Vercel project was left untouched. The public production alias is [https://ledgerflow-niat.vercel.app](https://ledgerflow-niat.vercel.app). Settings and current runtime status:

| Setting | Value |
| --- | --- |
| Vercel framework | Vite |
| Project root | `.` |
| Install command | `npm ci` |
| Build command | `npm run build` |
| Output directory | `dist` |
| Node.js | `24.x` (`package.json` engine) |
| API function | `api/handler.ts`, reached through the `/api/:path*` rewrite |
| Function duration | 300 seconds (`vercel.json`; requires Vercel Fluid Compute) |
| Database | Separate unclaimed Claimable Neon Postgres project; migration applied and four synthetic invoices seeded |
| Runtime values | `DATABASE_URL` and `JWT_SECRET` are configured server-side; `ADMIN_BOOTSTRAP_SECRET` is absent |
| AI authentication | Vercel request-scoped OIDC header; no stored AI Gateway key or alternate-provider fallback |

The temporary Neon database expires **2026-12-11 14:25:31 UTC** and is limited to 100 MB storage and 1 GB transfer under Neon’s [Claimable Neon terms](https://neon.com/claimable-neon). The existing Cloudflare D1 is separate and remains untouched. Live checks: public root 200, `/api/health` 200 (`authConfigured`, `aiConfigured`, and synthetic-only true; admin bootstrap false), employee signup 200, and fixture listing 200 with four samples. The one analysis request returned 503 at the pinned NVIDIA route. This is a partial deployment, not an end-to-end inference success.

## Verification evidence

The exact test, typecheck, build, hosted smoke, Playwright recording, and GitHub branch results are in [SUBMISSION.md](SUBMISSION.md). Automated checks use in-memory test doubles and do not contact Neon, Vercel, NVIDIA, or Cloudflare. The one explicit live smoke is reported separately below.

## Reuse and attribution

The requested foundations were checked on 2026-12-08: [Docling](https://github.com/docling-project/docling) and [invoice2data](https://github.com/invoice-x/invoice2data) identify MIT licenses in their GitHub repositories. They were read-only research references; no code, template, asset, or copied text from either was reused. No other team’s source was used. Direct dependencies and their licenses are listed in `package.json` and `package-lock.json`.

## Limitations

- Synthetic text only; there is no PDF/image OCR.
- Hosted AI is limited to the bundled sample dataset because NVIDIA logs prompts/outputs and labels the route trial-only.
- AI may misread a field. Deterministic checks cover defined discrepancies, and human review is still required.
- The demo is not tenant-isolated and is not ready for real finance data.
- No account recovery, SSO, payment, ledger posting, or tenant isolation. The current hosted AI route returns 503, manager/admin roles are not provisioned, and the temporary Neon database has a 72-hour expiry.
