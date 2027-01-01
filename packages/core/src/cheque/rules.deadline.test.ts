// The earlier day stays the last day to rely on; the later calendar-month day is shown and nothing is closed before it.
import { describe, expect, it } from 'vitest'
import { chequeDates } from './rules'
import { addDays } from './rules'

const step = (values: Record<string, string>, id: string, today: string) =>
  chequeDates(values, today).steps.find((row) => row.id === id)

describe('the complaint last day and the later calendar-month day', () => {
  it('rely on 16 February, open on the 17th, closed on the 18th for a receipt on 1 January 2026', () => {
    const values = { notice_received_date: '2026-01-01' }
    expect(step(values, 'complaint_by', '2026-02-16')).toMatchObject({ day: '2026-02-16', disputedUntil: '2026-02-17', status: 'near' })
    expect(step(values, 'complaint_by', '2026-02-17')?.status).toBe('disputed')
    expect(step(values, 'complaint_by', '2026-02-18')?.status).toBe('passed')
    expect(step(values, 'complaint_from', '2026-02-17')?.status).toBe('ahead')
    expect(step(values, 'complaint_from', '2026-02-18')?.status).toBe('closed')
  })
  it('gives the same month day for a receipt on 29 September 1995: rely on 14 November, open on the 15th, closed on the 16th', () => {
    // Saketh India v. India Securities (1999): cause of action 15 October 1995, that day left out, a complaint of 15 November 1995 is in time.
    const values = { notice_received_date: '1995-09-29' }
    expect(step(values, 'complaint_by', '1995-11-14')).toMatchObject({ day: '1995-11-14', disputedUntil: '1995-11-15', status: 'near' })
    expect(step(values, 'complaint_by', '1995-11-15')?.status).toBe('disputed')
    expect(step(values, 'complaint_by', '1995-11-16')?.status).toBe('passed')
    expect(step(values, 'complaint_from', '1995-11-15')?.status).toBe('ahead')
    expect(step(values, 'complaint_from', '1995-11-16')?.status).toBe('closed')
  })
  it('shows the later calendar-month reading even where the thirty-day limit is the earlier day', () => {
    const values = { notice_received_date: '2026-02-12' }
    expect(step(values, 'complaint_by', '2026-03-28')).toMatchObject({ day: '2026-03-28', disputedUntil: '2026-03-31', status: 'near' })
    expect(step(values, 'complaint_by', '2026-03-31')?.status).toBe('disputed')
    expect(step(values, 'complaint_by', '2026-04-01')?.status).toBe('passed')
    expect(step(values, 'complaint_from', '2026-04-01')?.status).toBe('closed')
    const april = { notice_received_date: '2026-04-14' }
    expect(step(april, 'complaint_by', '2026-05-30')).toMatchObject({ day: '2026-05-30', disputedUntil: '2026-05-31' })
    expect(step(april, 'complaint_by', '2026-05-31')?.status).toBe('disputed')
    expect(step(april, 'complaint_by', '2026-06-01')?.status).toBe('passed')
  })
  it('keeps the safe day three days before the earlier day for 1500 start dates', () => {
    for (let i = 0; i < 1500; i += 1) {
      const date = addDays('2024-01-01', i)
      const by = step({ notice_received_date: date }, 'complaint_by', date)
      expect(by?.day, date).not.toBeNull()
      expect(by?.safeDay, date).toBe(addDays(by?.day ?? date, -3))
      expect(by?.disputedUntil === null || by?.disputedUntil === undefined ? null : by.disputedUntil > (by.day ?? ''), date).not.toBe(false)
    }
  })
})
