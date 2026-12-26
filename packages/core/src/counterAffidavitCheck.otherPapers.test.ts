// A verification may name paragraphs of another paper, or the whole counter affidavit as "the reply". Neither is a
// wrong paragraph number of this file. Invented text only.
import { describe, expect, it } from 'vitest'
import { counterAffidavitVerificationWarnings } from './counterAffidavitCheck'
import type { MatterBodyV1 } from './matter'
import { emptyMatter } from './matterOps'

const sec = (sectionId: string, texts: string[]) => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: '2030-01-15T12:00:00Z', instruction: null, model: null, promptVersion: null,
    paragraphs: texts.map((text, at) => ({ id: `${sectionId}-${String(at)}`, text, factIds: [], basis: 'records' })) }],
})
// Preliminary submissions print 1 to 4, the para-wise reply 5 to 10.
const warns = (text: string): boolean => counterAffidavitVerificationWarnings({
  ...emptyMatter(),
  sections: {
    preliminary_submissions: sec('preliminary_submissions', ['One.', 'Two.', 'Three.', 'Four.']),
    para_wise_reply: sec('para_wise_reply', ['Five.', 'Six.', 'Seven.', 'Eight.', 'Nine.', 'Ten.']),
    verification: sec('verification', [text]),
  },
} as unknown as MatterBodyV1, 'counter_affidavit', null).length > 0

describe('paragraph numbers of another paper', () => {
  it.each([
    'As stated in paragraph 11 of the representation, the claim is late.',
    'Paragraph 22 of the report records the same.',
    'Paragraph 15 of the said decision applies.',
    'Para 25 of the letter dated 1.2.2030 is denied.',
    'अभ्यावेदन के पैरा 25 का उत्तर दिया जा चुका है।',
  ])('says nothing: %s', (text) => expect(warns(text)).toBe(false))

  it('accepts every paragraph of the paper called the reply', () => {
    expect(warns('The contents of paragraphs 1 to 10 of the reply are true.')).toBe(false)
  })

  it.each([
    'The contents of paragraphs 1 to 12 of the reply are true.',
    'The contents of paragraphs 1 to 6 of the para-wise reply are true.',
    'The contents of paragraphs 1 to 10 of the para-wise reply are true.',
    'The contents of paragraphs 1 to 11 of this affidavit are true.',
  ])('still warns: %s', (text) => expect(warns(text)).toBe(true))
})
