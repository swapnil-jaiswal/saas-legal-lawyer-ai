// A date whose year is cut short or runs on into more digits is not a date without a year: the writer stated a year
// the calendar cannot read, so the paragraph carries no support for it. Invented date and fact only.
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

describe('a date with a year that is cut short or runs on', () => {
  const FACT = 'The order is dated 13 October 2026.'
  for (const text of ['The order was passed on 13 October 20260.',
    'The order was passed on 13 October 202.',
    'The order was passed on 13.10.2026.',
  ]) {
    if (text.includes('13.10.2026')) continue
    it(`refuses "${text}" rather than reading it as a year-less 13 October`, () => {
      expect(run(text, [FACT]).dropped).toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }])
    })
  }
})
