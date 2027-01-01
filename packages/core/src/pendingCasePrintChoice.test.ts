// The question under the Case number box: when the box is empty and the pending case answer holds a digit, the
// advocate says whether that answer prints as the case number. Nothing chosen prints as today. The stored choice is
// no question of any paper, is read by caseNumberFor alone, and an old draft never reads it. Invented data only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { ALL_DEFINITIONS } from './doctypes'
import { emptyMatter } from './matterOps'
import { buildPart } from './parts'
import { resolveExportRefs } from './exportRefs'
import { buildIndexPlan } from './indexPlan'
import { COURT_TEMPLATE_DATA } from './templateData'
import { caseNumberFor, PENDING_CASE_PRINT_KEY, pendingCasePrintAnswer, pendingCasePrintChoice,
  withPendingCasePrintChoice } from './caseNumber'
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

const gateOf = (m: MatterBodyV1, documentId: string) => {
  const input: ExportGateInput = { matter: m, template: template(), unconfirmed: [], documentId,
    citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
    importPending: false, defects: [] }
  return exportGate(input).items.find((i) => i.id === 'details_missing')?.detail ?? []
}

const sheetNumber = (m: MatterBodyV1): string =>
  hearingSheet({ matter: m, title: 'Invented', nextDate: null, orderNote: '', courtName: 'High Court',
    labelOf: (n) => `Annexure ${n}`, chosen: null }).caseNumber

const ASKERS = ALL_DEFINITIONS.filter((d) => d.questions.some((q) => q.key === 'main_case')).map((d) => d.id)
const make = (id: string, docAnswers: Record<string, string> | undefined, box?: string, old = false): MatterBodyV1 => {
  const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: id as never, docAnswers }
  if (box !== undefined) m.caseDetails = { caseNumber: box } as never
  if (!old) (m as { paperLayout?: unknown }).paperLayout = 2
  return m
}

const YES = 'yes'
const NO = 'no'
const WRIT = 'Writ Petition No. 77 of 2030'
const SENTENCE = 'The writ was filed on 3 May 2030 and is not yet numbered'
const DATE = '3 May 2030'
const NO_DIGIT = 'not numbered yet'
const HINDI = 'रिट याचिका संख्या ७७ सन् २०३०'

