// P2-3 WORDS. The piece is built, so no case carries a mark for an unbuilt piece (docs/REFERENCE_PAPERS.md).
import { describe, expect, it } from 'vitest'
import { blockLine, coverageLines, numberList } from './coverageText'
import type { PaperCoverage } from './contract'
import { uuid } from './testPapers'

const numbers = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, at) => from + at)
const base: PaperCoverage = { key: uuid(1), name: 'invented-paper.pdf', unitKind: 'page', total: 150,
  fromFile: numbers(1, 150).filter((n) => ![12, 13, 88].includes(n)), typed: [], notRead: [12, 13, 88], notNeeded: [], leftOut: [],
  sentCount: 147, setAside: 0 }

describe('the words', () => {
  it('lists numbers in plain words', () => {
    expect(numberList('en', [12])).toBe('12')
    expect(numberList('en', [12, 13])).toBe('12 and 13')
    expect(numberList('en', [12, 13, 88])).toBe('12, 13 and 88')
    expect(numberList('en', [5, 6, 7, 8, 9, 12])).toBe('5 to 9 and 12')
    expect(numberList('hi', [12, 13, 88])).toBe('12, 13 और 88')
    expect(numberList('hi', [5, 6, 7])).toBe('5 से 7')
  })

  it('says which pages are sent and which are not', () => {
    expect(coverageLines('en', base, 'after')).toEqual(['147 of 150 pages sent.', 'Not read: 12, 13 and 88.'])
    expect(coverageLines('en', base, 'before')[0]).toBe('147 of 150 pages will be sent.')
  })

  it('gives each list its own line, in a fixed order', () => {
    expect(coverageLines('en', { ...base, unitKind: 'para', total: 5, sentCount: 2, fromFile: [1], notRead: [2], typed: [3],
      notNeeded: [4], leftOut: [5] }, 'before')).toEqual(['2 of 5 paragraphs will be sent.', 'Not read: 2.', 'Typed in by you: 3.',
      'Marked not needed: 4.', 'Left out by you: 5.'])
  })

  it('names the paper and the pages that block drafting', () => {
    expect(blockLine('en', { kind: 'not_read', key: uuid(1), name: 'invented-paper.pdf', unitKind: 'page', units: [12, 13] }))
      .toBe('invented-paper.pdf: not read: 12 and 13. Type the text, choose a better file or mark it not needed.')
    expect(blockLine('en', { kind: 'held', key: 'held-0', name: null, reason: 'damaged' }))
      .toBe('a paper without a name: this paper can\'t be used. Remove it or update the app.')
    expect(blockLine('en', { kind: 'still_reading' })).toBe('A paper is still being read.')
  })

  it('uses the Hindi catalogue for each block kind and leaves out empty lists', () => {
    expect(blockLine('hi', { kind: 'still_reading' })).toBe('एक काग़ज़ अभी पढ़ा जा रहा है।')
    expect(blockLine('hi', { kind: 'not_read', key: uuid(1), name: 'invented-paper.pdf', unitKind: 'page', units: [5, 6, 7] }))
      .toBe('invented-paper.pdf: नहीं पढ़े गए: 5 से 7। पाठ टाइप करें, बेहतर फ़ाइल चुनें या ज़रूरी नहीं चिह्नित करें।')
    expect(blockLine('hi', { kind: 'set_aside', key: uuid(1), name: 'invented-paper.pdf', count: 2 }))
      .toBe('invented-paper.pdf: जाँचने के लिए पहले के चुनाव: 2।')
    expect(blockLine('hi', { kind: 'file_needed', key: uuid(1), name: 'invented-paper.pdf' }))
      .toBe('invented-paper.pdf: इस डिवाइस पर फ़ाइल फिर से चुनें। उसका पाठ सहेजा नहीं जाता।')
    expect(blockLine('hi', { kind: 'held', key: 'held-0', name: 'invented-paper.pdf', reason: 'newer' }))
      .toBe('invented-paper.pdf: यह काग़ज़ काम में नहीं लिया जा सकता। इसे हटाएँ या ऐप अपडेट करें।')
    expect(coverageLines('hi', base, 'before')).toEqual(['150 में से 147 पृष्ठ भेजे जाएँगे।', 'नहीं पढ़े गए: 12, 13 और 88।'])
  })
})
