# web-reading

Base: branch `admin-caps`, commit `b09e7587516f49baf6537460c7644441f205a758` (fetch it by name). Result: branch `l2/admin-web-reading`. DeepSeek only.

Rules
- The repository is PUBLIC: invented data only. The only sample address is advocate@example.com. No real names, amounts, prices, keys, or model and company names.
- Only the files named here (new test files are fine). Never touch .github/, templates/, docs/BUILD_PLAN.md or docs/WORKER_RULES.md.
- An answer without the new fields, or with damaged ones, must behave exactly as the app does today.

Acceptance: `npm run -s typecheck`, eslint on your files, your tests, the existing tests of the files you change, and `npm run -s privacy` pass. One commit, ending with the line: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

What to build

Merge your own finished branch `l2/admin-cost-notice` first (it holds CostNotice).
## W7 web reading (owner B6): apps/web/src/reading/readingClient.ts, app/useReading.ts
- readingClient.ts:257: on `parseLimitReached(body)` keep the parts read: result not complete,
  `stopped: { ...stop, partsDone, of }`; Go on sends the remaining parts with the SAME docId, then the join.
- useReading.ts: needsCostNotice(pages) -> POST /v1/reading/estimate -> CostNotice (estimate = aboutMicroUsd,
  left = leftMicroUsd); noticeFor('limit_reached') maps to the catalogue key limit_reached.
- Tests readingClient.stop.test.ts: refusal at part 3 of 5 keeps parts 1-2, partsDone 2, of 5; Go on sends 3-5 then
  join with the same docId; useReading: 50 pages no notice, 51 a notice.


The estimate request and answer types do not exist yet: define them in packages/core/src/limits.ts under the names ReadingEstimateRequest { pages, purpose } and ReadingEstimateResponse { aboutMicroUsd, leftMicroUsd } with one parser each (null on anything damaged) and tests. If the estimate request fails or is not known by the relay, the reading simply goes on without a notice. The money texts are for advocates: dollars with two decimals, "about $X of your $Y left".
