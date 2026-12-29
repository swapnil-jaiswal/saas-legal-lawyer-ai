// A denial of the facts stated in the other side's paragraph is an answer, not a reference to this paper's own
// paragraph; and a judgment's paragraph is no answer at all. Invented text only.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

const paper = (line: string, title: string): string =>
  [title, '1. The deponent is the clerk of the office.', line, '30. The deponent says nothing more.'].join('\n')
const found = (from: string, to: string, title = 'COUNTER AFFIDAVIT'): string[] =>
  checkFinalWordFull(paper(from, title), paper(to, title)).findings.flatMap((one) => (one.kind === 'reference' ? [one.words] : []))

describe('an answer reworded', () => {
  const draft = '2. That the contents of para 12 of the writ petition are denied as the wall is old.'
  it.each([
    'the facts stated in para 12 are denied as the wall is old.',
    'the allegations as mentioned in para 12 are denied as the wall is old.',
    'what is stated in para 12 is wholly incorrect as the wall is old.',
    'in reply to the facts stated in para 12, the wall is old.',
    'the averments given in para 12 are matters of record as the wall is old.',
  ])('is silent: %s', (words) => {
    expect(found(draft, `2. That ${words}`)).toEqual([])
  })
  it.each(['पैरा 12 में दिए गए कथन असत्य हैं।', 'पैरा 12 में कथित तथ्य अस्वीकार हैं।'])('is silent in Hindi: %s', (words) => {
    expect(found('2. यह कि याचिका के पैरा 12 के कथन असत्य हैं।', `2. यह कि ${words}`, 'प्रति शपथपत्र')).toEqual([])
  })
  it('still names another number', () => {
    expect(found(draft, '2. That the facts stated in para 21 are denied as the wall is old.')).toEqual(['para 21'])
  })
})

describe("a judgment's or an order's paragraph taken out", () => {
  it.each([
    ['2. That in (2019) 3 INV 100, para 44, notice by post was held good.', '2. That in (2019) 3 INV 100, notice by post was held good.'],
    ['2. That the impugned order at para 44 records the notice.', '2. That the impugned order records the notice.'],
    ['2. That the judgment, in para 44, speaks of the notice.', '2. That the judgment speaks of the notice.'],
  ])('is no lost answer: %s', (from, to) => {
    expect(found(from, to)).toEqual([])
  })
})
