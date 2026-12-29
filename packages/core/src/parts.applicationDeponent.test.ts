// A guardian deponent on a general application: the party sheet can name a deponent beside the two sides, and the
// built paper prints the capacity in brackets on the signature and the authority paragraph in the affidavit. The
// check's own invented matter, with the guardian recorded as the deponent. Invented words only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument } from './document'
import type { MatterBodyV1, Party, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00.000Z'
const sec = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: [{ id: `${sectionId}-1`, text, factIds: [], basis: null }],
    instruction: null, model: null, promptVersion: null }],
})
const party = (over: Partial<Party> & Pick<Party, 'id' | 'role' | 'order' | 'name'>): Party =>
  ({ aliases: [], description: '', ...over })

const build = (parties: Party[]): CaseDocument => {
  const matter: MatterBodyV1 = {
    ...emptyMatter(), docTypeId: 'misc_application', draftLanguage: 'en', parties,
    caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Case 1',
      advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', counselFor: 'Invented Side',
      place: 'Invented Town', date: '1 June 2030', deponent: 'Ram Prakash' },
    sections: {
      application: sec('application', 'Invented application text.'),
      application_affidavit: sec('application_affidavit', 'Invented application affidavit text.'),
    } as MatterBodyV1['sections'],
  }
  let n = 0
  return buildCaseDocument({
    matter, document: 'misc_application', template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1,
    usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented filing', labels: new Map(),
    values: { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', place: 'Invented Town',
      date: '1 June 2030', caseNumber: 'Invented Case 1', deponent: 'Ram Prakash' },
    now: AT, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const lines = (doc: CaseDocument): string[] => doc.sections.flatMap((section) => section.blocks.flatMap((block) => {
  if (block.kind === 'pageBreak') return []
  if (block.kind === 'table') return block.rows.flatMap((row) => row.cells.map((cell) => ('text' in cell.value ? cell.value.text : '')))
  return [block.runs.map((run) => run.text).join('')]
}))

describe('a guardian deponent on a misc application', () => {
  const parties = [
    party({ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Minor' }),
    party({ id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar' }),
    party({ id: 'p2', role: 'deponent', order: 2, name: 'Ram Prakash', age: '40',
      parentage: 'son of Invented Father', address: 'Invented Lane', signingAs: 'guardian', signingFor: 'Zorvan Minor' }),
  ]

  it('prints the capacity on the signature line and the authority paragraph in the affidavit', () => {
    const text = lines(build(parties))
    expect(text).toContain('DEPONENT')
    expect(text).toContain('Ram Prakash (guardian of the minor Zorvan Minor)')
    expect(text).toContain('I, Ram Prakash, aged about 40 years, son of Invented Father, resident of Invented Lane, '
      + 'the deponent, do hereby solemnly affirm and state as under:')
    expect(text.some((line) => line.includes('duly authorised')
      && line.includes('as guardian of the minor Zorvan Minor.'))).toBe(true)
  })

  it('prints the ordinary DEPONENT signature when the guardian is recorded on a side instead', () => {
    const onSide = parties.map((p) => (p.id === 'p2' ? { ...p, role: 'petitioner' as const, order: 2 } : p))
    const text = lines(build(onSide))
    expect(text).toContain('DEPONENT')
    expect(text.some((line) => line.includes('guardian of the minor'))).toBe(false)
    expect(text.some((line) => line.includes('duly authorised'))).toBe(false)
  })
})
