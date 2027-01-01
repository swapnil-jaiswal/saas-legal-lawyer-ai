// Whether the notice under section 138 is within time, read from the rules.ts view: no day is counted here.
import type { IsoDate } from '../types'
import { isIsoDate } from '../drafts'
import { CHEQUE_DATE_SETTINGS, type ChequeDateProblem, type ChequeDateSettings, type ChequeDateValues } from './contract'
import { chequeDates } from './rules'

export type NoticeTimeIssue =
  /** The typed notice date is after the last day the rules give. */
  | { kind: 'late'; noticeDate: IsoDate; lastDay: IsoDate }
  /** The notice date is after the last day only when counted from the return memo: not certainly late. */
  | { kind: 'maybe_late'; noticeDate: IsoDate; lastDay: IsoDate }
  /** A typed date cannot be used, so the dates cannot be right. */
  | { kind: 'date_problem'; problem: ChequeDateProblem }
  /** The dates needed to check the notice time are not there. */
  | { kind: 'unchecked' }

const receiptKeys = ['notice_received_date', 'notice_return_date', 'notice_refusal_date'] as const

/**
 * The notice time, as the rules view gives it: late, a date that cannot be used, not enough dates, or null when the
 * notice is within time. The two dates of a late notice are the typed notice date and the last day.
 */
export const noticeTimeIssue = (values: ChequeDateValues, today: IsoDate,
  settings: ChequeDateSettings = CHEQUE_DATE_SETTINGS): NoticeTimeIssue | null => {
  const view = chequeDates(values, today, settings)
  const first = view.problems[0]
  if (first !== undefined) return { kind: 'date_problem', problem: first }
  const notice = view.steps.find((step) => step.id === 'notice')
  if (notice === undefined) return { kind: 'unchecked' }
  const typedNotice = (values.notice_date ?? '').trim()
  if (notice.day !== null && (notice.status === 'done_late' || view.warnings.includes('notice_planned_late'))) {
    const issue = { noticeDate: notice.doneOn ?? typedNotice, lastDay: notice.day }
    // Counted only from the return memo, the notice is not certainly late: it may be late, never out of time.
    return notice.counted?.returnMemoUsed === true ? { kind: 'maybe_late', ...issue } : { kind: 'late', ...issue }
  }
  if (notice.status === 'done_in_time') return null
  // A notice dated on or before the last day is in time, also when it is dated ahead.
  if (notice.day !== null && isIsoDate(typedNotice) && typedNotice <= notice.day) return null
  if (notice.day !== null) {
    // A receipt typed on or before the last day shows the notice was sent in time (rules.ts, not_shown).
    const receipt = receiptKeys.map((key) => (values[key] ?? '').trim())
      .find((day) => day !== '' && isIsoDate(day))
    if (receipt !== undefined && receipt <= notice.day) return null
  }
  return { kind: 'unchecked' }
}
