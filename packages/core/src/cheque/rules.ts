// Dates under section 138 of the Negotiable Instruments Act, 1881 and section 142. The shapes and the settings are
// in contract.ts. Days are counted on UTC calendar dates, so no local time zone can move a day.
import { isIsoDate } from '../drafts'
import type { IsoDate } from '../types'
import {
  CHEQUE_DATE_SETTINGS, CHEQUE_PERIODS, NEW_VALIDITY_FROM, type ChequeDateKey, type ChequeDateProblem, type ChequeDateValues,
  type ChequeDatesFn, type ChequeHold, type ChequeStep, type ChequeStepId, type ChequeStepStatus, type ChequeWarning,
} from './contract'

type Counted = NonNullable<ChequeStep['counted']>

const parts = (date: IsoDate): [number, number, number] => [Number(date.slice(0, 4)), Number(date.slice(5, 7)),
  Number(date.slice(8, 10))]
// setUTCFullYear, not Date.UTC, which would read the years 0 to 99 as 1900 to 1999.
const utc = (y: number, m: number, d: number): Date => {
  const date = new Date(0)
  date.setUTCFullYear(y, m, d)
  return date
}
const iso = (date: Date): IsoDate =>
  [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()].map((n, i) => String(n).padStart(i === 0 ? 4 : 2, '0')).join('-')
const isSunday = (date: IsoDate): boolean => {
  const [y, m, d] = parts(date)
  return utc(y, m - 1, d).getUTCDay() === 0
}

export const addDays = (date: IsoDate, n: number): IsoDate => {
  const [y, m, d] = parts(date)
  return iso(utc(y, m - 1, d + n))
}

/**
 * The same day number in the later month, or its last day when that month is shorter. monthEnd says which.
 */
export const addMonths = (date: IsoDate, n: number): { date: IsoDate; monthEnd: boolean } => {
  const [y, m, d] = parts(date)
  const index = m - 1 + n
  const year = y + Math.floor(index / 12)
  const month = index - Math.floor(index / 12) * 12
  const lastDay = utc(year, month + 1, 0).getUTCDate()
  return { date: iso(utc(year, month, Math.min(d, lastDay))), monthEnd: d > lastDay }
}

// The last day of the month the date is in.
const monthLast = (date: IsoDate): IsoDate => {
  const [y, m] = parts(date)
  return iso(utc(y, m, 0))
}

// A month counted from the last day of a short month can also end on the last day of the later month (the
// disputedUntil of the contract). Null when both readings give one day, or the count does not start at a month end.
const laterReading = (start: IsoDate, end: { date: IsoDate; monthEnd: boolean }): IsoDate | null => {
  if (end.monthEnd || !addDays(start, 1).endsWith('-01')) return null
  return monthLast(end.date) === end.date ? null : monthLast(end.date)
}

// Each date is checked against the nearest earlier one in this order that can be used.
const ORDER: readonly ChequeDateKey[] = ['cheque_date', 'presentation_date', 'return_memo_date', 'bank_information_date',
  'notice_date', 'notice_received_date', 'notice_return_date', 'notice_refusal_date']
// The notice may be dated later than today, and so may the cheque. The rest are things that have already happened.
const NOT_FUTURE: readonly ChequeDateKey[] = ['presentation_date', 'return_memo_date', 'bank_information_date',
  'notice_received_date', 'notice_return_date', 'notice_refusal_date']

// A year outside these is a slip of the keyboard (0026 for 2026), and no day is counted from it.
const FIRST_YEAR = '1900'
const END_YEAR = '2200'

const typedOf = (values: ChequeDateValues, key: ChequeDateKey): string => (values[key] ?? '').trim()

