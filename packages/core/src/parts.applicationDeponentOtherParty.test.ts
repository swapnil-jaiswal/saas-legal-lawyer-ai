// The impleadment application's affidavit names the person to be added as the deponent when the answer says that
// person is making the application and the register holds that person. Invented words only.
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

const build = (parties: Party[], answers: MatterBodyV1['docAnswers'], oldDraft = false): CaseDocument => {
  const matter: MatterBodyV1 = {
    ...emptyMatter(), ...(oldDraft ? {} : { paperLayout: 2 as const }),
    docTypeId: 'other_party_application', draftLanguage: 'en', parties,
    docAnswers: answers,
    caseDetails: { court: 'Invented High Court', bench: 'Invented Bench', caseNumber: 'Invented Writ Petition No. 12 of 2030',
      advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', counselFor: 'Invented Side',
      place: 'Invented Town', date: '1 June 2030' },
    sections: {
      application: sec('application', 'Invented application text.'),
      application_prayer: sec('application_prayer', 'Invented prayer text.'),
      application_affidavit: sec('application_affidavit', 'Invented affidavit text.'),
    } as MatterBodyV1['sections'],
  }
  let n = 0
  return buildCaseDocument({
    matter, document: 'other_party_application', template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1,
    usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented filing', labels: new Map(),
    values: { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', place: 'Invented Town',
      date: '1 June 2030', caseNumber: 'Invented Writ Petition No. 12 of 2030', deponent: '' },
    now: AT, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const lines = (doc: CaseDocument): string[] => doc.sections.flatMap((section) => section.blocks.flatMap((block) => {
  if (block.kind === 'pageBreak') return []
  if (block.kind === 'table') return block.rows.flatMap((row) => row.cells.map((cell) => ('text' in cell.value ? cell.value.text : '')))
  return [block.runs.map((run) => run.text).join('')]
}))

describe('the impleadment application names the added person as deponent', () => {
  const parties = [
    party({ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather' }),
    party({ id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar' }),
    party({ id: 'n1', role: 'other_person', order: 2, name: 'Orvane Feltwick', age: '41', parentage: 'Daughter of Invented Parent', address: 'Invented Lane' }),
  ]

  it('prints the added person in the opening line when the answer says yes', () => {
    const text = lines(build(parties, { made_by_new_party: 'Yes' }))
    expect(text.some((line) => line.includes('I, Orvane Feltwick, aged about 41 years'))).toBe(true)
  })

  // An old draft (no paperLayout mark) keeps the live rule and leaves the added person out of the opening.
  it('leaves an old draft without the added person in the opening line', () => {
    const text = lines(build(parties, { made_by_new_party: 'Yes' }, true))
    expect(text.some((line) => line.includes('I, Orvane Feltwick, aged about 41 years'))).toBe(false)
  })
})
