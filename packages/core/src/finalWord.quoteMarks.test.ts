// Which marks open a quotation, and which signing lines stay silent. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWord } from './finalWord'

const base = ['1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.'].join('\n')
const LATER = 'The rent was paid on ... by the tenant.'
const blanks = (...lines: string[]): string[] => checkFinalWord(base, [base, ...lines].join('\n')).findings
  .flatMap((one) => (one.kind === 'blank' ? [one.line] : []))

describe('a quotation mark beside a figure', () => {
  it.each([
    ['an inch mark', 'The wall is 6" thick here.'],
    ['an inch mark after a space', 'The wall is 12 " thick here.'],
    ['a quotation opened after a figure', 'Section 5 "reads so" and no more.'],
    ['a quotation closed after a figure', 'The receipt says "paid Rs 500" and no more.'],
    ['a year before a quotation', 'In 2030 "the shop" was sealed.'],
  ])('%s leaves no quotation open for the next line', (_name, line) => {
    expect(blanks(line, LATER)).toEqual([LATER])
  })
  it('keeps an ellipsis inside a quotation opened after a figure silent', () => {
    expect(blanks('Section 5 "reads ... so" and no more.')).toEqual([])
  })
})

describe('a verification line with its town', () => {
  it('stays silent when it stands alone', () => {
    expect(blanks('मीरपुर में दिनांक ____ को सत्यापित किया गया')).toEqual([])
  })
  it('is reported inside a numbered or a longer sentence', () => {
    const numbered = '4. मीरपुर में दिनांक ____ को सत्यापित किया गया'
    const longer = 'यह दस्तावेज़ उप निबंधक कार्यालय मीरपुर में दिनांक ____ को सत्यापित किया गया'
    expect(blanks(numbered, longer)).toEqual([numbered, longer])
  })
})
