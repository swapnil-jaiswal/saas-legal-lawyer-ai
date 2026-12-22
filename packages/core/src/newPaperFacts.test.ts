// F1: the confirmed facts and rows of dates. Invented data only.
import { describe, expect, it } from 'vitest'
import type { ChronologyEntry, Fact, MatterBodyV1 } from './matter'
import { emptyMatter } from './matterOps'
import { carryFacts } from './newPaperFacts'

const fact = (id: string, status: Fact['status']): Fact =>
  ({ id, text: `Fact ${id}.`, source: 'bare_facts', status, quote: 'the shop', createdAt: '2031-03-01T10:00:00.000Z' })
const row = (id: string, over: Partial<ChronologyEntry> = {}): ChronologyEntry => ({ id, date: '2031-01-09',
  dateText: '9 January 2031', event: 'The shop was sealed.', factIds: ['f1', 'f2', 'gone'], annexureId: 'x1', quote: 'sealed',
  status: 'confirmed', ...over })
const SOURCE: MatterBodyV1 = { ...emptyMatter(), facts: [fact('f1', 'confirmed'), fact('f2', 'proposed'), fact('f3', 'confirmed')],
  chronology: [row('c1'), row('c2', { status: 'proposed' }), row('c3', { date: null, quote: null, proposedBy: 'model', factIds: [] })] }
const run = (facts: boolean, chronology: boolean) => carryFacts({ source: SOURCE, picks: { facts, chronology } })

describe('carryFacts', () => {
  it('brings confirmed facts only, whole', () => {
    expect(run(true, false)).toEqual({ facts: [SOURCE.facts[0], SOURCE.facts[2]], chronology: [] })
  })

  it('clears the annexure of every row, and the fact links when the facts stay behind', () => {
    const { facts, chronology } = run(false, true)
    expect(facts).toEqual([])
    expect(chronology).toEqual([row('c1', { annexureId: null, factIds: [] }),
      row('c3', { annexureId: null, date: null, quote: null, proposedBy: 'model', factIds: [] })])
    expect(chronology[0]).not.toHaveProperty('proposedBy')
  })

  it('keeps a link only to a fact that comes along', () => {
    expect(run(true, true).chronology.map((one) => one.factIds)).toEqual([['f1'], []])
  })

  it('brings nothing when nothing is ticked', () => {
    expect(run(false, false)).toEqual({ facts: [], chronology: [] })
  })
})
