import { describe, expect, it } from 'vitest'
import { chequeDates } from './rules'

// A cheque whose dates all can be used: the notice is sent in time, so no row is held.
const CLEAN = {
  cheque_date: '2026-10-01', presentation_date: '2026-11-02', return_memo_date: '2026-11-10',
  notice_date: '2026-11-12', notice_received_date: '2026-11-28',
}
const TODAY = '2026-12-23'

describe('a date problem also says the hold it stands in front of', () => {
  it('names not_shown when the notice date is before the return memo and the notice is then not shown in time', () => {
    const view = chequeDates({ cheque_date: '2026-01-01', return_memo_date: '2026-02-01', notice_date: '2026-01-15' }, TODAY)
    expect(view.hold).toBe('date_problem')
    expect(view.heldAlso).toBe('not_shown')
  })

  it('names maybe_late when the notice is late only if counted from the return memo', () => {
    const view = chequeDates({ ...CLEAN, notice_date: '2026-12-15', presentation_date: '2026-09-30' }, TODAY)
    expect(view.hold).toBe('date_problem')
    expect(view.heldAlso).toBe('maybe_late')
  })

  it('is null when no later row is held behind the date problem', () => {
    const view = chequeDates({ ...CLEAN, presentation_date: '2026-09-30' }, TODAY)
    expect(view.hold).toBe('date_problem')
    expect(view.heldAlso).toBeNull()
  })

  it('is null for every other hold, and when nothing is held', () => {
    expect(chequeDates({ ...CLEAN, cheque_date: '2026-01-01', notice_date: '2026-11-05' }, TODAY).heldAlso).toBeNull()
    expect(chequeDates(CLEAN, TODAY).heldAlso).toBeNull()
  })
})
