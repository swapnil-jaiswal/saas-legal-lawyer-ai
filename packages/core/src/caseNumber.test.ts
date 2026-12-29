// The pending case named in a document type's main_case answer reaches every paper that prints the case number:
// the Word file, the hearing sheet, the printed texts the checks read and the gate's missing-details note. One
// shared rule (caseNumber.ts): typed Case details wins, a long answer prints its case number when certain, else the
// answer as typed. Invented data only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { ALL_DEFINITIONS } from './doctypes'
import { emptyMatter } from './matterOps'
import { buildPart } from './parts'
import { resolveExportRefs } from './exportRefs'
import { buildIndexPlan } from './indexPlan'
import { COURT_TEMPLATE_DATA } from './templateData'
import { caseNumberFor, caseNumberOf } from './caseNumber'
import { exportGate } from './exportGate'
import { printedTexts } from './printedTexts'
import { hearingSheet } from './hearingSheet'
import type { CourtTemplateV1 } from './courtFormat'
import type { ExportGateInput } from './export'
import type { MatterBodyV1 } from './matter'

const NOW = '2031-04-05T09:00:00.000Z'
const values = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const build = (m: MatterBodyV1, document: string): ReturnType<typeof buildCaseDocument> => {
  let n = 0
  return buildCaseDocument({
    matter: m, document: document as never, template: template(), usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented filing', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const documentText = (doc: ReturnType<typeof buildCaseDocument>): string =>
  doc.sections.flatMap((section) => section.blocks.flatMap((block) => {
    if (block.kind === 'pageBreak') return []
    if (block.kind === 'table') return [...block.columns.map((c) => c.label),
      ...block.rows.flatMap((row) => row.cells.flatMap((cell) => ('text' in cell.value ? [cell.value.text] : [])))]
    return [block.label ?? '', ...block.runs.map((run) => run.text)]
  })).join('\n')

const MAIN_CASE_ASKERS = ['interim_relief_application', 'other_party_application', 'interim_order_application']

describe('the pending case answer reaches the paper', () => {
  it('lists exactly the document types that ask main_case', () => {
    const askers = ALL_DEFINITIONS.filter((d) => d.questions.some((q) => q.key === 'main_case')).map((d) => d.id)
    expect(askers.sort()).toEqual([...MAIN_CASE_ASKERS].sort())
  })

  it('prints the main_case answer in the cause title of each application filed in a pending case', () => {
    for (const id of MAIN_CASE_ASKERS) {
      const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: id,
        docAnswers: { main_case: 'Writ Petition No. 77 of 2030' } }
      const text = documentText(build(m, id))
      expect(text, id).toContain('Writ Petition No. 77 of 2030')
    }
  })

  it('prints only the case number of a long answer when it can be read with certainty', () => {
    expect(caseNumberOf('W.P. 123 of 2031 pending before the High Court')).toBe('W.P. 123 of 2031')
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'interim_relief_application',
      docAnswers: { main_case: 'W.P. 123 of 2031 pending before the High Court' } }
    const text = documentText(build(m, 'interim_relief_application'))
    expect(text).toContain('W.P. 123 of 2031')
    expect(text).not.toContain('pending before the High Court')
  })

  it('prints the answer as typed when no case number can be read with certainty', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'other_party_application',
      docAnswers: { main_case: 'Pending before the High Court' } }
    const text = documentText(build(m, 'other_party_application'))
    expect(text).toContain('Pending before the High Court')
  })

  it('lets a number typed in Case details win', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'interim_order_application',
      caseDetails: { caseNumber: '12 of 2030' },
      docAnswers: { main_case: 'Writ Petition No. 77 of 2030' } }
    expect(caseNumberFor(m, 'interim_order_application')).toBe('12 of 2030')
    const text = documentText(build(m, 'interim_order_application'))
    expect(text).toContain('12 of 2030')
    expect(text).not.toContain('Writ Petition No. 77 of 2030')
  })

  it('prints a paper that is not an application inside a case as before', () => {
    const petition: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'petition' }
    expect(documentText(build(petition, 'petition'))).toContain('__________')
    expect(caseNumberFor(petition, 'petition')).toBe('')
    const typed: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'petition', caseDetails: { caseNumber: 'W.P. 5 of 2030' } }
    expect(documentText(build(typed, 'petition'))).toContain('W.P. 5 of 2030')
    // The injunction asks its own suit number, which wins over anything else.
    const injunction: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'injunction_application',
      caseDetails: { caseNumber: '12 of 2030' }, docAnswers: { court: 'Invented Civil Court', suit_number: 'Suit No. 45 of 2030' } }
    expect(caseNumberFor(injunction, 'injunction_application')).toBe('Suit No. 45 of 2030')
    expect(documentText(build(injunction, 'injunction_application'))).toContain('Suit No. 45 of 2030')
  })

  it('prints a hidden name named in the answer from the real text, as other answers are', () => {
    const parties: MatterBodyV1['parties'] = [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Asha Verma', aliases: [], description: '' },
      { id: 'p2', role: 'respondent', order: 2, name: 'Bhanu Rao', aliases: [], description: '' },
      { id: 'h1', role: 'other_person', order: 3, name: 'Hidden Hospital', aliases: [], description: '', hidden: true },
    ]
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'interim_relief_application', parties,
      docAnswers: { main_case: 'Asha Verma v. Bhanu Rao, W.P. 123/2031' } }
    expect(caseNumberFor(m, 'interim_relief_application')).toBe('W.P. 123/2031')
    const named: MatterBodyV1 = { ...m, docAnswers: { main_case: 'Writ Petition of Asha Verma' } }
    expect(caseNumberFor(named, 'interim_relief_application')).toBe('Writ Petition of Asha Verma')
    expect(documentText(build(named, 'interim_relief_application'))).toContain('Writ Petition of Asha Verma')
  })
})

