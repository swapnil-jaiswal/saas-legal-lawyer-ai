# more-request-ledger

Base: branch `admin-spend`, commit `c48a044bd3b91af4637bcbb613a39372ef7c851e` (fetch it by name). Result: branch `l2/admin-more-request-ledger`. DeepSeek only.

Rules
- The repository is PUBLIC: invented data only. The only sample address is advocate@example.com. No real names, amounts, prices, keys, or model and company names. Invented rates in tests: 1 and 5, or 2 and 10, dollars for a million tokens.
- Only the files named here. Never touch .github/, templates/, docs/BUILD_PLAN.md or docs/WORKER_RULES.md. Nothing is wired in: a later piece does that. Look at packages/core/src/period.ts, periodFigures.ts and quota.ts first and write in the same way; reuse PeriodPlan from period.ts (0 means "no limit of this kind").
- All money is whole micro-dollars. Pure functions: no clock, no storage, no fetch (the time is an argument).

Acceptance: your own unit tests cover each rule at one below, exactly at and one above its limit. `npm run -s typecheck`, eslint on your files, your tests and `npm run -s privacy` pass. One commit, ending with the line: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

What to build
- `apps/relay/src/ledgerMoreReq.ts` + test, written like apps/relay/src/ledgerAdminNote.ts (a map of stored values in, a map of writes out). Key `moreReq:<account>`, value exactly `{ v: 1; askedMs: number; limit: string | null; note: string; state: 'open' | 'done' }`. `readMoreReq(values, account)` (damaged = null, never throws); `noteOf(raw: unknown): string | null` (trimmed, one line, control and direction marks removed, at most 200 characters counted by code point so that no emoji is cut, plain text; too long or not a text = null, empty is fine); `askForMore(values, account, req: { limit: string | null; note: string }, nowMs)`: one open request for each account; a second one while it is open keeps askedMs and replaces note and limit; the same request again within 10 seconds writes nothing; `closeRequest(values, account)`: open to done, a repeat writes nothing; `openRequests(entries: [string, unknown][]): { account: string; askedMs: number; limit: string | null; note: string }[]`, oldest first, damaged ones skipped. The note must not be in any error text.
