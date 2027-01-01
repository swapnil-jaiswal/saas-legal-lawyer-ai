// The dates under section 138 of a notice: the box's own keys (the bank's information date, the day the notice was
// received, came back or was refused) are screen-only. Typing them, with a late notice, changes neither the printed
// Word paper nor the export check, in English and in Hindi. Only the four notice date fields print. Invented data.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from '../buildDocument'
import { buildPart } from '../parts'
import { buildIndexPlan } from '../indexPlan'
import { resolveExportRefs } from '../exportRefs'
import { COURT_TEMPLATE_DATA } from '../templateData'
import { exportGate } from '../exportGate'
import { emptyMatter } from '../matterOps'
import { dateInWords } from '../dateWords'
import type { CourtTemplateV1 } from '../courtFormat'
import type { CaseDocument, DocBlock } from '../document'
import type { MatterBodyV1, Party, Paragraph, SectionDraft } from '../matter'

const AT = '2026-12-23T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (sectionId: string, texts: string[]): SectionDraft => ({
  sectionId: sectionId as SectionDraft['sectionId'], status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: texts.map((text, at) => para(`${sectionId}-${String(at + 1)}`, text)),
    instruction: null, model: null, promptVersion: null }],
})
const party = (id: string, role: Party['role'], order: number, name: string, extra: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...extra })

const NOTICE_DATES = {
  cheque_date: '2026-10-01', presentation_date: '2026-10-20', return_memo_date: '2026-10-22', notice_date: '2026-12-20',
}
// The box keys: information 15 November 2026 makes the notice's last day 15 December 2026, so a notice dated
// 20 December 2026 is late. None of these four is among the notice's date fields.
const BOX_DATES = {
  bank_information_date: '2026-11-15', notice_received_date: '2026-12-21',
  notice_return_date: '2026-12-22', notice_refusal_date: '2026-12-23',
}

const notice = (dateValues: Record<string, string>, extra: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'notice_ni_138', paperLayout: 2,
  parties: [
    party('s1', 'petitioner', 1, 'Zorvan Quillfeather', { parentage: 'son of Shri Arvind Quillfeather', address: '14 Mall Road, Invented Town' }),
    party('a1', 'respondent', 2, 'Mirel Tandakar', { parentage: 'wife of Shri Dev Tandakar', address: '22 Station Road, Invented Town' }),
  ],
  dateValues,
  docAnswers: { filed_under: 'Section 138 of the Negotiable Instruments Act' },
  caseDetails: { advocateName: 'A. Counsel', advocateEnrolment: 'UP/12345/2020', place: 'Lucknow', date: '2026-12-23' },
  sections: {
    notice_subject: sec('notice_subject', ['Payment of the cheque amount.']),
    notice_body: sec('notice_body', ['The cheque was issued for an invented debt.', 'Pay within fifteen days.']),
  } as MatterBodyV1['sections'], ...extra,
})

const build = (m: MatterBodyV1): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document: 'notice_ni_138', template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented',
    labels: new Map(), values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: AT, newId: () => `id-${String(++n)}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const textOf = (b: DocBlock): string => b.kind === 'heading' || b.kind === 'paragraph' ? b.runs.map((r) => r.text).join('') : ''
const paperText = (doc: CaseDocument): string => doc.sections.flatMap((s) => s.blocks).map(textOf).filter((x) => x !== '').join('\n')
const gateOf = (m: MatterBodyV1) =>
  exportGate({ matter: m, documentId: 'notice_ni_138', template: tpl(), unconfirmed: [],
    citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
    importPending: false, defects: [] } as never)

describe('the dates under section 138 never reach the paper or the check', () => {
  for (const lang of ['en', 'hi'] as const) {
    it(`prints the same paper with and without the box dates, and none of them in words (${lang})`, () => {
      const plain = paperText(build(notice(NOTICE_DATES, { draftLanguage: lang })))
      const typed = paperText(build(notice({ ...NOTICE_DATES, ...BOX_DATES }, { draftLanguage: lang })))
      expect(typed).toBe(plain)
      // The paper does print the notice date and the return memo date it was built with; the box's dates stay off it.
      expect(plain).toContain(dateInWords('2026-12-20', lang) ?? '2026-12-20')
      for (const iso of Object.values(BOX_DATES)) {
        expect(typed).not.toContain(iso)
        const words = dateInWords(iso, lang)
        if (words !== null) expect(typed).not.toContain(words)
      }
    })

    it(`gives the same export check with and without the box dates (${lang})`, () => {
      const plain = gateOf(notice(NOTICE_DATES, { draftLanguage: lang }))
      const typed = gateOf(notice({ ...NOTICE_DATES, ...BOX_DATES }, { draftLanguage: lang }))
      expect(typed).toEqual(plain)
    })
  }

  it('an old draft (no paperLayout) also prints the same paper and check with and without the box dates', () => {
    const oldNotice = (dateValues: Record<string, string>, extra: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
      const { paperLayout: _layout, ...old } = notice(dateValues, extra)
      return old as MatterBodyV1
    }
    const papers: string[] = []
    for (const lang of ['en', 'hi'] as const) {
      const plain = paperText(build(oldNotice(NOTICE_DATES, { draftLanguage: lang })))
      const typed = paperText(build(oldNotice({ ...NOTICE_DATES, ...BOX_DATES }, { draftLanguage: lang })))
      expect(typed).toBe(plain)
      expect(gateOf(oldNotice({ ...NOTICE_DATES, ...BOX_DATES }, { draftLanguage: lang })))
        .toEqual(gateOf(oldNotice(NOTICE_DATES, { draftLanguage: lang })))
      papers.push(plain)
    }
    // An old paper has no date line, so the draft's language shows in its title: the Hindi paper must be Hindi.
    expect(papers[1]).not.toBe(papers[0])
    expect(papers[1]).toContain('विधिक नोटिस')
  })
})
