# Reference papers in a case

An advocate attaches reference papers (a typed PDF, a Word file or a text file) to a case, for drafting to use. This page is the plan for the first two parts:

- **P1, papers attached to a case.** The list, kept with the draft.
- **P2, coverage and the block.** What will be used from each paper, and drafting that waits while a page is unresolved.

Not in these parts: hiding names and numbers, sending papers to a model, caching, events and size limits. **Nothing here sends paper text anywhere.** Everything is behind one switch that is off by default.

The contracts are `packages/core/src/referencePapers/contract.ts` and `apps/web/src/contractReferencePapers.ts`. Where this page and a contract differ, the contract decides.

## Rules

1. Nothing is chosen or dropped silently.
2. The screen always says which pages are used and which are not.
3. The original file never leaves the device. Pictures of pages are never sent to a model.
4. A paper problem never stops a draft from opening, being edited or being downloaded. It stops only new drafting.

## Decisions

### 1. Page text is read again from the file, not stored

The body keeps the file's name, its fingerprint (SHA-256), the number of pages, which pages were not read, and the advocate's decisions. The text read from the file is held in memory while the draft is open. After a reload, or on another device, the advocate chooses the file again and the fingerprint shows that it is the same one.

| | Read again (chosen) | Text kept on the device | Text kept in the body |
| --- | --- | --- | --- |
| Stored for a 150-page paper (estimate) | under 1 KB, about 5 KB if no page was read | about 0.4 MB in English, 1 MB in Hindi | the same 0.4 to 1 MB, written again with every save and in every backup |
| What reaches the advocate's own Drive | name, fingerprint, counts, decisions, typed text | the same | the whole text of the paper |
| On a shared computer | nothing of the paper is left after the tab closes | the text stays until it is cleared | the text stays |
| Work for the advocate | chooses the file again after a reload | none on the same device | none |

Reasons: the app already promises for "Read a document" that the text is never stored, a second store would need its own clearing at sign-out and account change, and a body with page text would make every save heavy. The cost is one more step after a reload. If that proves tiresome, a store on the device can be added later behind `ReadPaperFile` without changing the stored data.

The file name and the fingerprint do go to the advocate's Drive and backups. The fingerprint can't be turned back into the file, but anyone who has the same file can tell that it matches.

### 2. Text the advocate types is kept in the draft

It is their own work and can't be read again from anywhere. It is saved with the draft, in their own Drive and in backups, as facts are. The panel says so.

### 3. A replaced file starts with no decisions

A better file may number its pages differently. Every earlier decision is set aside and shown, and drafting waits until each is used again or deleted. Typed text is therefore never lost and never lands on the wrong page.

### 4. An entry that can't be used is held

A damaged entry or one from a newer version keeps its place, is shown, is written back unchanged and goes only when the advocate removes it. This differs on purpose from `readings`, where a damaged entry is dropped.

## How the block joins the draft button

`papersGate({ enabled, stored, loaded, reading })` returns the reasons to wait. `[]` means that drafting goes on. In `MatterWorkspace.tsx` it is asked at every way into drafting:

| Place | What it covers |
| --- | --- |
| first line of `startDraft` | Draft and Revise, from the cards and from the paper |
| the effect on `queuedDraft` | a draft started after the unsaved words question |
| first line of `onConfirmSend` | a paper changed while the preview was open |
| the effect on `queuedSend` | the same, after the unsaved words question |
| `onTryAgain` of the fault notice, for a section | Try again after a failed call |

When there are reasons, that function returns early and the notice opens with one line for each reason and a "Show the papers" button. The draft button stays pressable, so that a press explains the wait. Reading facts out of an order (`extract`) is not drafting and is not blocked.

**Today's drafting does not change:**

- With the switch off, `papersGate` returns `[]` before it looks at the stored papers. The hook does nothing, no panel is drawn and the field is written back untouched.
- With the switch on and no papers in the case, `papersGate` returns `[]`.
- The existing `MatterWorkspace` tests run with the switch missing, so they are the proof. No piece edits them.

**The switch** is `VITE_REFERENCE_PAPERS`, read at build time. Only the exact value `on` turns it on. It is not in `.env.production`, and no piece puts it there.

## Pieces

