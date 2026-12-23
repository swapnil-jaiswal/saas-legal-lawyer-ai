import { describe, expect, it } from 'vitest'
import { chequeDates } from './rules'

// A cheque whose dates all can be used: the notice is sent in time, so no row is held.
const CLEAN = {
  cheque_date: '2026-10-01', presentation_date: '2026-11-02', return_memo_date: '2026-11-10',
  notice_date: '2026-11-12', notice_received_date: '2026-11-28',
}
const TODAY = '2026-12-23'

describe('a date that cannot be used holds the rows that rest on it', () => {
  it('holds when the notice is dated before the return memo', () => {
    const view = chequeDates({ ...CLEAN, notice_date: '2026-11-05' }, TODAY)
    expect(view.problems).toContainEqual({ key: 'notice_date', problem: 'before_earlier_step', than: 'return_memo_date' })
    expect(view.hold).toBe('date_problem')
  })

  it('holds when the bank information is dated after today', () => {
    const view = chequeDates({ ...CLEAN, bank_information_date: '2026-12-30' }, TODAY)
    expect(view.problems).toContainEqual({ key: 'bank_information_date', problem: 'after_today' })
    expect(view.hold).toBe('date_problem')
  })

  it('holds when the cheque was presented before its date', () => {
    const view = chequeDates({ ...CLEAN, presentation_date: '2026-09-30' }, TODAY)
    expect(view.problems).toContainEqual({ key: 'presentation_date', problem: 'before_earlier_step', than: 'cheque_date' })
    expect(view.hold).toBe('date_problem')
  })

  it('holds when the cheque year is a slip of the keyboard', () => {
    const view = chequeDates({ ...CLEAN, cheque_date: '0026-10-01' }, TODAY)
    expect(view.problems).toContainEqual({ key: 'cheque_date', problem: 'not_a_date' })
    expect(view.hold).toBe('date_problem')
  })

  it('holds when the return memo is dated before the presentation', () => {
    const view = chequeDates({ ...CLEAN, return_memo_date: '2026-11-01' }, TODAY)
    expect(view.problems).toContainEqual({ key: 'return_memo_date', problem: 'before_earlier_step', than: 'presentation_date' })
    expect(view.hold).toBe('date_problem')
  })

  it('is not a hold for a receipt date that cannot be used', () => {
    const view = chequeDates({ ...CLEAN, notice_received_date: '2027-01-05' }, TODAY)
    expect(view.problems).toContainEqual({ key: 'notice_received_date', problem: 'after_today' })
    expect(view.hold).not.toBe('date_problem')
  })

  it('is cleared when the date is corrected', () => {
    expect(chequeDates({ ...CLEAN, notice_date: '2026-11-05' }, TODAY).hold).toBe('date_problem')
    expect(chequeDates(CLEAN, TODAY).hold).toBeNull()
  })

  it('still says late before date_problem, the worst first', () => {
    const view = chequeDates({ ...CLEAN, cheque_date: '2026-01-01', notice_date: '2026-11-05' }, TODAY)
    expect(view.hold).toBe('late')
  })
})
