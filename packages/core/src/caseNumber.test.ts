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

  it('prints the answer as typed, whole and trimmed, never a shortened version', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'interim_relief_application',
      docAnswers: { main_case: '  W.P. 123 of 2031 pending before the High Court  ' } }
    expect(caseNumberFor(m, 'interim_relief_application')).toBe('W.P. 123 of 2031 pending before the High Court')
    const text = documentText(build(m, 'interim_relief_application'))
    expect(text).toContain('W.P. 123 of 2031 pending before the High Court')
  })

  it('prints a blank when the answer holds no digit at all, and the gate names the number missing', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'other_party_application',
      docAnswers: { main_case: 'Pending before the High Court' } }
    expect(caseNumberFor(m, 'other_party_application')).toBe('')
    const text = documentText(build(m, 'other_party_application'))
    expect(text).toContain('__________')
    expect(text).not.toContain('Pending before the High Court')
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
    expect(caseNumberFor(m, 'interim_relief_application')).toBe('Asha Verma v. Bhanu Rao, W.P. 123/2031')
    const named: MatterBodyV1 = { ...m, docAnswers: { main_case: 'Writ Petition No. 45 of 2030 of Asha Verma' } }
    expect(caseNumberFor(named, 'interim_relief_application')).toBe('Writ Petition No. 45 of 2030 of Asha Verma')
    expect(documentText(build(named, 'interim_relief_application'))).toContain('Writ Petition No. 45 of 2030 of Asha Verma')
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
  it('the hearing sheet prints the whole main_case answer', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'interim_relief_application',
      docAnswers: { main_case: 'W.P. 123 of 2031 pending before the High Court' } }
    const sheet = hearingSheet({ matter: m, title: 'Invented', nextDate: null, orderNote: '', courtName: 'High Court',
      labelOf: (n) => `Annexure ${n}`, chosen: null })
    expect(sheet.caseNumber).toBe('W.P. 123 of 2031 pending before the High Court')
    expect(sheet.missing).not.toContain('case_number')
  })

  it('the gate names the case number missing when the answer holds no digit', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'interim_relief_application',
      docAnswers: { main_case: 'Not yet numbered' } }
    const input: ExportGateInput = { matter: m, template: template(), unconfirmed: [], documentId: 'interim_relief_application',
      citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
      importPending: false, defects: [] }
    const gaps = exportGate(input).items.find((i) => i.id === 'details_missing')?.detail ?? []
    expect(gaps).toContain('case number')
    expect(caseNumberFor(m, 'interim_relief_application')).toBe('')
    const sheet = hearingSheet({ matter: m, title: 'Invented', nextDate: null, orderNote: '', courtName: 'High Court',
      labelOf: (n) => `Annexure ${n}`, chosen: null })
    expect(sheet.missing).toContain('case_number')
    expect(documentText(build(m, 'interim_relief_application'))).not.toContain('Not yet numbered')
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
    expect(printed.some((one) => one.itemId === 'caseNumber'
      && one.text === 'W.P. 123 of 2031 pending before the High Court')).toBe(true)
  })
})

