// The drafts list as a work tracker (piece N-7-tracker-core). Pure: no I/O, no clock; today arrives as a parameter.
import { DOC_KEY_PATTERN } from './doctype'
import type { DocTypeId } from './doctype'
import type { IsoDate } from './types'
import type {
  TrackerFilter,
  TrackerOptionsFn,
  TrackerRow,
  TrackerRowsFn,
  TrackedMeta,
  WeekViewFn,
} from './signaturesNext'
import { isIsoDate } from './drafts'
import { isSampleMatter } from './sampleCase'

// A draft saved before document types existed is a petition: that is what version 1 could produce.
const V1_DOC_TYPE: DocTypeId = 'petition'

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

const pad = (n: number, width: number): string => String(n).padStart(width, '0')

const asIsoDate = (utc: Date): IsoDate =>
  `${pad(utc.getUTCFullYear(), 4)}-${pad(utc.getUTCMonth() + 1, 2)}-${pad(utc.getUTCDate(), 2)}`

// Day arithmetic on YYYY-MM-DD strings stays in UTC, so a local time zone and a daylight saving change never move a
// date. Date.UTC reads the years 0 to 99 as 1900 to 1999, so the calendar is read on a leap year of the same cycle
// and the year is set afterwards, as isIsoDate does.
const addDays = (date: IsoDate, days: number): IsoDate => {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number)
  const utc = new Date(Date.UTC(2000, month - 1, day))
  utc.setUTCFullYear(year)
  utc.setUTCDate(utc.getUTCDate() + days)
  return asIsoDate(utc)
}

const weekdayOf = (date: IsoDate): number => {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number)
  const utc = new Date(Date.UTC(2000, month - 1, day))
  utc.setUTCFullYear(year)
  return utc.getUTCDay() // 0 is Sunday
}

// The Monday that opens the week holding the date: a Sunday belongs to the week that started the Monday before.
const mondayOf = (date: IsoDate): IsoDate => addDays(date, -((weekdayOf(date) + 6) % 7))

/** The nearer of the two dates a draft waits on, and only a real one; the v1 rule in drafts.ts. */
const dueOf = (meta: TrackedMeta): IsoDate | null => {
  const dates = [meta.dueDate, meta.nextDate].filter((d): d is IsoDate => typeof d === 'string' && isIsoDate(d))
  if (dates.length === 0) return null
  return dates.reduce((earliest, next) => (next < earliest ? next : earliest))
}

// A stored value that could never be a document type is shown as ONE fixed value, never as the version 1 petition: a
// draft of an unknown type is not a petition, and saying it is would print the wrong kind of filing on the screen. The
// unknown value is not offered as a filter option, so no advocate can filter the list down to a type they cannot name.
const UNKNOWN_DOC_TYPE: DocTypeId = 'unknown'
// A name that is a JavaScript prototype key is never a document type, whatever its letters look like.
const PROTOTYPE_KEYS = new Set(['__proto__', 'constructor'])

export const docTypeOf = (meta: TrackedMeta): DocTypeId => {
  const stored = typeof meta.docType === 'string' ? meta.docType : ''
  if (stored.trim() === '') return V1_DOC_TYPE
  return DOC_KEY_PATTERN.test(stored) && !PROTOTYPE_KEYS.has(stored) ? stored : UNKNOWN_DOC_TYPE
}

export const courtOf = (meta: TrackedMeta): string | null => {
  const court = typeof meta.court === 'string' ? meta.court.trim() : ''
  return court === '' ? null : court
}

const caseKey = (court: string): string => court.trim().toLowerCase()

// Deleted drafts are tombstones, and filed or archived ones are finished business: open means neither.
const isOpen = (meta: TrackedMeta): boolean =>
  !meta.deleted && !isSampleMatter(meta) && meta.status !== 'filed' && meta.status !== 'archived'

const isVisible = (meta: TrackedMeta, filter: TrackerFilter): boolean =>
  !meta.deleted && !isSampleMatter(meta) && (filter.status === undefined ? isOpen(meta) : meta.status === filter.status)

const rowOf = (meta: TrackedMeta, today: IsoDate | null): TrackerRow => {
  const due = dueOf(meta)
  return {
    meta,
    docType: docTypeOf(meta),
    court: courtOf(meta),
    due,
    // Nothing is overdue without a real day to compare against: an unreal today marks no row at all.
    overdue: due !== null && today !== null && due < today,
  }
}

