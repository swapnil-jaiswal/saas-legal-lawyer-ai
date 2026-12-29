// A reply answers the other side's paragraphs, whose numbers are not its own. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const references = (...lines: string[]): string[] => {
  const text = lines.join('\n')
  return checkFinalWordFull(text, text).findings.flatMap((one) => (one.kind === 'reference' ? [one.words] : []))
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
  it('are still checked when a sentence only repeats them, or points to this paper', () => {
    const head = ['WRIT PETITION NO. 5 OF 2030', 'COUNTER AFFIDAVIT', '1. The deponent is the clerk.', '2. The shop is open.']
    for (const line of ['3. That the averments in para 19 hereinabove are denied to be new.', '3. That the facts stated in para 19 are reiterated.',
      '3. That the contents of para 19 hereof are reiterated.', '3. That in reply to para 20, the deponent repeats the facts stated in para 19.',
      '3. यह कि उपरोक्त पैरा 19 के कथन दोहराए जाते हैं।']) {
      expect(references(...head, line), line).toEqual([line.includes('पैरा') ? 'पैरा 19' : 'para 19'])
    }
  })
  it('do not turn a petition into a reply through a line of its index or dates', () => {
    expect(references('WRIT PETITION UNDER ARTICLE 226', 'INDEX', 'Counter affidavit filed in the earlier writ petition',
      '1. The shop is open.', '2. The fee was paid.', '3. That as stated in para 19 of the writ petition, the fee was paid.')).toEqual(['para 19'])
  })
  it('report the changed number of an answered paragraph', () => {
    const paper = (n: number): string => ['COUNTER AFFIDAVIT', '1. The deponent is the clerk.', '2. The shop is open.', `3. That the contents of para ${n} are denied.`].join('\n')
    expect(checkFinalWordFull(paper(25), paper(24)).findings.filter((one) => one.kind === 'reference').map((one) => one.words)).toEqual(['para 24'])
    expect(checkFinalWordFull(paper(25), paper(25)).findings).toEqual([])
  })
  it.each(['Counter affidavit', 'Counter affidavit of the respondent in the earlier petition', 'Written statement of the defendant in O.S. No. 4 of 2028'])(
    'keep a petition a petition beside the line "%s"', (line) => {
      expect(references('WRIT PETITION NO. 5 OF 2030', 'INDEX', line, '1. The shop is open.', '2. The fee was paid.',
        '3. That the contents of para 9 are wrong and denied.')).toEqual(['para 9'])
    })
})