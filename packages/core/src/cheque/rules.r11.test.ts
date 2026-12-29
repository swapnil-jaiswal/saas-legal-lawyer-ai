// R11 and R12: a receipt-side date that cannot be true holds the complaint rows, and a first day after the
// last day shows no firm complaint days.
import { describe, expect, it } from 'vitest'
import type { ChequeStepId } from './contract'
import { chequeDates } from './rules'

const TODAY = '2026-12-23'
const step = (values: Record<string, string>, id: ChequeStepId, today = TODAY) => {
  const found = chequeDates(values, today).steps.find((row) => row.id === id)
  if (found === undefined) throw new Error(`no step ${id}`)
  return found
}

const base = { bank_information_date: '2026-10-12', notice_date: '2026-10-20', notice_return_date: '2026-11-20' }

describe('a receipt date that cannot be true holds the complaint rows', () => {
  it('treats a future received date as a date problem, not a missing receipt', () => {
    const view = chequeDates({ ...base, notice_received_date: '2026-12-25' }, TODAY)
    expect(view.problems).toEqual([{ key: 'notice_received_date', problem: 'after_today' }])
    expect(view.hold).toBe('date_problem')
  })

  it('treats a received date before the notice as a date problem', () => {
    const view = chequeDates({ ...base, notice_received_date: '2026-10-15' }, TODAY)
    expect(view.problems).toEqual([{ key: 'notice_received_date', problem: 'before_earlier_step',
      than: 'notice_date' }])
    expect(view.hold).toBe('date_problem')
  })

  it('treats an unreadable received date as a date problem', () => {
    const view = chequeDates({ ...base, notice_received_date: '2026-02-30' }, TODAY)
    expect(view.problems).toEqual([{ key: 'notice_received_date', problem: 'not_a_date' }])
    expect(view.hold).toBe('date_problem')
  })

  it('applies the same rule to the returned date and the refused date', () => {
    for (const key of ['notice_return_date', 'notice_refusal_date']) {
      const future = chequeDates({ bank_information_date: '2026-10-12', notice_date: '2026-10-20',
        [key]: '2026-12-25' }, TODAY)
      expect(future.problems).toEqual([{ key, problem: 'after_today' }])
      expect(future.hold).toBe('date_problem')

      const early = chequeDates({ bank_information_date: '2026-10-12', notice_date: '2026-10-20',
        [key]: '2026-10-15' }, TODAY)
      expect(early.problems).toEqual([{ key, problem: 'before_earlier_step', than: 'notice_date' }])
      expect(early.hold).toBe('date_problem')

      const unclear = chequeDates({ bank_information_date: '2026-10-12', notice_date: '2026-10-20',
        [key]: '2026-02-30' }, TODAY)
      expect(unclear.problems).toEqual([{ key, problem: 'not_a_date' }])
      expect(unclear.hold).toBe('date_problem')
    }
  })
})

describe('a first complaint day after the last complaint day', () => {
  it('shows no firm complaint days and asks for the dates to be checked', () => {
    const values = { bank_information_date: '2026-10-12', notice_date: '2026-10-20',
      notice_received_date: '2026-10-25', notice_return_date: '2026-11-27' }
    const view = chequeDates(values, TODAY)
    expect(view.warnings).toContain('receipt_dates_order')
    expect(step(values, 'complaint_from').day).toBeNull()
    expect(step(values, 'complaint_by').day).toBeNull()
  })

  it('shows no firm complaint days when a refusal date makes the first day fall after the last', () => {
    for (const key of ['notice_received_date', 'notice_return_date']) {
      const values = { bank_information_date: '2026-10-12', notice_date: '2026-10-20',
        [key]: '2026-10-25', notice_refusal_date: '2026-11-27' }
      const view = chequeDates(values, TODAY)
      expect(view.warnings).toContain('receipt_dates_order')
      expect(step(values, 'complaint_from').day).toBeNull()
      expect(step(values, 'complaint_by').day).toBeNull()
    }
  })
})
