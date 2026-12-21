# cost-notice

Base: branch `admin-alerts`, commit `989d44d43c4fa3266176bfa3bdb31ad45884e9ef` (fetch it by name). Result: branch `l2/admin-cost-notice`. DeepSeek only.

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
- `apps/web/src/app/CostNotice.tsx` + test (if there is no folder apps/web/src/app, put it beside the app's other notices and say so). Shown before a document of more than 50 pages is read. Props: `pages: number`, `estimateMicroUsd: number | null`, `leftMicroUsd: number | null`, `allowanceMicroUsd: number | null`, `fileName: string`, `onGoOn()`, `onCancel()`. Export `needsCostNotice(pages: number): boolean` (more than 50). A dialog: "This document has {pages} pages"; the file name as plain text; "Reading it will use about {estimate} of your {left} left."; without an estimate "Reading it will use a larger part of your allowance."; when the estimate is above what is left "This is more than you have left. Only a part may be read."; "Please check that this is the right document." Buttons "Read the document" and "Choose another". Escape cancels, focus stays inside and goes back afterwards, a double click calls once. An estimate is rounded UP to the next 10 cents and never shown as 0.
