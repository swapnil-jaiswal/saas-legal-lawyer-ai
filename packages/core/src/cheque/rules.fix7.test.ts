// A refused notice may be refused before the day the notice was received or came back: that is the normal order.
import { describe, expect, it } from 'vitest'
import { chequeDates } from './rules'

const TODAY = '2026-07-01'

describe('a refusal date earlier than the received date', () => {
  it('reads both dates and counts the last day from the refusal view', () => {
    // Refused 1 June 2026, received 8 June 2026. Return view: leave out 8 June, 15 days end 23 June,
    // earliest complaint 24 June. Refusal view: leave out 1 June, 15 days end 16 June, cause 17 June;
    // the earlier of 30 days and one month is 17 July 2026.
    const view = chequeDates({ notice_refusal_date: '2026-06-01', notice_received_date: '2026-06-08' }, TODAY)
    expect(view.problems).toEqual([])
    expect(view.hold).toBeNull()
    expect(view.steps.find((row) => row.id === 'pay')?.day).toBe('2026-06-23')
    expect(view.steps.find((row) => row.id === 'complaint_from')?.day).toBe('2026-06-24')
    expect(view.steps.find((row) => row.id === 'complaint_by')?.day).toBe('2026-07-17')
    expect(view.warnings).toEqual([])
  })

  it('reads both dates when a return date is also typed', () => {
    const view = chequeDates({ notice_refusal_date: '2026-06-01', notice_received_date: '2026-06-08',
      notice_return_date: '2026-06-08' }, TODAY)
    expect(view.problems).toEqual([])
    expect(view.hold).toBeNull()
    expect(view.steps.find((row) => row.id === 'complaint_by')?.day).toBe('2026-07-17')
  })
})
