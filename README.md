# LedgerFlow

LedgerFlow is a review-first invoice workflow. A server-side model extracts fields from synthetic invoice samples, a persistent database supplies vendor and purchase-order records, deterministic rules check the evidence, and an authorized human records the outcome. Payments and ledger writes are not connected.

**Hosted app:** none. The former Cloudflare Worker was removed at the user's request on 2026-12-08. Its D1 database remains preserved and unchanged. This branch prepares a Vercel/Neon adapter; it has not been deployed and has not sent a live AI request.

**Source repository:** [deepak-c04/niat-ledgerflow](https://github.com/deepak-c04/niat-ledgerflow)

**Demo recording:** [4:01 narrated MP4](outputs/ledgerflow-demo.mp4), recorded against the former Worker before it was removed.

## Problem and solution

Invoice review often spreads supplier identity, purchase-order checks, arithmetic, duplicate detection, and approvals across separate tools. LedgerFlow puts one invoice through a visible path: synthetic sample → AI extraction → vendor/PO lookup → deterministic checks → exception explanation → human decision.

The dashboard shows pending, processed, and escalated counts. Its trace records the plan, tools, observations, errors and fallback status. Each analysis and approval decision is stored in the audit trail. A manager or admin must provide a reason to approve, reject, or request information.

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
- Parses the response into the expected schema, then checks required fields, confidence, supplier/tax identity, bank suffix, PO match/status/amount, arithmetic, date order, and possible duplicates deterministically.
- Routes any flagged or low-confidence case to review. AI can explain deterministic exceptions but cannot approve, reject, change records, or initiate a payment.
- Enforces employee, manager, and admin permissions in the backend. JWT roles are checked against the current user record for protected requests.
- Keeps an audit record for account activity, analysis, role changes, and reviewer decisions.

## Hosted AI privacy and limits

The adapter uses the exact Gateway model `nvidia/nemotron-3.5-lightning-free` and a hard provider allowlist (`only: ["nvidia"]`), supported by Vercel's [provider option docs](https://vercel.com/docs/ai-gateway/models-and-providers/provider-options). Vercel Functions use [OIDC authentication](https://vercel.com/docs/ai-gateway/authentication-and-byok); this branch does not use an API key, paid-model fallback, alternate-provider fallback, or SDK retry. A missing Vercel OIDC token leaves AI unavailable; a route failure is surfaced without switching providers or models. Prompt size is capped at 12,000 characters, output at 400 tokens, and model requests are capped at three per user and eight globally per minute plus the existing 20-call daily application limit.

Vercel currently lists this model as Free, but no hosted inference has been run and no live deployment exists. Recheck the [official model page](https://vercel.com/ai-gateway/models/nvidia/nemotron-3.5-lightning-free) before setup; the price or route can change. The NVIDIA page says prompts and outputs are logged to improve its products, advises against personal/confidential/sensitive input, and labels this route trial-only and unsuitable for production or business-critical use. Hosted AI therefore accepts only the exact bundled synthetic samples: the server rejects custom intake and refuses analysis of any other invoice record. The UI discloses this before sign-in and in the workspace. Do not use this hosted path for real customer, vendor, or finance data.

## Authentication and roles

- JWTs use HS256 and expire after four hours. Each protected request verifies the signature, expiry, account status, and current database role.
- Passwords are PBKDF2-SHA-256 hashes with per-user random salts and 100,000 iterations; plaintext passwords are not stored.
- Login failures are limited to eight per username per UTC day.
- Employees can review synthetic samples. Managers and admins can see audit history and make reasoned decisions. Admins can change roles.
- `JWT_SECRET` and `ADMIN_BOOTSTRAP_SECRET` are server-only runtime variables. The bootstrap secret creates an admin only while no active admin exists; remove it after bootstrapping. There are no default accounts.
- This is a single shared demo workspace, not a tenant-isolated accounting system.

## Local checks and preserved Worker demo

Install and run the automated checks:

```bash
npm ci
npm test
npm run typecheck
npm run build
```

`npm run dev` serves the Vite UI only. The new `/api/[...path]` server adapter runs as a Vercel Node Function; it does not make live AI/database calls during build or local unit tests. Without `DATABASE_URL` and Vercel OIDC, the hosted adapter fails closed. No Vercel credentials or database connection string are committed.

To run the preserved Worker/D1 demo locally, add ignored `.dev.vars` values for `JWT_SECRET` and `ADMIN_BOOTSTRAP_SECRET`, apply the local migration, then start Wrangler:

```bash
npx wrangler d1 migrations apply ledgerflow-niat-20261208 --local
npx wrangler dev --local
```

The local Wrangler runtime does not provide Workers AI inference. These commands are local-only; this adapter task did not run Wrangler and did not access the preserved remote D1 or recreate the Worker.

## Deployment manifest (prepared; not deployed)

No Vercel project or Neon database has been created for LedgerFlow. The logged-in Vercel Hobby account currently shows an unrelated project; leave that project untouched. For a later, separately reviewed setup, use:

| Setting | Value |
| --- | --- |
| Vercel framework | Vite |
| Project root | `.` |
| Install command | `npm ci` |
| Build command | `npm run build` |
| Output directory | `dist` |
| Node.js | `24.x` (`package.json` engine) |
| API function | `api/[...path].ts` |
| Function duration | 300 seconds (`vercel.json`; requires Vercel Fluid Compute) |
| Database | A separate Neon Postgres database; run `npm run migrate:neon` with its runtime `DATABASE_URL` before use |
| Required runtime values | `DATABASE_URL`, `JWT_SECRET`, and temporary `ADMIN_BOOTSTRAP_SECRET` |
| AI authentication | Vercel-provided `VERCEL_OIDC_TOKEN`; do not create or configure an AI Gateway API key |

Neon's [Free tier](https://neon.com/pricing) was verified as $0 with no card and project quotas of 100 CU-hours, 1 GB storage, and 5 GB egress; compute suspends at quota. A new isolated Neon database is required—the existing Cloudflare D1 is not compatible and must remain untouched. Do not create the database or Vercel project until the user reviews this manifest. The Vercel Hobby account and free model listing do not prove that a deployment has been made or live inference works.

## Verification evidence

The exact test, typecheck, build, and GitHub branch results for this adapter are in [SUBMISSION.md](SUBMISSION.md). Automated checks use in-memory test doubles and do not contact Neon, Vercel, NVIDIA, or Cloudflare. The old Worker deployment was removed; no current hosted URL is available.

## Reuse and attribution

The requested foundations were checked on 2026-12-08: [Docling](https://github.com/docling-project/docling) and [invoice2data](https://github.com/invoice-x/invoice2data) identify MIT licenses in their GitHub repositories. They were read-only research references; no code, template, asset, or copied text from either was reused. No other team’s source was used. Direct dependencies and their licenses are listed in `package.json` and `package-lock.json`.

## Limitations

- Synthetic text only; there is no PDF/image OCR.
- Hosted AI is limited to the bundled sample dataset because NVIDIA logs prompts/outputs and labels the route trial-only.
- AI may misread a field. Deterministic checks cover defined discrepancies, and human review is still required.
- The demo is not tenant-isolated and is not ready for real finance data.
- No account recovery, SSO, payment, ledger posting, Cloudflare deployment, Neon database, Vercel project, or live hosted inference is part of this branch.
