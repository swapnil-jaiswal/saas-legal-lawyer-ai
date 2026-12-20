# Recheck: n21/join-2...l2/fix-j2-courtfee

1. FIXED — the "Appeal particulars" panel renders every AppealDefinition field with its label and marks required ones.
   - apps/web/src/features/doctype/AppealParticularsPanel.tsx:51-59 builds the rows from appealParticularsView(definitionId, values), so all four fields (court_fee, valuation, other_proceedings, maintainability) are drawn, in definition order.
   - apps/web/src/features/doctype/AppealParticularsPanel.tsx:64 labels each control via appealFieldName(row.key, row.label, t); lines 65-71 append the "Required" marker only when row.required is true; line 76 sets the required attribute on the control (court_fee only).
   - apps/web/src/features/doctype/docTypeName.ts:57-58 resolves the label from the catalogue, falling back to the definition label for a type with no entry.
   - apps/web/src/features/doctype/AppealParticularsPanel.tsx:52 returns null for a non-appeal definition (view.rows empty), so no panel shows on other document types.

2. FIXED — labels are shown in English and Hindi.
   - packages/core/src/i18n-areas/doctypes.ts:113-130 holds the panel heading, the "Required" word, and Hindi/English labels for all four fields; the Hindi lines are Devanagari with the English term in brackets as elsewhere in this catalogue.
   - apps/web/src/features/doctype/AppealParticularsPanel.tsx:57,66 read those keys through t(), tested in AppealParticularsPanel.test.tsx (Hindi screen leaves no English outside the allowed labels).

3. FIXED — values are saved with the matter and the parse/save round trip is preserved; old drafts open unchanged.
   - apps/web/src/app/MatterWorkspace.tsx:1490-1493 writes each typed value into matter.fieldValues under the field key; the workspace stores the matter body as-is, and packages/core/src/matterOps.ts:562-563 reads fieldValues back through parseDateValues.
   - The panel renders the saved value into the textarea (AppealParticularsPanel.tsx:77) and, for an old draft with no fieldValues, passes undefined values so the box is empty and nothing is written until the advocate types; packages/core/src/matterOps.ts:562-563 leaves fieldValues absent when the body has none, so an old draft reads back equal to itself.
   - packages/core/src/appealParticulars.test.ts covers parse/save round trip, the old draft, and the gate transition (8 tests across the two new test files pass).

4. FIXED — the export gate clears once the required court fee is entered.
   - packages/core/src/exportGate.ts:395-400 computes appealParticularGaps from appealParticularsView(document, m.fieldValues), whose trim means whitespace alone is still missing; exportGate.ts:481 turns a non-empty gap list into a block.
   - The gate reads the same field key (court_fee) the panel writes, so entering the fee and letting autosave store it clears appeal_particulars, as asserted in appealParticulars.test.ts (block before, pass after parseMatterBody).

5. Reachability from the screens: the panel is mounted at apps/web/src/app/MatterWorkspace.tsx:2363-2369 inside the content of the Brief stage's "court" step (lines 2352-2371), beside CaseDetails and DateFieldsPanel. The "court" step is one of the eight ENTRY_STEPS (apps/web/src/app/stages.ts:17-26) and EntrySteps draws every pane the workspace passes; MatterWorkspace passes all stepPanes (line 2645) for any draft whose definition resolves, with the read-only branch only for an unknown definition (line 2406). An appeal draft's definition resolves and the panel renders whenever the definition has appeal fields, so a user reaches it by opening an appeal draft and selecting the "court" step (on a phone, the collapsed "court" fold). No separate entry point or hidden tab is required.

New HIGH bugs: none found in this diff. The panel stores plain text in fieldValues, rendered as React textarea values and printed through the existing appealParticularsView text path, so no injection is introduced; no new network or storage target; malformed fieldValues are already guarded by parseDateValues in matterOps.ts:562-563. Minor (not HIGH): the existing unused keys doctype.field.* (doctypes.ts:250-264) duplicate the new doctype.appeal_field.* labels with slightly different Hindi for maintainability; they do not affect behaviour.

Verdict: APPROVE
