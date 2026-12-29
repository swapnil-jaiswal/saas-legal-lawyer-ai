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
const COUNTER_STALE = ['Preliminary submissions: 1-2', 'Para-wise reply to the writ petition: 3-4']
const REJOINDER_STALE = ['Reply to the preliminary submissions: 1-2', 'Para-wise reply to the counter affidavit: 3-4']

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

  it('says nothing when the counter affidavit names the petitioner\'s verification in Hindi', () => {
    expect(counter('याचिकाकर्ता के सत्यापन का पैरा 2 सही नहीं है।')).toEqual([])
  })

  it('says nothing when the rejoinder names the respondent\'s or the petition\'s verification in Hindi', () => {
    expect(rejoinder('प्रतिवादी के सत्यापन का पैरा 2 असत्य है।')).toEqual([])
    expect(rejoinder('याचिका के सत्यापन का पैरा 2 असत्य है।')).toEqual([])
  })
})

describe('this paper\'s own verification is still checked', () => {
  it('warns about the counter affidavit\'s own verification named before the paragraph word', () => {
    expect(counter('I deny the counter affidavit\'s verification paragraph 2.')).toEqual(COUNTER_STALE)
    expect(counter('In the counter affidavit\'s verification, paragraph 2 is false.')).toEqual(COUNTER_STALE)
    expect(counter('In the counter affidavit verification paragraph 2 is false.')).toEqual(COUNTER_STALE)
  })

  it('warns about the counter affidavit\'s own verification named after the paragraph word', () => {
    expect(counter('Paragraph 2 of the verification of the counter affidavit is false.')).toEqual(COUNTER_STALE)
    expect(counter('Paragraph 2 of the verification of the respondent is false.')).toEqual(COUNTER_STALE)
  })

  it('warns about the counter affidavit\'s own verification in Hindi', () => {
    expect(counter('प्रतिवादी के सत्यापन का पैरा 2 सही नहीं है।')).toEqual(COUNTER_STALE)
  })

  it('warns about the rejoinder\'s own verification named before the paragraph word', () => {
    expect(rejoinder('I deny the petitioner\'s verification paragraph 2.')).toEqual(REJOINDER_STALE)
    expect(rejoinder('याचिकाकर्ता के सत्यापन का पैरा 2 असत्य है।')).toEqual(REJOINDER_STALE)
  })

  it('warns about the rejoinder\'s own verification named by the rejoinder affidavit itself', () => {
    expect(rejoinder('I deny the rejoinder affidavit\'s verification paragraph 2.')).toEqual(REJOINDER_STALE)
    expect(rejoinder('In the rejoinder affidavit verification paragraph 2 is false.')).toEqual(REJOINDER_STALE)
  })
})

describe('another paper\'s or person\'s verification named with a Hindi plural', () => {
  it('says nothing when the rejoinder names the respondents\' or the petitions\' verification', () => {
    expect(rejoinder('प्रतिवादियों के सत्यापन का पैरा 2 असत्य है।')).toEqual([])
    expect(rejoinder('याचिकाओं के सत्यापन का पैरा 2 असत्य है।')).toEqual([])
  })

  it('says nothing when the counter affidavit names the petitioners\' verification', () => {
    expect(counter('याचिकाकर्ताओं के सत्यापन का पैरा 2 सही नहीं है।')).toEqual([])
  })
})

describe('another paper\'s or person\'s verification named after the paragraph word', () => {
  it('says nothing when the rejoinder names the counter affidavit\'s verification', () => {
    expect(rejoinder('I deny paragraph 2 of the verification in the counter affidavit.')).toEqual([])
    expect(rejoinder('I deny paragraph 2 of the verification filed with the counter affidavit.')).toEqual([])
  })

  it('says nothing when the rejoinder names the respondent\'s verification', () => {
    expect(rejoinder('I deny paragraph 2 of the verification signed by the respondent.')).toEqual([])
  })
})
