// gf244 repairs: the notice date supplied by the body's own date line, a salutation line that is a closed form,
// the opening sentence after a typed date line, the amount warnings and the Hindi capacity line. Invented data only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { exportGate } from './exportGate'
import { markedFigures } from './noticeDemand'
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
const gateOf = (m: MatterBodyV1, document = 'notice_ni_138') =>
  exportGate({ matter: m, documentId: document, template: tpl(), unconfirmed: [],
    citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
    importPending: false, defects: [] } as never)
const item = (gate: ReturnType<typeof exportGate>, id: string) => gate.items.find((one) => one.id === id)
const noticeOf = (document: string, lang: 'en' | 'hi', body: string[], over: Partial<MatterBodyV1> = {}): MatterBodyV1 =>
  make(document, {
    draftLanguage: lang,
    dateValues: { notice_date: '2030-05-02' },
    sections: {
      notice_subject: sec('notice_subject', ['You are asked to vacate the shop.']),
      notice_body: sec('notice_body', body),
    } as MatterBodyV1['sections'], ...over,
  })
const noteDetail = (m: MatterBodyV1, document = 'notice_tpa_106'): string | undefined =>
  notesBeforeDownload({ matter: m, document, template: tpl(), left: [] })
    .filter((n) => n.kind === 'notice_opening_printed')[0]?.detail

describe('gf244: a body with its own date line supplies the notice date', () => {
  it.each([
    ['notice_tpa_106', 'en', 'Dated: 1 May 2030'],
    ['notice_tpa_106', 'hi', 'दिनांकः १ मई २०३०'],
    ['notice_ni_138', 'en', 'Dated: 1 May 2030'],
    ['notice_ni_138', 'hi', 'दिनांकः १ मई २०३०'],
  ] as const)('an empty or invalid saved date beside the typed line is not missing (%s %s)', (document, lang, dateLine) => {
    const saved: Record<string, string>[] = [{}, { notice_date: '2030-02-30' }]
    for (const dateValues of saved) {
      const m = noticeOf(document, lang, [dateLine, 'The shop was taken on rent.'], {
        dateValues: document === 'notice_ni_138'
          ? { cheque_date: '2030-04-01', return_memo_date: '2030-04-10', ...dateValues } : dateValues,
      })
      const missing = item(gateOf(m, document), 'required_date_missing')
      expect(missing?.detail ?? []).not.toContain('Date of the notice')
      expect(missing?.status ?? 'pass').not.toBe('block')
    }
  })

  it('an empty notice date with no date line in the body still blocks', () => {
    const m = noticeOf('notice_tpa_106', 'en', ['The shop was taken on rent.'], { dateValues: {} })
    const missing = item(gateOf(m, 'notice_tpa_106'), 'required_date_missing')
    expect(missing?.status).toBe('block')
    expect(missing?.detail).toContain('Date of the notice')
  })
})

describe('gf244: a salutation line is a closed form, not a sentence ending in a colon', () => {
  it.each(['Sir you are requested to pay:', 'Dear Sir please pay the amount:', 'Sir I request you to pay;'])(
    'keeps the sentence and prints the app salutation: %s', (line) => {
      const m = noticeOf('notice_tpa_106', 'en', [line, 'The shop was taken on rent.'])
      const joined = lines(build(m, 'notice_tpa_106')).join('\n')
      expect(joined).toContain('Sir/Madam,')
      expect(joined).toContain(line)
      expect(noteDetail(m)).not.toBe('salutation')
    })

  it('keeps a Hindi sentence starting with Mahoday ending in a colon', () => {
    const line = 'महोदय आपको भुगतान करना है:'
    const m = noticeOf('notice_tpa_106', 'hi', [line, 'दुकान किराए पर ली गई थी।'])
    const joined = lines(build(m, 'notice_tpa_106')).join('\n')
    expect(joined).toContain('महोदय/महोदया,')
    expect(joined).toContain(line)
    expect(noteDetail(m)).not.toBe('salutation')
  })

  it('takes Sir/Madam without a comma as a salutation line and adds none of its own', () => {
    const m = noticeOf('notice_tpa_106', 'en', ['Sir/Madam', 'The shop was taken on rent.'])
    const joined = lines(build(m, 'notice_tpa_106')).join('\n')
    expect(joined.split('Sir/Madam')).toHaveLength(2)
    expect(noteDetail(m)).toBe('salutation')
  })
})

