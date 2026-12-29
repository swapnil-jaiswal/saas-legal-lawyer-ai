// The rules of finalWordTypes.ts. Every name, case and figure is invented.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

// Built from parts, so no line of this file looks like a real citation.
const cite = (number: number, year = 2031): string => [year, 'SCC', 'OnLine', 'All', number].join(' ')
const text = (...lines: string[]): string => lines.join('\n')
const DRAFT = ['1. The shop was sealed on 12.03.2030.', '2. The petitioner paid Rs. 5,00,000/- as the fee.',
  `3. The rule stands in ${cite(9055)}.`, '4. The facts stated in paragraph 2 are repeated.']
const with_ = (index: number, line: string): string => text(...DRAFT.map((one, at) => (at === index ? line : one)))
const check = (edited: string, draft = text(...DRAFT)) => checkFinalWordFull(draft, edited)

describe('checkFinalWordFull: values', () => {
  it('finds nothing in the same text, nor when a paragraph only moved', () => {
    expect(check(text(...DRAFT))).toEqual({ findings: [], unlike: false, referencesChecked: true })
    expect(check(text(DRAFT[1]!, DRAFT[0]!, DRAFT[2]!, DRAFT[3]!)).findings).toEqual([])
  })
  it('treats one value written two ways as the same value', () => {
    expect(check(with_(0, '1. The shop was sealed on 12 March 2030.')).findings).toEqual([])
    expect(check(with_(1, '2. The petitioner paid Rs 5 lakh as the fee.')).findings).toEqual([])
    expect(check(with_(0, '1. दुकान १२.०३.२०३० को सील की गई।')).findings).toEqual([])
  })
  it('names a changed date as gone and added, each with its own paragraph', () => {
    const line = '1. The shop was sealed on 21.03.2030.'
    expect(check(with_(0, line)).findings).toEqual([
      { kind: 'date', change: 'gone', words: '12.03.2030', line: DRAFT[0], elsewhere: false },
      { kind: 'date', change: 'added', words: '21.03.2030', line, elsewhere: false },
    ])
  })
  it('names a changed amount and a changed citation', () => {
    const amounts = check(with_(1, '2. The petitioner paid Rs. 50,000/- as the fee.')).findings
    expect(amounts.map((one) => [one.kind, one.words])).toEqual([['amount', 'Rs. 5,00,000/-'], ['amount', 'Rs. 50,000/-']])
    const cited = check(with_(2, `3. The rule stands in ${cite(9056)}.`)).findings
    expect(cited.map((one) => [one.kind, one.words])).toEqual([['citation', cite(9055)], ['citation', cite(9056)]])
  })
  it('says when the other text states the value too, only fewer times', () => {
    const line = '5. The seal of 12.03.2030 still stands.'
    expect(check(text(...DRAFT, line)).findings).toEqual([{ kind: 'date', change: 'added', words: '12.03.2030', line, elsewhere: true }])
    expect(checkFinalWordFull(text(...DRAFT, line), text(...DRAFT)).findings)
      .toEqual([{ kind: 'date', change: 'gone', words: '12.03.2030', line, elsewhere: true }])
  })
  it('gives one finding for each time a value was added', () => {
    const found = check(text(...DRAFT, '5. On 01.04.2030 a letter went.', '6. The letter of 01.04.2030 was refused.')).findings
    expect(found.map((one) => one.line)).toEqual(['5. On 01.04.2030 a letter went.', '6. The letter of 01.04.2030 was refused.'])
  })
  it('does not read the figures inside a citation as a date or an amount', () => {
    expect(check(text(...DRAFT, `5. See ${cite(77, 2032)}.`)).findings.map((one) => one.kind)).toEqual(['citation'])
  })
})

describe('checkFinalWordFull: blanks', () => {
  it.each(['____', '........', '[ ]', '[●]', 'XXXX', '{{', '……'])('finds %s in the edited file', (blank) => {
    const line = `5. The order numbered ${blank} was passed.`
    expect(check(text(...DRAFT, line)).findings).toEqual([{ kind: 'blank', words: blank, line }])
  })
  it('finds a blank the draft had too, because the file is final', () => {
    const line = '5. The order numbered ____ was passed.'
    expect(checkFinalWordFull(text(...DRAFT, line), text(...DRAFT, line)).findings).toEqual([{ kind: 'blank', words: '____', line }])
  })
  it('leaves alone an ellipsis of three dots, a signature line, a rule of signs and a list with dot leaders', () => {
    const lines = ['5. He said "wait ... no" to them.', '____________________', 'Place: ____________ Date: ____________',
      'Index of papers ........ 14', 'Memo of petition ........ 1-12', 'Annexures ........ 13 to 15', '* * *', '----------']
    expect(check(text(...DRAFT, ...lines)).findings).toEqual([])
  })
  it('leaves alone a labelled line with a long label and an index page number with a letter', () => {
    const lines = ['Signature of the deponent: ____________', 'Annexure list ........ 14A']
    expect(check(text(...DRAFT, ...lines)).findings).toEqual([])
  })
})

