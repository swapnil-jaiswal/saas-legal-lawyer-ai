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

  it('counts the last day from the earlier received date when a return date is also typed', () => {
    const values = { notice_received_date: '2026-11-01', notice_return_date: '2026-11-20' }
    expect(step(values, 'pay')).toMatchObject({ day: '2026-12-05',
      counted: { fromKey: 'notice_return_date', from: '2026-11-20', leftOut: '2026-11-20', firstDay: '2026-11-21' } })
    expect(step(values, 'complaint_from').day).toBe('2026-12-06')
    expect(step(values, 'complaint_by').day).toBe('2026-12-17')
  })
})

describe('a refused notice', () => {
  it('starts the 15 days on the refusal for the last day and waits out 15 days from the return for the earliest day', () => {
    // Refused 1 June 2026, came back 8 June 2026. Return view: 15 days end 23 June, earliest complaint 24 June.
    // Refusal view: 1 June left out, 15 days end 16 June, cause of action 17 June. 30 days is 17 July and one
    // calendar month is 17 July.
    const values = { notice_return_date: '2026-06-08', notice_refusal_date: '2026-06-01' }
    expect(step(values, 'pay').day).toBe('2026-06-23')
    expect(step(values, 'complaint_from').day).toBe('2026-06-24')
    expect(step(values, 'complaint_by')).toMatchObject({ day: '2026-07-17', counted: { fromKey: 'notice_refusal_date',
      from: '2026-06-01', leftOut: '2026-06-17', firstDay: '2026-06-18' } })
    expect(chequeDates(values, '2026-07-01').warnings).toEqual([])
  })

  it('takes the earlier of 30 days and one month across a February end', () => {
    // Refused 14 January 2027, came back 20 January 2027.
    // Return view: leave out 20 January, count 15 days (21-31 January is 11 days, 1-4 February is 4) -> 4 February,
    // cause of action 5 February 2027.
    // Refusal view: leave out 14 January, count 15 days (15-29 January) -> 29 January, cause of action 30 January.
    // 30 days from 30 January: 31 January (1), 1 February (2), 28 February (29), 1 March (30), so 1 March 2027.
    // One calendar month from 30 January is 28 February 2027, because February 2027 has 28 days.
    // The earlier is 28 February 2027, and the month had no 30th, so monthEnd is true.
    const values = { notice_return_date: '2027-01-20', notice_refusal_date: '2027-01-14' }
    expect(step(values, 'complaint_from', '2027-02-01').day).toBe('2027-02-05')
    expect(step(values, 'complaint_by', '2027-02-01')).toMatchObject({ day: '2027-02-28', counted: {
      fromKey: 'notice_refusal_date', from: '2027-01-14', leftOut: '2027-01-30', firstDay: '2027-01-31',
      monthEnd: true } })
  })

  it('says plainly when the return is so late that the earliest day passes the refusal-view last day', () => {
    // Refused 1 November 2026: leave out 1 November, 15 days end 16 November, cause of action 17 November;
    // last day is 17 December 2026. Came back 2 December: 15 days end 17 December, earliest day 18 December,
    // after the last day.
    const view = chequeDates({ notice_return_date: '2026-12-02', notice_refusal_date: '2026-11-01' }, TODAY)
    expect(view.warnings).toContain('notice_refusal_no_day')
    expect(view.warnings).toContain('receipt_dates_order')
    expect(view.steps.find((row) => row.id === 'complaint_from')?.day).toBeNull()
    expect(view.steps.find((row) => row.id === 'complaint_by')?.day).toBeNull()
  })

  it('says plainly when the two counts leave only a few days', () => {
    // Refused 20 October 2026: leave out 20 October, 15 days end 4 November, cause of action 5 November;
    // last day is 5 December 2026. Came back 18 November: 15 days end 3 December, earliest day 4 December,
    // one day before the last day.
    const view = chequeDates({ notice_return_date: '2026-11-18', notice_refusal_date: '2026-10-20' }, TODAY)
    expect(view.warnings).toContain('notice_refusal_few_days')
  })

  it('counts the pay and complaint days from a refusal date on its own', () => {
    const values = { notice_refusal_date: '2026-11-01' }
    expect(step(values, 'pay')).toMatchObject({ day: '2026-11-16', needs: null })
    expect(step(values, 'complaint_from')).toMatchObject({ day: '2026-11-17', needs: null })
    expect(step(values, 'complaint_by')).toMatchObject({ day: '2026-12-17', needs: null })
    expect(chequeDates(values, TODAY).warnings).toEqual([])
  })
})

describe('more than one receipt-side date', () => {
  it('counts the complaint last day from the earliest and the first day from the latest', () => {
    // Information 12 October 2026; notice sent 20 October, received 25 October, returned 20 November.
    // Earliest (25 October): 15 days end 9 November, cause of action 10 November, last day 10 December 2026.
    // Latest (20 November): 15 days end 5 December, first day to file 6 December 2026.
    const values = { bank_information_date: '2026-10-12', notice_date: '2026-10-20',
      notice_received_date: '2026-10-25', notice_return_date: '2026-11-20' }
    const today = '2026-12-23'
    expect(step(values, 'complaint_from', today).day).toBe('2026-12-06')
    const by = step(values, 'complaint_by', today)
    expect(by.day).toBe('2026-12-10')
    expect(by.counted).toMatchObject({ fromKey: 'notice_received_date', from: '2026-10-25',
      leftOut: '2026-11-10', firstDay: '2026-11-11' })
  })
})

describe('a refusal after the return date', () => {
  it('counts the complaint last day from the earlier return date', () => {
    // Returned 28 January 2026: leave out 28 January, 15 days end 12 February, cause of action 13 February.
    // 30 days is 15 March and one calendar month is 13 March, so the last day is 13 March 2026.
    // Refused 10 February: its own count gives 26 March, which must not replace the earlier last day.
    const values = { notice_return_date: '2026-01-28', notice_refusal_date: '2026-02-10' }
    expect(step(values, 'complaint_by', '2026-03-01').day).toBe('2026-03-13')
  })
})