// Only a date with no problem is kept, so an unusable date is never used anywhere.
const readDates = (values: ChequeDateValues, today: IsoDate):
  { dates: Partial<Record<ChequeDateKey, IsoDate>>; problems: ChequeDateProblem[] } => {
  const dates: Partial<Record<ChequeDateKey, IsoDate>> = {}
  const problems: ChequeDateProblem[] = []
  ORDER.forEach((key, index) => {
    const typed = typedOf(values, key)
    if (typed === '') return
    // The bank's information may be dated before the return memo: it is checked against the step before the memo.
    const earlier = ORDER.slice(0, index).reverse()
      .find((k) => {
        const pair = (key === 'notice_return_date' && k === 'notice_refusal_date')
          || (key === 'notice_refusal_date' && (k === 'notice_return_date' || k === 'notice_received_date'))
        return dates[k] !== undefined && !pair && (key !== 'bank_information_date' || k !== 'return_memo_date')
      })
    if (!isIsoDate(typed) || typed < FIRST_YEAR || typed >= END_YEAR) problems.push({ key, problem: 'not_a_date' })
    else if (NOT_FUTURE.includes(key) && typed > today) problems.push({ key, problem: 'after_today' })
    else if (earlier !== undefined && typed < (dates[earlier] ?? '')) problems.push({ key, problem: 'before_earlier_step', than: earlier })
    else dates[key] = typed
  })
  return { dates, problems }
}

const counted = (fromKey: ChequeDateKey, from: IsoDate, leftOut: IsoDate | null, firstDay: IsoDate, monthEnd = false,
  returnMemoUsed = false): Counted => ({ fromKey, from, leftOut, firstDay, monthEnd, returnMemoUsed })

