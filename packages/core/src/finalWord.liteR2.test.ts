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

describe('name codes are read only in the forms the app writes', () => {
  const draft = '1. The record mentions the name in the list.'
  it.each(['[[PARTY_3]]', '[[party_2]]', '[[ PARTY _ 4 ]]', '[[PARTY_5]', '［［PARTY_6］］', 'PARTY_7', '[PARTY 1',
    '[[PARTY_X]]', '[PARTY]', '[PARTY 1A]'])('finds a new code %s', (code) => {
    const edited = `1. The record mentions ${code} in the list.`
    const findings = checkFinalWord(draft, edited).findings
    expect(findings[0]?.kind).toBe('namecode')
    expect(findings[0]?.words).toBe(code)
  })
  it.each(['opposite party 2', 'Party 1', '[party in person]'])('does not read %s as a name code', (words) => {
    const edited = `1. The ${words} shall file a reply.`
    expect(checkFinalWord(draft, edited).findings).toEqual([])
  })
  it('gives nothing for a code that stands in the draft too', () => {
    const same = '1. The record mentions [[PARTY_3]] in the list.'
    expect(checkFinalWord(same, same).findings).toEqual([])
  })
})
