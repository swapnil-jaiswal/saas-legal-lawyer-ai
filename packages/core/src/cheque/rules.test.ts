import { describe, expect, it } from 'vitest'
import { CHEQUE_DATE_SETTINGS, type ChequeDateSettings, type ChequeStepId } from './contract'
import { addDays, addMonths, chequeDates } from './rules'

const step = (values: Record<string, string>, today: string, id: ChequeStepId, settings?: ChequeDateSettings) => {
  const found = chequeDates(values, today, settings).steps.find((row) => row.id === id)
  if (found === undefined) throw new Error(`no step ${id}`)
  return found
}
const LATE = '2026-12-23'

describe('calendar arithmetic', () => {
  it('adds days across months, years and leap days', () => {
    expect(addDays('1995-09-29', 15)).toBe('1995-10-14')
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29')
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31')
    expect(addDays('2026-12-01', 30)).toBe('2026-12-31')
  })
  it('ends a month on the same day number, or on the last day of a shorter month', () => {
    expect(addMonths('1995-10-15', 1)).toEqual({ date: '1995-11-15', monthEnd: false })
    // No such day in the later month means its last day.
    expect(addMonths('2026-01-31', 1)).toEqual({ date: '2026-02-28', monthEnd: true })
    expect(addMonths('2028-01-30', 1)).toEqual({ date: '2028-02-29', monthEnd: true })
    expect(addMonths('2026-11-30', 3)).toEqual({ date: '2027-02-28', monthEnd: true })
    // The earlier of two readings: never the 31st for a count that starts on the last day of a short month.
    expect(addMonths('2026-02-28', 1)).toEqual({ date: '2026-03-28', monthEnd: false })
    // 31.12.2005 and six months end on 30.6.2006.
    expect(addMonths('2005-12-31', 6)).toEqual({ date: '2006-06-30', monthEnd: true })
    expect(addMonths('2026-10-15', 3)).toEqual({ date: '2027-01-15', monthEnd: false })
  })
})

describe('a receipt on 29 September and the 15 days after it', () => {
  const values = { notice_received_date: '1995-09-29' }
  it('ends the 15 days on 14 October and leaves the day of receipt out', () => {
    const pay = step(values, '1995-10-01', 'pay')
    expect(pay).toMatchObject({ day: '1995-10-14', safeDay: null, status: 'ahead', needs: null, doneOn: null })
    expect(pay.counted).toEqual({ fromKey: 'notice_received_date', from: '1995-09-29', leftOut: '1995-09-29',
      firstDay: '1995-09-30', monthEnd: false, returnMemoUsed: false })
  })
  it('lets a complaint be filed from 15 October to 14 November, the earlier of 30 days and one month', () => {
    expect(step(values, '1995-10-01', 'complaint_from').day).toBe('1995-10-15')
    const by = step(values, '1995-11-11', 'complaint_by')
    expect(by).toMatchObject({ day: '1995-11-14', safeDay: '1995-11-11', status: 'ahead' })
    expect(by.counted).toMatchObject({ fromKey: 'notice_received_date', from: '1995-09-29', leftOut: '1995-10-15',
      firstDay: '1995-10-16', monthEnd: false })
  })
  it('says near after the safe day, still near on the last day, disputed on the month day and passed the day after', () => {
    expect(step(values, '1995-11-12', 'complaint_by').status).toBe('near')
    expect(step(values, '1995-11-14', 'complaint_by').status).toBe('near')
    // Saketh India v. India Securities (1999): cause of action 15 October 1995, that day left out,
    // a complaint of 15 November 1995 is in time.
    expect(step(values, '1995-11-15', 'complaint_by').status).toBe('disputed')
    expect(step(values, '1995-11-16', 'complaint_by').status).toBe('passed')
  })
  it('keeps the first day for a complaint open until the later calendar-month day has passed, then says closed', () => {
    expect(step(values, '1995-10-14', 'complaint_from').status).toBe('ahead')
    expect(step(values, '1995-11-14', 'complaint_from').status).toBe('ahead')
    // Saketh India v. India Securities (1999): a complaint of 15 November 1995 is in time.
    expect(step(values, '1995-11-15', 'complaint_from').status).toBe('ahead')
    expect(step(values, '1995-11-16', 'complaint_from').status).toBe('closed')
  })
})

