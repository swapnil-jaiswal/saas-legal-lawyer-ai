# caps-form

Base: branch `admin-alerts`, commit `989d44d43c4fa3266176bfa3bdb31ad45884e9ef` (fetch it by name). Result: branch `l2/admin-caps-form`. DeepSeek only.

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
- `apps/web/src/admin/CapsForm.tsx` + test. The safety limits of one advocate, or the defaults for all. Props: `who: string | null` (null = all advocates), `values: { perDocumentMicroUsd: number; perHourMicroUsd: number; perDayMicroUsd: number; draftsPerDay: number; autoRenew: boolean }`, `defaults` of the same shape, `own: (keyof values)[]` (which ones are set for this advocate), `busy`, `error`, `onSave(changed: Partial<values>): void`, `onBackToDefault(keys): void`. Heading "Safety limits". Fields: "Dollars for one document", "Dollars in one hour", "Dollars in one day (India time)", "Drafts in one day (India time)", tick box "Renew the allowance by itself when it ends". Under each: "This is the default." or "Set for this advocate. The default is {value}." with a button "Back to the default". Only changed values are sent, after one question that lists each change as "{field}: from {old} to {new}". Amounts above 0 with at most two decimals, drafts whole from 1. A document limit above the hour limit, or an hour limit above the day limit, shows a warning but may be saved.