One owner for each file. A test file belongs to the owner of its piece.

| Piece | Files | Owner | Minutes | Depends on |
| --- | --- | --- | --- | --- |
| P1-1 STORE | `core/referencePapers/paperStore.ts` | A | 12 | none |
| P1-2 LIST | `core/referencePapers/paperList.ts` | B | 10 | none |
| P1-3 FILE and SWITCH | `web/referencePapers/paperFile.ts`, `web/app/referencePapersSetting.ts` | C | 10 | P1-2 |
| P1-4 HOOK | `web/app/useReferencePapers.ts` | D | 12 | P1-1, P1-2 |
| P1-5 LIST PANEL | `web/features/referencePapers/PapersPanel.tsx`, `papersPanel.css` | E | 12 | none |
| P1-6 WIRING 1 | `web/app/MatterWorkspace.tsx` | F | 10 | P1-1 to P1-5 |
| P2-1 DECISIONS | `core/referencePapers/paperDecisions.ts` | G | 8 | none |
| P2-2 COVERAGE | `core/referencePapers/paperCoverage.ts` | H | 10 | none |
| P2-3 WORDS | `core/referencePapers/coverageText.ts` | I | 8 | none |
| P2-4 COVERAGE PANEL | `web/features/referencePapers/CoveragePanel.tsx`, `coveragePanel.css` | J | 12 | P2-2, P2-3 |
| P2-5 GATE | `web/app/referencePapersGate.ts` | K | 5 | P1-1, P2-2 |
| P2-6 WIRING 2 | `web/app/MatterWorkspace.tsx` | F | 12 | P1-6, P2-1 to P2-5 |

`core` is `packages/core/src` and `web` is `apps/web/src`. P1-6 and P2-6 change the same file, so one owner does both, one after the other. The lead owns both contracts, `testPapers.ts`, `i18n-areas/reference_papers.ts`, `i18n-areas/index.ts`, `matter.ts` and this page. No piece edits those.

**Order.**

1. In parallel: P1-1, P1-2, P1-5, P2-1, P2-2, P2-3.
2. In parallel: P1-3, P1-4, P2-4, P2-5.
3. P1-6, then P2-6.

P1 can merge on its own. With the switch off nothing is visible, but the switch must not be turned on before P2-6 is merged, because the block would be missing.

## The failing tests and CI

Each case of a piece that is not built is `it.fails`, which this repository already uses for known gaps. Vitest counts it as passed while the case fails and turns the run red as soon as it succeeds. So:

- `main` stays green with the stubs in place, and no case is skipped.
- A built piece can't leave its marks behind: the first case that works turns CI red until its `.fails` is taken away.
- The piece takes away every `.fails` in its own test files and changes no other line of an existing case. New cases may be added. A case that looks wrong is reported to the lead (working rule 8).

`it.fails` also accepts a case that fails for a wrong reason, so the lead checks the cases with the acceptance below, not by the colour of the first run.

Cases that hold today are plain `it`: the body and the sync keep the new field, and the workspace is unchanged with the switch off.

## Acceptance

For every piece, from the root of the clone:

```
grep -rn "it.fails" <the piece's test files>      # prints nothing
NODE_OPTIONS=--max-old-space-size=768 timeout 120 npx vitest run <the piece's test files> --maxWorkers=1
npm run typecheck && npx eslint <the piece's files> && npm run privacy
git diff --stat <base>                              # only the piece's own files
```

And for each piece:

| Piece | Test file | Also checked by the reviewer |
| --- | --- | --- |
| P1-1 | `paperStore.test.ts` | no `throw` can leave `paperEntriesOf`; typed text is never cut |
| P1-2 | `paperList.test.ts` | no function changes its input |
| P1-3 | `paperFile.test.ts`, `referencePapersSetting.test.ts` | no text in any message or log |
| P1-4 | `useReferencePapers.test.tsx` | texts live in a ref or state only, never in a store; no effect depends on a helper's identity |
| P1-5 | `PapersPanel.test.tsx` | laptop first, then a 360 px phone; every control has a name; Hindi |
| P1-6 | `MatterWorkspace.referencePapers.test.tsx`, first group | all `MatterWorkspace.*.test.tsx` pass unedited |
| P2-1 | `paperDecisions.test.ts` | typed text can't be lost by another button |
| P2-2 | `paperCoverage.test.ts` | every page is in exactly one list |
| P2-3 | `coverageText.test.ts` | words come from the catalogue only |
| P2-4 | `CoveragePanel.test.tsx` | unsaved typed text survives a new render, and leaving asks first as for other unsaved words |
| P2-5 | `referencePapersGate.test.ts` | the switch is tested before anything else |
| P2-6 | `MatterWorkspace.referencePapers.test.tsx`, second group | the test covers the Draft press; the piece adds one case for each of the other four places in the table above |

