// gf273: a typed greeting that is not taken as the notice salutation stays in the body after the printed one; the
// pre-download note says so plainly, in words from the catalogue, without widening the salutation rule. Invented data.
import { describe, expect, it } from 'vitest'
import { notesBeforeDownload } from './notesBeforeDownload'
import { isNoticeSalutationLine } from './noticeParties'
import { emptyMatter } from './matterOps'
import { UI_CATALOGUE } from './i18n'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Paragraph, SectionDraft } from './matter'

const AT = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (sectionId: string, texts: string[]): SectionDraft => ({
  sectionId: sectionId as SectionDraft['sectionId'], status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: texts.map((t, i) => para(`${sectionId}-${String(i + 1)}`, t)),
    instruction: null, model: null, promptVersion: null }],
})
const notice = (body: string[], paperLayout: number | null = 2): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'notice_tpa_106', ...(paperLayout === null ? {} : { paperLayout }),
  dateValues: { notice_date: '2026-11-10' },
  parties: [{ id: 's1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '',
    address: '14 Mall Road, Invented Town' },
  { id: 'a1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '',
    address: '22 Station Road, Invented Town' }],
  sections: { notice_subject: sec('notice_subject', ['You are asked to vacate the shop.']),
    notice_body: sec('notice_body', body) } as MatterBodyV1['sections'],
})
const note = (m: MatterBodyV1) => notesBeforeDownload({ matter: m, document: 'notice_tpa_106', template: tpl(), left: [] })
  .filter((n) => n.kind === 'notice_opening_printed')
const MISSED = [
  'Dear Mr. Quill & Mrs. Tand:',
  'Dear M/s. Loom Traders Supply India:',
  'Dear M/s. Quill Rent A Car',
  'Dear Vexton Retail Ltd.:',
  'Dear Compliance Officer:',
  'Dear Chief Executive Officer',
  'Dear Bank Manager',
  'Dear Branch Manager (Invented Nagar):',
  'Good day,',
  'Greetings,',
  'श्रीमती मीरा कंची,',
  'श्री नील वर्मा जी,',
]

describe('gf273: a greeting typed in the body that is not used as the notice salutation', () => {
  it.each(MISSED)('gives the plain greeting note for %s, without widening the salutation rule', (line) => {
    expect(isNoticeSalutationLine(line)).toBe(false)
    const found = note(notice([line, 'The shop was taken on rent.']))
    expect(found).toHaveLength(1)
    expect(found[0]?.detail).toBe('greeting')
  })

  it('says the typed greeting stands after the printed one, in English and Hindi', () => {
    const en = UI_CATALOGUE['notes_before_download.kind.notice_opening_printed.greeting']
    expect(en?.en).toMatch(/greeting/i)
    expect(en?.en).toMatch(/printed/i)
    expect(en?.hi).toMatch(/[\u0900-\u097F]/)
    const both = UI_CATALOGUE['notes_before_download.kind.notice_opening_printed.date_greeting']
    expect(both?.en).toMatch(/greeting/i)
    expect(both?.hi).toMatch(/[\u0900-\u097F]/)
  })

  it('keeps the date line in the note when a date line stands beside the missed greeting', () => {
    const found = note(notice(['Dated: 1 May 2030', 'Dear Mr. Quill & Mrs. Tand:', 'The shop was taken on rent.']))
    expect(found[0]?.detail).toBe('date_greeting')
  })

  it('names the second greeting when the body has its own salutation or date and salutation', () => {
    expect(isNoticeSalutationLine('Dear Sir,')).toBe(true)
    const sal = note(notice(['Dear Sir,', 'Dear Bank Manager', 'The shop was taken on rent.']))
    expect(sal[0]?.detail).toBe('salutation_greeting')
    const both = note(notice(['Dated: 1 May 2030', 'Dear Sir,', 'Dear Bank Manager', 'The shop was taken on rent.']))
    expect(both[0]?.detail).toBe('date_salutation_greeting')
  })

  it('says the second greeting in words for both salutation details, in English and Hindi', () => {
    for (const key of ['salutation_greeting', 'date_salutation_greeting']) {
      const entry = UI_CATALOGUE[`notes_before_download.kind.notice_opening_printed.${key}`]
      expect(entry?.en, key).toMatch(/greeting/i)
      expect(entry?.en, key).toMatch(/salutation/i)
      expect(entry?.hi, key).toMatch(/[\u0900-\u097F]/)
    }
  })

  it('names a repeated salutation line as a second greeting, beside the one used or past line five', () => {
    const twice = note(notice(['Dear Sir,', 'Dear Sir,', 'The shop was taken on rent.']))
    expect(twice[0]?.detail).toBe('salutation_greeting')
    const used = note(notice(['Dear Sir,', 'The shop was taken on rent.', 'The rent is due.', 'It was due last month.',
      'No rent has been paid.', 'Dear Sir,', 'Pay the rent in fifteen days.']))
    expect(used[0]?.detail).toBe('salutation_greeting')
    const late = note(notice(['The shop was taken on rent.', 'The rent is due.', 'It was due last month.',
      'No rent has been paid.', 'Notice is given today.', 'Dear Sir,', 'Pay the rent in fifteen days.']))
    expect(late[0]?.detail).toBe('greeting')
  })

  it('finds a typed greeting beyond the first five body lines', () => {
    const found = note(notice(['The shop was taken on rent.', 'The rent is due.', 'It was due last month.',
      'No rent has been paid.', 'Notice is given today.', 'Dear Bank Manager', 'Pay the rent in fifteen days.']))
    expect(found[0]?.detail).toBe('greeting')
  })

  it('gives no greeting note for a plain body line, a sentence to the reader, or an old draft', () => {
    expect(note(notice(['The shop was taken on rent.', 'Pay within fifteen days.']))).toHaveLength(0)
    expect(note(notice(['Dear Sir please pay the rent.', 'The shop was taken on rent.']))[0]?.detail).not.toBe('greeting')
    expect(note(notice(['Dear Mr. Quill & Mrs. Tand:', 'The shop was taken on rent.'], null))).toHaveLength(0)
  })
})
