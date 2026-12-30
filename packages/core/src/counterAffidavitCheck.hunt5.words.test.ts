// A stale verification is warned about however the range or list is written: "1 लगायत 10", "1 through 10", "2 व 9".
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
const count = (verification: string): number =>
  counterAffidavitVerificationWarnings(matter(verification, 'counter_affidavit'), 'counter_affidavit', tpl()).length

describe('counter affidavit verification: other ways of writing a range or a list', () => {
  it('warns when the last number named does not exist', () => {
    for (const text of [
      'यह कि पैरा 1 लगायत 40 मेरी निजी जानकारी में सत्य हैं।',
      'यह कि पैरा 1 लगायत पैरा 4 तथा 40 सत्य हैं।',
      'यह कि पैरा 1 व 40 सत्य हैं।',
      'यह कि पैरा 1 एवं 40 सत्य हैं।',
      'यह कि पैरा 1 तथा 40 सत्य हैं।',
      'Paragraphs 1 through 40 are true to my knowledge.',
      'Paragraphs 1 up to 40 are true to my knowledge.',
      'Paragraphs 1 upto 40 are true to my knowledge.',
      'Paragraphs 1 and 3-40 are true.',
      'पैरा 1 से 40 नवीन तथ्य हैं।',
      'पैरा 1 से 40 दिनाँक 1.1.2020 सत्य हैं।',
      'यह कि पैरा 1 से 40 व्यक्तिगत जानकारी में सत्य हैं।',
      'Paragraphs 1 till 40 are true to my knowledge.',
    ]) expect({ text, lines: count(text) }).toEqual({ text, lines: 2 })
  })

  it('stays silent when every number named exists', () => {
    for (const text of [
      'यह कि पैरा 1 लगायत 4 मेरी निजी जानकारी में सत्य हैं।',
      'यह कि पैरा 1 व 4 सत्य हैं।',
      'यह कि पैरा 1 एवं 2 तथा 4 सत्य हैं।',
      'Paragraphs 1 through 4 are true to my knowledge.',
      'Paragraphs 1 upto 4 are true to my knowledge.',
      'Paragraph 2 till 2019 remained true.',
      'Paragraph 2 upto 31.03.2020 is true.',
      'Paragraph 3 through 12 witnesses is proved.',
      'पैरा 2 व 2019 के आदेश सत्य हैं।',
      'पैरा 1 व 2 तथा 10 वर्ष के अभिलेख सत्य हैं।',
      'पैरा 1 व 12 सितंबर 2021 का आदेश सत्य हैं।',
      'पैरा 1 तथा 15 गवाहों के बयान सत्य हैं।',
      'Paragraph 4 तथा annexures are true.',
    ]) expect({ text, lines: count(text) }).toEqual({ text, lines: 0 })
    // A range from the first printed paragraph that stops before the last names a list now short.
    const short = 'पैरा 1 से 2 तथा 2020 तक सत्य हैं।'
    expect({ text: short, lines: count(short) }).toEqual({ text: short, lines: 2 })
  })
})
