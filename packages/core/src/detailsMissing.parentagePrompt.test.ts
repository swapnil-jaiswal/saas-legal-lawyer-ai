// A counter affidavit restored from 1.51.0 may hold a party row with age and address but no parentage. The opening
// line's parentage blank stops the document-type download; the blocked message names the Party register box to fill,
// in English and Hindi. Invented data only.
import { describe, expect, it } from 'vitest'
import { affidavitOpeningBlankPlaces } from './exportGate'
import { messageFor, messageIn } from './messages'
import { emptyMatter } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const NOW = '2031-04-05T09:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [para(`${sectionId}-p1`, text)] }],
})

const importedCounter = (): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId: 'counter_affidavit',
  parties: [
    { id: 'party-myaazl49-3', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [],
      description: '', age: '41', address: '9 Invented Road One, Invented Town' },
    { id: 'party-myaazlq9-4', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [],
      description: '', age: '41', address: '9 Invented Road Two, Invented Town' },
  ],
  caseDetails: { court: 'Invented High Court of Qorvath', bench: 'Invented Bench at Qorvath',
    caseNumber: 'Writ Petition No. 7 of 2031', counselFor: 'Invented answer for Counsel for',
    place: 'Invented Qorvath', advocateName: 'Adv. L. Wrenfield',
    advocateEnrolment: 'Invented answer for Advocate enrolment', date: '2031-04-05', deponent: 'Mirel Tandakar' },
  docAnswers: { reply_being_answered: 'typed invented words for Which writ petition this answers' },
  dateValues: { filing_date: '2031-04-05' },
  sections: {
    preliminary_submissions: sec('preliminary_submissions', 'Invented preliminary submission.'),
    para_wise_reply: sec('para_wise_reply', 'Invented para-wise reply.'),
    verification: sec('verification', 'Invented verification.'),
  },
})

describe('the blocked details message for a counter affidavit with a blank parentage', () => {
  it('names the parentage blank at the opening line', () => {
    expect(affidavitOpeningBlankPlaces(importedCounter(), 'counter_affidavit', tpl()))
      .toEqual(['Affidavit opening, line 1, deponent parentage'])
  })

  it('names the Party register and the parentage box in English', () => {
    const text = messageFor('details_missing')
    expect(text).toMatch(/Party register/i)
    expect(text).toMatch(/parentage/i)
    expect(text).not.toMatch(/counter affidavit/i)
    expect(text).toMatch(/under Brief/i)
  })

  it('names the Party register and the parentage box in Hindi', () => {
    const text = messageIn('hi', 'details_missing')
    expect(text).toContain('पक्षकार रजिस्टर')
    expect(text).toContain('माता-पिता का नाम')
    expect(text).not.toContain('शपथपत्र')
    expect(text).toContain('सार')
  })
})
