# n-relay-damage

Base: branch `admin-caps`, commit `7187327b004a6cb1b9237dbaf0f806ef10928c98` (fetch it by name). Result: branch `l2/n-relay-damage`. DeepSeek only.

Rules
- The repository is PUBLIC: invented data only. The only sample address is advocate@example.com (assemble further ones from parts, as other tests do). No real names, amounts, prices, keys, or model and company names.
- Only new test files. Never touch .github/, templates/, docs/BUILD_PLAN.md or docs/WORKER_RULES.md. Never change product code: a real fault is written as it.fails with a one-line note, and in the commit message.
- When your full test run ends and passes, delete this copy's node_modules/.vitest-cache, unless the copy is still being fixed. Never touch the shared package store.

Acceptance: typecheck, eslint on your files, your tests and `npm run -s privacy` pass. One commit, ending with the line: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

What to build

apps/relay/src/periodDamage.test.ts: stored allowance records with one field at a time missing, null, negative, NaN, huge or of the wrong type, rule off and on: with the rule off no advocate is refused or gets a 5xx; with it on the answer is an allowed call or a clear limit answer, and money already counted never goes down.
