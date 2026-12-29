// Signing lines are not blanks. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const base = ['1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.'].join('\n')

describe('signing lines that leave a blank', () => {
  it.each(['Deponent ______', 'Petitioner ______', 'Respondent ______', 'Applicant: ______',
    'Verified at ____ on this ____ day of ____', 'Advocate for Respondent No. 1: ______',
    'Signed by: ____', 'Place: ____ and Date: ____', 'अभिसाक्षी ____', 'सत्यापित ____ दिनांक ____',
    'प्रतिवादी ____', 'आवेदक ____', 'प्रार्थी ____', 'शपथकर्ता ____', 'प्रतिवादी संख्या १ ____',
    'Petitioner/Applicant: ______', 'Applicant/Petitioner: ____'])(
    'leaves %s alone', (line) => {
      expect(checkFinalWordFull(base, `${base}\n${line}`).findings).toEqual([])
    })
  it('still reports a blank behind an ordinary label', () => {
    const line = 'Sum claimed: ______'
    expect(checkFinalWordFull(base, `${base}\n${line}`).findings).toContainEqual({ kind: 'blank', words: '______', line })
  })
  it.each(['4. The respondent signed on ____ at ____.', '4. The petitioner verified this on ____.',
    '4. प्रतिवादी ____ के हस्ताक्षर', 'No. ____ of 2030', 'Petitioner No. ____', 'Applicant: ____ S/o ____',
    'the petitioner ____ the respondent', 'प्रतिवादी संख्या ____ के हस्ताक्षर'])('reports the blank of %s', (line) => {
    expect(checkFinalWordFull(base, `${base}\n${line}`).findings.some((row) => row.kind === 'blank')).toBe(true)
  })
  it.each([
    ['dated ____ Place ____', 'Through: ____'],
    ['Through: ____', 'dated ____ Place ____'],
  ])('leaves a signing block with %s and %s alone', (first, second) => {
    const end = [
      'VERIFICATION',
      'Verified at Meerpur.',
      'Deponent ______',
      first,
      second,
      'Advocate for the Respondent: ______',
    ].join('\n')
    expect(checkFinalWordFull(base, `${base}\n${end}`).findings).toEqual([])
  })
  it.each([
    'The reply dated ____ Place ____ was sent on 12.03.2030.',
    'The notice was sent through: ____ by the board.',
  ])('reports the blank of an ordinary paragraph: %s', (line) => {
    const edited = [base, line, 'Deponent ______', 'Advocate for the Respondent: ______'].join('\n')
    expect(checkFinalWordFull(base, edited).findings.some((row) => row.kind === 'blank' && row.line === line)).toBe(true)
  })
})
