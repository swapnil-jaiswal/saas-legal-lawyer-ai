# period-card-zero

Base: branch `admin-caps`, commit `b09e7587516f49baf6537460c7644441f205a758` (fetch it by name). Result: branch `l2/admin-period-card-zero`. DeepSeek only.

Rules
- The repository is PUBLIC: invented data only. The only sample address is advocate@example.com (assemble further ones from parts, as other tests do). No real names, amounts, prices, keys, or model and company names.
- Only the files named here (new test files are fine). Never touch .github/, templates/, docs/BUILD_PLAN.md or docs/WORKER_RULES.md.

Acceptance: `npm run -s typecheck`, eslint on your files, your tests, the existing tests of the files you change, and `npm run -s privacy` pass. One commit, ending with the line: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

What to build

Small change to your own period-card (start from its fixed tip on top of the base): 0 means "no limit of that kind" and is allowed for dollars, drafts or days, with the hint "0 means no limit of this kind." under the fields. Only all three at 0 is refused: "Set at least one of dollars, drafts or days.". A card whose plan holds a 0 shows "No limit" in place of "of 0". Everything else stays as it is. Tests for each field at 0 and for all three.
