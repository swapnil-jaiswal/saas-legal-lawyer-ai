// Dates under section 138 of the Negotiable Instruments Act, 1881 and section 142. The shapes and the settings are
// in contract.ts. Days are counted on UTC calendar dates, so no local time zone can move a day.
import { isIsoDate } from '../drafts'
import type { IsoDate } from '../types'
import {
  CHEQUE_DATE_SETTINGS, CHEQUE_PERIODS, type ChequeDateKey, type ChequeDateProblem, type ChequeDateValues,
  type ChequeDatesFn, type ChequeStep, type ChequeStepId, type ChequeStepStatus,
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
 * The same day number in the later month, or its last day when that month is shorter: Bibi Salma Khatoon v. State
 * of Bihar (2001). monthEnd says which.
 */
export const addMonths = (date: IsoDate, n: number): { date: IsoDate; monthEnd: boolean } => {
  const [y, m, d] = parts(date)
  const index = m - 1 + n
  const year = y + Math.floor(index / 12)
  const month = index - Math.floor(index / 12) * 12
  const lastDay = utc(year, month + 1, 0).getUTCDate()
  return { date: iso(utc(year, month, Math.min(d, lastDay))), monthEnd: d > lastDay }
}

// Each date is checked against the nearest earlier one in this order that can be used.
const ORDER: readonly ChequeDateKey[] = ['cheque_date', 'presentation_date', 'return_memo_date', 'bank_information_date',
  'notice_date', 'notice_received_date']
// The notice may be dated later than today, and so may the cheque. The rest are things that have already happened.
const NOT_FUTURE: readonly ChequeDateKey[] = ['presentation_date', 'return_memo_date', 'bank_information_date',
  'notice_received_date']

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
    const earlier = ORDER.slice(0, index).reverse().find((k) => dates[k] !== undefined)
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
  const { noticeDays, payDays, presentMonths, complaintMonths } = CHEQUE_PERIODS
  const steps: ChequeStep[] = []
  // A row with no day shows no count, safe day or done date. Only present and notice can show a done date.
  const row = (id: ChequeStepId, day: IsoDate | null, needs: ChequeDateKey | null, count: Counted | null,
    done: IsoDate | null): ChequeStep => {
    const safeDay = day !== null && (id === 'notice' || id === 'complaint_by') && settings.safeDaysBefore > 0
      ? addDays(day, -settings.safeDaysBefore) : null
    const doneOn = day !== null && (id === 'present' || id === 'notice') ? done : null
    let status: ChequeStepStatus = 'missing'
    if (day !== null) {
      if (doneOn !== null) status = doneOn <= day ? 'done_in_time' : 'done_late'
      // The first day of a complaint is a start, not a last day, so it is never passed.
      else if (id === 'complaint_from') status = 'ahead'
      else if (today > day) status = 'passed'
      else status = safeDay !== null && today > safeDay ? 'near' : 'ahead'
    }
    return { id, day, safeDay, status, needs, counted: day === null ? null : count, doneOn,
      sunday: day !== null && isSunday(day) }
  }

  // Present: three calendar months from the date on the cheque, which is left out (s.138 proviso (a)).
  const cheque = dates.cheque_date
  const present = cheque === undefined ? null : addMonths(cheque, presentMonths)
  steps.push(row('present', present?.date ?? null, cheque === undefined ? 'cheque_date' : null,
    cheque === undefined || present === null ? null : counted('cheque_date', cheque, cheque, addDays(cheque, 1), present.monthEnd),
    dates.presentation_date ?? null))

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
  steps.push(row('notice', noticeDay, noticeNeeds,
    from === undefined ? null
      : counted(from.key, from.date, counts ? null : from.date, counts ? from.date : addDays(from.date, 1), false, from.memo),
    settings.noticeMustBe === 'received' ? (dates.notice_received_date ?? null)
      // A notice dated later than today can't have been sent yet, so its date shows nothing done.
      : dates.notice_date !== undefined && dates.notice_date <= today ? dates.notice_date : null))

  // Pay: 15 days from the day of receipt, which is left out (s.138 proviso (c)).
  // Complaint: the cause of action is the day after the 15 days end and the month runs from it (s.142(1)(b)).
  const received = dates.notice_received_date
  const receiptNeeds: ChequeDateKey | null = received === undefined ? 'notice_received_date' : null
  const payEnd = received === undefined ? null : addDays(received, payDays)
  const cause = payEnd === null ? null : addDays(payEnd, 1)
  const complaint = cause === null ? null : addMonths(cause, complaintMonths)
  steps.push(row('pay', payEnd, receiptNeeds,
    received === undefined ? null : counted('notice_received_date', received, received, addDays(received, 1)), null))
  steps.push(row('complaint_from', cause, receiptNeeds,
    received === undefined || payEnd === null || cause === null ? null
      : counted('notice_received_date', received, payEnd, cause), null))
  steps.push(row('complaint_by', complaint?.date ?? null, receiptNeeds,
    received === undefined || cause === null || complaint === null ? null
      : counted('notice_received_date', received, cause, addDays(cause, 1), complaint.monthEnd), null))
  return { steps, problems }
}
