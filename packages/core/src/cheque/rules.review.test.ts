// The review of 23 December 2026: what an earlier step means for the later rows, and what is only disputed.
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

describe('what holds back the pay and complaint rows', () => {
  it('nothing, when every step is in time or still to come', () => {
    expect(view({}).hold).toBeNull()
    expect(view({ cheque_date: '2026-10-01', presentation_date: '2026-10-05', return_memo_date: '2026-10-06', bank_information_date: '2026-10-07',
      notice_date: '2026-10-20', notice_received_date: '2026-10-25' }).hold).toBeNull()
    expect(view({ bank_information_date: '2026-12-20' }).hold).toBeNull()
  })
  it('a late presentation or a notice late from the information date', () => {
    expect(view({ cheque_date: '2026-01-10', presentation_date: '2026-05-10' }).hold).toBe('late')
    expect(view({ bank_information_date: '2026-10-01', notice_date: '2026-11-05' }).hold).toBe('late')
  })
  it('a notice late only when counted from the return memo', () => {
    const values = { return_memo_date: '2026-10-01', notice_date: '2026-11-05', notice_received_date: '2026-11-10' }
    expect(step(values, 'notice')).toMatchObject({ status: 'done_late', counted: { returnMemoUsed: true } })
    expect(view(values).hold).toBe('maybe_late')
    // The certain fault wins over the doubtful one.
    expect(view({ ...values, cheque_date: '2026-01-10', presentation_date: '2026-05-10' }).hold).toBe('late')
  })
  it('a limit that has passed with no date to show the step was done', () => {
    expect(view({ cheque_date: '2026-01-10' }).hold).toBe('not_shown')
    expect(view({ bank_information_date: '2026-10-01' }).hold).toBe('not_shown')
    expect(view({ bank_information_date: '2026-10-01', notice_received_date: '2026-11-20' }).hold).toBe('not_shown')
    // On the last day itself nothing has passed.
    expect(view({ bank_information_date: '2026-11-23' }).hold).toBeNull()
  })
  it('a notice received by its last day was sent in time, whatever its own date box says', () => {
    expect(view({ bank_information_date: '2026-10-01', notice_received_date: '2026-10-31' }).hold).toBeNull()
  })
  it('a notice returned or a cheque information date shows that the cheque was presented by then', () => {
    expect(view({ cheque_date: '2026-06-01', return_memo_date: '2026-08-20', bank_information_date: '2026-08-21', notice_date: '2026-09-01' }).hold).toBeNull()
    expect(view({ cheque_date: '2026-06-01', bank_information_date: '2026-09-21', notice_date: '2026-10-01' }).hold).toBe('not_shown')
  })
})

describe('a receipt date that cannot be used', () => {
  it('is a date problem and leaves the pay and complaint rows without a day', () => {
    const view = chequeDates({ bank_information_date: '2026-10-01', notice_received_date: '2027-01-05' }, TODAY)
    expect(view.problems).toEqual([{ key: 'notice_received_date', problem: 'after_today' }])
    expect(view.hold).toBe('date_problem')
    expect(view.heldAlso).toBeNull()
    expect(view.steps.find((row) => row.id === 'pay'))
      .toMatchObject({ day: null, needs: 'notice_received_date', status: 'missing' })
    expect(view.steps.find((row) => row.id === 'complaint_by'))
      .toMatchObject({ day: null, needs: 'notice_received_date', status: 'missing' })
  })
})

describe('a return memo inside the disputed days', () => {
  it('leaves the presentation in doubt, as a typed presentation on that day does', () => {
    expect(view({ cheque_date: '2026-04-30', return_memo_date: '2026-07-31', bank_information_date: '2026-07-31', notice_date: '2026-08-05' }).hold).toBe('maybe_late')
    expect(view({ cheque_date: '2026-04-30', return_memo_date: '2026-07-30', bank_information_date: '2026-07-31', notice_date: '2026-08-05' }).hold).toBeNull()
  })
})

