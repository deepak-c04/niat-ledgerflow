# LedgerFlow UI demo script

## Current status (2026-12-08)

The public production alias is [https://ledgerflow-niat.vercel.app](https://ledgerflow-niat.vercel.app), latest deployment `dpl_AQp47SeN3zYXbkJQbL2JzHMd2cnp`. Root and health return 200, employee signup returns 200, and listing the four bundled synthetic fixtures returns 200. One hosted analysis request returned 503 at the pinned NVIDIA route with no invoice result. The first deployment allowed at most one same-provider transient retry, but the sanitized response does not reveal whether it occurred; no further analysis request was submitted, and the latest deployment disables hosted retries. The temporary Claimable Neon database expires 2026-12-11 14:25:31 UTC and is limited to 100 MB storage and 1 GB transfer. The current local checks are 36 tests plus passing typecheck and build. Do not present this as a successful hosted AI workflow.

## Recording

[Play the 3:06 narrated UI walkthrough](outputs/ledgerflow-ui-demo.mp4). It was captured with Playwright's page-level `recordVideo` at 1280×720 from the rendered LedgerFlow app, not from a desktop screenshot or a slide sequence.

This is a historical local-only recording made before the current Vercel deployment. The run uses synthetic invoice/vendor data, the real API handler, local Ollama `qwen3.5:9b`, and in-memory SQLite. It makes loopback requests only and contains no hosted model request. The Cloudflare Worker was removed and D1 remains preserved. No payment is made. Passwords and session tokens are not shown; the visible account names are synthetic demo accounts.

The new invoice ID in this run is `bd3c785e-0a5d-4223-9963-a0052c886574` (not the bundled `demo-invoice-001`). Its API sequence was intake 201, analysis 200, manager decision 200, and same-ID replay 409 with exactly one approval audit event. The ending card shows source commit `de07bd4ef7b200e7033484266d46e8214747694e` and 34 passing tests across four files at the time of capture; the current branch has 36 passing tests.

The talk track below describes the actual historical clip. Its “no hosted app” statements were accurate for that local recording and do not describe the current partial production deployment listed above.

## Timed walkthrough and talk track

| Time | Screen and action | Suggested narration |
| --- | --- | --- |
| 0:00–0:18 | Sign-in and synthetic-data disclosure | “LedgerFlow is a review-first invoice workflow. There is no hosted app today. This walkthrough uses synthetic data and local services only.” |
| 0:18–0:38 | Employee dashboard and invoice intake | “As an employee, I can add a synthetic supplier invoice. The API creates a new invoice record; this is a fresh ID, not the bundled sample. No real vendor or bank data is used.” |
| 0:38–1:05 | Local model trace and extracted fields | “Local Qwen extracts the fields and confidence values. The trace shows the model call, vendor and purchase-order reads from SQLite, and deterministic checks. The model does not choose the route.” |
| 1:05–1:22 | Near-duplicate evidence and employee role gate | “The invoice number differs by one digit and the issue date is one day away. Vendor, currency, and total match the prior synthetic record. LedgerFlow labels the compared fields, gives a human-review reason, and leaves the employee without decision permission.” |
| 1:22–1:46 | Manager review and reasoned approval | “Now the manager reviews the same evidence and enters a reason. The API records a review outcome only. There is no payment or ledger-write action.” |
| 1:46–2:24 | Audit table and local replay safeguard | “The audit row identifies the invoice, manager, decision, reason, and time. This clearly labeled developer control resubmits the exact decision for the newly created ID. The backend returns HTTP 409, and the audit still contains one approval event.” |
| 2:24–3:06 | Result card and service status | “The source revision has 34 passing automated tests. The recording used local Ollama and in-memory SQLite. Workers AI is integrated in source but was not live-verified after Worker removal; Cloudflare D1 remains preserved. There is no hosted app and no payment action.” |

Timecodes are approximate transitions in the fixed 185.94576-second recording. The local replay-control page is a test aid, not a product route exposed by a deployed service.

## Capture and review evidence

- Fresh synthetic workflow: invoice ID `bd3c785e-0a5d-4223-9963-a0052c886574`; intake 201, local analysis 200, manager decision 200, replay 409, one approval audit event. The visible field comparison marks invoice number `OES-2026-1042` vs `OES-2026-1043` and issue date `2026-11-04` vs `2026-11-03` as near, with vendor, currency, and total as matches.
- Actual UI frames inspected at the start, middle, and end, plus extracted fields, exception evidence, manager review, audit, and replay result.
- MP4 metadata: 185.94576 seconds, 1280×720, H.264 video and AAC audio. Full FFmpeg decode passed.
- The first capture attempt stopped before intake because a dashboard text locator was too strict. The locator was corrected, the local database was restarted, and the complete fresh run above passed.

## Supporting recordings

- [Supporting five-card explainer](outputs/ledgerflow-supporting-explainer.mp4) — presentation-style context only; it is not the product UI recording or evidence of runtime inference.
- [Historical Worker demo](outputs/ledgerflow-demo.mp4) — recorded before the Worker was removed; it does not represent current hosted service status.
