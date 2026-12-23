// Signing lines are not blanks. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWord } from './finalWord'

const base = ['1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.'].join('\n')

describe('signing lines that leave a blank', () => {
  it.each(['Deponent ______', 'Petitioner ______', 'Respondent ______', 'Applicant: ______',
    'Verified at ____ on this ____ day of ____', 'Advocate for Respondent No. 1: ______',
    'Signed by: ____', 'Place: ____ and Date: ____', 'अभिसाक्षी ____', 'सत्यापित ____ दिनांक ____'])(
    'leaves %s alone', (line) => {
      expect(checkFinalWord(base, `${base}\n${line}`).findings.filter((one) => one.kind === 'blank')).toEqual([])
    })
  it('still reports a blank behind an ordinary label', () => {
    const line = 'Sum claimed: ______'
    expect(checkFinalWord(base, `${base}\n${line}`).findings).toContainEqual({ kind: 'blank', words: '______', line })
  })
})