describe('an information date before the return memo', () => {
  it('is accepted with a warning and counted from', () => {
    const values = { presentation_date: '2026-10-01', return_memo_date: '2026-10-05', bank_information_date: '2026-10-03', notice_date: '2026-10-04' }
    expect(view(values)).toMatchObject({ problems: [], warnings: ['information_before_memo'] })
    expect(step(values, 'notice')).toMatchObject({ day: '2026-11-02', status: 'done_in_time' })
  })
  it('is still refused before the presentation or the cheque', () => {
    expect(view({ presentation_date: '2026-10-01', bank_information_date: '2026-09-30' }).problems)
      .toEqual([{ key: 'bank_information_date', problem: 'before_earlier_step', than: 'presentation_date' }])
    expect(view({ presentation_date: '2026-10-01', bank_information_date: '2026-10-01', return_memo_date: '2026-10-01' }).warnings).toEqual([])
  })
})

describe('a month counted from the end of a short month', () => {
  it('names the later reading and calls nothing late before it', () => {
    // 30 April and three months: 30 July, or the end of July.
    const late = (presentation_date: string) => step({ cheque_date: '2026-04-30', presentation_date }, 'present')
    expect(late('2026-07-30')).toMatchObject({ day: '2026-07-30', disputedUntil: '2026-07-31', status: 'done_in_time' })
    expect(late('2026-07-31').status).toBe('done_disputed')
    expect(late('2026-08-01').status).toBe('done_late')
    expect(view({ cheque_date: '2026-04-30', presentation_date: '2026-07-31' }).hold).toBe('maybe_late')
  })
  it('does so for the complaint too, whose month runs from the cause of action', () => {
    // Received 12 February 2026: the 15 days end on the 27th and the cause of action is 28 February.
    const by = (today: string) => step({ notice_received_date: '2026-02-12' }, 'complaint_by', today)
    expect(by('2026-03-28')).toMatchObject({ day: '2026-03-28', disputedUntil: '2026-03-31', status: 'near' })
    expect(by('2026-03-29').status).toBe('disputed')
    expect(by('2026-03-30').status).toBe('disputed')
    expect(by('2026-03-31').status).toBe('disputed')
    expect(by('2026-04-01').status).toBe('passed')
    expect(step({ notice_received_date: '2026-02-12' }, 'complaint_from', '2026-03-31').status).toBe('ahead')
    expect(step({ notice_received_date: '2026-02-12' }, 'complaint_from', '2026-04-01').status).toBe('closed')
  })
  it('names none when both readings agree, or the count does not start at a month end', () => {
    expect(step({ cheque_date: '2026-01-31' }, 'present').disputedUntil).toBeNull()
    expect(step({ cheque_date: '2026-04-29' }, 'present').disputedUntil).toBeNull()
    expect(step({ cheque_date: '2026-11-30' }, 'present').disputedUntil).toBeNull()
    expect(step({ bank_information_date: '2026-04-30' }, 'notice').disputedUntil).toBeNull()
  })
})

describe('the smaller points', () => {
  it('warns of a planned notice after its last day, and marks nothing done', () => {
    const values = { bank_information_date: '2026-12-01', notice_date: '2027-01-05' }
    expect(view(values).warnings).toEqual(['notice_planned_late'])
    expect(step(values, 'notice').doneOn).toBeNull()
    expect(view({ bank_information_date: '2026-12-01', notice_date: '2026-12-31' }).warnings).toEqual([])
  })
  it('gives a cheque dated before 1 April 2012 its six months', () => {
    expect(step({ cheque_date: '2012-03-31' }, 'present').day).toBe('2012-09-30')
    expect(step({ cheque_date: '2012-04-01' }, 'present').day).toBe('2012-07-01')
    expect(step({ cheque_date: '2011-12-05' }, 'present').day).toBe('2012-06-05')
  })
})
