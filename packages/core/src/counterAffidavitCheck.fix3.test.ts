// The rejoinder's own paragraph numbers are checked when the words name this very paper, even after the counter
// affidavit. A paragraph of the counter affidavit stays unchecked and the counter affidavit's own type is unchanged.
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
const rejoinder = (verification: string): MatterBodyV1 => matter(verification, 'writ_rejoinder_affidavit')
const warnings = (verification: string): string[] =>
  counterAffidavitVerificationWarnings(rejoinder(verification), 'writ_rejoinder_affidavit', tpl())

describe('the rejoinder checks its own paragraph numbers after the counter affidavit', () => {
  it('warns about a range of its own paragraphs that does not exist, though the counter affidavit stands before it', () => {
    expect(warnings('I have read the counter affidavit, paragraphs 1 to 40 of this rejoinder are true.')).toHaveLength(2)
  })

  it('warns about the same range named as the present rejoinder, or as this affidavit', () => {
    expect(warnings('I have read the counter affidavit, paragraphs 1 to 40 of the present rejoinder are true.')).toHaveLength(2)
    expect(warnings('I have read the counter affidavit, paragraphs 1 to 40 of this affidavit are true.')).toHaveLength(2)
  })

  it('warns about the Hindi form before the paragraph word', () => {
    expect(warnings('मैं पुष्टि करता हूँ कि इस प्रत्युत्तर (शपथपत्र) के पैरा 1 से 40 सत्य हैं।')).toHaveLength(2)
    expect(warnings('मैं पुष्टि करता हूँ कि इस शपथपत्र के पैरा 1 से 40 सत्य हैं।')).toHaveLength(2)
  })

  it('gives no warning for numbers that do exist in this rejoinder', () => {
    expect(warnings('I have read the counter affidavit, paragraphs 1 to 4 of this rejoinder are true.')).toEqual([])
  })

  it('leaves a paragraph of the counter affidavit unchecked', () => {
    expect(warnings('I have read paragraphs 1 to 40 of the counter affidavit and they are true.')).toEqual([])
    expect(warnings('I have read paragraph 5 of the counter affidavit and it is true.')).toEqual([])
  })

  it('leaves a paragraph of the counter affidavit\'s verification unchecked', () => {
    expect(warnings('I deny paragraph 2 of the verification of the counter affidavit.')).toEqual([])
  })
})

describe('the counter affidavit type is unchanged', () => {
  it('still checks its own numbers the same way', () => {
    const m = matter('I have read the counter affidavit, paragraphs 1 to 40 of this rejoinder are true.', 'counter_affidavit')
    expect(counterAffidavitVerificationWarnings(m, 'counter_affidavit', tpl())).toHaveLength(2)
  })
})
