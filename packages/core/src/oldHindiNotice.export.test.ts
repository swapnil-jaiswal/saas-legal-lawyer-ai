// A Hindi section 138 notice restored from the older build carries no sender or addressee address. The older app
// exported it, so the new app must write the Word file as well, with the address lines left to fill in by hand.
// Invented data only.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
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

describe('a restored old Hindi notice without party addresses', () => {
  it('exports the file and keeps the missing addresses as a warning', () => {
    const gate = gateOf(oldHindiNotice())
    const item = gate.items.find((one) => one.id === 'details_missing')
    expect(item).toMatchObject({
      status: 'warn', detail: expect.arrayContaining(['sender address', 'addressee address']),
    })
    expect(gate.canExport).toBe(true)
  })
})
