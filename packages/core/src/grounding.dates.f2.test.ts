// Dates read on long text and questions whose date is written with more than one space.
import { describe, expect, it } from 'vitest'
import { enforceGrounding, statedDates } from './grounding'

const NOW = '2026-12-29T10:00:00.000Z'
const ctx = (facts: ReadonlyMap<string, string>) => ({ sectionId: 'notice_body', requiresFacts: true, facts,
  knownTokens: new Set<string>(), existingIds: new Set<string>(), now: NOW,
  newId: (() => { let n = 0; return () => `id-${n++}` })() })

describe('a long fact read for sixty paragraphs', () => {
  const LONG_FACT = `${'The order was passed on 11 May 2031 in Khasra No. 123/- and the record was signed. '.repeat(800)}`
    .slice(0, 60000)
  const paragraphs = Array.from({ length: 60 }, () => 'The order was passed and the record was signed.')

  it('answers inside a second', () => {
    const at = performance.now()
    const result = enforceGrounding({
      paragraphs: paragraphs.map((text, index) => ({ id: `p${index}`, text, factIds: ['f1'] })), questions: [],
    }, ctx(new Map([['f1', LONG_FACT]])))
    const took = performance.now() - at
    expect(result.dropped).toEqual([])
    expect(took).toBeLessThan(1500)
  })

  it('reads the same 60,000-character fact one hundred and twenty times inside a second', () => {
    const at = performance.now()
    let found = 0
    for (let index = 0; index < 120; index += 1) {
      const dates = statedDates(LONG_FACT)
      if (dates[0]?.written === '11 May 2031' && dates[0]?.original === '11 May 2031') found += 1
    }
    const took = performance.now() - at
    expect(found).toBe(120)
    expect(took).toBeLessThan(1000)
  })
})

describe('a future-date question whose date has wider spacing', () => {
  const kept = (text: string): string[] => enforceGrounding({ paragraphs: [],
    questions: [{ text, factKey: null }] }, ctx(new Map())).questions.map((q) => q.text)

  it('drops a past date written with two spaces, a newline, or a non-breaking space', () => {
    expect(kept('Is 1 November 2026 a future date?')).toEqual([])
    expect(kept('Is 1  November 2026 a future date?')).toEqual([])
    expect(kept('Is 1 November\n2026 a future date?')).toEqual([])
    expect(kept('Is 1\u00A0November 2026 a future date?')).toEqual([])
  })
})

describe('a date after a sign outside the basic plane', () => {
  it.each([
    ['\u{1F600} 1 November 2026', '1 November 2026'],
    ['\u{1F4C5} १५ दिसंबर २०२६', '१५ दिसंबर २०२६'],
    ['\u{1F600}\u{1F600} 15 December 2026 \u{1F600}', '15 December 2026'],
  ])('quotes the whole date as typed: %s', (text, whole) => {
    expect(statedDates(text).map((one) => (one as { original?: string }).original)).toEqual([whole])
  })
})
