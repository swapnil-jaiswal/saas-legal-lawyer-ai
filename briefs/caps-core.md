# caps-core

Base: branch `admin-spend`, commit `c48a044bd3b91af4637bcbb613a39372ef7c851e` (fetch it by name). Result: branch `l2/admin-caps-core`. DeepSeek only.

Rules
- The repository is PUBLIC: invented data only. The only sample address is advocate@example.com. No real names, amounts, prices, keys, or model and company names. Invented rates in tests: 1 and 5, or 2 and 10, dollars for a million tokens.
- Only the files named here. Never touch .github/, templates/, docs/BUILD_PLAN.md or docs/WORKER_RULES.md. Nothing is wired in: a later piece does that. Look at packages/core/src/period.ts, periodFigures.ts and quota.ts first and write in the same way; reuse PeriodPlan from period.ts (0 means "no limit of this kind").
- All money is whole micro-dollars. Pure functions: no clock, no storage, no fetch (the time is an argument).

Acceptance: your own unit tests cover each rule at one below, exactly at and one above its limit. `npm run -s typecheck`, eslint on your files, your tests and `npm run -s privacy` pass. One commit, ending with the line: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

What to build
- `packages/core/src/capCheck.ts` + test. `type LimitKind = 'period_dollars'|'period_drafts'|'period_days'|'paper_dollars'|'hour_dollars'|'day_dollars'|'day_drafts'`; `interface LimitStop { limit: LimitKind; untilMs: number | null }`; `interface CapState { period: { startMs: number; reservedMicroUsd: number; settledMicroUsd: number; drafts: number; openMatters: string[]; draftIds: string[] } | null; paper: { reservedMicroUsd: number; settledMicroUsd: number }; slots: { atMs: number; microUsd: number }[]; day: { day: string; microUsd: number; draftIds: string[] } | null }`; `capCheck(state, need: { maxMicroUsd: number; matterId: string | null }, plan: PeriodPlan, nowMs): { stops: LimitStop[]; first: LimitStop | null }`.
  Rules: every limit is used so far + running + this call's highest cost <= limit. Period dollars; period drafts (only for a matter that is not in draftIds or openMatters); period days (now >= start + days x 86400000 stops); dollars for one paper; dollars in the last 60 minutes (slots are 5-minute steps, a slot counts while atMs > now - 3600000); dollars and drafts of the India day (another day counts as 0; use indiaDayOf and nextIndiaMidnight from indiaTime.ts). A limit of 0 is skipped. No period yet = 0 used, nothing is stopped by days.
  untilMs: null for the period limits and the paper; the next India midnight for the day limits; for the hour the first moment, exact to a slot, at which this call fits (null when the call alone is larger than the hour limit). `first` is the stop that lasts longest: null beats every time. A call that is alone larger than the paper or day limit gives untilMs null too.