## Edge cases

| Case | What happens | Test |
| --- | --- | --- |
| An old backup without papers | No papers, and no key is written on saving | P1-1 |
| Two devices change papers at once | The sync is not changed: one draft wins and the other is kept as a conflict copy, with its own papers. Lists are not joined, because a joined list would be a choice nobody made | P1-1, passes today |
| The same file added twice | Refused, with the name of the paper that holds it. The bytes decide, not the name | P1-2, P1-4 |
| A file with zero pages | Not added, "The file has no pages." The reader itself may answer first with "empty" or "nothing readable" | P1-2, P1-3 |
| A page typed in and the paper then replaced | The typed text is set aside and drafting waits until it is used again or deleted | P1-2, P2-1, P2-2 |
| Newer data in an older app that knows papers | The entry is held, shown and written back unchanged. It blocks drafting, because its pages can't be counted | P1-1, P2-2 |
| Newer data in an app without this feature | The draft opens and the field is kept as it is. That app drafts without the papers and can't say so | P1-1, passes today |
| A damaged entry | The draft opens and the entry is held until it is removed | P1-1 |
| The switch is turned off after papers were added | Drafting as today, and the stored papers stay untouched | P2-5, P1-6 |
| The same file is read differently by a later version | The advocate is told and the new reading sets the decisions aside | P1-2, P1-4 |
| Every page of a PDF is scanned | The existing reader refuses the whole file, so it can't be added and typed in. The refusal is shown | open question 1 |
| The draft or the account changes while a file is read | The late result is dropped and all texts leave memory | P1-4 |

## Interface strings

The strings are in `packages/core/src/i18n-areas/reference_papers.ts`, in English and Hindi, and are already in the catalogue. **All Hindi there and below is to be checked by a translator.** The main ones:

| Use | English | Hindi (to be checked by a translator) |
| --- | --- | --- |
| heading | Reference papers | संदर्भ काग़ज़ात |
| before drafting | {sent} of {total} pages will be sent. | {total} में से {sent} पृष्ठ भेजे जाएँगे। |
| after sending (a later part) | {sent} of {total} pages sent. | {total} में से {sent} पृष्ठ भेजे गए। |
| not read | Not read: 12, 13 and 88. | नहीं पढ़े गए: 12, 13 और 88। |
| typed in | Typed in by you: {list}. | आपके टाइप किए हुए: {list}। |
| not needed | Marked not needed: {list}. | ज़रूरी नहीं माने गए: {list}। |
| left out | Left out by you: {list}. | आपके छोड़े हुए: {list}। |
| block heading | Drafting waits for your reference papers | मसौदा आपके संदर्भ काग़ज़ात की प्रतीक्षा में है |
| block, not read | {name}: not read: {list}. Type the text, choose a better file or mark it not needed. | {name}: नहीं पढ़े गए: {list}। पाठ टाइप करें, बेहतर फ़ाइल चुनें या ज़रूरी नहीं चिह्नित करें। |
| block, file needed | {name}: choose the file again on this device. Its text is not stored. | {name}: इस डिवाइस पर फ़ाइल फिर से चुनें। उसका पाठ सहेजा नहीं जाता। |

"Sent" would be untrue before the sending part exists, so P1 and P2 use only the "will be sent" lines.

## Open questions

1. A PDF whose pages are all scanned is refused by the reader. Should it be possible to add it and type every page in? That needs a change in the reader.
2. Is choosing the file again after a reload acceptable, or should the text be kept on the device?
3. Should a damaged or newer entry block drafting, as planned, or only warn?
4. A Word file counts paragraphs, not pages. Is "paragraphs" clear enough on the screen?
