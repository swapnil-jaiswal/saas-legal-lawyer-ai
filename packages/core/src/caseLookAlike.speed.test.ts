// C3a-2: extra tests for items that look the same.
import { describe, expect, it } from 'vitest'
import { caseRecordOf, entryOf, factOf, versionOf } from './caseFixtures'
import { lookAlikePairs, lookAlikesOf } from './caseLookAlike'

const holds = (id: string, content: Parameters<typeof lookAlikesOf>[0]) =>
  entryOf(id, versionOf(`${id}-v`, { content }))

describe('look-alikes, more', () => {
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
