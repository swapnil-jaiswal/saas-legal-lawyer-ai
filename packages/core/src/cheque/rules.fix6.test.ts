// A refusal date counts as the notice being received for "notice shown in time", and under 'received' the
// received date decides over a later return date.
import { describe, expect, it } from 'vitest'
import { CHEQUE_DATE_SETTINGS } from './contract'
import { chequeDates } from './rules'

const TODAY = '2026-12-23'

describe('a refusal in time shows the notice was shown in time', () => {
  it('accepts the refusal date on or before the notice last day though the return date is later', () => {
    const view = chequeDates({
      bank_information_date: '2026-10-01', notice_return_date: '2026-11-20', notice_refusal_date: '2026-10-25',
    }, TODAY)
    expect(view.problems).toEqual([])
    expect(view.hold).toBeNull()
    expect(view.steps.find((row) => row.id === 'notice')).toMatchObject({ day: '2026-10-31', status: 'passed',
      doneOn: null })
    expect(view.steps.find((row) => row.id === 'pay')?.day).toBe('2026-12-05')
    expect(view.steps.find((row) => row.id === 'complaint_from')?.day).toBe('2026-12-06')
    expect(view.steps.find((row) => row.id === 'complaint_by')?.day).toBe('2026-11-24')
    expect(view.warnings).toEqual(['notice_refusal_no_day'])
  })
})

describe('under received, the received date decides over a later return date', () => {
  it('marks the notice done in time on the received date', () => {
    const settings = { ...CHEQUE_DATE_SETTINGS, noticeMustBe: 'received' as const }
    const view = chequeDates({
      bank_information_date: '2026-10-01', notice_received_date: '2026-10-25', notice_return_date: '2026-11-20',
    }, TODAY, settings)
    expect(view.steps.find((row) => row.id === 'notice')).toMatchObject({ day: '2026-10-31', status: 'done_in_time',
      doneOn: '2026-10-25' })
    expect(view.hold).toBeNull()
  })
})
