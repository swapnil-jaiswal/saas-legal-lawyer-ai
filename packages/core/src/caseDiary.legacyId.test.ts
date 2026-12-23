import { describe, expect, it } from 'vitest'
import { LEGACY_ROW_ID, diaryRows, readDiary } from './caseDiary'
import { mergeDiary } from './caseDiaryMerge'

const NOW = '2026-12-23T10:00:00.000Z'

describe('a stored entry carrying the legacy row id', () => {
  it('keeps both the legacy row and the stored entry readable under distinct ids', () => {
    const entries = readDiary([{
      id: 'legacy', hearingDate: '2026-12-01', orderNote: 'Order', nextDate: '2027-01-05',
      courtOrJudge: '', toDo: '', createdAt: NOW, updatedAt: NOW, removedAt: null,
    }])
    expect(entries).toHaveLength(1)
    expect(entries[0]!.orderNote).toBe('Order')
    const rows = diaryRows(entries, { nextDate: '2026-12-24', orderNote: 'Note' })
    const ids = rows.map((row) => row.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toContain(LEGACY_ROW_ID)
    expect(rows.map((row) => row.orderNote).sort()).toEqual(['Note', 'Order'])
    expect(rows.filter((row) => row.legacy)).toHaveLength(1)
    expect(rows.find((row) => !row.legacy)?.id).toBe('legacy')
    expect(rows.find((row) => row.legacy)?.id).not.toBe('legacy')
  })

  it('keeps the stored id when no legacy row is shown, so a merge does not duplicate it', () => {
    const stored = {
      id: 'legacy', hearingDate: '2026-12-01', orderNote: 'Order', nextDate: '2027-01-05',
      courtOrJudge: '', toDo: '', createdAt: NOW, updatedAt: NOW, removedAt: null,
    }
    const entries = readDiary([stored])
    expect(entries.map((entry) => entry.id)).toEqual(['legacy'])
    const rows = diaryRows(entries, { orderNote: '', nextDate: null })
    expect(rows.map((row) => [row.id, row.orderNote])).toEqual([['legacy', 'Order']])
    const merged = mergeDiary([{ ...stored }], entries)
    expect(merged.map((entry) => entry.id)).toEqual(['legacy'])
  })
})
