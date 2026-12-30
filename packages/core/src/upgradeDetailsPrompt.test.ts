// A counter affidavit restored from the older build carries a respondent row with no age or parentage. The gate
// names the two blanks in the affidavit opening line, and the blocked message tells the advocate the new mandatory
// fields and where they are filled, in English and Hindi. Invented data only.
import { describe, expect, it } from 'vitest'
import { affidavitOpeningBlankPlaces, exportGate } from './exportGate'
import { messageFor, messageIn } from './messages'
import { emptyMatter } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Paragraph, SectionDraft } from './matter'

const AT = '2031-04-05T09:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (sectionId: SectionDraft['sectionId'], text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [para(`${String(sectionId)}-p1`, text)] }],
})
const TEXT = 'Mirel Tandakar replies that the invented notice was served on 3 March 2031.'

const oldCounter = (): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'counter_affidavit',
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'p2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '',
      address: '9 Invented Road' },
  ],
  caseDetails: { court: 'Invented High Court of Qorvath', bench: 'Invented Bench at Qorvath',
    caseNumber: 'Writ Petition No. 7 of 2031', counselFor: 'the respondent', place: 'Invented Qorvath',
    advocateName: 'Adv. L. Wrenfield', advocateEnrolment: 'INV/1234', date: '2031-04-05',
    deponent: 'Mirel Tandakar' },
  sections: {
    preliminary_submissions: sec('preliminary_submissions', TEXT),
    para_wise_reply: sec('para_wise_reply', TEXT),
    verification: sec('verification', TEXT),
  } as MatterBodyV1['sections'],
})

const gateOf = (m: MatterBodyV1) => exportGate({
  matter: m, documentId: 'counter_affidavit', template: tpl(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
  importPending: false, defects: [],
} as never)

describe('a restored counter affidavit with no party age or parentage', () => {
  it('names the two affidavit opening blanks', () => {
    expect(affidavitOpeningBlankPlaces(oldCounter(), 'counter_affidavit', tpl())).toEqual([
      'Affidavit opening, line 1, deponent age',
      'Affidavit opening, line 1, deponent parentage',
    ])
    expect(gateOf(oldCounter()).items.find((one) => one.id === 'details_missing')?.status).toBe('pass')
  })

  it('the blocked message names the mandatory fields and the Party register, in English', () => {
    const text = messageFor('details_missing')
    expect(text).toMatch(/Party register/i)
    expect(text).toMatch(/age, parentage and address/i)
    expect(text).toMatch(/sender and addressee addresses/i)
    expect(text).toMatch(/or a blank line prints/i)
    expect(text).toMatch(/counter affidavit/i)
    expect(text).toMatch(/notice/i)
  })

  it('the blocked message names the mandatory fields and the Party register, in Hindi', () => {
    const text = messageIn('hi', 'details_missing')
    expect(text).toContain('पक्षकार रजिस्टर')
    expect(text).toContain('आयु, माता-पिता का नाम और पता')
    expect(text).toContain('प्रेषक और ग्राही का पता')
    expect(text).not.toContain('वंश')
  })
})
