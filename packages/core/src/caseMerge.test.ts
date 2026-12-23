// C2a-2: two devices, one case.
import { describe, expect, it } from 'vitest'
import { AT, LATER, caseRecordOf, entryOf, factOf, personOf, versionOf } from './caseFixtures'
import { caseOverLimit, mergeCaseRecords as merge, sameCaseRecord } from './caseMerge'
import { entryState } from './caseState'

const v1 = versionOf('v1')
const edit = (id: string, text: string) => versionOf(id, { content: factOf(text), reason: 'corrected', after: ['v1'] })
const a = caseRecordOf({ entries: [entryOf('e1', v1, edit('v2', 'One.'))], people: [personOf('p1', 'Orsolin Vantrepp', ['Orso'])] })
const b = caseRecordOf({ entries: [entryOf('e2', versionOf('w1')), entryOf('e1', v1, edit('v3', 'Two.'))], people: [personOf('p2', 'Mirel Tandakar'), personOf('p1', 'Orsolin Vantrepp', ['Vantrepp ji'])],
  name: { value: 'Renamed case', at: LATER, device: 'dev-b' } })
const c = caseRecordOf({ entries: [entryOf('e1', v1, { odd: true })] })

describe('mergeCaseRecords', () => {
  it('gives one result in any order and changes nothing when repeated', () => {
    expect(merge(a, b)).toEqual(merge(b, a))
    expect(merge(merge(a, b), c)).toEqual(merge(a, merge(c, b)))
    expect(merge(a, a)).toEqual(a)
    expect(merge(merge(a, b), b)).toEqual(merge(a, b))
  })
  it('loses nothing either side holds and reports the conflict', () => {
    const both = merge(a, b)
    expect(both.entries.map((one) => one.id)).toEqual(['e1', 'e2'])
    expect(both.entries[0]?.versions).toHaveLength(3)
    expect(entryState(both.entries[0]!).kind).toBe('conflict')
    expect(both.people.map((one) => one.id)).toEqual(['p1', 'p2'])
    expect(both.people[0]?.aliases).toEqual(['Orso', 'Vantrepp ji'])
    expect(both.name.value).toBe('Renamed case')
  })
  it('keeps both contents of one version id and a damaged version as received', () => {
    const other = caseRecordOf({ entries: [entryOf('e1', { ...v1, content: factOf('Not the same.') })] })
    const both = merge(caseRecordOf({ entries: [entryOf('e1', v1)] }), other)
    expect(both.entries[0]?.versions).toHaveLength(2)
    expect(entryState(both.entries[0]!).kind).toBe('unreadable')
    expect(merge(a, c).entries[0]?.versions).toContainEqual({ odd: true })
  })
  it('knows no limit', () => {
    const many = (prefix: string) => caseRecordOf({ entries: [entryOf('e1', v1, ...Array.from({ length: 49 }, (_, i) => edit(`${prefix}${i}`, `${prefix}${i}`)))] })
    const both = merge(many('x'), many('y'))
    expect(both.entries[0]?.versions).toHaveLength(99)
    expect(caseOverLimit(both)).toEqual({ entries: 1, longest: 99 })
    expect(caseOverLimit(a)).toBeNull()
  })
  it('lets a deleted case win and hold no client words', () => {
    const gone = caseRecordOf({ deleted: true, name: { value: '', at: AT, device: 'dev-a' } })
    for (const both of [merge(gone, b), merge(b, gone)]) {
      expect(both).toMatchObject({ deleted: true, entries: [], people: [], papers: [], name: { value: '' } })
    }
  })
  it('refuses two different cases and compares without regard to order', () => {
    expect(() => merge(a, caseRecordOf({ id: 'other' }))).toThrow(TypeError)
    expect(sameCaseRecord(merge(a, b), { ...merge(a, b), entries: [...merge(a, b).entries].reverse() })).toBe(true)
    expect(sameCaseRecord(a, b)).toBe(false)
  })
})