describe('gf244: a typed date line without a salutation stands above the opening sentence', () => {
  it.each([
    ['en', 'Dated: 1 May 2030', 'The shop was taken on rent.', 'hereby serve upon you'],
    ['hi', 'दिनांकः १ मई २०३०', 'दुकान किराए पर ली गई थी।', 'आपको निम्नलिखित नोटिस दिया जाता है:'],
  ] as const)('prints the opening sentence after the typed date line (%s)', (lang, dateLine, bodyLine, openingWords) => {
    const m = noticeOf('notice_tpa_106', lang, [dateLine, bodyLine], { dateValues: { notice_date: '2030-05-01' } })
    const out = lines(build(m, 'notice_tpa_106'))
    const dateAt = out.indexOf(dateLine)
    const openingAt = out.findIndex((line) => line.includes(openingWords))
    const bodyAt = out.indexOf(bodyLine)
    expect(dateAt).toBeGreaterThan(-1)
    expect(openingAt).toBeGreaterThan(dateAt)
    expect(bodyAt).toBeGreaterThan(openingAt)
  })

  it('leaves the order where the date line shares a paragraph with body words', () => {
    const m = noticeOf('notice_tpa_106', 'en', ['Dated: 1 May 2030\u2028The shop was taken on rent.'], { dateValues: {} })
    const out = lines(build(m, 'notice_tpa_106'))
    const paragraphAt = out.findIndex((line) => line.includes('Dated: 1 May 2030'))
    const openingAt = out.findIndex((line) => line.includes('hereby serve upon you'))
    expect(paragraphAt).toBeGreaterThan(-1)
    expect(openingAt).toBeGreaterThan(-1)
    expect(openingAt).toBeLessThan(paragraphAt)
  })
})

describe('gf244: amount checks in the demand', () => {
  const demand = (text: string, cheque: string): MatterBodyV1 =>
    make('notice_ni_138', {
      docAnswers: { cheque_amount: cheque, filed_under: 'Section 138 of the Negotiable Instruments Act' },
      dateValues: { notice_date: '2030-05-02', cheque_date: '2030-04-01', return_memo_date: '2030-04-10' },
      sections: {
        notice_subject: sec('notice_subject', ['Payment of the cheque amount.']),
        notice_body: sec('notice_body', [text]),
      } as MatterBodyV1['sections'],
    })

  it('lets a minus before the mark wait for the advocate', () => {
    const m = demand('Please pay -₹50,000 within 15 days of the receipt of this notice.', '50,000')
    expect(item(gateOf(m), 'cheque_demand_amount')).toEqual({ id: 'cheque_demand_amount', status: 'block',
      detail: ['50,000', 'Please pay -₹50,000 within 15 days of the receipt of this notice.'] })
  })

  it('lets a figure with another sum in words in brackets wait', () => {
    const m = demand('Please pay Rs. 50,000 (Rupees Sixty Thousand only) within 15 days of the receipt of this notice.', '50,000')
    expect(item(gateOf(m), 'cheque_demand_amount')?.status).toBe('block')
  })

  it('does not read rs inside another word as a currency mark', () => {
    expect(markedFigures(['Please pay 90,000 rsync copies within 15 days of the receipt of this notice.'])).toEqual([])
  })
})

describe('gf244: the default capacity word on a Hindi notice is Hindi', () => {
  it('prints a Hindi capacity line when no counselFor and no sender label are saved', () => {
    const m = make('notice_ni_138', { draftLanguage: 'hi', docAnswers: {
      filed_under: 'Section 138 of the Negotiable Instruments Act' } })
    const joined = lines(build(m)).join('\n')
    expect(joined).toContain('प्रेषक')
    expect(joined).not.toContain('Sender')
  })
})
