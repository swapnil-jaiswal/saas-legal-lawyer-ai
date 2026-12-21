# admin-wiring

Base: branch `admin-caps`, commit `b09e7587516f49baf6537460c7644441f205a758` (fetch it by name). Result: branch `l2/admin-admin-wiring`. DeepSeek only.

Rules
- The repository is PUBLIC: invented data only. The only sample address is advocate@example.com (assemble further ones from parts, as other tests do). No real names, amounts, prices, keys, or model and company names.
- Only the files named here (new test files are fine). Never touch .github/, templates/, docs/BUILD_PLAN.md or docs/WORKER_RULES.md.

Acceptance: `npm run -s typecheck`, eslint on your files, your tests, the existing tests of the files you change, and `npm run -s privacy` pass. One commit, ending with the line: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

What to build

The admin page wiring. Start from the base and cherry-pick (squash) your own finished period-card, period-history, caps-form, reset-counter and more-requests at their fixed tips; wait for `period-card-zero` below if it is not done yet. All request and answer types and parsers are in packages/core/src/limits.ts.
## W8 web admin (owner B8): adminLaterClient.ts, AdminApp.tsx, AdvocateDrawer.tsx (all 3a files)
- adminLaterClient.ts must gain: renewPeriod, setAdvocatePlan, periodHistory, moreRequests, closeRequest,
  resetCounter, each `call<AdminCapsResponses[P]>(P, req)` and the answer checked with the limits.ts parser
  (parseActResponse + isPeriodViewOrNull / isPlanPart / isRequestState; parsePeriodHistoryResponse;
  parseMoreRequestsResponse); a parser null = the usual "could not be read" error.
- AdvocateDrawer.tsx must gain: PeriodCard (period from the spend answer's PeriodView: spentMicroUsd, drafts, day =
  daysSince, activeDays = usedDays, ended mapped dollars|drafts|days else null; onRenew(plan, keep) ->
  renewPeriod({ email, plan, save: keep || undefined })), PeriodHistory (periodHistory rows; reason = endedBy, the
  window reasons document/hour/day/dayDrafts never end a period -> null), CapsForm (values = PeriodPlan fields;
  onSave(changed) -> setAdvocatePlan({ email, change: changed }); onBackToDefault(keys) -> change with each key null),
  ResetCounter (counters = RESET_COUNTERS with names from the PLAN3 limit names).
- AdminApp.tsx must gain: MoreRequests (rows from moreRequests + spend figures; onRenew -> renewPeriod; onDecline ->
  closeRequest), refreshed after each act.
- Tests: each client call refuses a damaged answer; drawer renew sends save only when kept; Back to the default sends
  null; MoreRequests renew then the row is gone.


Each new method on AdminLaterClient (apps/web/src/contractAdminLater.ts) is OPTIONAL: without it, or when the relay answers 404, the part does not show and the admin stays signed in. Use the existing pending-change ids (adminPending.ts) for every change, as SetNote does. Add one browser test e2e/admin-allowance.spec.ts in the style of e2e/admin-spend or e2e/admin-limits: renew, change a cap, back to default, reset a counter, renew from the requests list, and nothing scrolls sideways at 360 px and 390 px. If a browser cannot run on your machine say so.
