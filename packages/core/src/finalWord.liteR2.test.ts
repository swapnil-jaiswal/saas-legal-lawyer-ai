// The second review of the smaller final Word check: unchanged lines, moved paragraphs, name codes, rupee spellings,
// sums in words, dates and the screen. Every name, date, amount and citation here is invented.
import { describe, expect, it } from 'vitest'
import { checkFinalWord } from './finalWord'

const text = (...lines: string[]): string => lines.join('\n')

describe('lines that stand unchanged in both files give no finding', () => {
  it('gives nothing for two instalment paragraphs that stand unchanged', () => {
    const first = '1. The first instalment was paid on 12.03.2030 by cheque at the Meerpur branch.'
    const second = '2. The second instalment was paid on 15.03.2030 by cheque at the Meerpur branch.'
    expect(checkFinalWord(text(first, second), text(first, second)).findings).toEqual([])
  })
  it('gives nothing when one word is added to one of many similar paragraphs', () => {
    const lines = Array.from({ length: 290 }, (_, at) =>
      `${at + 1}. The instalment of ${at + 1} was paid on ${String((at % 28) + 1).padStart(2, '0')}.03.2030 by cheque at the Meerpur branch.`)
    const edited = lines.map((line, at) => (at === 0 ? line.replace('was paid', 'was duly paid') : line))
    expect(checkFinalWord(text(...lines), text(...edited)).findings).toEqual([])
  })
})