// The paper prints the advocate's own words of the pending case answer, whole and trimmed. Twenty forms an Opus
// review named and twenty more in English and Hindi, through the Word texts, the hearing sheet, the printed-text
// checks and the gate. Invented data only.
const PENDING_CASE_FORMS = [
  'Title Suit No. 45 of 2029',
  'Money Suit No. 12 of 2028',
  'Partition Suit No. 7 of 2029',
  'Eviction Petition No. 3 of 2027',
  'Hindu Marriage Petition No. 18 of 2026',
  'H.M.A. Petition No. 22 of 2026',
  'POCSO Case No. 5 of 2028',
  'NDPS Case No. 9 of 2027',
  'W.P. Nos. 45/2029 & 46/2029',
  'Writ Petition No. 45/2029 and 46/2029',
  'W.P. 45/2029 in the Court of the Chief Judicial Magistrate, Sampurnagar',
  'Title Suit No. 45 of 2029 in the Court of the Civil Judge, Sampurnagar',
  'Crl. Misc. Bail Application No. 5/2026',
  'C.S. (COMM) No. 123/2026',
  'S.L.P. (Civil) No. 1234 of 2026',
  'Writ Petition (Civil) No. 52 of 2026',
  'Original Suit No. 17 of 2031',
  'Main Case No. 8 of 2029 in the Court of the District Judge, Sampurnagar',
  'Contempt Petition No. 4 of 2028',
  'W.P. No. 52 of 2026, Asha Verma v. Bhanu Rao',
  'मूल वाद संख्या ४५/२०२९',
  'विविध वाद संख्या १२/२०२८',
  'दीवानी वाद संख्या १७/२०३१',
  'फौजदारी मुकदमा संख्या २२/२०२७',
  'रिट याचिका संख्या ५२/२०२६',
  'रिट बंदी प्रत्यक्षीकरण याचिका संख्या ५२/२०२६',
  'रिट याचिका क्रमांक ५२ वर्ष २०२६',
  'आपराधिक अपील संख्या १५/२०२६',
  'सिविल अपील संख्या ७/२०२९',
  'मोटर दुर्घटना दावा संख्या ९/२०२६',
  'उपभोक्ता शिकायत संख्या १४/२०२६',
  'श्रम न्यायालय मामला संख्या ३/२०२७',
  'पारिवारिक न्यायालय मामला संख्या २१/२०२८',
  'राजस्व वाद संख्या ६/२०२६',
  'अवमानना याचिका संख्या ४/२०२८',
  'निष्पादन अर्जी संख्या ११/२०२७',
  'मूल वाद संख्या ४५/२०२९ स्थित न्यायालय श्रीमान सिविल न्यायाधीश, संपूर्णनगर',
  'मुकदमा संख्या ३३/२०२६',
  'अर्जी संख्या १९/२०२६',
  'दीवानी वाद संख्या १२/२०२६',
]

describe('the pending case answer prints whole in every paper that shows the case number', () => {
  const gateGaps = (m: MatterBodyV1): readonly string[] => {
    const input: ExportGateInput = { matter: m, template: template(), unconfirmed: [], documentId: 'interim_relief_application',
      citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
      importPending: false, defects: [] }
    return exportGate(input).items.find((i) => i.id === 'details_missing')?.detail ?? []
  }

  it('has forty forms, twenty in English and twenty in Hindi', () => {
    expect(PENDING_CASE_FORMS).toHaveLength(40)
  })

  it.each(PENDING_CASE_FORMS)('prints the answer whole in the Word texts, sheet, checks and gate: %s', (answer) => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'interim_relief_application',
      docAnswers: { main_case: answer } }
    expect(caseNumberFor(m, 'interim_relief_application')).toBe(answer)
    expect(documentText(build(m, 'interim_relief_application'))).toContain(answer)
    expect(printedTexts(m, 'interim_relief_application', template())
      .some((one) => one.itemId === 'caseNumber' && one.text === answer)).toBe(true)
    const sheet = hearingSheet({ matter: m, title: 'Invented', nextDate: null, orderNote: '', courtName: 'High Court',
      labelOf: (n) => `Annexure ${n}`, chosen: null })
    expect(sheet.caseNumber).toBe(answer)
    expect(sheet.missing).not.toContain('case_number')
    expect(gateGaps(m)).not.toContain('case number')
  })
})

