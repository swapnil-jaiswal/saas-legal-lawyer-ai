# guide-allowance

Base: branch `admin-spend`, commit `c48a044bd3b91af4637bcbb613a39372ef7c851e` (fetch it by name). Result: branch `l2/admin-guide-allowance`. DeepSeek only.

Rules
- The repository is PUBLIC: invented data only. The only sample address is advocate@example.com. No real names, amounts, prices, keys, or model and company names. Invented rates in tests: 1 and 5, or 2 and 10, dollars for a million tokens.
- Only the files named here. Never touch .github/, templates/, docs/BUILD_PLAN.md or docs/WORKER_RULES.md. Nothing is wired in: a later piece does that. Look at packages/core/src/period.ts, periodFigures.ts and quota.ts first and write in the same way; reuse PeriodPlan from period.ts (0 means "no limit of this kind").
- All money is whole micro-dollars. Pure functions: no clock, no storage, no fetch (the time is an argument).

Acceptance: your own unit tests cover each rule at one below, exactly at and one above its limit. `npm run -s typecheck`, eslint on your files, your tests and `npm run -s privacy` pass. One commit, ending with the line: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

What to build
- `docs/guide-drafts/allowance.md` (a new folder, not listed in the guide yet, so that no guide test changes). A page for advocates, in the form of the pages in docs/guide (read three of them and docs/guide/README.md first): the drafting allowance (it begins with the first draft and ends when its dollars, its drafts or its days are used up, whichever comes first; the administrator renews it), the safety limits for one document, one hour, one day and the number of drafts in a day, why they exist (a wrong document must not use up everything), what you see when one is reached, that finished parts are always saved, when you can go on, the question before a document of more than 50 pages, and "Request more" with an optional note (never client names). Short steps, plain English, no amounts, no names of companies or models.
