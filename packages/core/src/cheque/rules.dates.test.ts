// Invented dates for the cheque date rules: the complaint last day, unclaimed and refused notices, no vacation days.
import { describe, expect, it } from 'vitest'
import type { ChequeStepId } from './contract'
import { chequeDates } from './rules'

const TODAY = '2026-12-23'
const step = (values: Record<string, string>, id: ChequeStepId, today = TODAY) => {
  const found = chequeDates(values, today).steps.find((row) => row.id === id)
  if (found === undefined) throw new Error(`no step ${id}`)
  return found
}

describe('the complaint last day is the earlier of 30 days and one calendar month', () => {
  it('uses 30 days when that falls before the same day next month', () => {
    // Received 29 September 2026: the 15 days end 14 October, the cause of action is 15 October 2026.
    // 30 days later is 14 November 2026; one month later is 15 November 2026.
    expect(step({ notice_received_date: '2026-09-29' }, 'complaint_by').day).toBe('2026-11-14')
  })

  it('uses the month end when the month is shorter, over a leap February', () => {
    // Received 13 February 2028: the 15 days end 28 February, the cause of action is 29 February 2028.
    // 30 days later is 30 March 2028; one month later is 29 March 2028.
    expect(step({ notice_received_date: '2028-02-13' }, 'complaint_by', '2028-04-01').day).toBe('2028-03-29')
    // Received 15 January 2026: cause of action 31 January; 30 days is 2 March, one month is 28 February.
    expect(step({ notice_received_date: '2026-01-15' }, 'complaint_by').day).toBe('2026-02-28')
  })

  it('adds no day for a court vacation, even when the last day is a Sunday', () => {
    expect(step({ notice_received_date: '2026-09-29' }, 'complaint_by').day).toBe('2026-11-14')
    expect(step({ notice_received_date: '2026-09-30' }, 'complaint_by').day).toBe('2026-11-15')
    expect(step({ notice_received_date: '2026-09-30' }, 'complaint_by').sunday).toBe(true)
  })
})

describe('a notice that came back unclaimed', () => {
  it('starts the 15 days on the day it came back', () => {
    const values = { notice_return_date: '2026-11-01' }
    expect(step(values, 'pay')).toMatchObject({ day: '2026-11-16', needs: null })
    expect(step(values, 'pay').counted).toMatchObject({ fromKey: 'notice_return_date', from: '2026-11-01',
      leftOut: '2026-11-01', firstDay: '2026-11-02' })
    expect(step(values, 'complaint_from').day).toBe('2026-11-17')
    expect(step(values, 'complaint_by').day).toBe('2026-12-17')
  })

  it('counts from the day it came back when a receipt date is also typed', () => {
    const values = { notice_received_date: '2026-11-01', notice_return_date: '2026-11-20' }
    expect(step(values, 'pay')).toMatchObject({ day: '2026-12-05',
      counted: { fromKey: 'notice_return_date', from: '2026-11-20', leftOut: '2026-11-20', firstDay: '2026-11-21' } })
    expect(step(values, 'complaint_from').day).toBe('2026-12-06')
    expect(step(values, 'complaint_by').day).toBe('2027-01-05')
  })
})

describe('a refused notice', () => {
  it('waits out the 15 days from the day it came back and counts the complaint last day from the refusal', () => {
    const values = { notice_return_date: '2026-11-01', notice_refusal_date: '2026-11-01' }
    expect(step(values, 'pay').day).toBe('2026-11-16')
    expect(step(values, 'complaint_from').day).toBe('2026-11-17')
    expect(step(values, 'complaint_by')).toMatchObject({ day: '2026-12-01', counted: { fromKey: 'notice_refusal_date',
      leftOut: '2026-11-01', firstDay: '2026-11-02' } })
    expect(chequeDates(values, TODAY).warnings).toEqual([])
  })

  it('says plainly when the refusal leaves no day to complain', () => {
    // Refused 1 November, came back 20 November: the 15 days end 5 December, cause 6 December, but the complaint
    // from the refusal ends 1 December.
    const view = chequeDates({ notice_return_date: '2026-11-20', notice_refusal_date: '2026-11-01' }, TODAY)
    expect(view.warnings).toContain('notice_refusal_no_day')
    expect(view.steps.find((row) => row.id === 'complaint_by')?.day).toBe('2026-12-01')
  })

  it('says plainly when the refusal leaves only a few days', () => {
    // Refused 20 October, came back 1 November: 15 days end 16 November, cause 17 November; complaint from the
    // refusal ends 19 November, leaving two days.
    const view = chequeDates({ notice_return_date: '2026-11-01', notice_refusal_date: '2026-10-20' }, TODAY)
    expect(view.warnings).toContain('notice_refusal_few_days')
  })

  it('shows no complaint last day until the 15-day wait has a return or receipt day to count from', () => {
    const values = { notice_refusal_date: '2026-11-01' }
    expect(step(values, 'pay').day).toBeNull()
    expect(step(values, 'complaint_from').day).toBeNull()
    expect(step(values, 'complaint_by')).toMatchObject({ day: null, needs: 'notice_received_date' })
    expect(chequeDates(values, TODAY).warnings).toEqual([])
  })
})
