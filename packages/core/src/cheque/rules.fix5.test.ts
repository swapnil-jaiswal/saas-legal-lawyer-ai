// The notice is shown in time by either usable receipt-side date, the disputed span stops at the 30-day cap,
// and under 'received' the notice's done date is the usable receipt day.
import { describe, expect, it } from 'vitest'
import { CHEQUE_DATE_SETTINGS } from './contract'
import { chequeDates } from './rules'

const TODAY = '2026-12-23'
const stepOf = (values: Record<string, string>, id: string, today = TODAY) =>
  chequeDates(values, today).steps.find((row) => row.id === id)

describe('a notice received in time is shown in time even when it came back later', () => {
  it('accepts the received date on or before the notice last day', () => {
    const view = chequeDates({
      bank_information_date: '2026-10-01', notice_received_date: '2026-10-25', notice_return_date: '2026-11-20',
    }, TODAY)
    expect(view.hold).toBeNull()
    expect(view.steps.find((row) => row.id === 'pay')?.day).toBe('2026-12-05')
    expect(view.steps.find((row) => row.id === 'complaint_from')?.day).toBe('2026-12-06')
    expect(view.steps.find((row) => row.id === 'complaint_by')?.day).toBe('2026-12-10')
    expect(view.warnings).toEqual([])
  })
})

describe('the later calendar-month day is shown even where the 30-day cap is the earlier day', () => {
  it('shows the month-end reading on 31 March 2026 and keeps the row open until it passes', () => {
    const values = { notice_received_date: '2026-02-12' }
    expect(stepOf(values, 'complaint_by')).toMatchObject({ day: '2026-03-28', disputedUntil: '2026-03-31',
      status: 'passed' })
    expect(stepOf(values, 'complaint_by', '2026-03-31')?.status).toBe('disputed')
    expect(stepOf(values, 'complaint_by', '2026-04-01')?.status).toBe('passed')
    expect(stepOf(values, 'complaint_from')).toMatchObject({ day: '2026-02-28' })
    expect(stepOf(values, 'complaint_from', '2026-03-31')?.status).toBe('ahead')
    expect(stepOf(values, 'complaint_from', '2026-04-01')?.status).toBe('closed')
  })

  it('keeps the disputed span when the cap is the last day', () => {
    const values = { notice_received_date: '2026-04-14' }
    expect(stepOf(values, 'complaint_by')).toMatchObject({ day: '2026-05-30', disputedUntil: '2026-05-31' })
    expect(stepOf(values, 'complaint_by', '2026-05-31')?.status).toBe('disputed')
    expect(stepOf(values, 'complaint_by', '2026-06-01')?.status).toBe('passed')
  })

  it('keeps the 2028 leap year month-end reading open on 31 March', () => {
    const values = { notice_received_date: '2028-02-13' }
    expect(stepOf(values, 'complaint_by', '2028-04-01')).toMatchObject({ day: '2028-03-29', disputedUntil: '2028-03-31' })
    expect(stepOf(values, 'complaint_by', '2028-03-31')?.status).toBe('disputed')
    expect(stepOf(values, 'complaint_by', '2028-04-01')?.status).toBe('passed')
  })
})

describe('under received, the usable receipt day is the notice done date', () => {
  it('takes the return date when no received date is typed', () => {
    const settings = { ...CHEQUE_DATE_SETTINGS, countInformationDay: false, noticeMustBe: 'received' as const,
      withoutInformationDate: 'return_memo' as const, safeDaysBefore: 0 }
    const view = chequeDates({ bank_information_date: '2026-10-01', notice_return_date: '2026-11-01' }, TODAY, settings)
    expect(view.steps.find((row) => row.id === 'notice')).toMatchObject({ day: '2026-10-31', status: 'done_late',
      doneOn: '2026-11-01' })
    expect(view.hold).toBe('late')
  })
})
