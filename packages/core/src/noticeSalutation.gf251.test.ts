// gf251: soft-opening salutations are whole salutation lines for both notice types. Invented data only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { notesBeforeDownload } from './notesBeforeDownload'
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
const make = (id: string, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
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
    notice_body: sec('notice_body', ['The cheque was issued for an invented debt.', 'Pay within fifteen days.']),
  } as MatterBodyV1['sections'], ...over,
})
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
const noticeOf = (document: string, lang: 'en' | 'hi', body: string[]): MatterBodyV1 =>
  make(document, {
    draftLanguage: lang,
    sections: {
      notice_subject: sec('notice_subject', ['You are asked to pay the cheque amount.']),
      notice_body: sec('notice_body', body),
    } as MatterBodyV1['sections'],
  })
const noteDetail = (m: MatterBodyV1, document: string): string | undefined =>
  notesBeforeDownload({ matter: m, document, template: tpl(), left: [] })
    .filter((n) => n.kind === 'notice_opening_printed')[0]?.detail

describe('gf251: प्रिय greetings are salutation lines', () => {
  const forms = ['प्रिय महोदय', 'प्रिय महोदय,', 'प्रिय महोदया', 'प्रिय महोदया,', 'प्रिय महोदय/महोदया', 'प्रिय महोदय/महोदया,']
  it.each(['notice_ni_138', 'notice_tpa_106'].flatMap((document) => forms.map((form) => [document, form] as const)))(
    '%s reads %s once and names it in the note', (document, form) => {
      const m = noticeOf(document, 'hi', [form, 'दुकान किराए पर ली गई थी।'])
      const out = lines(build(m, document)).map((line) => line.trim())
      expect(out.filter((line) => line === form)).toHaveLength(1)
      expect(out).not.toContain('महोदय/महोदया,')
      expect(noteDetail(m, document)).toBe('salutation')
    })

  it.each(['notice_ni_138', 'notice_tpa_106'] as const)('%s keeps a sentence starting with the greeting', (document) => {
    const line = 'प्रिय महोदय आपको भुगतान करना है:'
    const m = noticeOf(document, 'hi', [line, 'दुकान किराए पर ली गई थी।'])
    const out = lines(build(m, document))
    expect(out).toContain(line)
    expect(out).toContain('महोदय/महोदया,')
    expect(noteDetail(m, document)).not.toBe('salutation')
  })
})