// Urgent first, then the due date with the undated last, then the title, then the id. A total order, so the
// same list always comes out in the same order.
const compareRows = (a: TrackerRow, b: TrackerRow): number => {
  if (a.meta.urgent !== b.meta.urgent) return a.meta.urgent ? -1 : 1
  if (a.due !== b.due) {
    if (a.due === null) return 1
    if (b.due === null) return -1
    return byText(a.due, b.due)
  }
  return byText(a.meta.title, b.meta.title) || byText(a.meta.id, b.meta.id)
}

const courtWanted = (filter: TrackerFilter): string | null => {
  if (filter.court === undefined) return null
  const wanted = caseKey(filter.court)
  return wanted === '' ? null : wanted
}

// Both ends inclusive; a draft that waits on no date cannot fall inside a range. A bound that is not a real date
// filters nothing, the same way an absent one does.
const inDueRange = (due: IsoDate | null, filter: TrackerFilter): boolean => {
  const from = filter.dueFrom !== undefined && isIsoDate(filter.dueFrom) ? filter.dueFrom : null
  const to = filter.dueTo !== undefined && isIsoDate(filter.dueTo) ? filter.dueTo : null
  if (from === null && to === null) return true
  if (due === null) return false
  if (from !== null && due < from) return false
  if (to !== null && due > to) return false
  return true
}

// The one rule for an unreal `today`: it is read as no date at all, so neither function works a date out from it and no
// NaN ever reaches a row or a week. The caller's own dates are shown as they are stored.
const dayOrNull = (today: IsoDate): IsoDate | null => (isIsoDate(today) ? today : null)

export const trackerRows: TrackerRowsFn = (drafts, filter, today) => {
  const day = dayOrNull(today)
  const wantedCourt = courtWanted(filter)
  // filter and map always build a new array, so sorting it leaves the caller's list as it was.
  return drafts
    .filter((meta) => isVisible(meta, filter))
    .map((meta) => rowOf(meta, day))
    .filter((row) => filter.docType === undefined || row.docType === filter.docType)
    .filter((row) => wantedCourt === null || (row.court !== null && caseKey(row.court) === wantedCourt))
    .filter((row) => filter.urgentOnly !== true || row.meta.urgent)
    .filter((row) => inDueRange(row.due, filter))
    .sort(compareRows)
}

export const weekView: WeekViewFn = (drafts, today) => {
  const day = dayOrNull(today)
  // With no real today there is no week to show: its dates are empty rather than worked out, and no row is placed.
  const monday = day === null ? '' : mondayOf(day)
  const sunday = day === null ? '' : addDays(monday, 6)
  // Sorted once, so every day and the overdue list keep the tracker order without sorting again.
  const rows = drafts
    .filter((meta) => isOpen(meta))
    .map((meta) => rowOf(meta, day))
    .filter((row): row is TrackerRow & { due: IsoDate } => row.due !== null)
    .sort(compareRows)
  const days = Array.from({ length: 7 }, (_, offset) => {
    const date = day === null ? '' : addDays(monday, offset)
    // A draft stands on the day of each of its two dates, so a court date never leaves its day because the work
    // date is earlier. On the day of the later one the row carries that date, and is late only if that day has gone.
    const onDay = rows.flatMap((row) => {
      if (day === null) return []
      if (row.due === date) return [row]
      if (row.meta.dueDate !== date && row.meta.nextDate !== date) return []
      return [{ ...row, due: date, overdue: date < day }]
    })
    return { date, rows: onDay }
  })
  return { monday, sunday, overdue: rows.filter((row) => monday !== '' && row.due < monday), days }
}

export const trackerOptions: TrackerOptionsFn = (drafts) => {
  const docTypes = new Set<DocTypeId>()
  // Keyed without case so two spellings of one court are listed once, and the first spelling is the one kept.
  const courts = new Map<string, string>()
  for (const meta of drafts) {
    if (meta.deleted || isSampleMatter(meta)) continue
    // The unknown value is a display fallback, never a choice of the advocate's, so it is not offered.
    const docType = docTypeOf(meta)
    if (docType !== UNKNOWN_DOC_TYPE) docTypes.add(docType)
    const court = courtOf(meta)
    if (court === null) continue
    const key = court.toLowerCase()
    if (!courts.has(key)) courts.set(key, court)
  }
  return {
    docTypes: [...docTypes].sort(byText),
    courts: [...courts.values()].sort((a, b) => byText(a.toLowerCase(), b.toLowerCase()) || byText(a, b)),
  }
}
