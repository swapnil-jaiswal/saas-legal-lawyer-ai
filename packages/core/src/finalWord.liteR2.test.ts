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

describe('only sums with a rupee mark or word are compared', () => {
  it('leaves an unmarked figure in the body alone', () => {
    expect(checkFinalWord(text('1. A sum of 5,00,000 was paid.'), text('1. A sum of 6,00,000 was paid.')).findings).toEqual([])
  })
  it('leaves an unmarked figure in a table column headed Amount alone', () => {
    const sheet = (fee: string): string => text('Details.', 'Item', 'Amount', 'Fee', fee, 'Cost', '700')
    expect(checkFinalWord(sheet('5000'), sheet('6000')).findings).toEqual([])
  })
  it('still compares a figure with a rupee mark in a table cell', () => {
    const sheet = (fee: string): string => text('Details.', 'Item', 'Amount', 'Fee', fee, 'Cost', '700')
    const findings = checkFinalWord(sheet('Rs. 5000'), sheet('Rs. 6000')).findings
    expect(findings.map((one) => [one.kind, 'change' in one ? one.change : ''])).toEqual([['amount', 'gone'], ['amount', 'added']])
  })
})

describe('रूपये, रूपया and रूपयों are read like रुपये', () => {
  it('gives nothing for an unchanged sum in रूपये', () => {
    const line = '१. शुल्क 500 रूपये दिया गया।'
    expect(checkFinalWord(text(line), text(line)).findings).toEqual([])
  })
  it.each([
    ['रूपये figures', '१. शुल्क 500 रूपये दिया गया।', '१. शुल्क 600 रूपये दिया गया।'],
    ['रूपये words', '१. शुल्क पचास रूपये दिया गया।', '१. शुल्क साठ रूपये दिया गया।'],
    ['रूपयों', '१. शुल्क 500 रूपयों में दिया गया।', '१. शुल्क 600 रूपयों में दिया गया।'],
    ['रूपया', '१. शुल्क 500 रूपया दिया गया।', '१. शुल्क 600 रूपया दिया गया।'],
  ])('reports a changed sum in %s', (_name, draft, edited) => {
    const findings = checkFinalWord(text(draft), text(edited)).findings
    expect(findings.map((one) => one.kind)).toEqual(['amount', 'amount'])
  })
  it('gives nothing when रूपये is corrected to रुपये', () => {
    expect(checkFinalWord(text('१. शुल्क 500 रूपये दिया गया।'), text('१. शुल्क 500 रुपये दिया गया।')).findings).toEqual([])
  })
  it('reads एक रूपया like रु. १', () => {
    expect(checkFinalWord(text('१. शुल्क रु. १ दिया गया।'), text('१. शुल्क एक रूपया दिया गया।')).findings).toEqual([])
  })
})
