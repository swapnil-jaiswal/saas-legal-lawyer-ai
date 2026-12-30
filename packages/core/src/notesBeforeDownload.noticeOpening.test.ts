// A new draft's notice prints its opening itself; a body line that begins like one gets one soft note before download.
import { describe, expect, it } from 'vitest'
import { notesBeforeDownload } from './notesBeforeDownload'
import { emptyMatter } from './matterOps'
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
const notice = (body: string[], paperLayout?: number): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'notice_tpa_106', ...(paperLayout === undefined ? {} : { paperLayout }),
  dateValues: { notice_date: '2026-11-10' },
  parties: [{ id: 's1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '',
    address: '14 Mall Road, Invented Town' },
  { id: 'a1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '',
    address: '22 Station Road, Invented Town' }],
  sections: { notice_subject: sec('notice_subject', ['You are asked to vacate the shop.']),
    notice_body: sec('notice_body', body) } as MatterBodyV1['sections'],
})
const notes = (m: MatterBodyV1) => notesBeforeDownload({ matter: m, document: 'notice_tpa_106', template: tpl(), left: [] })
const opening = (m: MatterBodyV1) => notes(m).filter((n) => n.kind === 'notice_opening_printed')

describe('a new draft notice whose body begins like an opening', () => {
  it.each([
    ['Dated: 1 May 2030', 'The shop was taken on rent.'],
    ['Date of the tenancy agreement: 1 May 2030.', 'The shop was taken on rent.'],
    ['दिनांक: 1 मई 2030', 'दुकान किराए पर ली गई थी।'],
    ['To, Mirel Kanchi, 57 Fictional Lane', 'The shop was taken on rent.'],
    ['सेवा में, श्री मिरेल कांची', 'दुकान किराए पर ली गई थी।'],
    ['Sir,', 'The shop was taken on rent.'],
    ['Madam,', 'The shop was taken on rent.'],
    ['Dear Mirel Tandakar,', 'The shop was taken on rent.'],
    ['महोदय,', 'दुकान किराए पर ली गई थी।'],
    ['महोदया,', 'दुकान किराए पर ली गई थी।'],
    ['प्रति: मिरेल तंडकर, 22 स्टेशन रोड', 'दुकान किराए पर ली गई थी।'],
    ['दिनांकः १ मई २०३०', 'दुकान किराए पर ली गई थी।'],
  ])('gives one soft note for a body line beginning %s', (line, rest) => {
    const m = notice([line, rest], 2)
    expect(opening(m)).toHaveLength(1)
    expect(opening(m)[0]?.sectionId).toBe('notice_body')
  })

  it('also reads a line after U+2028 inside one paragraph, and ignores a plain word beginning like one', () => {
    expect(opening(notice(['By hand\u2028Dated: 1 May 2030', 'The shop was taken on rent.'], 2))).toHaveLength(1)
    expect(opening(notice(['प्रति: Mirel Tandakar\u2028प्रति: Invented second line'], 2))).toHaveLength(1)
    expect(opening(notice(['प्रतिवादी को सूचित किया जाता है।', 'The shop was taken on rent.'], 2))).toHaveLength(0)
    expect(opening(notice(['Dearly loved shop was taken on rent.'], 2))).toHaveLength(0)
  })

  it('gives none when the body does not begin like an opening, and none for an old draft', () => {
    expect(opening(notice(['The shop was taken on rent.', 'Total amount of rent is due.'], 2))).toHaveLength(0)
    expect(opening(notice(['Dated: 1 May 2030', 'The shop was taken on rent.'], undefined))).toHaveLength(0)
  })
})