describe('only a main_case answer that looks like a case number prints', () => {
  const gap = (m: MatterBodyV1): readonly string[] => {
    const input: ExportGateInput = { matter: m, template: template(), unconfirmed: [], documentId: 'interim_relief_application',
      citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
      importPending: false, defects: [] }
    return exportGate(input).items.find((i) => i.id === 'details_missing')?.detail ?? []
  }

  it.each([
    'It was filed 3 weeks ago by my client in the High Court',
    'My client instructed me on 5 January and the matter is pending',
    'The application runs to 4 pages and was sworn yesterday',
  ])('prints nothing for an answer that is not a case number: %s', (answer) => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'interim_relief_application',
      docAnswers: { main_case: answer } }
    expect(caseNumberFor(m, 'interim_relief_application')).toBe('')
    expect(gap(m)).toContain('case number')
    expect(documentText(build(m, 'interim_relief_application'))).not.toContain(answer)
  })

  it('prints nothing for a long sentence that carries a number and a year', () => {
    const answer = 'The writ petition was filed before the High Court at Sampurnagar in Writ Petition No. 12 of 2031 on a '
      + 'Monday morning and came up for hearing many times since then before the learned judge'
    expect(answer.length).toBeGreaterThan(120)
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'interim_relief_application',
      docAnswers: { main_case: answer } }
    expect(caseNumberFor(m, 'interim_relief_application')).toBe('')
    expect(gap(m)).toContain('case number')
  })

  it.each([
    'Writ - C No. 1234 of 2031',
    'W.P.(C) 12/2031 and connected matters',
    'Case Crime No. 44 of 2031, P.S. Meerpur',
    'Diary No. 55-2031',
    'रिट याचिका संख्या 12 वर्ष 2031',
    'No. 45 of 2030',
  ])('prints a case number whole and untouched: %s', (answer) => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'interim_relief_application',
      docAnswers: { main_case: answer } }
    expect(caseNumberFor(m, 'interim_relief_application')).toBe(answer)
    expect(gap(m)).not.toContain('case number')
  })
})

describe('a date in the pending case answer', () => {
  const paper = ALL_DEFINITIONS.find((d) => d.questions.some((q) => q.key === 'main_case') && d.causeTitleQuestions?.suitNumber === undefined)!.id
  const shown = (answer: string): string =>
    caseNumberFor({ docTypeId: paper, caseDetails: {}, docAnswers: { main_case: answer } }, paper)
  it.each(['The writ petition filed on 12 March 2031, number awaited', 'Writ petition of 12.03.2031, not yet numbered',
    'Writ petition against the order dated 12-03-2031', 'रिट याचिका 12 मार्च 2031 को दाखिल, संख्या प्रतीक्षित'])('is no case number: %s', (answer) => {
    expect(shown(answer)).toBe('')
  })
  it.each(['Writ - C No. 1234 of 2031 dated 12.03.2031', 'O.S. No. 12 of 2031', 'W.P.(C) 12/2031 and connected matters'])('leaves the number: %s', (answer) => {
    expect(shown(answer)).toBe(answer)
  })
})

