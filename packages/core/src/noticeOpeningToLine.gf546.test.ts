// gf546: a "To," that stands at the start of a later LINE of one of the first three paragraphs is found and asked
// for; there "Print Arzi's line too" is preselected because Arzi's To block prints today, and "Keep mine only"
// leaves it out. A "To," that starts a paragraph stays as today (keep preselected). Invented data only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { notesBeforeDownload } from './notesBeforeDownload'
import { UI_CATALOGUE } from './i18n'
import {
  noticeOpening, noticeOpeningChoices, settleNoticeOpeningChoice, withNoticeOpeningChoice,
} from './noticeParties'
import { emptyMatter } from './matterOps'
import { ALL_DEFINITIONS } from './doctypes'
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
const build = (m: MatterBodyV1, document: string): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented',
    labels: new Map(), values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: AT, newId: () => `id-${String(++n)}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const textOf = (b: DocBlock): string => b.kind === 'heading' || b.kind === 'paragraph' ? b.runs.map((r) => r.text).join('') : ''
const lines = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => s.blocks).map(textOf).filter((x) => x !== '')
const BODY_EN = ['The cheque was issued for an invented debt.', 'Pay within fifteen days.']
const BODY_HI = ['धनादेश एक काल्पनिक ऋण के लिए जारी किया गया था।', 'पंद्रह दिनों में भुगतान करें।']
const TYPES = ['notice_ni_138', 'notice_tpa_106'] as const
const LANGS = ['en', 'hi'] as const
const words = (lang: 'en' | 'hi') => lang === 'en'
  ? { body: BODY_EN, arziTo: 'To,', paraTo: ['To,', 'Invented Addressee'],
    lineTo: 'Date: 18.10.2030\nTo,\nDear Sir,' }
  : { body: BODY_HI, arziTo: 'प्रति,', paraTo: ['प्रति,', 'काल्पनिक नाम'],
    lineTo: 'दिनांक: 18.10.2030\nप्रति,\nमहोदय,' }
const at = (m: MatterBodyV1, doc: string, lang: 'en' | 'hi') =>
  noticeOpening(m, defOf(doc), lang === 'hi')
const notesOf = (m: MatterBodyV1, doc: string) =>
  notesBeforeDownload({ matter: m, document: doc, template: tpl(), left: [] })
    .filter((n) => n.kind === 'notice_opening_printed')

describe('gf546: "To," inside a paragraph is asked, and what it does', () => {
  it.each(TYPES.flatMap((doc) => LANGS.map((lang) => [doc, lang] as const)))(
    '%s %s: a paragraph that starts with "To," stays as today, keep preselected', (doc, lang) => {
      const w = words(lang)
      const m = make(doc, [...w.paraTo, ...w.body], lang === 'hi' ? { draftLanguage: 'hi' } : {})
      expect(noticeOpeningChoices(m)).toContainEqual({ part: 'to', choice: 'keep' })
      const kept = at(m, doc, lang)
      expect(kept.before).not.toContain(w.arziTo)
      expect(kept.before).not.toContain('Mirel Tandakar')
      const printed = at(withNoticeOpeningChoice(m, 'to', 'print'), doc, lang)
      expect(printed.before).toContain(w.arziTo)
      expect(printed.before).toContain('Mirel Tandakar')
      const keptAgain = at(withNoticeOpeningChoice(m, 'to', 'keep'), doc, lang)
      expect(keptAgain.before).not.toContain(w.arziTo)
    })

  it.each(TYPES.flatMap((doc) => LANGS.map((lang) => [doc, lang] as const)))(
    '%s %s: "To," at the start of a later line is asked, print preselected, keep leaves Arzi\'s block out', (doc, lang) => {
      const w = words(lang)
      const m = make(doc, [w.lineTo, ...w.body], lang === 'hi' ? { draftLanguage: 'hi' } : {})
      expect(noticeOpeningChoices(m)).toContainEqual({ part: 'to', choice: 'print' })
      const today = at(m, doc, lang)
      expect(today.before).toContain(w.arziTo)
      expect(today.before).toContain('Mirel Tandakar')
      const keepM = withNoticeOpeningChoice(m, 'to', 'keep')
      expect(noticeOpeningChoices(keepM)).toContainEqual({ part: 'to', choice: 'keep' })
      const kept = at(keepM, doc, lang)
      expect(kept.before).not.toContain(w.arziTo)
      expect(kept.before).not.toContain('Mirel Tandakar')
      const out = lines(build(keepM, doc)).join('\n')
      expect(out).toContain(w.lineTo)
      expect(out).not.toContain('Mirel Tandakar')
      const back = withNoticeOpeningChoice(keepM, 'to', 'print')
      expect(noticeOpeningChoices(back)).toContainEqual({ part: 'to', choice: 'print' })
      expect(at(back, doc, lang).before).toContain(w.arziTo)
    })

  it.each(TYPES.flatMap((doc) => LANGS.map((lang) => [doc, lang] as const)))(
    '%s %s: the stored choice holds both answers and settles unchanged', (doc, lang) => {
      const w = words(lang)
      const m = make(doc, [w.lineTo, ...w.body], lang === 'hi' ? { draftLanguage: 'hi' } : {})
      const keepM = withNoticeOpeningChoice(m, 'to', 'keep')
      const settled = settleNoticeOpeningChoice(keepM)
      expect(settled.docAnswers).toEqual(keepM.docAnswers)
      expect(noticeOpeningChoices(settled)).toContainEqual({ part: 'to', choice: 'keep' })
      const printM = withNoticeOpeningChoice(keepM, 'to', 'print')
      const settledPrint = settleNoticeOpeningChoice(printM)
      expect(settledPrint.docAnswers).toEqual(printM.docAnswers)
      expect(noticeOpeningChoices(settledPrint)).toContainEqual({ part: 'to', choice: 'print' })
    })

  it.each(TYPES.flatMap((doc) => LANGS.map((lang) => [doc, lang] as const)))(
    '%s %s: "We write to, and call upon, you" in a line is no "To," line', (doc, lang) => {
      const w = words(lang)
      const m = make(doc, ['Please take note.\nWe write to, and call upon, you', ...w.body],
        lang === 'hi' ? { draftLanguage: 'hi' } : {})
      expect(noticeOpeningChoices(m).map((one) => one.part)).not.toContain('to')
      expect(at(m, doc, lang).before).toContain(w.arziTo)
    })

  it.each(TYPES)(('%s: "To," in the fourth paragraph is not asked'), (doc) => {
    const m = make(doc, ['First paragraph.', 'Second paragraph.', 'Third paragraph.',
      'To,\nInvented Addressee', ...BODY_EN])
    expect(noticeOpeningChoices(m).map((one) => one.part)).not.toContain('to')
    expect(at(m, doc, 'en').before).toContain('To,')
  })

  it.each(TYPES)(('%s: chosen, then the line deleted: no question and the choice is dropped'), (doc) => {
    const lineStart = make(doc, ['Date: 18.10.2030\nTo,\nDear Sir,', ...BODY_EN])
    const kept = withNoticeOpeningChoice(lineStart, 'to', 'keep')
    const deleted = make(doc, BODY_EN, { docAnswers: { ...kept.docAnswers } })
    const settled = settleNoticeOpeningChoice(deleted)
    expect(noticeOpeningChoices(settled)).toEqual([])
    expect(settled.docAnswers?.notice_opening_print).toBeUndefined()
    const paraStart = withNoticeOpeningChoice(make(doc, ['To,', 'Invented Addressee', ...BODY_EN]), 'to', 'print')
    const deletedPara = make(doc, BODY_EN, { docAnswers: { ...paraStart.docAnswers } })
    expect(noticeOpeningChoices(settleNoticeOpeningChoice(deletedPara))).toEqual([])
    expect(settleNoticeOpeningChoice(deletedPara).docAnswers?.notice_opening_print).toBeUndefined()
  })

  it.each(TYPES.flatMap((doc) => LANGS.map((lang) => [doc, lang] as const)))(
    '%s %s: an old draft is never asked and prints as at the start commit', (doc, lang) => {
      const w = words(lang)
      const old = make(doc, [w.lineTo, ...w.body],
        { paperLayout: undefined, caseDetails: undefined, ...(lang === 'hi' ? { draftLanguage: 'hi' } : {}) })
      expect(noticeOpeningChoices(old)).toEqual([])
      const opening = at(old, doc, lang)
      expect(opening.before).toEqual([])
      expect(opening.after).toEqual([])
      expect(notesOf(old, doc)).toEqual([])
    })

  it('the note before download speaks the truth for the new case', () => {
    const withDate = make('notice_ni_138', ['Date: 18.10.2030\nTo,\nDear Sir,', ...BODY_EN])
    expect(notesOf(withDate, 'notice_ni_138').map((one) => one.detail)).toEqual(['date_salutation'])
    const kept = withNoticeOpeningChoice(withDate, 'to', 'keep')
    expect(notesOf(kept, 'notice_ni_138').map((one) => one.detail)).toEqual(['date_salutation'])
    const onlyTo = make('notice_ni_138', ['Some line.\nTo,\nInvented Addressee', ...BODY_EN])
    expect(notesOf(onlyTo, 'notice_ni_138').map((one) => one.detail)).toEqual(['to'])
    const onlyToKept = withNoticeOpeningChoice(onlyTo, 'to', 'keep')
    expect(notesOf(onlyToKept, 'notice_ni_138')).toEqual([])
  })

  it('the new "to" note word exists in both languages and does not claim a double print of the date line', () => {
    const entry = UI_CATALOGUE['notes_before_download.kind.notice_opening_printed.to']
    expect(entry).toBeDefined()
    expect(entry?.en.trim()).not.toBe('')
    expect(entry?.hi.trim()).not.toBe('')
    expect(entry?.en).not.toContain('date line, addressee block, salutation')
  })
})
