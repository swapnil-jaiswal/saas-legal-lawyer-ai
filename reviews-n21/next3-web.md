# Review 3: web join of l2/fix2-web (5c866ab7..6a3986b0, apps/web/src)

## Findings (worst first)

### 1. Required-answer repair from Check lands on Overview, not Questions, and focuses nothing
- File: apps/web/src/features/export/ExportChecks.tsx:257 (with apps/web/src/features/export/ExportChecks.tsx:275 and apps/web/src/app/MatterWorkspace.tsx:1187-1193)
- Input: injunction_application draft with empty required Court; user on Brief at Overview, opens Check and download and presses "Fix this in Brief" on the Required answers check. (Same from any Brief step other than Questions on laptop, and on phone whenever the Questions fold is closed.)
- Result: `firstEmptyAnswer` skips the field because it is inside the hidden Questions pane (`field.closest('[hidden]') !== null`), so `runRepair` passes no fieldId (`onRepair('entry')`). `onExportRepair` then sees target `entry`, no fold and no fieldId and hits `else return;`, so it never sets step `questions` or calls `requestReveal`. Probe: after the press the only shown pane is `step-overview`, and `document.activeElement` is body (no id). The same no-field call is made when the pane is not drawn or the box has no id. Hindi takes the same path. Spaces in the box are not the failing part (`trim()` treats them as empty and returns the field); the hidden-pane check is.
- Expected: the press opens the Questions step and puts the keyboard on the empty required answer (as it already does when the Questions step happens to be current).
- One-line fix: in `firstEmptyAnswer` drop the `|| field.closest('[hidden]') !== null` skip, and in `onExportRepair` when target is `entry` with no fold/fieldId fall through to `setStep('questions'); requestReveal();` instead of `else return;`.

### 2. A Download pressed on the stay while the petition's margin save is running is silently dropped
- File: apps/web/src/app/MatterWorkspace.tsx:1691 (with :1697 and :1711-1713)
- Input: petition and stay in one draft, a petition margin change whose save is still pending; press Download on petition, switch Document to stay, press Download on stay.
- Result: the stay press is dropped because `exportWaitingRef` is shared by both documents; when the petition save settles the wake is dropped as the shown document is stay, so no file is downloaded for either press. Probe values: saved files 0 after the stay press, 0 after the petition save settled, 1 only after a second stay press. Download is not permanently dead afterwards (the next press works) and unmounting while waiting downloads nothing, but the stay press is lost with no feedback.
- Expected: the stay has no pending margin save, so its Download either runs at once or is queued and runs after the wait; one document's wait must not swallow another document's press.
- One-line fix: make the waiting guard per document (`Record<DocumentId, boolean>` or a Set) instead of one `exportWaitingRef` boolean.

## Found right
- Margin wait/fail/unmount: existing 12 margin tests plus probes pass: failed save downloads with stored margins and shows the alert, two writes wait for the newest, double press gives one file, switching to stay and staying there drops the petition request, unmounting while waiting downloads nothing, and Download works again after a dropped request. The switch to stay and back before the save ends wakes the petition action under the newest closure (code path checked; rendered probe not run for that variant).
- Other repairs: ExportChecks and MatterWorkspace.repair tests pass for case, import, parties, facts, sections and filed-under targets; folds open their step, filed-under does not skip a hidden pane (`filedUnderField` has no hidden check), and a visible questions pane hands over the field id and EntrySteps focuses it on wide and phone (existing tests).
- Leftover field target: EntrySteps probe rendered a repair reveal with `revealField="repair-box"`, then re-rendered on a normal step with `revealField` still "repair-box"; focus did not return to the old box (existing wide/phone reveal tests pass).
- History question: queued-question probe for an unchanged account/draft ran the guard callback (`guardCalls` `['d1']`) after the delayed move, and App.openQuestion/openQuestion23/openQuestion25 plus navHistory.fix2 tests pass (account/draft change drops, second move refused, Keep editing, Discard replay). No wrongly dropped Back question found in those flows.
- CaseDetails: clearing the Court box on `injunction_application` keeps the box while typing (new test), then Escape/blur leaves no mount error and keeps the cleared value; petition fields remain; existing Cancel/pointer and Hindi tests pass.

## Verification run
- `vitest run` on the 6 changed test files: 101 passed.
- Probes: hidden-pane repair, workspace required-answer repair (shown `step-overview`, active body), margin two-document press, EntrySteps leftover field, CaseDetails Escape, queued App ask; probe files deleted before commit.
- `vitest run` App.openQuestion*.test.tsx and MatterWorkspace.repair.test.tsx: 23 passed.
