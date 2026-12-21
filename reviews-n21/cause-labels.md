# Review: cause-labels

Branch: `l2/review-cause-labels`
Base: `origin/cause-labels` (`4a5ac9b3`)
Range reviewed: `10299e72..4a5ac9b3`
Read-only review; no source changes.

## Findings (worst first)

### 1. HIGH — The injunction application no longer keeps its old side labels
`packages/core/src/partyLabels.ts:60` maps `injunction_application` to `plaintiff_defendant`, and `partyLabelsOfPair` (`partyLabels.ts:17,25-29`) formats every pair with `side()` (`…Word(s)`). Before this change the injunction printed its definition labels plainly: `Plaintiff`, `Defendant`, `…Proforma Respondent(s)`. It now prints `…Plaintiff(s)`, `…Defendant(s)`, `…Proforma Defendant(s)`, in both English and Hindi, in both court templates.

Input: invented injunction matter with one party each side (and one proforma), no `paperChoices` (Automatic). Built cause-title lines, default template:

Before (`10299e72`):
```
Meridianpur Civil Court
Original Suit No. 17
UNDER Section 151
1. Zorvan Quillfeather
Plaintiff
VERSUS
1. Mirel Tandakar
Defendant
2. Selin Vorn
…Proforma Respondent(s)
```
After (`4a5ac9b3`):
```
Meridianpur Civil Court
Original Suit No. 17
UNDER Section 151
1. Zorvan Quillfeather
…Plaintiff(s)
VERSUS
1. Mirel Tandakar
…Defendant(s)
2. Selin Vorn
…Proforma Defendant(s)
```

Several parties (two plaintiffs, two defendants, one proforma), same matter otherwise:
- Before: `1. Zorvan Quillfeather`, `2. Mirel Tandakar`, `Plaintiff`, `VERSUS`, `1. Tavish Kordal`, `2. Selin Vorn`, `Defendant`, `3. Orin Pell`, `…Proforma Respondent(s)`
- After: same party names, then `…Plaintiff(s)`, `VERSUS`, then `…Defendant(s)`, `3. Orin Pell`, `…Proforma Defendant(s)`

The same old/new label lines appear for the Hindi draft (`Plaintiff`/`Defendant`/`…Proforma Respondent(s)` -> `…Plaintiff(s)`/`…Defendant(s)`/`…Proforma Defendant(s)`) and in the Delhi High Court template. The unchanged-type hash check also flags `injunction_application` in both languages and both templates.

Fix: in `automaticPartyPair` (`packages/core/src/partyLabels.ts:60`), return `null` for `injunction_application` instead of `'plaintiff_defendant'`:
```ts
if (definition.id === 'injunction_application') return null;
```
`chosenPartyPair` still honours an explicit non-Automatic choice at `partyLabels.ts:73`, while Automatic falls back through `buildDocument.ts:358-362` to the old definition labels and restores the exact built lines above.

### 2. MEDIUM — The choice is shown before any accepted write; refused or missing writer loses it
`choosePartyLabels` (`apps/web/src/features/doctype/partyLabelsChoice.ts:27-30`) calls `syncPartyLabelsChoice(choice)` first and then `writer?.(choice)`. The writer's signature returns `void`, and the autosave writer at `apps/web/src/app/useMatterAutosave.ts:678-680` ignores the `boolean` returned by `editWith`. `editWith` returns `false` without editing when the draft is unreadable (`useMatterAutosave.ts:577`), and `writer` is `null` before the effect registers or after unmount cleanup (`useMatterAutosave.ts:681`).

Input/result (loaded the real `partyLabelsChoice.ts` and rendered the real `DocTypeLabels` with `first_appeal`):
- No writer registered: `choosePartyLabels('plaintiff_defendant')`; rendered select has `<option value="plaintiff_defendant" selected="">Plaintiff and Defendant</option>`; writes recorded: 0.
- Writer called once but refusing the write (the unreadable-draft path): `choosePartyLabels('appellant_respondent')`; select shows `Appellant and Respondent`, writer called: 1, body unchanged.
- Expected: the control must not show a choice that was not written; on an unreadable draft it should stay at the matter's value (or be disabled).
Fix: make the writer return a boolean / throw on refusal and only call `syncPartyLabelsChoice` after a successful write (or have the hook roll back the store and disable the select when `editWith` returns false).

