import { describe, expect, it } from 'vitest'
import { LEGACY_ROW_ID, diaryRows, readDiary } from './caseDiary'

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
  })
})