describe('the complaint month at a month end', () => {
  it('takes the last day of a shorter month and says so', () => {
    // Received 15 January, the 15 days end on 30 January, the cause of action arises on 31 January.
    const by = step({ notice_received_date: '2026-01-15' }, '2026-01-20', 'complaint_by')
    expect(by.day).toBe('2026-02-28')
    expect(by.counted).toMatchObject({ leftOut: '2026-01-31', firstDay: '2026-02-01', monthEnd: true })
  })
  it('marks a last day that is a Sunday, and adds no day for a court vacation', () => {
    // Received 30 September 2026: cause of action 16 October; 30 days is 15 November, a Sunday.
    expect(step({ notice_received_date: '2026-09-30' }, '2026-10-01', 'complaint_by')).toMatchObject({ day: '2026-11-15', sunday: true })
    expect(step({ notice_received_date: '2026-09-29' }, '2026-10-01', 'complaint_by')).toMatchObject({ day: '2026-11-14', sunday: false })
  })
})

describe('presenting the cheque', () => {
  it('shows three calendar months from the date on the cheque', () => {
    const row = step({ cheque_date: '2026-10-15' }, LATE, 'present')
    expect(row).toMatchObject({ day: '2027-01-15', safeDay: null, status: 'ahead' })
    expect(row.counted).toMatchObject({ fromKey: 'cheque_date', leftOut: '2026-10-15', firstDay: '2026-10-16' })
  })
  it('reads the presentation date, on the last day and a day late', () => {
    expect(step({ cheque_date: '2026-08-15', presentation_date: '2026-11-15' }, LATE, 'present'))
      .toMatchObject({ status: 'done_in_time', doneOn: '2026-11-15', day: '2026-11-15' })
    expect(step({ cheque_date: '2026-08-15', presentation_date: '2026-11-16' }, LATE, 'present').status).toBe('done_late')
  })
  it('accepts a cheque dated after today', () => {
    const view = chequeDates({ cheque_date: '2027-01-10' }, LATE)
    expect(view.problems).toEqual([])
    expect(view.steps[0]).toMatchObject({ id: 'present', day: '2027-04-10' })
  })
  it('says passed when no presentation date is typed and the three months are over', () => {
    expect(step({ cheque_date: '2026-08-15' }, LATE, 'present').status).toBe('passed')
  })
})

describe('sending the notice', () => {
  const memo = { return_memo_date: '2026-12-01' }
  it('counts 30 days from the information, leaving that day out, with a safe day three days earlier', () => {
    const row = step({ ...memo, bank_information_date: '2026-12-03' }, LATE, 'notice')
    expect(row).toMatchObject({ day: '2027-01-02', safeDay: '2026-12-30', status: 'ahead' })
    expect(row.counted).toEqual({ fromKey: 'bank_information_date', from: '2026-12-03', leftOut: '2026-12-03',
      firstDay: '2026-12-04', monthEnd: false, returnMemoUsed: false })
  })
  it('uses the return memo date when no information date is typed, and says so', () => {
    const row = step(memo, LATE, 'notice')
    expect(row.day).toBe('2026-12-31')
    expect(row.counted).toMatchObject({ fromKey: 'return_memo_date', from: '2026-12-01', returnMemoUsed: true })
  })
  it('compares the notice date with the last day', () => {
    expect(step({ ...memo, notice_date: '2026-12-31' }, '2027-01-05', 'notice')).toMatchObject({ status: 'done_in_time', doneOn: '2026-12-31' })
    expect(step({ ...memo, notice_date: '2027-01-01' }, '2027-01-05', 'notice').status).toBe('done_late')
  })
  it('does not call a notice dated after today sent', () => {
    const row = step({ ...memo, notice_date: '2026-12-30' }, LATE, 'notice')
    expect(row).toMatchObject({ day: '2026-12-31', status: 'ahead', doneOn: null })
    expect(chequeDates({ ...memo, notice_date: '2026-12-30' }, LATE).problems).toEqual([])
  })
  it('follows each setting', () => {
    const base = CHEQUE_DATE_SETTINGS
    const first = step(memo, LATE, 'notice', { ...base, countInformationDay: true })
    expect(first).toMatchObject({ day: '2026-12-30', safeDay: '2026-12-27' })
    expect(first.counted).toMatchObject({ leftOut: null, firstDay: '2026-12-01' })
    expect(step(memo, LATE, 'notice', { ...base, safeDaysBefore: 0 }).safeDay).toBeNull()
    expect(step(memo, LATE, 'notice', { ...base, withoutInformationDate: 'ask' }))
      .toMatchObject({ day: null, status: 'missing', needs: 'bank_information_date', counted: null })
    // Received within the 30 days: only the day of receipt shows that the step was done.
    const received = { ...base, noticeMustBe: 'received' as const }
    const typed = { return_memo_date: '2026-11-01', notice_date: '2026-11-25', notice_received_date: '2026-12-02' }
    expect(step(typed, LATE, 'notice', received)).toMatchObject({ day: '2026-12-01', status: 'done_late', doneOn: '2026-12-02' })
    expect(step(typed, LATE, 'notice')).toMatchObject({ status: 'done_in_time', doneOn: '2026-11-25' })
    expect(step({ ...memo, notice_date: '2026-12-05' }, LATE, 'notice', received)).toMatchObject({ status: 'ahead', doneOn: null })
  })
})

