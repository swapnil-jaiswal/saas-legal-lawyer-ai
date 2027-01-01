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

  // Decision: a notice dated beyond the last day when counted only from the return memo is may-be-late, never
  // certainly late; a truly late notice stays late.
  it('day 31 is may-be-late when counted only from the return memo', () => {
    expect(noticeTimeIssue(values({ notice_date: '2031-02-01' }), today))
      .toEqual({ kind: 'maybe_late', noticeDate: '2031-02-01', lastDay: '2031-01-31' })
  })

  it('counts over a month end', () => {
    const monthEnd = { return_memo_date: '2031-01-31', notice_date: '2031-03-02' }
    expect(noticeTimeIssue(monthEnd, today)).toBeNull()
    expect(noticeTimeIssue({ ...monthEnd, notice_date: '2031-03-03' }, today))
      .toEqual({ kind: 'maybe_late', noticeDate: '2031-03-03', lastDay: '2031-03-02' })
  })

  // Reviewer input: return memo only, notice beyond its last day is may-be-late; with the information date
  // filled the same late notice stays late.
  it('calls a return-memo-only late notice may-be-late and a truly late notice late', () => {
    const counted = { return_memo_date: '2026-10-01', bank_information_date: '', notice_date: '2026-11-05' }
    expect(noticeTimeIssue(counted, '2026-12-01'))
      .toEqual({ kind: 'maybe_late', noticeDate: '2026-11-05', lastDay: '2026-10-31' })
    const late = { return_memo_date: '2026-10-01', bank_information_date: '2026-10-01', notice_date: '2026-11-05' }
    expect(noticeTimeIssue(late, '2026-12-01'))
      .toEqual({ kind: 'late', noticeDate: '2026-11-05', lastDay: '2026-10-31' })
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