### 3. MEDIUM/LOW — The module-level choice leaks into the next draft/account on first render
`current` is a module singleton at `partyLabelsChoice.ts:7`, updated only by `syncPartyLabelsChoice` (`:19-24`), which is called from `useMatterAutosave`'s `useEffect` (`useMatterAutosave.ts:673-675`) after paint. `registerPartyLabelsWriter(null)` on unmount (`useMatterAutosave.ts:681`) clears the writer but never resets `current`. Sign-out unmounts the workspace without resetting it; `signOut` in `apps/web/src/app/App.tsx:925-930` does not clear it either.

Input/result: set the store to `petitioner_respondent` as if left by a previous draft/account, then render `DocTypeLabels` for a fresh `first_appeal` draft whose matter is Automatic (first render, effects not yet run). Rendered select: `<option value="petitioner_respondent" selected="">Petitioner and Respondent</option>`. The draft is Automatic, so the first frame shows another draft's/account's choice until the effect runs. This is also visible when switching drafts because `WorkspaceBody` remounts per draft id.
Fix: reset `current` in the writer cleanup / scope the store to the draft (or key it by draft id/account), and initialize the shown value from the matter rather than from module state on first render.

### 4. LOW — The Hindi control label says "names of parties", not side labels
`packages/core/src/i18n-areas/doctypes.ts:121`: `'doctype.party_labels.label': { en: 'Party labels', hi: 'पक्षकारों के नाम' }`. `पक्षकारों के नाम` means "names of the parties"; this control does not change party names, it changes the side words (Petitioner/Respondent, etc.). Input: Hindi UI of the control; result label reads `पक्षकारों के नाम`. Expected a wording for party designations, e.g. `पक्षकारों के संबोधन`. One-line fix: change the Hindi string at `doctypes.ts:121`.
(Also note the Hindi option labels for Plaintiff/Defendant and Appellant are Hindi, while the built Hindi draft intentionally prints those pairs in English because the catalogue has no exact Hindi side word; this is asserted by the tests, so not counted as a defect.)

## Task 2 — All Hindi changes, all 19 types

Compared built Hindi cause-title/memo labels at `10299e72` and `4a5ac9b3` (default template, same invented matter):

Unchanged (6):
- `petition`: `…याचिकाकर्ता(गण)`, `…प्रतिवादी(गण)`, `…प्रपत्र प्रतिवादी(गण)` (cause and memo)
- `stay`: no party label lines in either build
- `notice_tpa_106`: no party label lines in either build
- `notice_ni_138`: no party label lines in either build
- `rejoinder`: `…याचिकाकर्ता(गण)`, `…प्रतिवादी(गण)`, `…प्रपत्र प्रतिवादी(गण)` (cause)
- `counter_affidavit`: `…याचिकाकर्ता(गण)`, `…प्रतिवादी(गण)`, `…प्रपत्र प्रतिवादी(गण)` (cause)

Changed (13):
- `misc_application`: `Applicant`, `Opposite party`, `…Proforma Respondent(s)` -> `…याचिकाकर्ता(गण)`, `…प्रतिवादी(गण)`, `…प्रपत्र प्रतिवादी(गण)`
- `condonation_application`: same old -> same new
- `early_hearing_application`: same old -> same new
- `amendment_application`: same old -> same new
- `substitution_application`: same old -> same new
- `interim_relief_application`: same old -> same new
- `injunction_application`: `Plaintiff`, `Defendant`, `…Proforma Respondent(s)` -> `…Plaintiff(s)`, `…Defendant(s)`, `…Proforma Defendant(s)`
- `replication`: `Plaintiff`, `Defendant`, `…Proforma Respondent(s)` -> `…Plaintiff(s)`, `…Defendant(s)`, `…Proforma Defendant(s)`
- `evidence_affidavit`: `Plaintiff`, `Defendant`, `…Proforma Respondent(s)` -> `…Plaintiff(s)`, `…Defendant(s)`, `…Proforma Defendant(s)`
- `first_appeal`: cause and memo `Appellant`, `Respondent`, `…Proforma Respondent(s)` -> `…Appellant(s)`, `…Respondent(s)`, `…Proforma Respondent(s)`
- `second_appeal`: same as `first_appeal`
- `fafo`: same as `first_appeal`
- `special_appeal`: same as `first_appeal`

## Task 3 — Store checks