describe('checkFinalWordFull: paragraph numbers', () => {
  it('names a reference to a paragraph that no longer stands', () => {
    const line = '4. The facts stated in paragraph 9 are repeated.'
    expect(check(with_(3, line)).findings).toEqual([{ kind: 'reference', words: 'paragraph 9', line }])
  })
  it('reads para, paras, a range, a list and Hindi', () => {
    const wordsOf = (line: string) => check(with_(3, line)).findings.map((one) => one.words)
    expect(wordsOf('4. See para 2 and paras 3 to 8 above.')).toEqual(['paras 3 to 8'])
    expect(wordsOf('4. See paragraphs 1, 2 and 7 above.')).toEqual(['paragraphs 1, 2 and 7'])
    expect(wordsOf('4. पैरा 2 और पैरा ८ देखें।')).toEqual(['पैरा ८'])
    expect(wordsOf('4. प्रस्तर 9 देखें।')).toEqual(['प्रस्तर 9'])
  })
  it('leaves alone a paragraph of a cited judgment or another named paper, also in mid-sentence', () => {
    for (const line of [`4. In ${cite(9001)} the Court discussed para 44.`,
      '4. The statement in para 9 of the charge sheet is denied.',
      '4. In the charge sheet, para 9 is denied.',
      '4. आरोप पत्र के पैरा 9 से इंकार है।']) {
      expect(check(with_(3, line)).findings.filter((one) => one.kind === 'reference')).toEqual([])
    }
  })
  it('leaves alone a paragraph of a judgment, an order or another paper', () => {
    for (const line of [`4. See ${cite(9055)}, para 44.`, '4. As held in paragraph 44 of the judgment, the plea fails.',
      '4. Paragraph 19 of the impugned order is wrong.', '4. Para 21 of the counter affidavit is denied.', '4. अनुच्छेद 226 के अधीन।']) {
      expect(check(with_(3, line)).findings.filter((one) => one.kind === 'reference')).toEqual([])
    }
  })
  it('reads a reference to this same paper, and one that only shares a line with a citation', () => {
    const wordsOf = (line: string) => check(with_(3, line)).findings.filter((one) => one.kind === 'reference').map((one) => one.words)
    expect(wordsOf('4. See paragraph 40 of this petition.')).toEqual(['paragraph 40'])
    expect(wordsOf('4. See para 40 of the present writ petition.')).toEqual(['para 40'])
    expect(wordsOf('4. इस याचिका के पैरा 40 में कहा गया है।')).toEqual(['पैरा 40'])
    expect(wordsOf('4. विवादित आदेश के पैरा 40 में कहा गया है।')).toEqual([])
    expect(wordsOf(`4. The rule in ${cite(9055)} applies, as the facts of paragraph 40 above show.`)).toEqual(['paragraph 40'])
  })
  it.each(['para no. 40', 'पैरा संख्या 40', 'पैरा सं. 40', 'paragraphs 2 & 40', 'paragraphs 3\u201340', 'paras 1 to 3 and 40', 'para. 40'])('reads "%s"', (words) => {
    const line = `4. See ${words} above.`
    expect(check(with_(3, line)).findings).toEqual([{ kind: 'reference', words, line }])
  })
  it('does not check references when fewer than three paragraphs carry typed numbers', () => {
    const short = text('1. The shop was sealed.', '2. The facts in paragraph 9 are repeated.')
    const report = checkFinalWordFull(short, short)
    expect(report.findings).toEqual([])
    expect(report.referencesChecked).toBe(false)
  })
  it('does not check references when the paragraphs carry no typed numbers', () => {
    const plain = text('The shop was sealed on 12.03.2030.', 'The petitioner paid Rs. 5,00,000/- as the fee.',
      `The rule stands in ${cite(9055)}.`, 'The facts stated in paragraph 9 are repeated.')
    expect(check(plain)).toMatchObject({ findings: [], referencesChecked: false })
  })
})

describe('checkFinalWordFull: the file as a whole', () => {
  it('says when the file does not look like this draft', () => {
    expect(check(text('An invented lease.', 'The rent is due each month.', 'The roof is sound.')).unlike).toBe(true)
    expect(check('').unlike).toBe(true)
  })
  it('keeps a lightly edited draft from being called another file', () => {
    const draft = text('1. The shop was sealed on the twelfth of March.',
      '2. The petitioner paid the full fee in cash.',
      '3. The rule stands in the code for this case.',
      '4. The owner was not heard before the order.')
    const edited = text('1. The shop was sealed on the tenth of March.',
      '2. The petitioner paid the whole fee in cash.',
      '3. The rule stands in the code for this matter.',
      '4. The owner was not heard before the decree.')
    expect(checkFinalWordFull(draft, edited).unlike).toBe(false)
  })
  it('does not call an edited draft another file, whatever the numbers and spaces of its paragraphs', () => {
    const renumbered = text('1. A new first paragraph.', ...DRAFT.map((one, at) => one.replace(/^\d+\./, `${at + 2}. `)))
    expect(check(renumbered).unlike).toBe(false)
  })
  it('orders the findings: values, blanks, references', () => {
    const edited = text(...DRAFT, '5. See paragraph 40, sealed on ____ and 01.01.2031.')
    expect(check(edited).findings.map((one) => one.kind)).toEqual(['date', 'blank', 'reference'])
  })
  it('never throws on an empty draft or odd text', () => {
    expect(checkFinalWordFull('', '')).toEqual({ findings: [], unlike: false, referencesChecked: false })
    expect(() => checkFinalWordFull('\u0000', '\n\n\r\n')).not.toThrow()
  })
})