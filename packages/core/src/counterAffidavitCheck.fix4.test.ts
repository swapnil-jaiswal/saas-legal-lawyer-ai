// A rejoinder that names the counter affidavit's paragraphs is not checked against the rejoinder's own numbers, also
// with a possessive ('s or ’s) and with the plural respondents' or opposite parties'.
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
const rejoinder = (verification: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  caseDetails: { deponent: 'Zorvan Quillfeather', court: 'Invented Court', bench: 'Invented Bench',
    caseNumber: 'Zq 1 of 2030', advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1',
    counselFor: 'petitioner', place: 'Invented Town', date: '2030-01-10' },
  sections: {
    preliminary_submissions: sec('preliminary_submissions', ['Invented preliminary one.', 'Invented preliminary two.']),
    para_wise_reply: sec('para_wise_reply', ['Invented reply one.', 'Invented reply two.']),
    rejoinder_preliminary: sec('rejoinder_preliminary', ['Invented rejoinder one.', 'Invented rejoinder two.']),
    rejoinder_para_wise: sec('rejoinder_para_wise', ['Invented rejoinder three.', 'Invented rejoinder four.']),
    verification: sec('verification', [verification]),
  },
  docTypeId: 'writ_rejoinder_affidavit',
})
const warnings = (verification: string): string[] =>
  counterAffidavitVerificationWarnings(rejoinder(verification), 'writ_rejoinder_affidavit', tpl())

describe('a rejoinder names the counter affidavit\'s paragraphs with a possessive or a plural party', () => {
  it('gives no warning for the counter affidavit\'s own paragraph after its possessive', () => {
    expect(warnings('The contents of the counter affidavit\'s paragraph 5 are denied.')).toEqual([])
    expect(warnings('The contents of the counter affidavit’s paragraph 5 are denied.')).toEqual([])
  })

  it('gives no warning for a paragraph of several counter affidavits after the plural possessive', () => {
    expect(warnings('The contents of the counter affidavits\' paragraph 5 are denied.')).toEqual([])
    expect(warnings('The contents of the counter affidavits’ paragraph 5 are denied.')).toEqual([])
  })

  it('gives no warning for the respondents\' counter affidavit, plural possessive, before the number', () => {
    expect(warnings('I deny paragraph 5 of the respondents\' counter affidavit.')).toEqual([])
    expect(warnings('I deny paragraph 5 of the respondents’ counter affidavit.')).toEqual([])
  })

  it('gives no warning for the opposite parties\' counter affidavit', () => {
    expect(warnings('I deny paragraph 5 of the opposite parties\' counter affidavit.')).toEqual([])
  })

  it('still warns about paragraphs of this rejoinder that do not exist', () => {
    expect(warnings('I have read the counter affidavit, paragraphs 1 to 40 of this rejoinder.')).toHaveLength(2)
  })
})
