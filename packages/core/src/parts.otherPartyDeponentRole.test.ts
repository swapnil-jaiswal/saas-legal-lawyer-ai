// A person to be added recorded with the deponent role on the impleadment application still prints in the cause
// title on the added side, and is counted as printed text. Invented words only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { printedTexts } from './printedTexts'
import { exportGate } from './exportGate'
import { deponentEntry } from './filingChoices'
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

const matter = (): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'other_party_application', draftLanguage: 'en',
  docAnswers: { made_by_new_party: 'Yes' },
  parties: [
    party({ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather' }),
    party({ id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar' }),
    party({ id: 'n1', role: 'deponent', order: 2, name: 'Orvane Feltwick', age: '41',
      parentage: 'Daughter of Invented Parent', address: 'Invented Lane' }),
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

const lines = (doc: CaseDocument): string[] => doc.sections.flatMap((section) => section.blocks.flatMap((block) => {
  if (block.kind === 'pageBreak') return []
  if (block.kind === 'table') return block.rows.flatMap((row) => row.cells.map((cell) => ('text' in cell.value ? cell.value.text : '')))
  return [block.runs.map((run) => run.text).join('')]
}))

describe('a deponent-role person to be added on the impleadment application', () => {
  const m = matter()
  const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

  it('prints the person in the cause title on the added side', () => {
    let n = 0
    const doc = buildCaseDocument({
      matter: m, document: 'other_party_application', template,
      usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented filing', labels: new Map(),
      values: { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', place: 'Invented Town',
        date: '1 June 2030', caseNumber: 'Invented Writ Petition No. 12 of 2030', deponent: '' },
      now: AT, newId: () => `id-${++n}`,
    }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
    const all = lines(doc)
    expect(all).toContain('1. Orvane Feltwick')
    expect(all.some((l) => l.includes('Person to be added'))).toBe(true)
  })

  it('counts the name as printed text and does not warn it is unprinted', () => {
    expect(printedTexts(m, 'other_party_application', template).map((one) => one.text))
      .toContain('Orvane Feltwick')
    const gate = exportGate({
      matter: m, documentId: 'other_party_application', template, unconfirmed: [], importAllowed: true,
      citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: { items: [], complete: true }, importPending: false, defects: [],
    } as ExportGateInput)
    const detail = gate.items.find((item) => item.id === 'details_missing')?.detail ?? []
    expect(detail.some((line) => line.includes('whose role is not printed'))).toBe(false)
    expect(deponentEntry(m, 'Orvane Feltwick')?.id).toBe('n1')
  })
})
