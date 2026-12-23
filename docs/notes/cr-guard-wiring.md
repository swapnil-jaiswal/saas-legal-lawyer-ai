# cr-guard-tests: the case register's names guard on every send path

Branch `l2/cr-guard-tests` at `1c699e29` (start sha, the base of this note). Tests and a note only: no app or
`packages` source file is changed. Pieces owned elsewhere (L1) make the changes named below.

## The guard, and where it is called today

- `guardRequest` — `apps/web/src/drafting/caseNameGuard.ts:40-59` — builds a request with `build(matter)`, walks every
  free-text string of the built request, and calls `withCaseNames` (`packages/core/src/caseWords.ts:428-468`). Each
  hidden person of the case (`hiddenPeople(people)`, `packages/core/src/casePeople.ts:84`) whose name stands in one of
  those texts and is on no party of the paper is added to the request matter as a hidden party (`hidden: true`, the
  person's aliases and their Devanagari readings), and the request is built again, up to three passes. `people: null`
  returns `build(matter)` untouched.
- Today `grep -rn guardRequest apps/web/src packages/core/src` finds it only in `caseNameGuard.ts` and
  `apps/web/src/drafting/caseNames.privacy.test.ts`. **No production path calls it.**
- The register's people list is not passed to any request builder. The open case's record is
  `caseHost.state.record` (`apps/web/src/app/caseHost/useCaseHost.ts:65`, type `CaseRegisterState` in
  `apps/web/src/contractCaseRegister.ts:120-127`); `MatterWorkspace.tsx:1098` already reads it as `caseRecord`.
  The people list to hand over is `caseRecord.people` when the record is an object, else `null` (paper in no case,
  unread or `'missing'` record, or the register switch off). `people: null` keeps every request exactly as it is today.
- Exact contract L1 adds (the tests in this piece pass the same member name): a `people?: readonly CasePerson[] | null`
  member on `DraftingOptions` (`apps/web/src/app/useDrafting.ts:214`), `AuthoritiesOptions`
  (`apps/web/src/app/useAuthorities.ts:96`), the `RunSection` input (`apps/web/src/contract.ts:260-264`), the
  `RunExtract` input (`contract.ts:265`) and the `RunChecks` input (`contract.ts:279-280`); `newId` is already in
  `DraftingDeps` (`contract.ts:251`). `MatterWorkspace.tsx:1516-1537` (useDrafting) and `:1538-1555` (useAuthorities)
  pass it from `caseRecord`.

What the guard adds on top of today's masking: `withRequestHidden` (`apps/web/src/drafting/docAnswerNames.ts:727`)
already hides unregistered full name runs it detects in the request text (a fact saying "Mira Tandakar paid the fee."
goes out as `[[PARTY_2]]` today). The guard also hides what that detector misses but the case register knows: a surname
alone ("Tandakar was heard."), a single word, a lowercase spelling, a registered alias, Devanagari spellings. The tests
below use a surname alone for that reason.

## Send paths

Line numbers are at `1c699e29`.

| # | Path | Where the request is built and sent | guardRequest today | Change L1 makes |
|---|------|-------------------------------------|--------------------|-----------------|
| 1a | Section, send preview | `apps/web/src/app/useDrafting.ts:574-619`: map at `:591`, request at `:598` (`requestOf` `:566-572`), `withRequestHidden` at `:607`, `build('model')` at `:608`, `preview.json` at `:610` | No | Before `:591`: `const guarded = guardRequest({ matter: basedOn, people: registerPeople, build: (m) => requestOf(m, sectionId, instruction), newId: deps.newId });`. Build the map from `guarded.matter.parties`, `withRequestHidden(map, definition, guarded.matter, guarded.request)`, `deps.build('model', guarded.request, personalMap)`. Keep `basedOn` as the matter on screen (the stale check compares it with `latest.current`); carry the guarded matter and request in the preview (a new field on `SendPreview`) for 1b. Request id: `requestOf` draws a fresh id per call, so compare the two bodies apart from `requestId`, as `:686` already does. |
| 1b | Section, Confirm and send | `apps/web/src/app/useDrafting.ts:665-712`: map at `:666`, request at `:674`, `withRequestHidden` at `:680`, `build('model')` at `:681`, `sameApartFromRequestId` at `:686`, `runSectionFn` at `:702-713` with `matter: sending.basedOn`, `body: sending.body`, `request` | No | Run `guardRequest` on `currentMatter` the same way; map from `guarded.matter.parties`; pass `guarded.matter` as `matter`, `guarded.request`, its body, and `people: registerPeople` to `runSectionFn`. Preview bytes equal sent bytes: 1a and 1b use the same guarded build, so `:686` still holds. |
| 1c | Section, runner's own build (no preview body) | `apps/web/src/drafting/runSection.ts:60-102`: register map `:67`, request `:83-87`, `withRequestHidden` `:91`, `build` `:93`, `client.call` `:102` | No | Per `~/projects/cr-names-2.wiring.md` §1: `guardRequest({ matter, people: input.people ?? null, build, newId: deps.newId })` before the map is derived; `matter = guarded.matter`; map from `matter.parties`; `withRequestHidden(guardedMap, definition, matter, request)`; build from the guarded matter. Keep the `input.request`/`input.body` path as it is: it comes from 1a/1b already guarded. |
| 2 | Extraction, request | `apps/web/src/drafting/runExtract.ts:179-200`: register map `:183`, map `:190` (`extractMaskMap` `:38-42`), `maskedText` `:191`, request `:193`, `build` `:194`, `client.call` `:200` | No | Per `~/projects/cr-names-2.wiring.md` §2: `people` in the `RunExtract` input; guard with a build that returns the extract request built from the guarded matter (`extractMaskMap` over `guarded.matter.parties`); `matter = guarded.matter`; map and `maskedText` from the guarded matter. |
| 2p | Extraction, confirmation sheet preview (the text ticked before sending) | `apps/web/src/app/MatterWorkspace.tsx:1678-1682`: `extractText` `:1678`, `previewMask(..., extractMaskMap(matter, maskMap, maskDeep))` `:1681-1682` | No | Use the same guarded map `runExtract` will use: `guardRequest({ matter, people, build: (m) => extractMaskMap(m, buildMaskMapFromParties(m.parties), maskDeep), newId })` (or pass `people` into `extractMaskMap`), then `previewMask(maskSource, guardedMap)`. Otherwise the sheet can tick a text with a case-hidden surname readable while the request hides it, or the reverse. |
| 3 | Support check (citation check), model call | `apps/web/src/authorities/runChecks.ts:280-301`: `liveMatter` `:280`, `liveMap` `:281`, `supportHeldTicket` `:282`, request `:292-293`, `withRequestHidden` `:296`, `build('model')` `:297`, `deps.model.call` `:301` | No | `people` in the `RunChecks` input (`contract.ts:279`). Guard `liveMatter` with `input.people ?? null` before `:281`; derive `liveMap` from `guarded.matter.parties`; `supportHeldTicket(proposition, passage, liveMap, guarded.matter.parties)` on the guarded map and parties (a surname the case hides must not read as "a party's name still visible", and the claim goes hidden); `withRequestHidden(liveMap, null, guarded.matter, request)`. |
| 3p | Support check, preview of the body that would be sent | `apps/web/src/app/useAuthorities.ts:1618-1633`: request `:1626-1628`, `withRequestHidden(map, null, matter, request)` `:1630`, `build` `:1631` | No | Guard `matter` with `people` from `AuthoritiesOptions` before `:1630`; `withRequestHidden(guardedMap, null, guarded.matter, request)`; the preview text must equal the text 3 sends. |
| 1d | `useAuthorities` hands the run its snapshot | `apps/web/src/app/useAuthorities.ts:1492-1494` | No | Pass `people` in the `runChecksFn` input (and the workspace's `liveMatter` ref stays the matter on screen). |
| 4 | Authority search query (relay `/v1/ik/search`) | `apps/web/src/app/useAuthorities.ts:1143-1157`: `holdOfText` `:1145`, `build('search', { query, page }, map)` `:1149`, `ik.search` `:1157` | No | The query is the advocate's own text. A name the case register hides but the paper does not list is not in `map` and is not held by `holdOfText` (that reads only the paper's parties and numbers, `features/authorities/heldText.ts:15-21`), so it goes out readable. Guard before `:1149`: `guardRequest({ matter, people, build: (m) => build('search', { query, page }, core.buildMaskMapFromParties(m.parties)), newId })`; when `guarded.added` is not empty, build with the guarded map (the hidden name becomes its token in the query) or refuse the query with `unmasked_name` as `:1146-1147` does. No new model call is made here. |
| — | Authority fragment (relay `/v1/ik/fragment`) | `apps/web/src/app/useAuthorities.ts:1482` only forwards to `ik.fragment`; `runChecks` never calls `fragment` (grep) | n/a | No query is built in the app today; nothing to wire. |
| — | Judgment meta and document lookups | `apps/web/src/app/useAuthorities.ts:493`, `:1203`; `apps/web/src/authorities/runChecks.ts:126`, `:132` | n/a | Send only a numeric `docId` (`outgoing.ts:48-51`, `meta`/`doc` carry no free text), so the guard has nothing to add. |
| — | Outgoing wrapper and the last guard | `apps/web/src/app/MatterWorkspace.tsx:946-950` (`build` = `buildOutgoing` + `madeWith`), `:955-965` (`ifCurrent`, register-moved refusal) | n/a | Not a send path of its own: every model and search body above is built through it and checked by `findUnmasked` on the exact JSON. |

Notes for L1:

- The guarded matter is the request matter. Its added hidden parties belong to the request and to the map that unmasks
  the reply; they need not be written to the stored paper (in 1b `runSection` builds its result from the matter it is
  given, and the workspace applies only the new revision and questions through `answerDelta`). If you do keep them on
  the paper, write them through the ordinary edit, never beside it.
- `withRequestHidden` on the guarded matter keeps the same map that masked the body for unmasking the reply, so a
  token `[[PARTY_n]]` for an added hidden person restores to the registered spelling (`withCaseNames` aliases).
- Never call `guardRequest` from `caseWords.ts` or `masking.ts` (owned elsewhere), and do not change the name or
  signature of `guardRequest`, `withCaseNames`, `withRequestHidden`, `withOutgoingHidden`, `buildOutgoing`,
  `buildMaskMapFromParties`, `findUnmasked`, `mask` or `compareForm`.

## Tests added (new files only, next to the paths they cover)

Every new file uses a paper joined to a case (`caseRegister: { version: 1, state: 'in', links: [] }`), one visible
party (Zorvan Quillfeather), one hidden person of the case (Mira Tandakar) passed as `people`, and a text that names
her by surname alone ("Tandakar was heard ..."), which today goes out readable. Each file has:

- a plain `it`: the hidden word is already on the paper's own party list (as taking a register entry into the paper
  makes it) and is hidden today — the path is already guarded by the ordinary map;
- an `it.fails`: the hidden person is only in the case register's people list, so the name goes out readable today.
  It passes once L1 wires `guardRequest` into that path (the same input with the guarded matter masks the surname, as
  `guardRequest` does on this input today: `added: ['Mira Tandakar']`, sent text `[[PARTY_2]] was heard.`).

| Test file | Path covered |
|-----------|--------------|
| `apps/web/src/drafting/runSection.guard.test.ts` | 1c, `runSection` |
| `apps/web/src/app/useDrafting.guard.test.ts` | 1a, section send preview through `useDrafting` |
| `apps/web/src/drafting/runExtract.guard.test.ts` | 2, `runExtract` |
| `apps/web/src/authorities/runChecks.guard.test.ts` | 3, support check through `runChecks` |

Not covered by a new test in this piece (the note is the only deliverable there): 2p (extraction sheet preview in
`MatterWorkspace.tsx`), 3p (support preview in `useAuthorities.ts`) and 4 (IK search query). The two previews read the
same `withRequestHidden` map as their send path and must take the same guarded map; the search query is a relay path
with its own hold rule as set out above.
