# estimate-core

Base: branch `admin-spend`, commit `c48a044bd3b91af4637bcbb613a39372ef7c851e` (fetch it by name). Result: branch `l2/admin-estimate-core`. DeepSeek only.

Rules
- The repository is PUBLIC: invented data only. The only sample address is advocate@example.com. No real names, amounts, prices, keys, or model and company names. Invented rates in tests: 1 and 5, or 2 and 10, dollars for a million tokens.
- Only the files named here. Never touch .github/, templates/, docs/BUILD_PLAN.md or docs/WORKER_RULES.md. Nothing is wired in: a later piece does that. Look at packages/core/src/period.ts, periodFigures.ts and quota.ts first and write in the same way; reuse PeriodPlan from period.ts (0 means "no limit of this kind").
- All money is whole micro-dollars. Pure functions: no clock, no storage, no fetch (the time is an argument).

Acceptance: your own unit tests cover each rule at one below, exactly at and one above its limit. `npm run -s typecheck`, eslint on your files, your tests and `npm run -s privacy` pass. One commit, ending with the line: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

What to build
- `packages/core/src/readingEstimate.ts` + test. `estimateReading(req: { parts: { chars: number; bytes: number }[]; referenceBytes: number }, model: { systemBytes: number; toolBytes: number; ceilingTokens: number; maxOutputTokens: number }, rate: { inPerMillion: number; outPerMillion: number }): { aboutMicroUsd: number; atMostMicroUsd: number }`. One call for each part, plus one joining call when there is more than one part (its input: the maximum output of every part). atMost: input tokens = min(ceiling, all bytes of the call + 1000), output = maxOutputTokens. about: input = bytes / 3 (never above atMost's input), output = half of maxOutputTokens. Round up to whole micro-dollars, about never above atMost, no parts gives 0 and 0. `leftOf(limits: { limit: number; used: number }[]): number | null` = the smallest room, a limit of 0 is skipped, null when none is left to look at, never below 0.
