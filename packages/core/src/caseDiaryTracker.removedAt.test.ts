import { describe, expect, it } from 'vitest'
import { diaryNextDate } from './caseDiaryTracker'

const NOW = '2026-12-23T10:00:00.000Z'

describe('a diary entry with a damaged removal stamp', () => {
  it('is not read as a live hearing for the next date', () => {
    const entry = {
      id: 'e1', hearingDate: '2026-12-01', orderNote: '', nextDate: '2027-01-05',
      courtOrJudge: '', toDo: '', createdAt: NOW, updatedAt: NOW, removedAt: 0,
    }
    expect(diaryNextDate([entry] as never)).toBeNull()
  })
})
