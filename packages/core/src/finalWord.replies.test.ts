// A reply answers the other side's paragraphs, whose numbers are not its own. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWord } from './finalWord'

const references = (...lines: string[]): string[] => {
  const text = lines.join('\n')
  return checkFinalWord(text, text).findings.flatMap((one) => (one.kind === 'reference' ? [one.words] : []))
}

describe('paragraph references in a para-wise reply', () => {
  it('are the petition paragraphs in a Hindi counter affidavit, also below the petition number', () => {
    expect(references('रिट याचिका संख्या 5 सन 2030', 'प्रति शपथपत्र', '1. यह कि याचिका के पैरा 1 के कथन स्वीकार हैं।',
      '2. यह कि याचिका के पैरा 12 के कथन असत्य हैं।', '3. यह कि रिट याचिका के प्रस्तर 15 व 16 के कथन अस्वीकार हैं।',
      '4. यह कि याचिका के पैरा संख्या 20 का उत्तर ऊपर दिया गया है।')).toEqual([])
  })
  it('are the other paper in an English counter affidavit and a written statement', () => {
    expect(references('WRIT PETITION NO. 5 OF 2030', 'COUNTER AFFIDAVIT', '1. The deponent is the clerk.', '2. The shop is open.',
      '3. That in reply to para 20, it is submitted that the order is legal.', '4. That the contents of para 25 are denied.')).toEqual([])
    expect(references('WRITTEN STATEMENT', '1. The suit is late.', '2. The shop is open.',
      '3. That the contents of para 9 are wrong and denied.')).toEqual([])
  })
  it('are still checked when the reply names its own paragraph, and in a petition', () => {
    expect(references('COUNTER AFFIDAVIT', '1. The deponent is the clerk.', '2. The shop is open.', '3. As stated in para 9 above, the shop is open.')).toEqual(['para 9'])
    expect(references('WRIT PETITION', '1. The shop is open.', '2. The fee was paid.', '3. The facts stated in para 9 are repeated.')).toEqual(['para 9'])
  })
})
