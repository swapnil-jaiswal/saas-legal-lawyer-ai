# reserve-core

Base: branch `admin-spend`, commit `c48a044bd3b91af4637bcbb613a39372ef7c851e` (fetch it by name). Result: branch `l2/admin-reserve-core`. DeepSeek only.

Rules
- The repository is PUBLIC: invented data only. The only sample address is advocate@example.com. No real names, amounts, prices, keys, or model and company names. Invented rates in tests: 1 and 5, or 2 and 10, dollars for a million tokens.
- Only the files named here. Never touch .github/, templates/, docs/BUILD_PLAN.md or docs/WORKER_RULES.md. Nothing is wired in: a later piece does that. Look at packages/core/src/period.ts, periodFigures.ts and quota.ts first and write in the same way; reuse PeriodPlan from period.ts (0 means "no limit of this kind").
- All money is whole micro-dollars. Pure functions: no clock, no storage, no fetch (the time is an argument).

Acceptance: your own unit tests cover each rule at one below, exactly at and one above its limit. `npm run -s typecheck`, eslint on your files, your tests and `npm run -s privacy` pass. One commit, ending with the line: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

What to build
- `packages/core/src/reserve.ts` + test. `reserveInputTokens(i: { systemBytes: number; userBytes: number; toolBytes: number; ceiling: number }): number` = min(ceiling, system + user + tool + 1000); a value that is not a whole number of at least 0 gives the ceiling (never less than is safe). `utf8Bytes(text: string): number` without building a copy of the text (a lone surrogate counts 3, an emoji 4, Devanagari 3 each). Test against TextEncoder on 200 made-up texts, and that a text of 1 million characters takes less than a second.
