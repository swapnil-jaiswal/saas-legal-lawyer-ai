// Dates under section 138 of the Negotiable Instruments Act, 1881: the shapes and the settings. Pure: no I/O, no
// clock, no AI. The rules are in rules.ts. The tool is off until a lawyer has answered the marked questions below.
import type { IsoDate } from '../types'

/**
 * LAWYER TO CONFIRM. None of these four is settled law here: each is a cautious default, kept in one place so that
 * the lawyer's answer changes one line. Do not repeat any of them in the rules or in a screen.
 */
export interface ChequeDateSettings {
  /** Question 1: does the day the bank's information came count as day 1 of the 30? Default: no, it is left out. */
  countInformationDay: boolean
  /** Question 1: must the notice be sent within the 30 days, or received within them? Default: sent. */
  noticeMustBe: 'sent' | 'received'
  /** Question 3: the last safe day is this many days before the last day. 0 shows no last safe day. */
  safeDaysBefore: number
  /** Question 4: with no information date typed, count from the return memo (the earlier day), or ask for the date. */
  withoutInformationDate: 'return_memo' | 'ask'
}

// Unclaimed notice: the 15 days start on the day it came back (notice_return_date). Refused notice: the earliest day
// to file is waited out from the day it came back (notice_return_date), and the last day comes from the cause of
// action on the refusal view (notice_refusal_date): leave out the refusal day, 15 days, cause the next day, then
// the earlier of 30 days and one calendar month.
export const CHEQUE_DATE_SETTINGS: ChequeDateSettings = {
  countInformationDay: false,
  noticeMustBe: 'sent',
  safeDaysBefore: 3,
  withoutInformationDate: 'return_memo',
}

/**
 * The periods. Present: proviso (a) to s.138 with the RBI circular of 4 November 2011. Notice: proviso (b).
 * A cheque dated before NEW_VALIDITY_FROM keeps the six months of proviso (a) itself (presentMonthsBefore).
 * Pay: proviso (c). Complaint: s.142(1)(b), the earlier of 30 days and one calendar month from the day the cause
 * of action arises.
 */
export const NEW_VALIDITY_FROM: IsoDate = '2012-04-01'
// The complaint last day is the earlier of 30 days and one calendar month from the cause of action. No day is added
// for a court vacation.
export const CHEQUE_PERIODS = { presentMonths: 3, presentMonthsBefore: 6, noticeDays: 30, payDays: 15,
  complaintDays: 30, complaintMonths: 1 } as const

/** The keys in matter.dateValues. The first four are the notice's own date fields; the last two belong to this box. */
export type ChequeDateKey = 'cheque_date' | 'presentation_date' | 'return_memo_date' | 'notice_date'
  | 'bank_information_date' | 'notice_received_date' | 'notice_return_date' | 'notice_refusal_date'
export const CHEQUE_BOX_KEYS = ['bank_information_date', 'notice_received_date'] as const satisfies readonly ChequeDateKey[]
/** The two keys for a notice that came back unclaimed or was refused. */
export const CHEQUE_RETURN_KEYS = ['notice_return_date', 'notice_refusal_date'] as const satisfies readonly ChequeDateKey[]

/** The typed values as the matter holds them: any string, or nothing. Spaces around a date are ignored. */
export type ChequeDateValues = Readonly<Record<string, string>>

export type ChequeStepId = 'present' | 'notice' | 'pay' | 'complaint_from' | 'complaint_by'

/**
 * Why a typed date can't be used. A row that rests on such a date shows no day at all.
 * - not_a_date: not a real calendar date, or a year before 1900 or after 2199 (a slip of the keyboard).
 * - after_today: the bank's information, the return memo, the presentation or the receipt can't be in the future.
 *   The date on the cheque and the date of the notice may be.
 * - before_earlier_step: earlier than the date of the step it must follow (named in `than`).
 */
export interface ChequeDateProblem {
  key: ChequeDateKey
  problem: 'not_a_date' | 'after_today' | 'before_earlier_step'
  than?: ChequeDateKey
}

