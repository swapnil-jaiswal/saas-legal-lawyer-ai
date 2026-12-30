// One salutation-line rule: a short line that starts with a greeting, holds no word of a sentence and ends in a
// comma or a colon counts; without that mark only the exact greetings count. Invented data only.
import { describe, expect, it } from 'vitest'
import { noticeBodyTypedOpening } from './noticeParties'
import type { MatterBodyV1 } from './matter'

const AT = '2030-01-10T10:00:00.000Z'
const typed = (lines: string[]): string | null => noticeBodyTypedOpening({
  docTypeId: 'notice_tpa_106',
  sections: {
    notice_body: {
      sectionId: 'notice_body', status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: lines.map((text, at) => ({ id: `p-${String(at + 1)}`, text, factIds: [], basis: null })) }],
    },
  },
} as unknown as MatterBodyV1).salutationLine

describe('gf252: a salutation line is a short greeting line ending in a comma', () => {
  it.each([
    ['Dear customer,', 'Dear customer,'],
    ['प्रिय महोदय,', 'प्रिय महोदय,'],
    ['Respected Sir,', 'Respected Sir,'],
    ['आदरणीय महोदय,', 'आदरणीय महोदय,'],
    ['Dear Sir,', 'Dear Sir,'],
    ['Sir,', 'Sir,'],
    ['Dear Mr. Verma:', 'Dear Mr. Verma:'],
    ['Dear M/s. 7 Star Traders,', 'Dear M/s. 7 Star Traders,'],
    ['Dear M/s 7 Star Traders', 'Dear M/s 7 Star Traders'],
    ['आदरणीय मेसर्स ७ स्टार ट्रेडर्स,', 'आदरणीय मेसर्स ७ स्टार ट्रेडर्स,'],
    ['Dear Mr. Verma', 'Dear Mr. Verma'],
    ['Dear Shri A.S. Verma,', 'Dear Shri A.S. Verma,'],
    ['Dear Mr. I. Verma,', 'Dear Mr. I. Verma,'],
    ['आदरणीय श्री वर्मा', 'आदरणीय श्री वर्मा'],
    ['Dear Shri Zorvan Quillfeather,', 'Dear Shri Zorvan Quillfeather,'],
    ['आदरणीय श्री वर्मा जी,', 'आदरणीय श्री वर्मा जी,'],
  ])('takes a comma-ended line: %s', (line, expected) => {
    expect(typed([line, 'The shop was taken on rent.'])).toBe(expected)
  })

  it.each(['Sir/Madam', 'Dear Sir:', 'Respected Sir', 'महोदय/महोदया'])('takes the closed greeting without a comma: %s', (line) => {
    expect(typed([line, 'The shop was taken on rent.'])).toBe(line)
  })

  it.each([
    'Dear Sir Please Pay:',
    'Dear Sir please pay,',
    'Dear Sir — Cheque No. 123456:',
    'Dear Sir - Rent for May 2030:',
    'Dear Sir Cheque No. 123456:',
    'महोदय — चेक संख्या १२३४५६:',
    'Dear Sir Ref. 12/2030:',
    'Sir, with reference to the above:',
    'महोदय, सविनय निवेदन निम्नानुसार:',
    'Dear Mr. Verma you must pay',
    'Dear Sir, Cheque dishonoured due to insufficient funds:',
    'Dear Sir, Ref: Cheque No. 123456:',
    'महोदय, बकाया किराया शेष:',
    'Dear Mr. Verma, you must pay,',
    'महोदय आपको भुगतान करना है:',
    'प्रिय महोदय कृपया भुगतान करें,',
    'Sir you are requested to pay',
    'Dear Sir please pay',
    'Respected Sir you must pay',
  ])('does not take a sentence: %s', (line) => {
    expect(typed([line, 'The shop was taken on rent.'])).toBeNull()
  })

  it('counts at most 8 words on a comma-ended line', () => {
    expect(typed(['Dear one two three four five six seven,', 'Body.'])).toBe('Dear one two three four five six seven,')
    expect(typed(['Dear one two three four five six seven eight,', 'Body.'])).toBeNull()
  })

  it('tells the note before download about every greeting that is used', () => {
    const matter = (line: string) => ({ docTypeId: 'notice_tpa_106', sections: { notice_body: {
      sectionId: 'notice_body', status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'p-1', text: line, factIds: [], basis: null }] }] } } }) as unknown as MatterBodyV1
    for (const line of ['Respected Sir,', 'मान्यवर,', 'Dear Mr. Verma:']) expect(noticeBodyTypedOpening(matter(line)).openingLike).toBe(true)
  })
})
