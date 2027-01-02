// An answer that already ends a sentence (full stop, question mark, exclamation mark or danda) gets no second stop.
import { describe, expect, it } from 'vitest'
import { withDateFacts } from './dateFacts'
import { definitionFor } from './buildDocument'
import { emptyMatter } from './matterOps'
import type { MatterBodyV1 } from './matter'

const bail = (answer: string, language: 'en' | 'hi'): string => {
  const m = { ...emptyMatter(), paperLayout: 2, draftLanguage: language, docTypeId: 'criminal_application',
    docAnswers: { custody_period: answer } } as unknown as MatterBodyV1
  const fact = withDateFacts(m, definitionFor('criminal_application')).facts.find((f) => f.id === 'answer:custody_period')
  return fact?.text ?? ''
}

describe('answer facts: one sentence stop', () => {
  const english: [string, string][] = [
    ['Not known?', ': Not known?'], ['Fourteen months!', ': Fourteen months!'],
    ['Fourteen months.', ': Fourteen months.'], ['Fourteen months', ': Fourteen months.'],
  ]
  for (const [answer, ending] of english) {
    it(`English "${answer}" ends "${ending}"`, () => {
      expect(bail(answer, 'en').endsWith(ending)).toBe(true)
    })
  }
  for (const answer of ['पता नहीं?', 'चौदह महीने!', 'चौदह महीने।', 'चौदह महीने.', 'चौदह महीने']) {
    it(`Hindi "${answer}" ends with one stop`, () => {
      const text = bail(answer, 'hi')
      expect(text.includes(answer)).toBe(true)
      expect(/[.?!।][.।]$/.test(text)).toBe(false)
      expect(/[.?!।]$/.test(text)).toBe(true)
    })
  }
})