describe('a kind must stand directly before its number', () => {
  it.each([
    'Writ Petition before the District Judge No. 52/2026',
    'रिट याचिका उच्च न्यायालय संख्या ५२/२०२६',
    'उच्च न्यायालय संख्या ५२/२०२६',
    'District Judge No. 52/2026',
  ])('leaves the answer as typed when court words stand between the kind and the number: %s', (answer) => {
    expect(caseNumberOf(answer)).toBeNull()
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'interim_relief_application',
      docAnswers: { main_case: answer } }
    expect(caseNumberFor(m, 'interim_relief_application')).toBe(answer)
    expect(documentText(build(m, 'interim_relief_application'))).toContain(answer)
  })

  it.each([
    ['W.P. (C) No. 52/2026', 'W.P. (C) No. 52/2026'],
    ['Writ Petition (Civil) No. 52 of 2026', 'Writ Petition (Civil) No. 52 of 2026'],
    ['Writ Petition of 52/2026', 'Writ Petition of 52/2026'],
    ['रिट याचिका संख्या ५२/२०२६', 'रिट याचिका संख्या ५२/२०२६'],
  ])('reads the number of a kind that stands directly before it, with label, branch or of: %s', (answer, part) => {
    expect(caseNumberOf(answer)).toBe(part)
  })
})

describe('the same rule reaches the sheet, the checks and the missing-details warning', () => {
  it('the hearing sheet parts a long main_case answer the same way', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'interim_relief_application',
      docAnswers: { main_case: 'W.P. 123 of 2031 pending before the High Court' } }
    const sheet = hearingSheet({ matter: m, title: 'Invented', nextDate: null, orderNote: '', courtName: 'High Court',
      labelOf: (n) => `Annexure ${n}`, chosen: null })
    expect(sheet.caseNumber).toBe('W.P. 123 of 2031')
    expect(sheet.missing).not.toContain('case_number')
  })

  it('the gate does not name the case number missing when main_case is answered', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'interim_relief_application',
      docAnswers: { main_case: 'Writ Petition No. 77 of 2030' } }
    const input: ExportGateInput = { matter: m, template: template(), unconfirmed: [], documentId: 'interim_relief_application',
      citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
      importPending: false, defects: [] }
    const gaps = exportGate(input).items.find((i) => i.id === 'details_missing')?.detail ?? []
    expect(gaps).not.toContain('case number')
    expect(gaps).toContain('court')
    const empty = exportGate({ ...input, matter: { ...emptyMatter(), docTypeId: 'interim_relief_application' } })
      .items.find((i) => i.id === 'details_missing')?.detail ?? []
    expect(empty).toContain('case number')
  })

  it('the printed texts read the main_case answer as the case number the file prints', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'other_party_application',
      docAnswers: { main_case: 'W.P. 123 of 2031 pending before the High Court' } }
    const printed = printedTexts(m, 'other_party_application', template())
    expect(printed.some((one) => one.itemId === 'caseNumber' && one.text === 'W.P. 123 of 2031')).toBe(true)
  })
})
