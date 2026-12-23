// C3a-2: extra tests for items that look the same.
import { describe, expect, it } from 'vitest'
import { caseRecordOf, dateOf, entryOf, factOf, orderOf, versionOf } from './caseFixtures'
import { lookAlikePairs, lookAlikesOf } from './caseLookAlike'

const holds = (id: string, content: Parameters<typeof lookAlikesOf>[0]) =>
  entryOf(id, versionOf(`${id}-v`, { content }))

describe('look-alikes, more', () => {
  it('matches orders by their words and never across kinds', () => {
    const record = caseRecordOf({ entries: [holds('o1', orderOf('The stay is continued.')), holds('f1', factOf('The stay is continued.'))] })
    expect(lookAlikesOf(orderOf('the  STAY is continued.'), record)).toEqual(['o1'])
  })
  it('treats two dates with no date as the same event only when the event is the same', () => {
    const record = caseRecordOf({ entries: [holds('d1', dateOf('Shop sealed', null as unknown as string))] })
    expect(lookAlikesOf(dateOf('shop sealed', null as unknown as string), record)).toEqual(['d1'])
    expect(lookAlikesOf(dateOf('Shop opened', null as unknown as string), record)).toEqual([])
  })
  it('leaves unreadable entries out of matches and pairs', () => {
    const record = caseRecordOf({ entries: [holds('e1', factOf('The shop was sealed.')), entryOf('bad', { odd: true }),
      holds('e2', factOf('The shop was sealed.'))] })
    expect(lookAlikesOf(factOf('The shop was sealed.'), record)).toEqual(['e1', 'e2'])
    expect(lookAlikePairs(record)).toEqual([['e1', 'e2']])
  })
  it('gives each pair once with the smaller id first', () => {
    const record = caseRecordOf({ entries: [holds('c', factOf('Same words.')), holds('a', factOf('Same words.')),
      holds('b', factOf('same  words.'))] })
    expect(lookAlikePairs(record)).toEqual([['a', 'b'], ['a', 'c'], ['b', 'c']])
  })
  it('finishes a record of 5,000 entries under 500 ms', () => {
    const entries = Array.from({ length: 5000 }, (_, i) => holds(`e${i}`, factOf(`Invented fact number ${i}.`)))
    entries.push(holds('z1', factOf('Invented fact number 7.')), holds('z2', factOf('invented  fact number 7.')))
    const record = caseRecordOf({ entries })
    const start = performance.now()
    const pairs = lookAlikePairs(record)
    const elapsed = performance.now() - start
    expect(pairs).toEqual([['e7', 'z1'], ['e7', 'z2'], ['z1', 'z2']])
    expect(elapsed).toBeLessThan(500)
  })
})
