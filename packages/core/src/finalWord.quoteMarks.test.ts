// Which marks open a quotation, and which signing lines stay silent. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const base = ['1. The shop was sealed on 12.03.2030.', '2. The deed was sealed.', '3. The fee was paid.'].join('\n')
const LATER = 'The rent was paid on ... by the tenant.'
const blanks = (...lines: string[]): string[] => checkFinalWordFull(base, [base, ...lines].join('\n')).findings
  .flatMap((one) => (one.kind === 'blank' ? [one.line] : []))

describe('a quotation mark beside a figure', () => {
  it.each([
    ['an inch mark', 'The wall is 6" thick here.'],
    ['an inch mark after a space', 'The wall is 12 " thick here.'],
    ['a quotation opened after a figure', 'Section 5 "reads so" and no more.'],
    ['a quotation closed after a figure', 'The receipt says "paid Rs 500" and no more.'],
    ['feet and inches', 'The wall is 5\' 6" thick here.'],
    ['a year before a quotation', 'In 2030 "the shop" was sealed.'],
  ])('%s leaves no quotation open for the next line', (_name, line) => {
    expect(blanks(line, LATER)).toEqual([LATER])
  })
  it('keeps an ellipsis inside a quotation opened after a figure silent', () => {
    expect(blanks('Section 5 "reads ... so" and no more.')).toEqual([])
  })
})

describe('a quotation over several lines', () => {
  it('goes on through a list that starts again inside it', () => {
    expect(blanks('The witness said, "the record shows', '1. the notice was served on the shop', '2. the fee ... was paid to the clerk."', LATER)).toEqual([LATER])
    expect(blanks('The witness said, "the record shows', '1. the notice was served', '2. the fee ... was paid', 'and the witness left."', LATER)).toEqual([LATER])
  })
  it('ends at the next number of the paper when it was never closed', () => {
    expect(blanks('4. The witness said, "the record shows', '5. The rent was paid on ... by the tenant.')).toEqual(['5. The rent was paid on ... by the tenant.'])
  })
  it('goes on over a second paragraph with its own straight mark and over a short abbreviation', () => {
    expect(blanks('साक्षी ने कहा "अदालत ने प्रतीक्षा की', '"दूसरे पैराग्राफ में लिपिक ... आया"')).toEqual([])
    expect(blanks('The witness said "the record shows', 'IPC', 'the fee ... was paid."')).toEqual([])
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

describe('an apostrophe', () => {
  it.each([
    "4. The petitioners' land was sold on ... to the respondent.",
    '4. The respondents’ counsel received the notice dated ........ at Mirpur.',
    "4. In the summer of '29 the rent was paid on ... by the tenant.",
    "4. यह कि प्रार्थीगण' की भूमि दिनांक ........ को बेची गई।",
  ])('hides no blank behind it: %s', (line) => {
    expect(blanks(line)).toEqual([line])
  })
  it('opens no quotation for the lines below', () => {
    expect(blanks("4. The petitioners' land was sold.", LATER, 'That the receipt dated … is annexed.')).toHaveLength(2)
  })
  it('leaves an ellipsis inside a pair of single marks silent', () => {
    expect(blanks("4. The clerk wrote 'the fee ... was paid' on it.", '5. The clerk wrote ‘the petitioner’s fee … was paid’ on it.')).toEqual([])
  })
})

describe('labels and dates that are no blank to fill', () => {
  it.each(['...Plaintiff', '…Defendant', '...वादी', '...Complainant', '...Plaintiffs', '...वादीगण', '…… Defendant No. 1', '...Plaintiff.', '...Accused', '...परिवादी', 'Verified at Mirpur on this ___ day of March 2030.', 'Dated: ____ March 2030'])('%s', (line) => {
    expect(blanks(line)).toEqual([])
  })
})