describe('missing and wrong dates', () => {
  it('asks for the first missing date and never guesses', () => {
    const view = chequeDates({}, LATE)
    expect(view.steps.map((row) => [row.id, row.day, row.status, row.needs])).toEqual([
      ['present', null, 'missing', 'cheque_date'], ['notice', null, 'missing', 'bank_information_date'],
      ['pay', null, 'missing', 'notice_received_date'], ['complaint_from', null, 'missing', 'notice_received_date'],
      ['complaint_by', null, 'missing', 'notice_received_date'],
    ])
    expect(view.steps.every((row) => row.counted === null && row.safeDay === null && !row.sunday && row.doneOn === null)).toBe(true)
    expect(view.problems).toEqual([])
  })
  it('refuses a year that can only be a slip of the keyboard', () => {
    for (const typed of ['0026-10-15', '9999-12-31']) {
      const view = chequeDates({ cheque_date: typed }, LATE)
      expect(view.problems).toEqual([{ key: 'cheque_date', problem: 'not_a_date' }])
      expect(view.steps[0]).toMatchObject({ day: null, needs: 'cheque_date' })
    }
  })
  it('does not stand the notice date in for a missing day of receipt', () => {
    expect(step({ return_memo_date: '2026-11-01', notice_date: '2026-11-10' }, LATE, 'pay')).toMatchObject({ day: null, needs: 'notice_received_date' })
  })
  it('refuses a date that is not real, and does not fall back to the return memo for it', () => {
    const view = chequeDates({ return_memo_date: '2026-12-01', bank_information_date: '2026-02-30' }, LATE)
    expect(view.problems).toEqual([{ key: 'bank_information_date', problem: 'not_a_date' }])
    expect(view.steps[1]).toMatchObject({ day: null, status: 'missing', needs: 'bank_information_date' })
  })
  it('refuses a future day of receipt, information, memo or presentation', () => {
    const view = chequeDates({ presentation_date: '2026-12-24', return_memo_date: '2026-12-25',
      bank_information_date: '2026-12-26', notice_received_date: '2026-12-27' }, LATE)
    expect(view.problems.map((row) => [row.key, row.problem])).toEqual([['presentation_date', 'after_today'],
      ['return_memo_date', 'after_today'], ['bank_information_date', 'after_today'], ['notice_received_date', 'after_today']])
    expect(view.steps.every((row) => row.day === null)).toBe(true)
  })
  it('refuses a date earlier than the step before it', () => {
    const view = chequeDates({ cheque_date: '2026-10-10', presentation_date: '2026-10-09', return_memo_date: '2026-10-08',
      bank_information_date: '2026-10-07', notice_date: '2026-10-06', notice_received_date: '2026-10-05' }, LATE)
    expect(view.problems).toEqual([
      { key: 'presentation_date', problem: 'before_earlier_step', than: 'cheque_date' },
      { key: 'return_memo_date', problem: 'before_earlier_step', than: 'cheque_date' },
      { key: 'bank_information_date', problem: 'before_earlier_step', than: 'cheque_date' },
      { key: 'notice_date', problem: 'before_earlier_step', than: 'cheque_date' },
      { key: 'notice_received_date', problem: 'before_earlier_step', than: 'cheque_date' },
    ])
    // The row that rests only on the good cheque date still shows its day, with no wrong date taken as done.
    expect(view.steps[0]).toMatchObject({ day: '2027-01-10', status: 'ahead', doneOn: null })
    expect(view.steps.slice(1).every((row) => row.day === null)).toBe(true)
  })
  it('allows two steps on the same day and compares with the nearest good earlier step', () => {
    expect(chequeDates({ cheque_date: '2026-10-10', presentation_date: '2026-10-10', return_memo_date: '2026-10-10',
      bank_information_date: '2026-10-10', notice_date: '2026-10-10', notice_received_date: '2026-10-10' }, LATE).problems).toEqual([])
    expect(chequeDates({ return_memo_date: '2026-11-05', notice_received_date: '2026-11-04' }, LATE).problems)
      .toEqual([{ key: 'notice_received_date', problem: 'before_earlier_step', than: 'return_memo_date' }])
  })
  it('ignores spaces and changes nothing it was given', () => {
    const values = Object.freeze({ cheque_date: ' 2026-10-15 ' })
    expect(step(values, LATE, 'present').day).toBe('2027-01-15')
  })
})