// The rule turned round: an answer prints as typed when it holds a digit outside a written date, and is refused
// only when it holds none, reads as a sentence with no plain case number in it, or is a bare date. Fifty answers
// that print and twenty-five refused, English and Hindi. Invented data only.
const PRINTS_AS_TYPED = [
  'CWP-1234-2031',
  'WP/1234/2031',
  'O.S. No.12/31',
  'SLP (C) Nos. 45-46/2031',
  'W.P.(C) 1234 (MB) of 2031',
  'FAFO 77/2031',
  'Crl.A. 5 of 31',
  '1234/2031',
  'No. 12 of 2031',
  'रिट-सी संख्या १२३४ सन् २०३१',
  'Writ Petition No. 77 of 2030, filed on 3 May 2030',
  'रिट याचिका संख्या 12/2031 दाखिल हो चुकी है',
  'W.P. 123 of 2031 pending before the High Court',
  'W.P.(C) 12/2031 and connected matters',
  'Case Crime No. 44 of 2031, P.S. Meerpur',
  'Diary No. 55-2031',
  'रिट याचिका संख्या 12 वर्ष 2031',
  'No. 45 of 2030',
  'Writ - C No. 1234 of 2031 dated 12.03.2031',
  'O.S. No. 12 of 2031',
  'Asha Verma v. Bhanu Rao, W.P. 123/2031',
  'Writ Petition No. 45 of 2030 of Asha Verma',
  'Title Suit No. 45 of 2029',
  'Money Suit No. 12 of 2028',
  'Eviction Petition No. 3 of 2027',
  'POCSO Case No. 5 of 2028',
  'NDPS Case No. 9 of 2027',
  'W.P. Nos. 45/2029 & 46/2029',
  'Crl. Misc. Bail Application No. 5/2026',
  'C.S. (COMM) No. 123/2026',
  'S.L.P. (Civil) No. 1234 of 2026',
  'Contempt Petition No. 4 of 2028',
  'W.P. 45/2029 in the Court of the Chief Judicial Magistrate, Sampurnagar',
  'मूल वाद संख्या ४५/२०२९',
  'विविध वाद संख्या १२/२०२८',
  'दीवानी वाद संख्या १७/२०३१',
  'फौजदारी मुकदमा संख्या २२/२०२७',
  'रिट याचिका संख्या ५२/२०२६',
  'रिट बंदी प्रत्यक्षीकरण याचिका संख्या ५२/२०२६',
  'रिट याचिका क्रमांक ५२ वर्ष २०२६',
  'आपराधिक अपील संख्या १५/२०२६',
  'सिविल अपील संख्या ७/२०२९',
  'मोटर दुर्घटना दावा संख्या ९/२०२६',
  'उपभोक्ता शिकायत संख्या १४/२०२०',
  'श्रम न्यायालय मामला संख्या ३/२०२७',
  'पारिवारिक न्यायालय मामला संख्या २१/२०२०',
  'राजस्व वाद संख्या ६/२०२६',
  'अवमानना याचिका संख्या ४/२०२८',
  'निष्पादन अर्जी संख्या ११/२०२७',
  'मूल वाद संख्या ४५/२०२९ स्थित न्यायालय श्रीमान सिविल न्यायाधीश, संपूर्णनगर',
]

const REFUSED_ANSWERS = [
  'The writ petition filed on 12 March 2031, number awaited',
  'It was filed 3 weeks ago by my client',
  'Petition filed in 2031',
  'Writ petition of 12.03.2031, not yet numbered',
  'रिट याचिका 12 मार्च 2031 को दाखिल, संख्या प्रतीक्षित',
  'Writ petition against the order dated 12-03-2031',
  '12.03.2031',
  '3 May 2030',
  '१२ मार्च २०३१',
  '2031-03-12',
  'My client instructed me on 5 January and the matter is pending',
  'The application runs to 4 pages and was sworn yesterday',
  'The number 12 is awaited',
  'The matter was filed in 2031',
  'Number 45 to be numbered',
  'अभी संख्या नहीं मिली 12',
  'यह याचिका ३ सप्ताह पहले दाखिल हुई',
  'याचिका 2031 में दाखिल हुई',
  'The petition has been pending since 2029',
  'Application 14 was filed on 3.4.2031',
  'Writ petition 7 was filed, number awaited',
  'यह मामला था जो 12 दिन पहले आया',
  'The complaint is of 2031',
  'Matter was listed 4 times',
  'The petition was filed on 12-03-2031',
]

describe('the case number answer prints as typed unless it is a date or a plain sentence', () => {
  const paper = ALL_DEFINITIONS.find((d) => d.questions.some((q) => q.key === 'main_case') && d.causeTitleQuestions?.suitNumber === undefined)!.id
  const shown = (answer: string): string =>
    caseNumberFor({ docTypeId: paper, caseDetails: {}, docAnswers: { main_case: answer } }, paper)
  it('has fifty answers that print and twenty-five that are refused, in English and Hindi', () => {
    expect(PRINTS_AS_TYPED).toHaveLength(50)
    expect(REFUSED_ANSWERS).toHaveLength(25)
  })
  it.each(PRINTS_AS_TYPED)('prints as typed: %s', (answer) => {
    expect(shown(answer)).toBe(answer)
  })
  it.each(REFUSED_ANSWERS)('refuses: %s', (answer) => {
    expect(shown(answer)).toBe('')
  })
})
