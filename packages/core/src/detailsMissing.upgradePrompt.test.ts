// A draft restored from the older build carries party rows with no age or parentage (and a notice with no
// addresses). The gate stops its download: the counter affidavit's opening line and the section 138 notice's
// addresses are named, and the message tells the advocate the new mandatory fields and where they are filled, in
// English and Hindi. Invented data only.
import { describe, expect, it } from 'vitest'
import { exportGate, affidavitOpeningBlankPlaces } from './exportGate'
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
const TEXT = 'काल्पनिक प्राधिकारी ने एक अप्रैल दो हज़ार इकतीस को आक्षेपित आदेश पारित किया।'
const NOTICE_TEXT = 'Zorvan Quillfeather was removed from the invented office by Mirel Tandakar on 3 March 2031 and the '
  + 'order was served the next day.'

// The counter affidavit record restored from the old 1.47.1 backup: the respondent party row holds name and
// address only, with no age or parentage.
const oldCounter = (): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'counter_affidavit', draftLanguage: 'hi',
  parties: [
    { id: 'party-myae5zqn-1', role: 'petitioner', order: 1, name: 'ज़ोरवन', aliases: [], description: '',
      address: 'काल्पनिक मार्ग एक, काल्पनिक नगर' },
    { id: 'party-myae605v-2', role: 'respondent', order: 2, name: 'मिरेल', aliases: [], description: '',
      address: 'काल्पनिक मार्ग दो, काल्पनिक नगर' },
    { id: '89bd21e6-bb5c-4040-9027-b4e755c998b9', role: 'other_person', order: 3, name: 'प्राधिकारी',
      aliases: [], description: '', hidden: true },
  ],
  caseDetails: { court: 'काल्पनिक उच्च न्यायालय, काल्पनिक नगर', bench: 'काल्पनिक पीठ, काल्पनिक नगर',
    advocateName: 'अधि. काल्पनिक', caseNumber: 'रिट याचिका संख्या ७ वर्ष २०३१',
    advocateEnrolment: 'टाइप किया Advocate enrolment काल्पनिक शब्द',
    counselFor: 'टाइप किया Counsel for काल्पनिक शब्द', deponent: 'मिरेल',
    place: 'काल्पनिक स्थान', date: '2031-04-05' },
  docAnswers: { reply_being_answered: 'टाइप किया Which writ petition this answers काल्पनिक शब्द' },
  dateValues: { filing_date: '2031-04-05' },
  sections: {
    preliminary_submissions: sec('preliminary_submissions', TEXT),
    para_wise_reply: sec('para_wise_reply', TEXT),
    verification: sec('verification', TEXT),
  } as MatterBodyV1['sections'],
})

const oldNotice = (): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'notice_ni_138',
  parties: [
    { id: 'party-myab0d9x-7', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'party-myab0drt-8', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  caseDetails: { advocateName: 'Adv. L. Wrenfield', advocateEnrolment: 'Invented answer for Advocate enrolment',
    place: 'Invented Qorvath', court: 'Invented High Court of Qorvath', caseNumber: 'Writ Petition No. 7 of 2031',
    counselFor: 'Invented answer for Counsel for', date: '2031-04-05', deponent: 'Zorvan Quillfeather',
    bench: 'Invented Bench at Qorvath' },
  docAnswers: { filed_under: 'Invented provision of the Invented Act',
    sender_label: "Invented answer for The sender's label", notice_mode: 'Invented answer for How the notice is sent',
    cheque_particulars: 'Invented answer for The particulars of the cheque' },
  dateValues: { cheque_date: '2031-03-01', return_memo_date: '2031-03-10', notice_date: '2031-04-01',
    presentation_date: '2031-03-05' },
  sections: {
    notice_subject: sec('notice_subject', NOTICE_TEXT),
    notice_body: sec('notice_body', NOTICE_TEXT),
  } as MatterBodyV1['sections'],
})

const gateOf = (m: MatterBodyV1, documentId: 'notice_ni_138' | 'counter_affidavit') => exportGate({
  matter: m, documentId, template: tpl(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [],
} as never)

describe('a restored draft with no party age or parentage', () => {
  it('names the missing notice addresses and stops the file', () => {
    const gate = gateOf(oldNotice(), 'notice_ni_138')
    expect(gate.canExport).toBe(false)
    expect(gate.items.find((one) => one.id === 'details_missing')).toMatchObject({
      status: 'block', detail: expect.arrayContaining(['sender address', 'addressee address']),
    })
  })

  it('names the blank affidavit opening particulars of the restored counter affidavit', () => {
    expect(affidavitOpeningBlankPlaces(oldCounter(), 'counter_affidavit', tpl())).toEqual([
      'Affidavit opening, line 1, deponent age',
      'Affidavit opening, line 1, deponent parentage',
    ])
  })

  it('the blocked message names the mandatory fields and the Party register, in English', () => {
    const text = messageFor('details_missing')
    expect(text).toMatch(/Party register/i)
    expect(text).toMatch(/age, parentage and address/i)
    expect(text).toMatch(/sender and addressee addresses/i)
  })

  it('the English message keeps the blank-line advice and ties the named fields to their own documents', () => {
    const text = messageFor('details_missing')
    expect(text).toMatch(/or a blank line prints/i)
    expect(text).toMatch(/counter affidavit/i)
    expect(text).toMatch(/notice/i)
    expect(text).not.toMatch(/^Some case details are empty\. Fill them in under Brief: deponent/i)
  })

  it('the blocked message names the mandatory fields and the Party register, in Hindi', () => {
    const text = messageIn('hi', 'details_missing')
    expect(text).toContain('पक्षकार रजिस्टर')
    expect(text).toContain('आयु, माता-पिता का नाम और पता')
    expect(text).toContain('प्रेषक और ग्राही का पता')
  })

  it('the Hindi message uses the Parentage label the screens show and keeps the blank-line advice', () => {
    const text = messageIn('hi', 'details_missing')
    expect(text).not.toContain('वंश')
    expect(text).toContain('शपथपत्र')
    expect(text).toContain('नोटिस')
    expect(text).toContain('खाली पंक्ति')
  })
})
