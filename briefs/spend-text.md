# spend-text

Base: branch `admin-alerts`, commit `989d44d43c4fa3266176bfa3bdb31ad45884e9ef` (fetch it by name). Result: branch `l2/admin-spend-text`. DeepSeek only.

Rules
- The repository is PUBLIC: invented data only. The only sample address is advocate@example.com. No real names, amounts, prices, keys or model and company names anywhere.
- NEW files only, exactly the ones named here. Change no existing file: a later piece wires yours in. Never touch .github/, templates/, docs/BUILD_PLAN.md or docs/WORKER_RULES.md.
- A component is presentational: everything comes in as props, no fetch, no storage, no clock (the time is a prop). Export the prop types from your file. Do not import a type that does not exist yet.
- Look first at apps/web/src/admin/LimitForm.tsx, PauseAll.tsx, NoteField.tsx and AlertBanner.tsx and their tests: use the same way of writing, class names, buttons, confirm boxes, focus after an answer, and error lines. Extra styles go into your own new .css file, imported by your component.
- Plain English for a busy lawyer who is not a technical person. Use the texts below word for word. Dates are shown in India time.
- It must work from 360 px width without scrolling sideways, buttons at least 44 px high, with the keyboard alone, and with a screen reader (a real table has a caption and scope; an alert uses role="alert" only when it must interrupt).
- Money comes in as whole micro-dollars (1 dollar = 1 000 000) and is shown with two decimals. Never show NaN, a minus sign or an empty cell: show a dash.

Acceptance: your own unit tests cover every text, empty data, the largest values, a repeated click while busy, and a failure answer. `npm run -s typecheck`, eslint on your files, your tests and `npm run -s privacy` pass. One commit, ending with the line: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

What to build
- `apps/web/src/admin/spendText.ts` + test. Pure functions: `moneyText(micro: number | null): string`; `averageText(micro: number, drafts: number): string` (dash at 0 drafts); `draftsPerText(micro: number, drafts: number, allowanceMicro: number): string` = "{value} drafts per {allowance}, based on {n} drafts." with one decimal, or below 5 drafts "Too early to say ({n} of 5 drafts)."; `daysText(since: number, used: number): string` = "{since} days since the period began, used on {used}." (1 day in the singular); `overText(spent: number, allowance: number): string | null` = "Over by {money}."; `indiaDate(ms: number): string` like 21 Dec 2026. Test the turn of the day in India, very large numbers, 0, 1, and values that are not finite.
