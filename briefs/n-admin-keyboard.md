# n-admin-keyboard

Base: branch `admin-caps`, commit `7187327b004a6cb1b9237dbaf0f806ef10928c98` (fetch it by name). Result: branch `l2/n-admin-keyboard`. DeepSeek only.

Rules
- The repository is PUBLIC: invented data only. The only sample address is advocate@example.com (assemble further ones from parts, as other tests do). No real names, amounts, prices, keys, or model and company names.
- Only new test files. Never touch .github/, templates/, docs/BUILD_PLAN.md or docs/WORKER_RULES.md. Never change product code: a real fault is written as it.fails with a one-line note, and in the commit message.
- When your full test run ends and passes, delete this copy's node_modules/.vitest-cache, unless the copy is still being fixed. Never touch the shared package store.

Acceptance: typecheck, eslint on your files, your tests and `npm run -s privacy` pass. One commit, ending with the line: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

What to build

e2e/admin-keyboard.spec.ts: the admin page with the keyboard alone, on the mocks the other admin specs use: open an advocate, renew, renew with changes, edit a safety limit, reset a counter, answer a request for more, close the drawer. Focus is always visible, never lost to the page top after a press, and Escape closes the drawer and returns focus to the row.
