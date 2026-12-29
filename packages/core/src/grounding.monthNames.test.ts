// The month spellings of one shared list are read by grounding too. Invented data only.
import { describe, expect, it } from 'vitest'
import { enforceGrounding, statedDates } from './grounding'
import type { SectionOutput } from './matter'

const NOW = '2030-02-01T10:00:00Z'
const ctx = () => ({
  sectionId: 'facts' as const, requiresFacts: true,
  facts: new Map([['f1', 'The shop was sealed.']]),
  knownTokens: new Set<string>(), existingIds: new Set<string>(),
  now: NOW, newId: (() => { let n = 0; return () => `id-${++n}`; })(),
})
const out = (text: string): SectionOutput => ({ paragraphs: [{ id: 'p1', text, factIds: ['f1'] }], questions: [] })

describe('grounding reads the Hindi month spellings of monthNames.ts', () => {
  it('reads अप्रेल and अक्टोबर in statedDates', () => {
    expect(statedDates('15 अप्रेल 2021').map((d) => d.date)).toEqual([{ day: 15, month: 4, year: 2021 }])
    expect(statedDates('15 अक्टोबर 2021').map((d) => d.date)).toEqual([{ day: 15, month: 10, year: 2021 }])
  })

  it('drops a paragraph with such a date that no fact holds as unsupported_date', () => {
    expect(enforceGrounding(out('आदेश १५ अप्रेल २०२१ को पारित हुआ।'), ctx()).dropped)
      .toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }])
    expect(enforceGrounding(out('आदेश १५ अक्टोबर २०२१ को पारित हुआ।'), ctx()).dropped)
      .toEqual([{ paragraphId: 'p1', reason: 'unsupported_date' }])
  })
})
