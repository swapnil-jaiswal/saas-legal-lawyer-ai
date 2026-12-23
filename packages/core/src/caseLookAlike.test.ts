// C3a-2: items that look the same.
import { describe, expect, it } from 'vitest'
import { caseRecordOf, dateOf, entryOf, factOf, versionOf } from './caseFixtures'
import { lookAlikePairs, lookAlikesOf } from './caseLookAlike'
import { mergeCaseRecords } from './caseMerge'

const holds = (id: string, content: Parameters<typeof lookAlikesOf>[0], over = {}) => entryOf(id, versionOf(`${id}-v`, { content, ...over }))

describe('look-alikes', () => {
  const record = caseRecordOf({ entries: [holds('e1', factOf('The shop was sealed.')), holds('e2', dateOf('Shop sealed')), holds('e3', factOf('Something else.')),
    entryOf('e4', { odd: true })] })
  it('finds the same words whatever the case and spacing', () => {
    expect(lookAlikesOf(factOf('the  SHOP was sealed.'), record)).toEqual(['e1'])
    expect(lookAlikesOf(factOf('The shop was opened.'), record)).toEqual([])
  })
  it('finds the same date and event, and never across kinds', () => {
    expect(lookAlikesOf(dateOf('shop sealed'), record)).toEqual(['e2'])
    expect(lookAlikesOf(dateOf('Shop sealed', '2031-02-09'), record)).toEqual([])
    expect(lookAlikesOf(factOf('Shop sealed'), record)).toEqual([])
  })
  it('finds a pair two devices made, and leaves a withdrawn entry out', () => {
    const other = caseRecordOf({ entries: [holds('e0', factOf('The shop was sealed.'))] })
    expect(lookAlikePairs(mergeCaseRecords(record, other))).toEqual([['e0', 'e1']])
    const gone = entryOf('e0', versionOf('a', { content: factOf('The shop was sealed.') }), versionOf('b', { content: factOf('The shop was sealed.'), reason: 'withdrawn', after: ['a'] }))
    expect(lookAlikePairs(mergeCaseRecords(record, caseRecordOf({ entries: [gone] })))).toEqual([])
  })
})