describe('the pending case print question', () => {
  it('is asked only on the papers that ask main_case, and its stored key is no question of any paper', () => {
    expect(ASKERS.length).toBeGreaterThan(0)
    for (const d of ALL_DEFINITIONS) expect(d.questions.some((q) => q.key === PENDING_CASE_PRINT_KEY)).toBe(false)
    for (const id of ['petition', 'notice_ni_138'] as const) {
      expect(pendingCasePrintAnswer(make(id, { main_case: WRIT }))).toBeNull()
      expect(pendingCasePrintChoice(make(id, { main_case: WRIT }))).toBeNull()
    }
  })

  it('never asks when the box holds a text, nor when the answer holds no digit or is empty', () => {
    for (const id of ASKERS) {
      expect(pendingCasePrintAnswer(make(id, { main_case: WRIT }, 'W.P. 5 of 2031'))).toBeNull()
      expect(pendingCasePrintAnswer(make(id, { main_case: NO_DIGIT }))).toBeNull()
      expect(pendingCasePrintAnswer(make(id, { main_case: '' }))).toBeNull()
      expect(pendingCasePrintAnswer(make(id, {}))).toBeNull()
      expect(pendingCasePrintAnswer(make(id, undefined))).toBeNull()
    }
  })

  it('never asks on an old draft, and a stored key changes nothing there', () => {
    for (const id of ASKERS) {
      const old = make(id, { main_case: WRIT }, undefined, true)
      expect(pendingCasePrintAnswer(old)).toBeNull()
      expect(caseNumberFor(old, id)).toBe(WRIT)
      const storedYes = make(id, { main_case: SENTENCE, [PENDING_CASE_PRINT_KEY]: `yes:${SENTENCE}` }, undefined, true)
      const storedNo = make(id, { main_case: WRIT, [PENDING_CASE_PRINT_KEY]: `no:${WRIT}` }, undefined, true)
      expect(caseNumberFor(storedYes, id)).toBe('')
      expect(caseNumberFor(storedNo, id)).toBe(WRIT)
    }
  })

  const rows: readonly { name: string; box?: string; answer: string; question: boolean; nothing: string;
    yes: string; no: string; today: boolean }[] = [
    { name: 'box filled', box: 'W.P. 5 of 2031', answer: WRIT, question: false, nothing: 'W.P. 5 of 2031', yes: 'W.P. 5 of 2031', no: 'W.P. 5 of 2031', today: true },
    { name: 'plain number', answer: WRIT, question: true, nothing: WRIT, yes: WRIT, no: '', today: true },
    { name: 'sentence with a date', answer: SENTENCE, question: true, nothing: '', yes: SENTENCE, no: '', today: false },
    { name: 'bare date', answer: DATE, question: true, nothing: '', yes: DATE, no: '', today: false },
    { name: 'no digit', answer: NO_DIGIT, question: false, nothing: '', yes: '', no: '', today: false },
    { name: 'empty answer', answer: '', question: false, nothing: '', yes: '', no: '', today: false },
    { name: 'Hindi number', answer: HINDI, question: true, nothing: HINDI, yes: HINDI, no: '', today: true },
  ]

  it.each(rows)('row $name: the heading, printed texts, sheet and gate agree for every paper', (row) => {
    for (const id of ASKERS) {
      const base = make(id, { main_case: row.answer }, row.box)
      expect(pendingCasePrintAnswer(base), `${id} asks`).toBe(row.question ? row.answer : null)
      expect(pendingCasePrintChoice(base), `${id} preselected`).toBe(row.question ? (row.today ? YES : NO) : null)

      const expectAgree = (m: MatterBodyV1, expected: string): void => {
        expect(caseNumberFor(m, id), id).toBe(expected)
        const heading = documentText(build(m, id))
        const printed = printedTexts(m, id, template())
        const gap = gateOf(m, id)
        const sheet = sheetNumber(m)
        if (expected !== '') {
          expect(heading, id).toContain(expected)
          expect(printed.some((one) => one.itemId === 'caseNumber' && one.text === expected), id).toBe(true)
          expect(gap, id).not.toContain('case number')
          expect(sheet, id).toBe(expected)
        } else {
          expect(gap, id).toContain('case number')
          expect(printed.some((one) => one.itemId === 'caseNumber' && one.text.trim() !== ''), id).toBe(false)
          expect(sheet, id).toBe('')
          if (row.answer !== '') expect(heading, id).not.toContain(row.answer)
        }
      }

      expectAgree(base, row.nothing)
      if (row.question) {
        expectAgree({ ...base, docAnswers: { ...base.docAnswers, [PENDING_CASE_PRINT_KEY]: `${YES}:${row.answer}` } }, row.yes)
        expectAgree({ ...base, docAnswers: { ...base.docAnswers, [PENDING_CASE_PRINT_KEY]: `${NO}:${row.answer}` } }, row.no)
      }
    }
  })

  it('stores the choice with the exact answer; a changed answer drops the choice and today decides again', () => {
    for (const id of ASKERS) {
      const base = make(id, { main_case: DATE })
      const chosenNo = withPendingCasePrintChoice(base, NO)
      expect(chosenNo.docAnswers?.[PENDING_CASE_PRINT_KEY]).toBe(`${NO}:${DATE}`)
      expect(pendingCasePrintChoice(chosenNo)).toBe(NO)
      expect(caseNumberFor(chosenNo, id)).toBe('')
      // Save and reopen leaves the stored choice and the result unchanged.
      const reopened = JSON.parse(JSON.stringify(chosenNo)) as MatterBodyV1
      expect(caseNumberFor(reopened, id)).toBe('')
      expect(pendingCasePrintChoice(reopened)).toBe(NO)
      // The answer changes: the stored choice no longer counts; today's result is preselected again.
      const edited = { ...chosenNo, docAnswers: { ...chosenNo.docAnswers, main_case: WRIT } }
      expect(pendingCasePrintChoice(edited)).toBe(YES)
      expect(caseNumberFor(edited, id)).toBe(WRIT)
      const chosenYes = withPendingCasePrintChoice(base, YES)
      expect(caseNumberFor(chosenYes, id)).toBe(DATE)
      const editedYes = { ...chosenYes, docAnswers: { ...chosenYes.docAnswers, main_case: SENTENCE } }
      expect(caseNumberFor(editedYes, id)).toBe('')
      expect(pendingCasePrintChoice(editedYes)).toBe(NO)
      // No question stands, so no choice is kept.
      const boxed = withPendingCasePrintChoice(make(id, { main_case: WRIT }, 'W.P. 5 of 2031'), NO)
      expect(boxed.docAnswers?.[PENDING_CASE_PRINT_KEY]).toBeUndefined()
    }
  })
})
