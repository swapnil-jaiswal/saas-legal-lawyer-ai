// C7: the paper list of a case, the stamps of its writes and a merge of the result.
import { describe, expect, it } from 'vitest'
import { AT, LATER, caseRecordOf, paperOf, stampOf } from './caseFixtures'
import { mergeCaseRecords } from './caseMerge'
import { filedMarkOf, paperRows, setFiledMark, setPurpose } from './casePapers'

describe('the stamps of the paper list', () => {
  it('steps a new purpose stamp past a fast device clock, and either merge order keeps the new line', () => {
    const fast = setPurpose(caseRecordOf(), 'd1', 'Invented paper d1', 'Old line', stampOf('x', LATER, 'dev-fast'))
    const next = setPurpose(fast, 'd1', 'Invented paper d1', 'New line', stampOf('y', AT, 'dev-a'))
    expect(next.papers[0]?.purpose).toStrictEqual({ value: 'New line', at: '2031-04-01T10:00:00.001Z', device: 'dev-a' })
    expect(mergeCaseRecords(fast, next).papers[0]?.purpose?.value).toBe('New line')
    expect(mergeCaseRecords(next, fast).papers[0]?.purpose?.value).toBe('New line')
  })
  it('steps a purpose stamp that ties in time with the one it replaces', () => {
    const first = setPurpose(caseRecordOf(), 'd1', 'Invented paper d1', 'First', stampOf('x', AT, 'dev-z'))
    const second = setPurpose(first, 'd1', 'Invented paper d1', 'Second', stampOf('y', AT, 'dev-a'))
    expect(second.papers[0]?.purpose?.at).toBe('2031-03-01T10:00:00.001Z')
    expect(mergeCaseRecords(first, second).papers[0]?.purpose?.value).toBe('Second')
  })
  it('keeps the given time of a purpose when it is already later', () => {
    const first = setPurpose(caseRecordOf(), 'd1', 'Invented paper d1', 'First', stampOf('x', AT, 'dev-a'))
    const second = setPurpose(first, 'd1', 'Invented paper d1', 'Second', stampOf('y', LATER, 'dev-a'))
    expect(second.papers[0]?.purpose?.at).toBe(LATER)
  })
  it('steps a new filed mark past a fast device clock, and either merge order keeps the new mark', () => {
    const fast = setFiledMark(caseRecordOf(), 'd1', 'Invented paper d1', 'as_it_stands', stampOf('x', LATER, 'dev-fast'))
    const next = setFiledMark(fast, 'd1', 'Invented paper d1', 'changed_after_download', stampOf('y', AT, 'dev-a'))
    expect(next.papers[0]?.filed).toStrictEqual([
      { id: 'x-1', value: 'as_it_stands', after: [], at: LATER, device: 'dev-fast' },
      { id: 'y-1', value: 'changed_after_download', after: ['x-1'], at: '2031-04-01T10:00:00.001Z', device: 'dev-a' },
    ])
    expect(filedMarkOf(mergeCaseRecords(fast, next), 'd1')).toBe('changed_after_download')
    expect(filedMarkOf(mergeCaseRecords(next, fast), 'd1')).toBe('changed_after_download')
  })
})

describe('the fields the paper list writes', () => {
  it('never stores a field as undefined, and a merge of the result holds the purpose and the mark', () => {
    const purpose = setPurpose(caseRecordOf(), 'd1', 'Invented paper d1', 'Line', stampOf())
    const mark = setFiledMark(caseRecordOf(), 'd1', 'Invented paper d1', 'as_it_stands', stampOf('m'))
    expect(purpose.papers[0]?.filed).toStrictEqual([])
    expect(mark.papers[0]?.purpose).toBeNull()
    const merged = mergeCaseRecords(purpose, mark)
    for (const record of [purpose, mark, merged]) expect(JSON.parse(JSON.stringify(record))).toStrictEqual(record)
    expect(mergeCaseRecords(merged, merged)).toStrictEqual(merged)
    expect(paperRows(merged, [paperOf('d1')])).toMatchObject([{ draftId: 'd1', purpose: 'Line', filed: 'as_it_stands', copies: [] }])
  })
})
