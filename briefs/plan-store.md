# plan-store

Base: branch `admin-spend`, commit `c48a044bd3b91af4637bcbb613a39372ef7c851e` (fetch it by name). Result: branch `l2/admin-plan-store`. DeepSeek only.

Rules
- The repository is PUBLIC: invented data only. The only sample address is advocate@example.com. No real names, amounts, prices, keys, or model and company names. Invented rates in tests: 1 and 5, or 2 and 10, dollars for a million tokens.
- Only the files named here. Never touch .github/, templates/, docs/BUILD_PLAN.md or docs/WORKER_RULES.md. Nothing is wired in: a later piece does that. Look at packages/core/src/period.ts, periodFigures.ts and quota.ts first and write in the same way; reuse PeriodPlan from period.ts (0 means "no limit of this kind").
- All money is whole micro-dollars. Pure functions: no clock, no storage, no fetch (the time is an argument).

Acceptance: your own unit tests cover each rule at one below, exactly at and one above its limit. `npm run -s typecheck`, eslint on your files, your tests and `npm run -s privacy` pass. One commit, ending with the line: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

What to build
- `apps/relay/src/ledgerAdvPlan.ts` + test, written like apps/relay/src/ledgerAdminNote.ts (stored values in, writes out). The own values of one advocate. Key `advPlan:<account>`, value `{ v: 1 } & Partial<PeriodPlan>`. `readAdvPlan(values, account): Partial<PeriodPlan>` (missing = {}; a damaged value or an unknown field throws, as readOverride does: a damaged limit must never lift a limit); `setAdvPlan(values, account, change: { [K in keyof PeriodPlan]?: PeriodPlan[K] | null }): { ok: true; plan: Partial<PeriodPlan>; writes: Map<string, unknown> } | { ok: false; reason: 'bad_request' }`: null takes one value back to the default, 0 means no limit of this kind, other numbers must be within PERIOD_BOUNDS, autoRenew is true or false, an unknown field is refused, no change writes nothing; refused when microUsd, drafts and days would all be 0 at once after the defaults are filled in (pass the defaults as an argument). When nothing own is left the stored value becomes `{ v: 1 }`.