export const chequeDates: ChequeDatesFn = (values, today, settings = CHEQUE_DATE_SETTINGS) => {
  const { dates, problems } = readDates(values, today)
  const { noticeDays, payDays, presentMonths, complaintMonths, complaintDays } = CHEQUE_PERIODS
  const steps: ChequeStep[] = []
  // A row with no day shows no count, safe day or done date. Only present and notice can show a done date.
  // disputedUntil is only for present and complaint_by; closesAfter is the last day a complaint can be filed on.
  const row = (id: ChequeStepId, day: IsoDate | null, needs: ChequeDateKey | null, count: Counted | null,
    done: IsoDate | null, extra: { disputedUntil?: IsoDate | null; closesAfter?: IsoDate | null } = {}): ChequeStep => {
    const safeDay = day !== null && (id === 'notice' || id === 'complaint_by') && settings.safeDaysBefore > 0
      ? addDays(day, -settings.safeDaysBefore) : null
    const disputedUntil = day !== null && (id === 'present' || id === 'complaint_by') ? extra.disputedUntil ?? null : null
    const doneOn = day !== null && (id === 'present' || id === 'notice') ? done : null
    let status: ChequeStepStatus = 'missing'
    if (day !== null) {
      if (doneOn !== null) {
        if (doneOn <= day) status = 'done_in_time'
        else status = disputedUntil !== null && doneOn <= disputedUntil ? 'done_disputed' : 'done_late'
      }
      // The first day of a complaint is a start, not a last day, so it is passed only when it is closed.
      else if (id === 'complaint_from') status = extra.closesAfter != null && today > extra.closesAfter ? 'closed' : 'ahead'
      else if (today > day) status = disputedUntil !== null && today <= disputedUntil ? 'disputed' : 'passed'
      else status = safeDay !== null && today > safeDay ? 'near' : 'ahead'
    }
    return { id, day, safeDay, status, needs, counted: day === null ? null : count, doneOn, disputedUntil,
      sunday: day !== null && isSunday(day) }
  }

  // Present: three calendar months from the date on the cheque, which is left out (s.138 proviso (a)). A cheque dated
  // before NEW_VALIDITY_FROM keeps the six months of the old proviso.
  const cheque = dates.cheque_date
  const presentPeriod = cheque !== undefined && cheque < NEW_VALIDITY_FROM ? CHEQUE_PERIODS.presentMonthsBefore : presentMonths
  const present = cheque === undefined ? null : addMonths(cheque, presentPeriod)
  steps.push(row('present', present?.date ?? null, cheque === undefined ? 'cheque_date' : null,
    cheque === undefined || present === null ? null : counted('cheque_date', cheque, cheque, addDays(cheque, 1), present.monthEnd),
    dates.presentation_date ?? null, { disputedUntil: cheque === undefined || present === null ? null : laterReading(cheque, present) }))

  // Notice: 30 days from the bank's information date, or from the return memo when the information date is empty
  // and the setting says so (s.138 proviso (b)). A typed date that can't be used never falls back.
  const info = dates.bank_information_date
  const memo = dates.return_memo_date
  const useMemo = info === undefined && typedOf(values, 'bank_information_date') === ''
    && settings.withoutInformationDate === 'return_memo'
  const from: { key: ChequeDateKey; date: IsoDate; memo: boolean } | undefined = info !== undefined
    ? { key: 'bank_information_date', date: info, memo: false }
    : useMemo && memo !== undefined ? { key: 'return_memo_date', date: memo, memo: true } : undefined
  const noticeNeeds: ChequeDateKey | null = from !== undefined ? null
    : useMemo && typedOf(values, 'return_memo_date') !== '' ? 'return_memo_date' : 'bank_information_date'
  const counts = settings.countInformationDay
  const noticeDay = from === undefined ? null : addDays(from.date, counts ? noticeDays - 1 : noticeDays)
  const received = dates.notice_received_date
  const returned = dates.notice_return_date
  const refusedDay = dates.notice_refusal_date
  const receiptDates: { key: ChequeDateKey; date: IsoDate }[] = []
  if (received !== undefined) receiptDates.push({ key: 'notice_received_date', date: received })
  if (returned !== undefined) receiptDates.push({ key: 'notice_return_date', date: returned })
  if (refusedDay !== undefined) receiptDates.push({ key: 'notice_refusal_date', date: refusedDay })
  let earliestReceipt: { key: ChequeDateKey; date: IsoDate } | undefined
  let latestReceipt: { key: ChequeDateKey; date: IsoDate } | undefined
  for (const item of receiptDates) {
    if (earliestReceipt === undefined || item.date < earliestReceipt.date) earliestReceipt = item
    if (latestReceipt === undefined || item.date > latestReceipt.date) latestReceipt = item
  }
  // Shown in time: the received date decides, else the refusal date; the return date only when neither is known.
  const receivedBy = received ?? refusedDay ?? returned
  const receiptDay = latestReceipt?.date
  const receiptKey: ChequeDateKey = latestReceipt?.key ?? 'notice_received_date'
  steps.push(row('notice', noticeDay, noticeNeeds,
    from === undefined ? null
      : counted(from.key, from.date, counts ? null : from.date, counts ? from.date : addDays(from.date, 1), false, from.memo),
    settings.noticeMustBe === 'received' ? (receivedBy ?? null)
      // A notice dated later than today can't have been sent yet, so its date shows nothing done.
      : dates.notice_date !== undefined && dates.notice_date <= today ? dates.notice_date : null))

  // Pay and the first day to file count 15 days from the latest receipt-side date, which is left out (s.138
  // proviso (c)). The complaint last day counts from the earliest of them, leaving that day out too: 15 days,
  // then the cause of action on the next day, then the earlier of 30 days and one calendar month (s.142(1)(b)).
  // No day is added for a court vacation.
  const badReceipt = problems.find((problem) => problem.key === 'notice_received_date'
    || problem.key === 'notice_return_date' || problem.key === 'notice_refusal_date')?.key
  const receiptNeeds: ChequeDateKey | null = receiptDay === undefined
    ? badReceipt ?? 'notice_received_date' : null
  const payEnd = receiptDay === undefined ? null : addDays(receiptDay, payDays)
  const cause = payEnd === null ? null : addDays(payEnd, 1)
  const complaintBase = earliestReceipt === undefined ? null : addDays(earliestReceipt.date, payDays + 1)
  const month = complaintBase === null ? null : addMonths(complaintBase, complaintMonths)
  const thirty = complaintBase === null ? null : addDays(complaintBase, complaintDays)
  const complaint = month === null || thirty === null ? null
    : thirty < month.date ? { date: thirty, monthEnd: false } : month
  // The calendar-month day (cause day left out), including its month-end reading, is the later day to be watched
  // whatever the 30-day limit says. The earlier day stays the last day to rely on.
  const monthDay = complaint === null || month === null ? null : month.date
  const monthLater = complaintBase === null || month === null ? null : laterReading(complaintBase, month)
  const laterDay = monthLater !== null && (monthDay === null || monthLater > monthDay) ? monthLater : monthDay
  const complaintUntil = laterDay === null || complaint === null || laterDay <= complaint.date ? null : laterDay
  // Any receipt-side date, a refusal included, can leave the first day after the last day: the days cannot both be
  // right, so show no firm complaint days and ask for the dates to be checked. A refusal notice keeps its own
  // warning (notice_refusal_no_day) as well.
  const complaintOrder = cause !== null && complaint !== null && cause > complaint.date
  steps.push(row('pay', payEnd, receiptNeeds,
    receiptDay === undefined ? null : counted(receiptKey, receiptDay, receiptDay, addDays(receiptDay, 1)), null))
  steps.push(row('complaint_from', complaintOrder ? null : cause, complaintOrder ? null : receiptNeeds,
    receiptDay === undefined || payEnd === null || cause === null || complaintOrder ? null
      : counted(receiptKey, receiptDay, payEnd, cause), null,
    { closesAfter: complaint === null ? null : complaintUntil ?? complaint.date }))
  steps.push(row('complaint_by', complaintOrder ? null : complaint?.date ?? null, complaintOrder ? null : receiptNeeds,
    earliestReceipt === undefined || complaintBase === null || complaint === null || complaintOrder ? null
      : counted(earliestReceipt.key, earliestReceipt.date, complaintBase, addDays(complaintBase, 1), complaint.monthEnd), null,
    { disputedUntil: complaintOrder ? null : complaintUntil }))

  // What holds back the pay and complaint rows, the worst first (see ChequeHold). A late step is certain; a notice
  // counted from the return memo, or a presentation on a disputed day, is only doubtful. A limit that has passed
  // with no typed date to show the step was done is not_shown. A usable return memo or information date on or
  // before the last day to present shows that the cheque was presented in time.
  const presentRow = steps.find((step) => step.id === 'present')
  const noticeRow = steps.find((step) => step.id === 'notice')
  const presentLast = presentRow?.disputedUntil ?? presentRow?.day ?? null
  const noticeLast = noticeRow?.day ?? null
  const shownBy = (last: IsoDate | null): boolean => last !== null && [memo, info].some((date) => date !== undefined && date <= last)
  const presentedByThen = shownBy(presentLast)
  // Shown only by a disputed day: as doubtful as a presentation typed on that day.
  const presentDisputed = presentRow?.doneOn === null && presentRow.status !== 'ahead' && presentedByThen && !shownBy(presentRow.day)
  // A receipt date that was typed but cannot be used is unknown, not absent: it never makes the notice look unsent.
  const receiptUnusable = problems.some((problem) => problem.key === 'notice_received_date'
    || problem.key === 'notice_return_date' || problem.key === 'notice_refusal_date')
  const noticeShownInTime = noticeLast !== null
    && (receiptUnusable || (receivedBy !== undefined && receivedBy <= noticeLast))
  const certainlyLate = presentRow?.status === 'done_late'
    || (noticeRow?.status === 'done_late' && noticeRow.counted?.returnMemoUsed !== true)
  const doubtful = noticeRow?.status === 'done_late' || presentRow?.status === 'done_disputed' || presentDisputed
  const notShown = (presentRow?.status === 'passed' && !presentedByThen) || (noticeRow?.status === 'passed' && !noticeShownInTime)
  // A date that can't be used holds the rows too, since a day counted from a wrong date can't be relied on. That
  // includes a receipt-side date: another usable receipt date must not keep a firm day beside a wrong one.
  const dateProblem = problems.length > 0
  const hold: ChequeHold | null = certainlyLate ? 'late' : dateProblem ? 'date_problem'
    : doubtful ? 'maybe_late' : notShown ? 'not_shown' : null
  // The hold that a date problem stands in front of, so the box can still say it (see ChequeDatesView).
  const heldAlso: 'maybe_late' | 'not_shown' | null = hold !== 'date_problem' ? null
    : doubtful ? 'maybe_late' : notShown ? 'not_shown' : null

  // Warnings: a typed date that is used, with something to check first.
  const warnings: ChequeWarning[] = []
  if (info !== undefined && memo !== undefined && info < memo) warnings.push('information_before_memo')
  if (dates.notice_date !== undefined && dates.notice_date > today && noticeLast !== null && dates.notice_date > noticeLast) {
    warnings.push('notice_planned_late')
  }
  if (complaintOrder) warnings.push('receipt_dates_order')
  if (refusedDay !== undefined && complaint !== null && cause !== null) {
    const days = (Date.parse(complaint.date) - Date.parse(cause)) / 86400000
    if (days < 0) warnings.push('notice_refusal_no_day')
    else if (days <= 3) warnings.push('notice_refusal_few_days')
  }
  return { steps, problems, hold, heldAlso, warnings }
}
