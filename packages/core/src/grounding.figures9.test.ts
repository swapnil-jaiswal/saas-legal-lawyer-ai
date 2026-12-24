// Figures and dates around a day and month: a number that is plainly not a year leaves the date without a year, a year
// cut short is refused, and Latin arab/kharab is a scale only of money. Invented names, dates and sums only.
import { describe, expect, it } from 'vitest'
import { enforceGrounding } from './grounding'
import type { GroundingResult, ModelSectionId } from './matter'

const AT = '2026-12-13T10:00:00.000Z'
let n = 0
const ctx = (facts: readonly string[]) => ({
  sectionId: 'facts' as ModelSectionId, requiresFacts: true,
  facts: new Map(facts.map((text, index) => [`f${index + 1}`, text] as [string, string])),
  knownTokens: new Set<string>(), existingIds: new Set<string>(), now: AT,
  newId: () => `id-${++n}`,
})
const run = (text: string, facts: readonly string[]): GroundingResult =>
  enforceGrounding({ paragraphs: [{ id: 'p1', text, factIds: facts.map((_, index) => `f${index + 1}`) }], questions: [] }, ctx(facts))
const reasons = (result: GroundingResult): string[] => result.dropped.map((entry) => entry.reason)

describe('a number plainly not a year leaves the date without a year', () => {
  const KEEPS: readonly string[] = [
    'On 12 March, 25000 was paid to the clerk.',
    'The order was passed on 12 March 110001.',
    'The office paid 12 March 50000 rupees.',
    'The order was passed on 12 March 302/2019.',
  ]
  for (const text of KEEPS) {
    it(`keeps "${text}"`, () => {
      const result = run(text, [text])
      expect(result.dropped, text).toEqual([])
    })
  }
})

describe('a year cut short after a date is refused', () => {
  const CASES: readonly (readonly [string, string])[] = [
    ['The order was passed on 12 March 202 by the officer.', 'The order was passed on 12 March 2021.'],
    ['दिनांक १२ मार्च २०२ को आदेश पारित हुआ।', 'The order was passed on 12 March 2021.'],
    ['The order was passed on March 12, 202.', 'The order was passed on 12 March 2020.'],
    ['The order was passed on 12.03.202.', 'The order was passed on 12 March 2021.'],
    ['The order was passed in March 202.', 'The order was passed on 12 March 2021.'],
    ['The order dated 12 March 202 dismissed the petition.', 'The order dated 12 March 2021 dismissed the petition.'],
    ['The order was passed in March 202 dismissed the petition.', 'The order was passed in March 2021 dismissed the petition.'],
  ]
  for (const [text, fact] of CASES) {
    it(`drops "${text}"`, () => {
      expect(reasons(run(text, [fact])), text).toEqual(['unsupported_date'])
    })
  }
})

describe('Latin arab and kharab are a scale only of money', () => {
  it('keeps "Two Arab traders came." without asking about a figure', () => {
    const result = run('Two Arab traders came.', ['Two traders came.'])
    expect(result.dropped).toEqual([])
    expect(result.questions).toEqual([])
  })

  it('keeps "Two Kharab traders came." without asking about a figure', () => {
    const result = run('Two Kharab traders came.', ['Two traders came.'])
    expect(result.dropped).toEqual([])
    expect(result.questions).toEqual([])
  })

  it('still reads Rs 2 arab and rupees 2 kharab as money', () => {
    expect(run('The fee was Rs 2 arab.', ['The fee was Rs 2,00,00,00,000.']).dropped).toEqual([])
    expect(run('The fee was 2 kharab rupees.', ['The fee was Rs 2,00,00,00,00,000.']).dropped).toEqual([])
  })
})

describe('three digits after a date are a year only when they read as one', () => {
  const KEEPS: readonly string[] = [
    'The order dated 12 March 150 persons were heard.',
    'The order dated 12 March 302 IPC was passed.',
    'The order dated 12 March 200 of the CrPC was passed.',
    'दिनांक १२ मार्च १५० व्यक्ति उपस्थित थे।',
    'दिनांक १२ मार्च ३०२ भारतीय दंड संहिता के अधीन पारित हुआ।',
  ]
  for (const text of KEEPS) {
    it(`keeps "${text}"`, () => {
      const result = run(text, [text])
      expect(result.dropped, text).toEqual([])
    })
  }
})
