// The notice under section 138: late, dates that cannot be right, and not enough dates, read from rules.ts.
import { describe, expect, it } from 'vitest'
import { noticeTimeIssue } from './noticeTime'

const values = (over: Record<string, string> = {}): Record<string, string> => ({
  return_memo_date: '2031-01-01', notice_date: '2031-01-31', ...over,
})
const today = '2031-03-01'

describe('the 30 days after the return memo', () => {
  it('day 29 is within time', () => {
    expect(noticeTimeIssue(values({ notice_date: '2031-01-30' }), today)).toBeNull()
  })

  it('day 30 is the last day, within time', () => {
    expect(noticeTimeIssue(values({ notice_date: '2031-01-31' }), today)).toBeNull()
  })

  it('day 31 is late, with the notice date and its last day', () => {
    expect(noticeTimeIssue(values({ notice_date: '2031-02-01' }), today))
      .toEqual({ kind: 'late', noticeDate: '2031-02-01', lastDay: '2031-01-31' })
  })

  it('counts over a month end', () => {
    const monthEnd = { return_memo_date: '2031-01-31', notice_date: '2031-03-02' }
    expect(noticeTimeIssue(monthEnd, today)).toBeNull()
    expect(noticeTimeIssue({ ...monthEnd, notice_date: '2031-03-03' }, today))
      .toEqual({ kind: 'late', noticeDate: '2031-03-03', lastDay: '2031-03-02' })
  })
})

describe('dates that cannot be right and missing dates', () => {
  it('names a date problem instead of counting', () => {
    expect(noticeTimeIssue(values({ notice_date: '2030-12-20' }), today))
      .toEqual({ kind: 'date_problem', problem: { key: 'notice_date', problem: 'before_earlier_step', than: 'return_memo_date' } })
  })

  it('says the time could not be checked with no notice date', () => {
    expect(noticeTimeIssue({ return_memo_date: '2031-01-01' }, today)).toEqual({ kind: 'unchecked' })
  })

  it('says the time could not be checked with no return memo or information date', () => {
    expect(noticeTimeIssue({ cheque_date: '2030-12-25', presentation_date: '2030-12-26' }, today))
      .toEqual({ kind: 'unchecked' })
  })
})