- Lost write / refused write: finding 2 (proved with rendered select output).
- Wrong draft after switching: no wrong-draft body write found in code — `WorkspaceBody` is keyed by draft id (`MatterWorkspace.tsx:709`), each hook closure writes through its own `matterRef`/`editWith`, and unmount clears the writer (`useMatterAutosave.ts:681`). The related defect is the stale first render in finding 3.
- Two tabs: the store is module state per tab, so tabs do not share `current`; each tab saves through its own autosave and the existing conflict-copy path. Not exercised in a browser here.
- Undo: the choice goes through `editWith` like other edits (`useMatterAutosave.ts:678-680`); there is no global undo stack in the workspace, only paragraph-level undo (`MatterWorkspace.tsx:1898-1939`), which does not snapshot paper choices. No stale-undo defect found.
- Closed draft: Close awaits `autosave.flush()` before `onClose` (`MatterWorkspace.tsx:2128-2146`), and unmount clears the writer. A choice accepted by `editWith` is flushed on Close; the only loss is the refused/no-writer case above.
- Sign-out: sign-out does not reset the module `current`, which is finding 3. `signOut` (`App.tsx:925-930`) does not await `flushOpenDraft`; the hook's unmount effect does call `void flush()` (`useMatterAutosave.ts:660-665`), so no separate lost-write proof was established.
- Backup and restore: choice survives parse and encrypted backup. Existing test in `packages/core/src/causeLabels.test.ts` ("saves the choice with the matter, reloads it through the parser and keeps it in an encrypted backup") passed; `parseMatterBody` and `decryptBackup` preserved `{ partyLabels: 'appellant_respondent', partyLabelsByCount: true }` and the built pair.

## Task 4 — Unchanged types in both court templates

Built documents and SHA-256 compared at `10299e72` and `4a5ac9b3` for `petition`, `stay`, `rejoinder`, `counter_affidavit` (also notices and all other types where noted), in English and Hindi, on both shipped templates (`default` and `delhi-hc`). All hashes were identical old vs new; identical again with a stored `paperChoices.partyLabels = 'plaintiff_defendant'` on those four types. This matches the existing tests (3 files, 67 tests passed: `causeLabels.test.ts`, `hindiLabels.test.ts`, `oldDrafts.test.tsx`).

## Task 5 — The control

- Name: `<label htmlFor>` with `useId()` on `<select>` (`DocTypeLabels.tsx:39-44`); accessible name is the translated `doctype.party_labels.label`. Works with `getByLabel` in the added e2e.
- Hindi wording: finding 4 for the label; the four option strings are `स्वतः`, `याचिकाकर्ता और प्रतिवादी`, `वादी और प्रतिवादी`, `अपीलकर्ता और प्रतिवादी` (`doctypes.ts:122-134`).
- Keyboard: native `<select>` (no custom key handler), 44 px minimum height and 16 px font (`DocTypeLabels.tsx:19-22`); tab/arrow/Enter behaviour is the browser's.
- Phone width: `width: 100%`, `maxWidth: 320`, `minWidth: 0`, `boxSizing: border-box`, `maxWidth: 100%` on parent (`DocTypeLabels.tsx:15,19-22`); no fixed width that would overflow a 320 px viewport.
- Shows for types where it does nothing: `showsChoice = followsMainCase(definition)` (`DocTypeLabels.tsx:33`). It shows for the 13 types: four appeals, six non-stay applications, `injunction_application`, `replication`, `evidence_affidavit`; hidden for petition, stay, notices, rejoinder, counter affidavit. For each of the 13 shown types, I built the document with each of the three pairs in English and Hindi and at least one non-Automatic choice changed the output (all 13 had `true` for applicable options), so no shown type is a no-op. `petition`/`stay` are drawn by `ExportPanel`, which does not render `DocTypeLabels`.

## What was right

- Automatic mapping for the four appeals and the six High Court applications changes the side labels as described, and the choice override works for every changed type.
- Leading dots, bracketed plural and `partyLabelsByCount` work for all three pairs; Hindi Petitioner/Respondent gets the Hindi words, and pairs without an exact Hindi word stay English as a whole pair.
- Tolerant `readPaperChoices` drops bad `partyLabels` values and keeps the other choices; `withPartyLabelsChoice` keeps unknown keys and removes the key when set to Automatic.
- Backup/restore, `parseMatterBody`, and the three changed test files pass.
