// Another paper's or person's verification is not this paper's own, whichever side of the word "verification" the
// other paper or person stands on. Invented text only.
import { describe, expect, it } from 'vitest'
import { counterAffidavitVerificationWarnings } from './counterAffidavitCheck'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const sec = (sectionId: SectionId, texts: string[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: texts.map((text, at): Paragraph => ({ id: `${sectionId}-${String(at + 1)}`, text, factIds: [], basis: 'records' })) }],
})
const matter = (verification: string, docTypeId: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  caseDetails: { deponent: 'Mirel Tandakar', court: 'Invented Court', bench: 'Invented Bench',
    caseNumber: 'Zq 1 of 2030', advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1',
    counselFor: 'respondent', place: 'Invented Town', date: '2030-01-10' },
  sections: {
    preliminary_submissions: sec('preliminary_submissions', ['Invented preliminary one.', 'Invented preliminary two.']),
    para_wise_reply: sec('para_wise_reply', ['Invented reply one.', 'Invented reply two.']),
    rejoinder_preliminary: sec('rejoinder_preliminary', ['Invented rejoinder one.', 'Invented rejoinder two.']),
    rejoinder_para_wise: sec('rejoinder_para_wise', ['Invented rejoinder three.', 'Invented rejoinder four.']),
    verification: sec('verification', [verification]),
  },
  docTypeId,
})
const rejoinder = (verification: string): string[] =>
  counterAffidavitVerificationWarnings(matter(verification, 'writ_rejoinder_affidavit'), 'writ_rejoinder_affidavit', tpl())
const counter = (verification: string): string[] =>
  counterAffidavitVerificationWarnings(matter(verification, 'counter_affidavit'), 'counter_affidavit', tpl())

describe('another paper\'s or person\'s verification named before the paragraph word', () => {
  it('says nothing when the rejoinder names the counter affidavit\'s verification', () => {
    expect(rejoinder('I deny the counter affidavit\'s verification paragraph 2.')).toEqual([])
    expect(rejoinder('In the counter affidavit\'s verification, paragraph 2 is false.')).toEqual([])
  })

  it('says nothing when the rejoinder names the counter affidavit\'s verification in Hindi', () => {
    expect(rejoinder('प्रति शपथ पत्र के सत्यापन का पैरा 2 असत्य है।')).toEqual([])
    expect(rejoinder('काउंटर शपथ पत्र के सत्यापन के पैरा 2 सही नहीं है।')).toEqual([])
  })

  it('says nothing when the counter affidavit names the petitioner\'s verification', () => {
    expect(counter('I deny the petitioner\'s verification paragraph 2.')).toEqual([])
    expect(counter('In the petitioner\'s verification, paragraph 2 is false.')).toEqual([])
  })
})
