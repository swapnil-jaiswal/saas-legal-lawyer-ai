// Piece S4A-2: one diary stored on two devices. Both directions, the same entry changed twice, removed against
// changed, and the older app version that must not drop the list.
import { describe, expect, it } from 'vitest'
import { MAX_DIARY_ENTRIES } from './caseDiary'
import type { DiaryEntry } from './caseDiary'
import { mergeDiary } from './caseDiaryMerge'
import { emptyMatter, parseMatterBody } from './matterOps'

const T1 = '2030-01-10T10:00:00.000Z'
const T2 = '2030-01-10T10:00:01.000Z'
const T3 = '2030-01-10T10:00:02.000Z'

const entry = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'e1', hearingDate: '2026-04-02', orderNote: 'Adjourned.', nextDate: '2026-05-20', courtOrJudge: '', toDo: '',
  createdAt: T1, updatedAt: T1, removedAt: null, ...over,
})

const ids = (list: readonly DiaryEntry[]): string[] => list.map((row) => row.id)

describe('mergeDiary', () => {
  it('keeps every entry either device added, sorted by id', () => {
    const local = [entry({ id: 'a1' }), entry({ id: 'a3' })]
    const remote = [entry({ id: 'a2' }), entry({ id: 'a3' })]
    expect(ids(mergeDiary(local, remote))).toEqual(['a1', 'a2', 'a3'])
    expect(ids(mergeDiary(remote, local))).toEqual(['a1', 'a2', 'a3'])
  })

  it('gives the same answer whichever side is named first', () => {
    const local = [entry({ id: 'b1', updatedAt: T2, orderNote: 'local' }), entry({ id: 'b2' })]
    const remote = [entry({ id: 'b1', updatedAt: T1, orderNote: 'remote' }), entry({ id: 'b3' })]
    expect(mergeDiary(local, remote)).toEqual(mergeDiary(remote, local))
    expect(mergeDiary(local, remote).find((row) => row.id === 'b1')?.orderNote).toBe('local')
    expect(mergeDiary(remote, local).find((row) => row.id === 'b1')?.orderNote).toBe('local')
  })

  it('keeps the later change when one entry is changed twice', () => {
    const early = entry({ id: 'c1', orderNote: 'first words', updatedAt: T1 })
    const late = entry({ id: 'c1', orderNote: 'second words', updatedAt: T3 })
    expect(mergeDiary([early], [late])).toEqual([late])
    expect(mergeDiary([late], [early])).toEqual([late])
  })

  it('lets a change stamped after a removal bring the entry back', () => {
    const removed = entry({ id: 'd1', removedAt: T2, updatedAt: T2 })
    const changedLater = entry({ id: 'd1', orderNote: 'corrected after the delete', updatedAt: T3 })
    expect(mergeDiary([removed], [changedLater])).toEqual([changedLater])
    expect(mergeDiary([changedLater], [removed])).toEqual([changedLater])
  })

  it('lets a removal stamped after a change remove it, and never brings it back as a live row', () => {
    const changed = entry({ id: 'd2', orderNote: 'changed', updatedAt: T1 })
    const removedLater = entry({ id: 'd2', removedAt: T3, updatedAt: T3 })
    const merged = mergeDiary([changed], [removedLater])
    expect(merged).toEqual([removedLater])
    expect(merged[0]?.removedAt).toBe(T3)
  })

  it('keeps a removal when the two stamps are equal and the sides disagree', () => {
    const live = entry({ id: 'd3', orderNote: 'live', updatedAt: T2 })
    const gone = entry({ id: 'd3', removedAt: T2, updatedAt: T2 })
    expect(mergeDiary([live], [gone])).toEqual([gone])
    expect(mergeDiary([gone], [live])).toEqual([gone])
  })

  it('settles two live copies of one stamp on the same side both times', () => {
    const left = entry({ id: 'e9', orderNote: 'left words', updatedAt: T2 })
    const right = entry({ id: 'e9', orderNote: 'right words', updatedAt: T2 })
    const forward = mergeDiary([left], [right])
    const backward = mergeDiary([right], [left])
    expect(forward).toEqual(backward)
    expect(forward).toHaveLength(1)
  })

  it('keeps a tombstone a device added while the other was away', () => {
    const local = [entry({ id: 'f1' }), entry({ id: 'f2', removedAt: T2, updatedAt: T2 })]
    expect(mergeDiary(local, []).map((row) => [row.id, row.removedAt])).toEqual([['f1', null], ['f2', T2]])
    expect(mergeDiary([], local)).toEqual(local)
  })

  it('never throws on a damaged list, and never invents an entry', () => {
    expect(mergeDiary([], [])).toEqual([])
    expect(mergeDiary([entry()], [entry()])).toEqual([entry()])
  })

  it('drops the oldest stamps only when the merged list is longer than the cap', () => {
    const many = Array.from({ length: MAX_DIARY_ENTRIES + 3 }, (_, index) => entry({ id: `g${index}`,
      updatedAt: index < 3 ? T1 : T2 }))
    const merged = mergeDiary(many, [])
    expect(merged).toHaveLength(MAX_DIARY_ENTRIES)
    expect(ids(merged)).not.toContain('g0')
    expect(ids(merged)).toContain('g3')
  })
})

describe('an older app version', () => {
  it('keeps the diary of a body it does not know as an extension field, word for word', () => {
    const body = { ...emptyMatter(), diary: [entry(), entry({ id: 'e2', removedAt: T2, updatedAt: T2 })] }
    const read = parseMatterBody(JSON.parse(JSON.stringify(body)))
    expect(read.ok).toBe(true)
    if (!read.ok) return
    const kept = (read.matter as unknown as Record<string, unknown>).diary
    expect(kept).toEqual(body.diary)
  })
})
