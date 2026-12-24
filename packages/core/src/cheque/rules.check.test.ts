import { describe, expect, it } from 'vitest'
import type { ChequeStepId } from './contract'
import { chequeDates } from './rules'

const TODAY = '2026-12-23'
const view = (values: Record<string, string>, today = TODAY) => chequeDates(values, today)
const step = (values: Record<string, string>, id: ChequeStepId, today = TODAY) => {
  const found = view(values, today).steps.find((row) => row.id === id)
  if (found === undefined) throw new Error(`no step ${id}`)
  return found
}

describe('cheque dates and limits at the edges', () => {
  it('marks a notice dated today as sent today', () => {
    const values = { return_memo_date: '2026-12-01', notice_date: '2026-12-31' }
    expect(step(values, 'notice', '2026-12-31')).toMatchObject({ status: 'done_in_time', doneOn: '2026-12-31' })
  })
  it('does not warn of a planned late notice once its date has passed', () => {
    const values = { bank_information_date: '2026-12-01', notice_date: '2027-01-05' }
    expect(step(values, 'notice', '2027-01-10').status).toBe('done_late')
    expect(view(values, '2027-01-10').warnings).toEqual([])
  })
  it('refuses a cheque year after 2199', () => {
    const viewOutside = view({ cheque_date: '2200-01-01' })
    expect(viewOutside.problems).toEqual([{ key: 'cheque_date', problem: 'not_a_date' }])
    expect(viewOutside.steps[0]).toMatchObject({ day: null, needs: 'cheque_date' })
  })
  it('does not call a month end when the same day number exists in the later month', () => {
    const row = step({ cheque_date: '2026-10-31' }, 'present')
    expect(row.day).toBe('2027-01-31')
    expect(row.counted).toMatchObject({ monthEnd: false })
  })
  it('shows a cheque as presented in time from the bank information date', () => {
    const values = { cheque_date: '2026-06-01', bank_information_date: '2026-08-20', notice_date: '2026-08-25' }
    expect(view(values).hold).toBeNull()
  })
  it('leaves out the last pay day when counting the first day to complain', () => {
    const row = step({ notice_received_date: '1995-09-29' }, 'complaint_from', '1995-10-01')
    expect(row.counted).toMatchObject({ leftOut: '1995-10-14', firstDay: '1995-10-15' })
  })
})
