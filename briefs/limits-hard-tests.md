# limits-hard-tests

Base: branch `admin-caps`, commit `b09e7587516f49baf6537460c7644441f205a758` (fetch it by name). Result: branch `l2/admin-limits-hard-tests`. DeepSeek only.

Rules
- The repository is PUBLIC: invented data only. The only sample address is advocate@example.com (assemble further ones from parts, as other tests do). No real names, amounts, prices, keys, or model and company names.
- Only the files named here (new test files are fine). Never touch .github/, templates/, docs/BUILD_PLAN.md or docs/WORKER_RULES.md.

Acceptance: `npm run -s typecheck`, eslint on your files, your tests, the existing tests of the files you change, and `npm run -s privacy` pass. One commit, ending with the line: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

What to build

Test only, new file packages/core/src/limits.hard.test.ts: attack every parser in packages/core/src/limits.ts with damaged input: wrong types, NaN, Infinity, negative and fractional money, numbers over Number.MAX_SAFE_INTEGER, missing and extra fields, very long texts, arrays in place of objects, `__proto__` keys, and 500 generated cases with a fixed seed. Each must give null (or drop only the damaged row where the parser says so), never throw and never let a damaged number through. Report a real fault in your status file with file:line, do not change limits.ts.
