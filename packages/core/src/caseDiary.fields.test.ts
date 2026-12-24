import { describe, expect, it } from 'vitest'
import { changeEntry, diaryRows } from './caseDiary'
import type { DiaryEntry } from './caseDiary'

const NOW = '2030-01-10T10:00:00.000Z'
const LATER = '2030-01-11T10:00:00.000Z'

const stored = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'e1', hearingDate: '2026-04-02', orderNote: 'Adjourned.', nextDate: '2026-05-20', courtOrJudge: '', toDo: '',
  createdAt: NOW, updatedAt: NOW, removedAt: null, ...over,
})

describe('a change to one line alone', () => {
  it('keeps a new judge line and stamps the entry', () => {
    const after = changeEntry([stored()], 'e1', { courtOrJudge: 'Judge Rao' }, LATER)[0]!
    expect(after.courtOrJudge).toBe('Judge Rao')
    expect(after.updatedAt).toBe(LATER)
    expect(after.orderNote).toBe('Adjourned.')
  })

  it('keeps a new next date alone and stamps the entry', () => {
    const after = changeEntry([stored()], 'e1', { nextDate: '2026-06-10' }, LATER)[0]!
    expect(after.nextDate).toBe('2026-06-10')
    expect(after.updatedAt).toBe(LATER)
  })
})

describe('two hearings of one day', () => {
  it('shows the one edited later first', () => {
    const rows = diaryRows([
      stored({ id: 'e1' }),
      stored({ id: 'e2', updatedAt: LATER }),
    ], { nextDate: null, orderNote: '' })
    expect(rows.map((row) => row.id)).toEqual(['e2', 'e1'])
  })
})
