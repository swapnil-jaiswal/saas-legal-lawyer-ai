import { describe, expect, it } from 'vitest'
import { buildCalendar, calendarUid } from './calendarFile'

const stamp = '2026-12-23T10:00:00Z'

describe('calendar events', () => {
  it('keeps a distinct UID for each draft whose id differs only by a dropped character', () => {
    const cases = [
      { id: 'a b', reference: 'First', court: null, parties: [] },
      { id: 'ab', reference: 'Second', court: null, parties: [] },
    ]
    const items = [
      { caseId: 'a b', date: '2026-12-24', kind: 'hearing' as const },
      { caseId: 'ab', date: '2026-12-24', kind: 'hearing' as const },
    ]
    const ics = buildCalendar(cases, items, 'case_reference', stamp)
    const uids = ics.split('\r\n').filter((line) => line.startsWith('UID:'))
    expect(uids).toHaveLength(2)
    expect(new Set(uids).size).toBe(2)
    expect(calendarUid('a b', '2026-12-24')).not.toBe(calendarUid('ab', '2026-12-24'))
  })

  it('refuses a stamp whose calendar date does not exist', () => {
    const cases = [{ id: 'd1', reference: 'X', court: null, parties: [] }]
    const items = [{ caseId: 'd1', date: '2026-12-24', kind: 'hearing' as const }]
    expect(() => buildCalendar(cases, items, 'case_reference', '2026-02-30T10:00:00Z')).toThrow(RangeError)
  })
})
