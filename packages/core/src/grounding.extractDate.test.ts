// An extracted date row whose quote is in the pasted text must not state a date its quote does not hold. Invented data.
import { describe, expect, it } from 'vitest'
import { groundExtraction } from './grounding'

const NOW = '2030-02-01T10:00:00Z'
const ids = () => { let n = 0; return () => `id-${++n}` }

const run = (input: string, dateText: string, event: string, quote: string) =>
  groundExtraction({ facts: [], questions: [], chronology: [{ dateText, event, quote }] }, input, NOW, ids())

describe('an extracted date row that states another date than its quote', () => {
  it('is asked about, not taken as it stands, and the date is never silently changed', () => {
    const r = run('The order passed on 12 March 2026.', '15 March', 'Order passed', 'passed on 12 March 2026')
    expect(r.chronology).toEqual([])
    expect(r.questions).toHaveLength(1)
    expect(r.questions[0]).toMatchObject({ origin: 'extraction', status: 'open' })
  })

  it('keeps a row whose date is held by its quote', () => {
    const r = run('The order passed on 12 March 2026.', '12 March 2026', 'Order passed', 'passed on 12 March 2026')
    expect(r.chronology).toHaveLength(1)
    expect(r.questions).toEqual([])
  })

  it('keeps a row whose quote states no date', () => {
    const r = run('The order was passed.', '15 March 2026', 'Order passed', 'The order was passed')
    expect(r.chronology).toHaveLength(1)
    expect(r.questions).toEqual([])
  })

  it('keeps a row whose quote states only a part of the date', () => {
    const r = run('The order passed in March 2026.', '15 March 2026', 'Order passed', 'passed in March 2026')
    expect(r.chronology).toHaveLength(1)
    expect(r.questions).toEqual([])
  })

  it('names the doubted date so two rows with the same event are asked apart', () => {
    const r = groundExtraction({ facts: [], questions: [], chronology: [
      { dateText: '15 March 2026', event: 'Order passed', quote: 'passed on 12 March 2026' },
      { dateText: '16 March 2026', event: 'Order passed', quote: 'passed on 12 March 2026' },
    ] }, 'The order passed on 12 March 2026.', NOW, ids())
    expect(r.questions).toHaveLength(2)
    expect(r.questions[0]?.text).toContain('15 March 2026')
    expect(r.questions[1]?.text).toContain('16 March 2026')
    expect(r.questions[0]?.text).not.toBe(r.questions[1]?.text)
  })

  it('keeps a hidden name as a stand-in in the question', () => {
    const quote = 'passed on 12 March 2026 in [[PARTY_2]]'
    const r = run(`The order ${quote}.`, '15 March 2026', 'Order passed in [[PARTY_2]]', quote)
    expect(r.questions).toHaveLength(1)
    expect(r.questions[0]?.text).toContain('[[PARTY_2]]')
    expect(r.questions[0]?.text).toContain('15 March 2026')
  })

  it('keeps a Hindi date row as before', () => {
    const r = run('आदेश दिनांक १२ मार्च २०२६ को पारित हुआ।', '१५ मार्च २०२६', 'आदेश', 'आदेश दिनांक १२ मार्च २०२६ को पारित हुआ')
    expect(r.chronology).toHaveLength(1)
    expect(r.questions).toEqual([])
  })
})
