// A verification that names a paragraph "of the verification" is checked against the verification's own run, which
// starts at 1. A verification that calls the whole counter affidavit "the reply" is not stale when the paragraph exists
// in the paper's continuous run. Invented text only.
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

describe('a paragraph named of the verification', () => {
  it('warns when the verification names a paragraph it does not print', () => {
    // The verification prints one paragraph, numbered 1, in its own run.
    expect(warnings('I verify paragraph 2 of the verification.')).toEqual(STALE)
    expect(warnings('I verify paragraph 3 of the verification.')).toEqual(STALE)
    expect(warnings('I verify paragraph 2 of this verification.')).toEqual(STALE)
    expect(warnings('पैरा 2 सत्यापन का सही है।')).toEqual(STALE)
  })

  it('accepts paragraph 1 of the verification', () => {
    expect(warnings('I verify paragraph 1 of the verification.')).toEqual([])
  })

  it('warns when the verification comes before the paragraph word, in Hindi or English order', () => {
    expect(warnings('सत्यापन के पैरा 2 सही है।')).toEqual(STALE)
    expect(warnings('इस सत्यापन के पैरा 2 सही है।')).toEqual(STALE)
    expect(warnings('उक्त सत्यापन का पैरा 2 सही है।')).toEqual(STALE)
    expect(warnings('The verification paragraph 2 is true.')).toEqual(STALE)
  })

  it('says nothing when the verification named belongs to another paper or person', () => {
    expect(warnings('Paragraph 2 of the verification of the petitioner is false.')).toEqual([])
  })
})

describe('the whole counter affidavit called the reply', () => {
  it('accepts a single paragraph of the paper called the reply', () => {
    expect(warnings('The contents of paragraph 1 of the reply are true.')).toEqual([])
  })

  it('still warns when a paragraph of the whole paper called the reply is out of range', () => {
    expect(warnings('The contents of paragraph 5 of the reply are true.')).toEqual(STALE)
    expect(warnings('The contents of paragraphs 1 to 6 of the reply are true.')).toEqual(STALE)
  })

  it('still warns when a paragraph of the para-wise reply is out of range', () => {
    expect(warnings('The contents of paragraphs 1 to 6 of the para-wise reply are true.')).toEqual(STALE)
  })
})
