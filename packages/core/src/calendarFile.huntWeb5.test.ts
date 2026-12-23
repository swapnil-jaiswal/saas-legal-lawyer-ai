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

  it('keeps the old UID spelling for a draft id of letters, digits, dot, underscore and hyphen', () => {
    const uid = (part: string): string => [part, 'arzi.invalid'].join('@')
    expect(calendarUid('draft-1', '2026-12-24')).toBe(uid('draft-1-20261224'))
    const cases = [{ id: 'draft-1', reference: 'First', court: null, parties: [] }]
    const items = [{ caseId: 'draft-1', date: '2026-12-24', kind: 'hearing' as const }]
    const ics = buildCalendar(cases, items, 'case_reference', stamp)
    expect(ics).toContain(`UID:${uid('draft-1-20261224')}`)
    expect(calendarUid('6f1c2b7a-0000-4000-8000-000000000001', '2026-12-24'))
      .toBe(uid('6f1c2b7a-0000-4000-8000-000000000001-20261224'))
    expect(calendarUid('draft.v_1-a', '2026-12-24')).toBe(uid('draft.v_1-a-20261224'))
  })

  it('keeps UIDs distinct from every old-safe spelling when other characters are escaped', () => {
    const ids = ['a b', 'ab', 'a_20_b', 'a~20~b', 'a~b', 'a%20b', 'a\u00e9']
    const uids = ids.map((id) => calendarUid(id, '2026-12-24'))
    expect(new Set(uids).size).toBe(ids.length)
  })

  it('refuses a stamp whose calendar date does not exist', () => {
    const cases = [{ id: 'd1', reference: 'X', court: null, parties: [] }]
    const items = [{ caseId: 'd1', date: '2026-12-24', kind: 'hearing' as const }]
    expect(() => buildCalendar(cases, items, 'case_reference', '2026-02-30T10:00:00Z')).toThrow(RangeError)
  })
})