/**
 * - missing: a date is not typed (`needs`) or can't be used; no day is shown.
 * - ahead: today is on or before the last safe day (or the last day when there is no safe day).
 * - near: after the last safe day and on or before the last day.
 * - passed: today is after the last day and no typed date shows that the step was done.
 * - disputed: today is after `day` and on or before `disputedUntil` (see there). done_disputed: the typed date is.
 * - closed: only on complaint_from, once the last day to complain (and its disputedUntil) has passed.
 * - done_in_time, done_late: a typed date shows when the step was done (present and notice only).
 */
export type ChequeStepStatus = 'missing' | 'ahead' | 'near' | 'passed' | 'done_in_time' | 'done_late'
  | 'disputed' | 'done_disputed' | 'closed'

export interface ChequeStep {
  id: ChequeStepId
  /** The day to show, or null when a date it needs is missing or can't be used. */
  day: IsoDate | null
  /** The last safe day: only on `notice` and `complaint_by`, and only when safeDaysBefore is above 0. */
  safeDay: IsoDate | null
  status: ChequeStepStatus
  /** The date to type or correct first when `day` is null, else null. */
  needs: ChequeDateKey | null
  /** How it was counted, for the row that opens. Null when `day` is null. */
  counted: {
    /** The typed date the count rests on. */
    fromKey: ChequeDateKey
    from: IsoDate
    /** The day left out of the count, or null when the first day counts. For the complaint: the cause of action. */
    leftOut: IsoDate | null
    /** The first day that counts. */
    firstDay: IsoDate
    /** True when the month the count ends in has no such day, so its last day is used. */
    monthEnd: boolean
    /** True when the information date is empty and the return memo date stands in for it. */
    returnMemoUsed: boolean
  } | null
  /** The typed date that shows the step was done, else null. */
  doneOn: IsoDate | null
  /**
   * A month counted from the last day of a short month (28 or 29 February, 30 April, 30 June, 30 September, 30 November)
   * can be read as ending on
   * the same day number (`day`) or on the last day of the later month. This is that later day, or null when both
   * readings give one day. LAWYER TO CONFIRM which one holds; until then a day between the two is never called late.
   * Only on present and complaint_by.
   */
  disputedUntil: IsoDate | null
  /** True when `day` is a Sunday (the screen then mentions s.10 of the General Clauses Act on the complaint row). */
  sunday: boolean
}

/**
 * Why the pay and complaint rows can't be relied on, the worst first:
 * - late: the cheque was presented late, or the notice was sent late.
 * - date_problem: a typed date can't be used (see ChequeDateProblem), including a receipt-side date.
 * - maybe_late: the notice is late only if counted from the return memo (the information date is blank), or the
 *   cheque was presented on a disputed day (disputedUntil).
 * - not_shown: the last day to present or to send the notice has passed and no typed date shows it was done. A typed
 *   receipt on or before the notice's last day shows that the notice was sent in time.
 */
export type ChequeHold = 'late' | 'date_problem' | 'maybe_late' | 'not_shown'

/** A typed date that is used, with something to check first. */
export type ChequeWarning =
  /** The bank's information (an SMS, say) is dated before the return memo. It is accepted and counted from. */
  | 'information_before_memo'
  /** The notice is dated later than today and after its last day. */
  | 'notice_planned_late'
  /** The two counts for a refused notice leave no day safe on both views, so the advocate must decide. */
  | 'notice_refusal_no_day'
  /** A refused notice leaves only a few days (three or fewer) to file the complaint. */
  | 'notice_refusal_few_days'
  /** The first day to file is after the last day, so the receipt-side dates need checking. */
  | 'receipt_dates_order'

export interface ChequeDatesView {
  steps: readonly ChequeStep[]
  problems: readonly ChequeDateProblem[]
  hold: ChequeHold | null
  /** The hold that a date_problem stands in front of: maybe_late or not_shown. Null in every other case. */
  heldAlso: 'maybe_late' | 'not_shown' | null
  warnings: readonly ChequeWarning[]
}

export type ChequeDatesFn = (values: ChequeDateValues, today: IsoDate, settings?: ChequeDateSettings) => ChequeDatesView
