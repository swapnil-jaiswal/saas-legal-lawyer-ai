// A sub-paragraph letter, roman number or digit after a paragraph number names the same paragraph: "paragraph 1(a)
// of the para-wise reply" is paragraph 1 of that part, and lists and ranges with such sub-parts read the same way.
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
const matter = (verification: string): MatterBodyV1 => ({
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
    verification: sec('verification', [verification]),
  },
  docTypeId: 'counter_affidavit',
})
const warnings = (verification: string): string[] =>
  counterAffidavitVerificationWarnings(matter(verification), 'counter_affidavit', tpl())
const STALE = ['Preliminary submissions: 1-2', 'Para-wise reply to the writ petition: 3-4']

describe('a sub-paragraph after a paragraph number names the same paragraph', () => {
  it('warns when a letter sub-paragraph hides the part that is named', () => {
    expect(warnings('I verify paragraph 1(a) of the para-wise reply and the contents of the reply.')).toEqual(STALE)
    expect(warnings('I verify paragraph 3(a) of the preliminary submissions.')).toEqual(STALE)
    expect(warnings('I verify paragraph 1(xii) of the para-wise reply.')).toEqual(STALE)
    expect(warnings('I verify paragraph 3(क) of the preliminary submissions.')).toEqual(STALE)
  })

  it('gives no warning when the plain paragraph of the named part is sound with a sub-paragraph', () => {
    for (const text of [
      'I verify paragraph 3(a) of the para-wise reply.',
      'I verify paragraph 4(iv) of the para-wise reply.',
      'I verify paragraph 1(a) of the preliminary submissions.',
      'I verify paragraph 2 (b) of the preliminary submissions.',
    ]) expect(warnings(text), text).toEqual([])
  })

  it('reads lists and ranges with sub-paragraphs like the plain numbers', () => {
    for (const text of [
      'I verify paragraphs 1(a), 2(b) and 5(c) are true.',
      'I verify paragraphs 3(a) to 5 are true.',
      'I verify paragraphs 1(a) to 5(b) are true.',
    ]) expect(warnings(text), text).toEqual(STALE)
    for (const text of [
      'I verify paragraphs 3(a), 4(b) are true.',
      'I verify paragraphs 1(a), 2(b) and 3(c) are true.',
      'I verify paragraphs 3(a) to 4(b) are true.',
      'I verify paragraphs 3(a) to 4 are true.',
    ]) expect(warnings(text), text).toEqual([])
  })

  it('reads Hindi sub-paragraph letters and numerals with ranges and lists', () => {
    expect(warnings('पैरा १(क)-५ सही हैं।')).toEqual(STALE)
    expect(warnings('पैरा १(क), २(ख) और ५(ग) सही हैं।')).toEqual(STALE)
    expect(warnings('पैरा-वार उत्तर के पैरा १(क) सही है।')).toEqual(STALE)
    expect(warnings('पैरा ३(क), ४(ख) सही हैं।')).toEqual([])
    expect(warnings('पैरा-वार उत्तर के पैरा ३(क) सही है।')).toEqual([])
  })
})
