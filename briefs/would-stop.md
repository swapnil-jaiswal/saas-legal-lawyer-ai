# would-stop

Base: branch `admin-caps`, commit `b09e7587516f49baf6537460c7644441f205a758` (fetch it by name). Result: branch `l2/admin-would-stop`. DeepSeek only.

Rules
- The repository is PUBLIC: invented data only. The only sample address is advocate@example.com (assemble further ones from parts, as other tests do). No real names, amounts, prices, keys, or model and company names.
- Only the files named here (new test files are fine). Never touch .github/, templates/, docs/BUILD_PLAN.md or docs/WORKER_RULES.md.

Acceptance: `npm run -s typecheck`, eslint on your files, your tests, the existing tests of the files you change, and `npm run -s privacy` pass. One commit, ending with the line: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

What to build

apps/web/src/admin/LimitHits.tsx and its test: a presentational list "Limits reached". Props: rows { email, limit: LimitKind (from packages/core/src/limits.ts), count, lastMs, dry: boolean }[] and ruleOn: boolean. Heading "Limits reached"; when ruleOn is false the line "Only a trial count: nobody was stopped." and each row says "Would have stopped"; when true "Stopped". Plain names of the limits: Dollars of the allowance, Drafts of the allowance, Days of the allowance, Dollars on one document, Dollars in one hour, Dollars in one day, Drafts in one day. Last time in India time with the existing formatIst. Newest first, then by email. Empty: "No limit has been reached.". A row whose limit is unknown or whose numbers are damaged is skipped. On a phone each row is a card, as in AdvocateTable. No request of its own, no wiring.
