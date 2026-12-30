// A Hindi draft restored from the older build carries party rows with no address and no notice address answer.
// The gate exports the file and names the sender and addressee addresses as warnings to fill in, as the older
// build did when it printed the notice. The message tells the advocate where the fields are filled in, in English
// and Hindi. Invented data only.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { messageFor, messageIn } from './messages'
import { emptyMatter } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Paragraph, SectionDraft } from './matter'

const AT = '2031-04-05T09:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (sectionId: SectionDraft['sectionId'], text: string): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [para(`${String(sectionId)}-p1`, text)] }],
})
const TEXT = 'काल्पनिक संस्था ने ज़ोरवन क्विलफ़ेदर को 3 मार्च 2031 को हटा दिया और आदेश अगले दिन तामील हुआ। यह काल्पनिक विवरण है।'

const oldHindiNotice = (): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: 'notice_ni_138', draftLanguage: 'hi',
  parties: [
    { id: 'party-myae1poq-3', role: 'petitioner', order: 1, name: 'ज़ोरवन क्विलफ़ेदर', aliases: [], description: '' },
    { id: 'party-myae1q3q-4', role: 'respondent', order: 2, name: 'मिरेल तंदाकर', aliases: [], description: '' },
  ],
  caseDetails: { advocateName: 'अधिवक्ता एल. रेनफ़ील्ड', advocateEnrolment: 'काल्पनिक उत्तर: Advocate enrolment',
    place: 'काल्पनिक कोरवथ', court: 'काल्पनिक उच्च न्यायालय, कोरवथ', caseNumber: 'काल्पनिक रिट याचिका संख्या 7 साल 2031',
    counselFor: 'काल्पनिक उत्तर: Counsel for', date: '2031-04-05', deponent: 'ज़ोरवन क्विलफ़ेदर',
    bench: 'काल्पनिक पीठ, कोरवथ' },
  docAnswers: { filed_under: 'काल्पनिक अधिनियम का काल्पनिक प्रावधान',
    sender_label: "काल्पनिक उत्तर: The sender's label", notice_mode: 'काल्पनिक उत्तर: How the notice is sent',
    cheque_particulars: 'काल्पनिक उत्तर: The particulars of the cheque' },
  dateValues: { cheque_date: '2031-03-01', return_memo_date: '2031-03-10', notice_date: '2031-04-01',
    presentation_date: '2031-03-05' },
  sections: {
    notice_subject: sec('notice_subject', TEXT),
    notice_body: sec('notice_body', TEXT),
  } as MatterBodyV1['sections'],
})

const gateOf = (m: MatterBodyV1) => exportGate({
  matter: m, documentId: 'notice_ni_138', template: tpl(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [],
} as never)

describe('a restored Hindi notice with no sender or addressee address', () => {
  it('names the missing notice addresses and exports the file', () => {
    const gate = gateOf(oldHindiNotice())
    expect(gate.canExport).toBe(true)
    expect(gate.items.find((one) => one.id === 'details_missing')).toMatchObject({
      status: 'warn', detail: expect.arrayContaining(['sender address', 'addressee address']),
    })
  })

  it('the message names the Party register and the addresses named here, in English', () => {
    const text = messageFor('details_missing')
    expect(text).toMatch(/Party register/i)
    expect(text).toMatch(/age, parentage and address/i)
    expect(text).toMatch(/other addresses named here/i)
  })

  it('the English message keeps the blank-line advice and names no document the file may not be', () => {
    const text = messageFor('details_missing')
    expect(text).toMatch(/or a blank line prints/i)
    expect(text).not.toMatch(/counter affidavit/i)
    expect(text).not.toMatch(/\bnotice\b/i)
    expect(text).toContain('under Brief')
  })

  it('the message names the mandatory fields and the Party register, in Hindi', () => {
    const text = messageIn('hi', 'details_missing')
    expect(text).toContain('पक्षकार रजिस्टर')
    expect(text).toContain('आयु, माता-पिता का नाम और पता')
    expect(text).toContain('प्रेषक व प्रेषिती के पते')
    expect(text).not.toContain('ग्राही')
  })

  it('the Hindi message uses the screen labels and keeps the blank-line advice', () => {
    const text = messageIn('hi', 'details_missing')
    expect(text).not.toContain('वंश')
    expect(text).not.toContain('ग्राही')
    expect(text).toContain('प्रेषिती')
    expect(text).toContain('खाली पंक्ति')
    expect(text).toContain('सार')
    expect(text).toContain('पक्षकार रजिस्टर')
  })
})
