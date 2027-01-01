// A notice opening typed in the body only asks a question: per part found, the advocate chooses 'Keep mine only'
// (today's result) or 'Print Arzi's line too'. Invented data only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { exportGate, requiredDateGaps } from './exportGate'
import { notesBeforeDownload } from './notesBeforeDownload'
import { ALL_DEFINITIONS } from './doctypes'
import {
  NOTICE_OPENING_PARTS, noticeOpening, noticeOpeningChoices, noticeOpeningWantedParts,
  settleNoticeOpeningChoice, withNoticeOpeningChoice,
} from './noticeParties'
import { emptyMatter } from './matterOps'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1, Party, Paragraph, SectionDraft } from './matter'

const AT = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (sectionId: string, texts: string[]): SectionDraft => ({
  sectionId: sectionId as SectionDraft['sectionId'], status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: texts.map((text, at) => para(`${sectionId}-${String(at + 1)}`, text)),
    instruction: null, model: null, promptVersion: null }],
})
const party = (id: string, role: Party['role'], order: number, name: string, extra: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...extra })
const make = (id: string, body: string[], over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: id, paperLayout: 2,
  parties: [
    party('s1', 'petitioner', 1, 'Zorvan Quillfeather', { parentage: 'son of Shri Arvind Quillfeather', address: '14 Mall Road, Invented Town' }),
    party('a1', 'respondent', 2, 'Mirel Tandakar', { parentage: 'wife of Shri Dev Tandakar', address: '22 Station Road, Invented Town' }),
  ],
  dateValues: { notice_date: '2026-11-10' },
  docAnswers: { filed_under: 'Section 138 of the Negotiable Instruments Act' },
  caseDetails: { advocateName: 'A. Counsel', advocateEnrolment: 'UP/12345/2020', place: 'Lucknow', date: '2026-12-23' },
  sections: {
    notice_subject: sec('notice_subject', ['Payment of the cheque amount.']),
    notice_body: sec('notice_body', body),
  } as MatterBodyV1['sections'], ...over,
})
const defOf = (id: string) => ALL_DEFINITIONS.find((one) => one.id === id)!
const build = (m: MatterBodyV1, document = 'notice_ni_138'): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented',
    labels: new Map(), values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: AT, newId: () => `id-${String(++n)}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const textOf = (b: DocBlock): string => b.kind === 'heading' || b.kind === 'paragraph' ? b.runs.map((r) => r.text).join('') : ''
const lines = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => s.blocks).map(textOf).filter((x) => x !== '')
const BODY = ['The cheque was issued for an invented debt.', 'Pay within fifteen days.']

describe('notice opening typed text: a suggestion, never a silent decision', () => {
  it('no opening in the text: no question and every Arzi line printed', () => {
    const m = make('notice_ni_138', BODY)
    expect(noticeOpeningChoices(m)).toEqual([])
    const out = lines(build(m)).join('\n')
    expect(out).toContain('Dated: 10 November 2026')
    expect(out).toContain('To,')
    expect(out).toContain('Sir/Madam,')
    expect(out).toContain('I hereby serve upon you the following notice:')
  })

  it("text starts '4 May 2030': question names the date only; today Arzi's date is left out", () => {
    const m = make('notice_ni_138', ['4 May 2030', ...BODY])
    expect(noticeOpeningChoices(m)).toEqual([{ part: 'date', choice: 'keep' }])
    const out = lines(build(m)).join('\n')
    expect(out).not.toContain('Dated: 10 November 2026')
    expect(out).toContain('4 May 2030')
  })

  it('choosing Print Arzi\'s line too for the date prints both, Arzi\'s block first', () => {
    const m = withNoticeOpeningChoice(make('notice_ni_138', ['4 May 2030', ...BODY]), 'date', 'print')
    expect(noticeOpeningChoices(m)).toEqual([{ part: 'date', choice: 'print' }])
    const out = lines(build(m))
    const arzi = out.indexOf('Dated: 10 November 2026')
    const typed = out.indexOf('4 May 2030')
    expect(arzi).toBeGreaterThanOrEqual(0)
    expect(typed).toBeGreaterThan(arzi)
    expect(out.indexOf('To,')).toBeGreaterThan(arzi)
  })

  it("text 'Dear Sir,': question names the greeting only; Arzi's greeting left out today", () => {
    const m = make('notice_ni_138', ['Dear Sir,', ...BODY])
    expect(noticeOpeningChoices(m)).toEqual([{ part: 'greeting', choice: 'keep' }])
    const out = lines(build(m)).join('\n')
    expect(out).not.toContain('Sir/Madam,')
    expect(out).toContain('Dear Sir,')
  })

  it('date and greeting typed: one question, two choices, both kept by default', () => {
    const m = make('notice_ni_138', ['4 May 2030', 'Dear Sir,', ...BODY])
    expect(noticeOpeningChoices(m)).toEqual([{ part: 'date', choice: 'keep' }, { part: 'greeting', choice: 'keep' }])
    const next = withNoticeOpeningChoice(m, 'greeting', 'print')
    expect(noticeOpeningWantedParts(next)).toEqual(['greeting'])
    const out = lines(build(next)).join('\n')
    expect(out).toContain('Sir/Madam,')
    expect(out).toContain('Dear Sir,')
    expect(out).not.toContain('Dated: 10 November 2026')
  })

  it('typed date deleted again: question gone, Arzi date printed, stored choice dropped; coming back it starts at keep', () => {
    const chosen = withNoticeOpeningChoice(make('notice_ni_138', ['4 May 2030', ...BODY]), 'date', 'print')
    const deleted = settleNoticeOpeningChoice(make('notice_ni_138', BODY, { docAnswers: { ...chosen.docAnswers } }))
    expect(noticeOpeningChoices(deleted)).toEqual([])
    expect(deleted.docAnswers?.notice_opening_print).toBeUndefined()
    expect(lines(build(deleted)).join('\n')).toContain('Dated: 10 November 2026')
    const back = make('notice_ni_138', ['4 May 2030', ...BODY], { docAnswers: { ...deleted.docAnswers } })
    expect(noticeOpeningChoices(back)).toEqual([{ part: 'date', choice: 'keep' }])
    expect(lines(build(back)).join('\n')).not.toContain('Dated: 10 November 2026')
  })

  it("'Date of the tenancy agreement: 1 May 2030.' asks nothing", () => {
    const m = make('notice_ni_138', ['Date of the tenancy agreement: 1 May 2030.', ...BODY])
    expect(noticeOpeningChoices(m)).toEqual([])
  })

  it('Hindi typed date and greeting ask the same question and keep the same order', () => {
    const m = make('notice_tpa_106', ['दिनांक: 4 मई 2030', 'महोदय,', ...BODY], { draftLanguage: 'hi' })
    expect(noticeOpeningChoices(m)).toEqual([{ part: 'date', choice: 'keep' }, { part: 'greeting', choice: 'keep' }])
    const next = withNoticeOpeningChoice(m, 'date', 'print')
    const opening = noticeOpening(next, defOf('notice_tpa_106'), true)
    expect(opening.before[0]).toBe('दिनांक: 10 नवंबर 2026')
    expect(opening.after.some((line) => line.includes('महोदय'))).toBe(false)
  })

  it('every notice of the family asks only when a part is typed, and an old draft is as live', () => {
    const notices = ALL_DEFINITIONS.filter((one) => one.family === 'notice')
    expect(notices.length).toBeGreaterThanOrEqual(2)
    for (const def of notices) {
      const plain = make(def.id, BODY)
      expect(noticeOpeningChoices(plain)).toEqual([])
      const typed = make(def.id, ['4 May 2030', ...BODY])
      expect(noticeOpeningChoices(typed).map((one) => one.part)).toEqual(['date'])
      const old = make(def.id, ['4 May 2030', ...BODY], { paperLayout: undefined, caseDetails: undefined })
      expect(noticeOpeningChoices(old)).toEqual([])
      const opening = noticeOpening(old, def, false)
      expect(opening.before).toEqual([])
      expect(opening.after).toEqual([])
    }
  })

  it('the four parts are exactly date, to, greeting and the opening sentence', () => {
    expect(NOTICE_OPENING_PARTS).toEqual(['date', 'to', 'greeting', 'opening'])
    const m = make('notice_ni_138', ['To,', 'Under instructions from my client, I hereby serve upon you.', ...BODY])
    expect(noticeOpeningChoices(m).map((one) => one.part)).toEqual(['to', 'opening'])
  })

  it('a typed date still counts as given while kept; asking for Arzi\'s date line needs the stored date', () => {
    const typed = make('notice_tpa_106', ['4 May 2030', ...BODY], { dateValues: {} })
    expect(requiredDateGaps(typed, defOf('notice_tpa_106')).status).not.toBe('block')
    const asked = withNoticeOpeningChoice(typed, 'date', 'print')
    expect(requiredDateGaps(asked, defOf('notice_tpa_106')).status).toBe('block')
    const withDate = withNoticeOpeningChoice(make('notice_tpa_106', ['4 May 2030', ...BODY]), 'date', 'print')
    expect(requiredDateGaps(withDate, defOf('notice_tpa_106')).status).toBe('pass')
  })

  it('the note before download keeps one note and stops speaking of a part now printed beside the text', () => {
    const typed = make('notice_ni_138', ['4 May 2030', ...BODY])
    const before = notesBeforeDownload({ matter: typed, document: 'notice_ni_138', template: tpl(), left: [] })
      .filter((note) => note.kind === 'notice_opening_printed')
    expect(before).toHaveLength(1)
    expect(before[0]?.detail).toBe('date')
    const asked = withNoticeOpeningChoice(typed, 'date', 'print')
    const after = notesBeforeDownload({ matter: asked, document: 'notice_ni_138', template: tpl(), left: [] })
      .filter((note) => note.kind === 'notice_opening_printed')
    expect(after).toHaveLength(0)
  })

  it('the gate passes with the choice stored and the typed text unchanged', () => {
    const m = withNoticeOpeningChoice(make('notice_tpa_106', ['4 May 2030', ...BODY]), 'date', 'print')
    const gate = exportGate({ matter: m, documentId: 'notice_tpa_106', template: tpl(), unconfirmed: [],
      citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
      importPending: false, defects: [] } as never)
    expect(gate.canExport).toBe(true)
  })
})
