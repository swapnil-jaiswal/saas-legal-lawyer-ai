# allowance-banner

Base: branch `admin-alerts`, commit `989d44d43c4fa3266176bfa3bdb31ad45884e9ef` (fetch it by name). Result: branch `l2/admin-allowance-banner`. DeepSeek only.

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
- `apps/web/src/app/AllowanceBanner.tsx` + test (if there is no folder apps/web/src/app, put it where the app's other banners are and say so). What the ADVOCATE sees. Props: `state: { kind: 'near'; percent: number } | { kind: 'ended' } | { kind: 'document' } | { kind: 'hour'; againMs: number } | { kind: 'day'; againMs: number } | { kind: 'dayDrafts'; againMs: number } | null`, `request: 'none' | 'sending' | 'sent' | 'failed'`, `onRequestMore(note: string): void`. Texts: near "You have used {percent}% of your drafting allowance."; ended "Your drafting allowance is used up. You can still open, edit and download your drafts."; document "This document has reached its safety limit. Your finished parts are saved. Ask for more if you need to go on."; hour "You have reached the limit for one hour. Your finished parts are saved. You can go on at {time}."; day and dayDrafts "You have reached today's limit. Your finished parts are saved. You can go on at {time} on {date}." For ended, document, day and dayDrafts a button "Request more" opens an optional note (200 characters, hint "Do not enter client names or case details.") with "Send request". Then "Your request was sent. You will be able to go on once it is approved." or "The request could not be sent. Please try again." with the note kept. null shows nothing.
