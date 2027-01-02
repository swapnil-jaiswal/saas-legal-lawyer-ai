// C1 petition verification by rule: the basis check before a revision leaves out the rule's own untouched clause,
// the same question the card asks (sectionAsksBasisIn). A clause changed by hand, or a model clause, is still held.
// Invented data only.
import { describe, expect, it } from 'vitest'
import { definitionFor, sectionAsksBasisIn, verificationRulePromptVersion } from './buildDocument'
import { buildSectionRequest } from './sections'
import type { Basis, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2030-01-10T10:00:00.000Z'
const CLAUSE = 'I, the deponent above named, do hereby verify that the contents of paragraph 1 of the facts and '
  + 'paragraph 1 of the affidavit are true to my personal knowledge.'

const sec = (sectionId: SectionId, paras: [string, string, Basis | null][], promptVersion: string | null = null,
  editedBy?: Paragraph['editedBy']): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion,
    paragraphs: paras.map(([id, text, basis]): Paragraph => ({
      id, text, factIds: [], basis, ...(editedBy === undefined ? {} : { editedBy }) })) }],
})

const matter = (sections: Record<string, SectionDraft>): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', paperLayout: 2, docTypeId: 'petition',
  impugnedOrder: null, bareFacts: '', reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  caseDetails: { deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: '2030-01-10' },
  sections,
})

const req = (m: MatterBodyV1, sectionId: 'verification', instruction: string | null = null) => ({
  m, matterId: 'mat-1', sectionId, instruction, requestId: 'req-1',
  passageText: () => null,
})

const sources = () => ({
  facts: sec('facts', [['f1', 'Invented fact one.', 'personal_knowledge']]),
  affidavit: sec('affidavit', [['a1', 'Invented first paragraph.', 'personal_knowledge']]),
})

const withClause = (promptVersion: string | null, editedBy?: Paragraph['editedBy']): MatterBodyV1 =>
  matter({ ...sources(), verification: sec('verification', [['v1', CLAUSE, null]], promptVersion, editedBy) })

describe('verification by rule: basis check before a revision', () => {
  it('row 6: Revise with Shorter on the untouched rule clause is not refused for a missing basis', () => {
    const definition = definitionFor('petition')!
    const m = withClause(verificationRulePromptVersion(matter(sources()), definition))
    const r = buildSectionRequest(req(m, 'verification', 'Shorter'))
    expect(r.task).toBe('revise_section')
  })

  it('row 7: Revise on a clause changed by hand without a basis is refused, and the card asks the basis', () => {
    const definition = definitionFor('petition')!
    const m = withClause(verificationRulePromptVersion(matter(sources()), definition), 'advocate')
    expect(sectionAsksBasisIn(m.sections, 'petition', 'verification')).toBe(true)
    expect(() => buildSectionRequest(req(m, 'verification', 'Shorter'))).toThrow(/needs a basis/)
  })

  it('row 8: any other sworn paragraph without a basis is refused as today', () => {
    const m = withClause('v3')
    expect(sectionAsksBasisIn(m.sections, 'petition', 'verification')).toBe(true)
    expect(() => buildSectionRequest(req(m, 'verification', 'Shorter'))).toThrow(/needs a basis/)
  })
})
