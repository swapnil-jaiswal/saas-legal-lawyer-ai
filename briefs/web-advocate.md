# web-advocate

Base: branch `admin-caps`, commit `b09e7587516f49baf6537460c7644441f205a758` (fetch it by name). Result: branch `l2/admin-web-advocate`. DeepSeek only.

Rules
- The repository is PUBLIC: invented data only. The only sample address is advocate@example.com. No real names, amounts, prices, keys, or model and company names.
- Only the files named here (new test files are fine). Never touch .github/, templates/, docs/BUILD_PLAN.md or docs/WORKER_RULES.md.
- An answer without the new fields, or with damaged ones, must behave exactly as the app does today.

Acceptance: `npm run -s typecheck`, eslint on your files, your tests, the existing tests of the files you change, and `npm run -s privacy` pass. One commit, ending with the line: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

What to build

Merge your own finished branch `l2/admin-allowance-banner` first (it holds AllowanceBanner).
## W9 web advocate (owner B9): App.tsx, useDrafting.ts
- App.tsx: AllowanceBanner state from me.allowance (parseAllowanceView) and the last LimitStop: period_* -> 'ended',
  paper_dollars -> 'document', hour_dollars -> { hour, againMs: untilMs }, day_dollars -> 'day', day_drafts ->
  'dayDrafts'; an hour/day stop with untilMs null (the call alone is above that limit) -> 'document', which offers
  Request more; pct >= 80 and no stop ->
  near. onRequestMore -> POST REQUEST_MORE_PATH.
- useDrafting.ts: a section refused with limit_reached keeps the finished sections and shows the banner, not the
  generic error.
- Tests: each LimitKind maps to one banner kind; 79% no banner, 80% near; Request more sends limit + note.


REQUEST_MORE_PATH, parseAllowanceView, parseLimitReached and LimitStop are in packages/core/src/limits.ts. A failed Request more keeps the typed note and offers another try.
