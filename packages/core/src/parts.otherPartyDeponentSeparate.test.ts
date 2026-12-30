// A deponent-role party on the impleadment application is printed on the added side only when it is the person to be
// added. A separate deponent-role party stays out of the cause title and is counted as unprinted. Invented words only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { printedTexts } from './printedTexts'
import { exportGate } from './exportGate'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument } from './document'
import type { MatterBodyV1, Party, SectionDraft, SectionId } from './matter'
import type { ExportGateInput } from './export'

const AT = '2099-01-01T00:00:00.000Z'
const sec = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: [{ id: `${sectionId}-1`, text, factIds: [], basis: null }],
    instruction: null, model: null, promptVersion: null }],
})
const party = (over: Partial<Party> & Pick<Party, 'id' | 'role' | 'order' | 'name'>): Party =>
  ({ aliases: [], description: '', ...over })
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const matter = (answers: MatterBodyV1['docAnswers'], extra: Party[] = [], language: 'en' | 'hi' = 'en'): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'other_party_application', draftLanguage: language, docAnswers: answers,
  parties: [
    party({ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather' }),
    party({ id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar' }),
    party({ id: 'd1', role: 'deponent', order: 2, name: 'Ivor Clerk', age: '33',
      parentage: 'S of P', address: 'Lane 1' }),
    ...extra,
  ],
  caseDetails: { court: 'Invented High Court', bench: 'Invented Bench', caseNumber: 'Invented Writ Petition No. 12 of 2030',
    advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', counselFor: 'Invented Side',
    place: 'Invented Town', date: '1 June 2030' },
  sections: {
    application: sec('application', 'Invented application text.'),
    application_prayer: sec('application_prayer', 'Invented prayer text.'),
    application_affidavit: sec('application_affidavit', 'Invented affidavit text.'),
  } as MatterBodyV1['sections'],
})

const build = (m: MatterBodyV1): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document: 'other_party_application', template: template(),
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

const detailsOf = (m: MatterBodyV1): readonly string[] => {
  const gate = exportGate({
    matter: m, documentId: 'other_party_application', template: template(), unconfirmed: [], importAllowed: true,
    citationGate: { allowed: true, blocking: [], unlisted: 0 },
    annexures: { items: [], complete: true }, importPending: false, defects: [],
  } as ExportGateInput)
  return gate.items.find((item) => item.id === 'details_missing')?.detail ?? []
}

const causeTitleAddedSide = (doc: CaseDocument): string[] => {
  const all = lines(doc)
  return all.filter((line) => /^\d+\. Ivor Clerk$/.test(line))
}

describe('a separate deponent-role party on the impleadment application', () => {
  it('is not printed on the added side when the answer says the added person is not making the application', () => {
    const m = matter({ made_by_new_party: false })
    const all = lines(build(m))
    expect(causeTitleAddedSide(build(m))).toEqual([])
    expect(all).not.toContain('1. Ivor Clerk')
    expect(printedTexts(m, 'other_party_application', template()).map((one) => one.text)).toContain('Ivor Clerk')
    expect(detailsOf(m)).toContain('1 party whose role is not printed')
  })

  it('is not printed on the added side when an other_person row is the person to be added', () => {
    const m = matter({ made_by_new_party: 'Yes' }, [
      party({ id: 'n1', role: 'other_person', order: 3, name: 'Orvane Feltwick' }),
    ])
    const all = lines(build(m))
    expect(all).toContain('1. Orvane Feltwick')
    expect(all).not.toContain('2. Ivor Clerk')
    expect(causeTitleAddedSide(build(m))).toEqual([])
    expect(detailsOf(m)).toContain('1 party whose role is not printed')
  })

  it('is not printed on the added side in an old draft with no answer', () => {
    const m = matter(undefined)
    expect(causeTitleAddedSide(build(m))).toEqual([])
    expect(detailsOf(m)).toContain('1 party whose role is not printed')
  })

  it('is not printed on the added side in a Hindi draft either', () => {
    const m = matter({ made_by_new_party: false }, [], 'hi')
    expect(causeTitleAddedSide(build(m))).toEqual([])
  })
})
