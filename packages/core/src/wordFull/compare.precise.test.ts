// An item holds the differing words only, each side cut out of its piece, so the screen can show the words that
// changed in their place and not the whole paragraph. The rest of the paragraph stays in the equal stretches around.
import { describe, expect, it } from 'vitest'
import { check, words } from './proofKit'
import { doc, fullPaper, para, writeDoc } from './testKit'
import type { DocSpec } from './testKit'
import type { WordCompare } from './types'

const specs = (a: DocSpec, b: DocSpec): WordCompare => check(writeDoc(a), writeDoc(b))
const pairs = (result: WordCompare): [string, string][] => result.items.map((item) => [words(item.draft), words(item.file)])

describe('an item holds only the words that differ', () => {
  it('a word removed from a long paragraph', () => {
    const result = specs(
      doc(para('That the defendant took a loan of Rs. 2,50,000 on 12.03.2030 and has not repaid it.')),
      doc(para('That the defendant took a loan of Rs. 2,50,000 and has not repaid it.')))
    // Which of the two spaces goes with the removed words is the diff's choice; the words are not.
    expect(pairs(result).map(([d, f]) => [d.trim(), f])).toEqual([['on 12.03.2030', '']])
    expect(result.items[0]!.marks).toContain('date')
  })

  it('a word replaced', () => {
    const result = specs(doc(para('Harinder Pal Singh v. Karan Mehta')), doc(para('Harinder Pal Singh v. Tamsipur')))
    expect(pairs(result)).toEqual([['Karan Mehta', 'Tamsipur']])
  })

  it('a word added at the end of a paragraph', () => {
    expect(pairs(specs(doc(para('PRAYER')), doc(para('PRAYER Rudrapal'))))).toEqual([['', ' Rudrapal']])
  })

  it('a figure changed inside an amount', () => {
    const result = specs(doc(para('A fee of Rs. 45,000 was paid.')), doc(para('A fee of Rs. 54,000 was paid.')))
    expect(pairs(result)).toEqual([['45', '54']])
    expect(result.items[0]!.marks).toContain('amount')
  })

  it('a Hindi word replaced', () => {
    const result = specs(doc(para('वादी ने प्रतिवादी को ₹ 2,50,000 दिए।')), doc(para('वादी ने ज़ोरावरपुर को ₹ 2,50,000 दिए।')))
    expect(pairs(result)).toEqual([['प्रतिवादी', 'ज़ोरावरपुर']])
  })

  it('a space doubled is a small item of the spaces alone', () => {
    const result = specs(doc(para('Original Suit No. 118 of 2030')), doc(para('Original Suit No.  118 of 2030')))
    expect(pairs(result)).toEqual([[' ', '  ']])
    expect(result.items[0]!.marks).toContain('small')
  })

  it('two changes in one paragraph are two items, in order', () => {
    const result = specs(doc(para('On 12.03.2030 the sum of Rs. 2,50,000 was paid.')), doc(para('On 13.03.2030 the sum of Rs. 3,50,000 was paid.')))
    expect(pairs(result)).toEqual([['12', '13'], ['2', '3']])
  })

  it('a word changed in a text box, a footnote and a header is cut there too', () => {
    const a = fullPaper()
    const b = fullPaper()
    b.footnotes = { 1: [para('Sale deed dated 17.11.2031, registered at No. 88.')] }
    b.sections[0]!.header = { default: [para('Harinder Pal Singh v. Kestrov')] }
    const result = specs(a, b)
    expect(pairs(result)).toEqual([['Karan Mehta', 'Kestrov'], ['1 January 2020', '17.11.2031']])
  })

  it('a tracked insertion holds the inserted words only', () => {
    const result = specs(doc(para('The loan was taken.')), doc(para('The loan was taken', { t: ' in writing', ins: true }, '.')))
    expect(pairs(result)).toEqual([['', ' in writing']])
    expect(result.items[0]!.kind).toBe('tracked_inserted')
  })
})
