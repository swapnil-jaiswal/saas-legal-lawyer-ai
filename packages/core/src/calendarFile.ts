// Hearing dates as a calendar file (piece N2). Pure: no I/O, no clock, no service. The dates arrive from the case
// diary or from the drafts list, `today` and the stamp arrive as parameters, and the text this file builds is the
// whole of what the browser saves. Nothing here reads the network, so the file is made in the browser and the
// advocate's calendar is never told anything by the app.
//
// Decisions, and why:
//
// 1. RFC 5545 as written: CRLF after every content line, a content line folded at 75 octets with a leading space on
//    the continuation, and text escaped for the backslash, the semicolon, the comma and the line break. The fold
//    counts octets, not characters, so a line of Devanagari is folded sooner, and a fold never splits a character.
// 2. An all day event is DTSTART;VALUE=DATE in the local date, with DTEND the day after: RFC 5545 makes the end
//    exclusive, so an event that ends on the same day would show on no calendar at all.
// 3. The UID is built from the draft id and the date alone, so importing the file a second time updates the same
//    events instead of adding them again. The id is opaque, so the UID names nobody, and it does not change when the
//    advocate chooses to show the party names.
// 4. The party names are opt in. Without the choice the summary carries the case reference alone: a calendar file can
//    sit on a shared phone, and the names of the parties are the advocate's client data.
// 5. A damaged item (an unreal date, a case that is not in the list, a stamp the reader cannot work out) is handled
//    before anything is written: an unreal date makes no event, an unknown case makes no event, and a stamp that is
//    not the ISO instant the app writes is refused rather than written as a wrong time.
import type { IsoDate, IsoDateTime } from './types'
import { isIsoDate } from './drafts'

/** The octet limit of one content line, the one RFC 5545 sets. */
export const FOLD_OCTETS = 75
/** The product id of the file: it names this app and nothing about the matter. */
export const CALENDAR_PRODID = '-//Arzi//Hearing dates//EN'
/** A reserved domain, so a UID can never name a mailbox that exists. */
export const UID_DOMAIN = 'arzi.invalid'

/** What a date in a draft is: a hearing, the next date the court gave, or the advocate's own due date. */
export type CalendarKind = 'hearing' | 'next_date' | 'due_date'

/** Whether the file shows the case reference alone, or the case reference and the party names. */
export type CalendarNameMode = 'case_reference' | 'parties'

/** Whether each event carries a reminder: none (the default), or one at 9:00 the day before, in the calendar's own
 *  time. An all-day event starts at midnight, so the alarm is 15 hours before its start. */
export type CalendarReminder = 'none' | 'day_before_9am'

/** The reminder's offset from the start of the all-day event. */
export const DAY_BEFORE_9AM_TRIGGER = '-PT15H'

/** One draft a file may be made for. `parties` is empty for a draft whose matter is not open, e.g. on the list. */
export interface CalendarCase {
  id: string
  /** The case number when the matter holds one, else the draft's title: the one line that names the case. */
  reference: string
  court: string | null
  parties: readonly string[]
}

/** One date of one draft, as the advocate ticked it. */
export interface CalendarDateItem {
  caseId: string
  date: IsoDate
  kind: CalendarKind
}

const KIND_WORDS: Readonly<Record<CalendarKind, string>> = {
  hearing: 'Hearing',
  next_date: 'Next date',
  due_date: 'Due date',
}

/** The alarm words for each kind of date, so a screen can name the kind in its own language. */
export type CalendarAlarmWords = Readonly<Record<CalendarKind, string>>

const pad = (n: number, width: number): string => String(n).padStart(width, '0')

/** The UTF-8 length of one code point, so a fold counts octets and never splits a character. */
const octetsOf = (char: string): number => {
  const code = char.codePointAt(0) ?? 0
  if (code < 0x80) return 1
  if (code < 0x800) return 2
  if (code < 0x10000) return 3
  return 4
}

/**
 * One content line as RFC 5545 writes it: folded at 75 octets, and every continuation line starts with one space,
 * which counts against the same 75. A line inside the limit is handed back unchanged.
 */
export const foldIcsLine = (line: string): string => {
  const out: string[] = []
  let current = ''
  let used = 0
  for (const char of line) {
    const bytes = octetsOf(char)
    if (used + bytes > FOLD_OCTETS) {
      out.push(current)
      current = ' '
      used = 1
    }
    current += char
    used += bytes
  }
  out.push(current)
  return out.join('\r\n')
}

/** The text of a value, escaped as RFC 5545 asks: the backslash first, then the semicolon, the comma and the break. */
export const escapeIcsText = (value: string): string =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n')

/** A part of a UID: the letters, digits, dot, underscore and hyphen the old UID allowed stay as they were, and every
 *  other character is encoded with an escape outside that set, so two ids never collapse and no old-safe spelling
 *  can collide with an escaped one. */
const uidPart = (value: string): string =>
  Array.from(value, (char) =>
    /^[A-Za-z0-9._-]$/.test(char) ? char : `~${char.codePointAt(0)?.toString(16) ?? '0'}~`).join('')

/**
 * The identity of one event: the draft it belongs to and the date it falls on. It stays the same in both name modes,
 * so a file saved again, with or without the party names, updates the event the calendar already holds.
 */
export const calendarUid = (caseId: string, date: IsoDate): string =>
  `${uidPart(caseId) || 'draft'}-${date.replace(/-/g, '')}@${UID_DOMAIN}`

/** The stamp RFC 5545 wants: the instant in UTC, seconds only. A value that is not one is refused. */
const icsStamp = (stamp: IsoDateTime): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d+)?Z$/.exec(stamp)
  if (match === null) {
    throw new RangeError('a calendar file needs an ISO instant in UTC as its stamp')
  }
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number) as
    [number, number, number, number, number, number]
  const at = new Date(0)
  at.setUTCFullYear(year, month - 1, day)
  at.setUTCHours(hour, minute, second, 0)
  if (at.getUTCFullYear() !== year || at.getUTCMonth() !== month - 1 || at.getUTCDate() !== day
    || at.getUTCHours() !== hour || at.getUTCMinutes() !== minute || at.getUTCSeconds() !== second) {
    throw new RangeError('a calendar file needs an ISO instant in UTC as its stamp')
  }
  return `${pad(year, 4)}${pad(month, 2)}${pad(day, 2)}T${pad(hour, 2)}${pad(minute, 2)}${pad(second, 2)}Z`
}

/** The same date as a calendar value: 20261224. */
const icsDate = (date: IsoDate): string => date.replace(/-/g, '')

/** The day after, on the calendar and in UTC, so a time zone never moves the end of an all day event. */
const nextDay = (date: IsoDate): IsoDate => {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number)
  const utc = new Date(Date.UTC(2000, month - 1, day))
  utc.setUTCFullYear(year)
  utc.setUTCDate(utc.getUTCDate() + 1)
  return `${pad(utc.getUTCFullYear(), 4)}-${pad(utc.getUTCMonth() + 1, 2)}-${pad(utc.getUTCDate(), 2)}`
}

const cleanNames = (parties: readonly string[]): string[] =>
  parties.map((name) => name.trim()).filter((name) => name !== '')

/** The one line a calendar shows for the event: the case reference, and the party names only when chosen. */
const summaryOf = (item: CalendarCase, mode: CalendarNameMode): string => {
  const reference = item.reference.trim()
  const names = mode === 'parties' ? cleanNames(item.parties) : []
  if (reference === '' && names.length === 0) return KIND_WORDS.hearing
  if (names.length === 0) return reference
  return reference === '' ? names.join(', ') : `${reference} (${names.join(', ')})`
}

/** What the event says inside: the kind of date, and the court when the draft names one. */
const descriptionOf = (item: CalendarDateItem, court: string | null): string => {
  const text = court === null || court === '' ? KIND_WORDS[item.kind] : `${KIND_WORDS[item.kind]}, ${court}`
  return text
}

/**
 * The whole file, as the browser saves it. Only the items whose date is a real date and whose case is in `cases`
 * make an event; one case and one date make one event. A file with no event is '' and is never saved: an empty
 * calendar import would be a mystery to the advocate who pressed the button.
 */
export const buildCalendar = (
  cases: readonly CalendarCase[],
  items: readonly CalendarDateItem[],
  mode: CalendarNameMode,
  stamp: IsoDateTime,
  reminder: CalendarReminder = 'none',
  alarmWords: CalendarAlarmWords = KIND_WORDS,
): string => {
  const stampText = icsStamp(stamp)
  const known = new Map(cases.map((item) => [item.id, item]))
  const seen = new Set<string>()
  const events: CalendarDateItem[] = []
  for (const item of items) {
    if (!isIsoDate(item.date)) continue
    const source = known.get(item.caseId)
    if (source === undefined) continue
    const key = `${item.caseId}\u0000${item.date}`
    if (seen.has(key)) continue
    seen.add(key)
    events.push(item)
  }
  if (events.length === 0) return ''
  const court = (id: string): string | null => {
    const value = known.get(id)?.court ?? ''
    return value.trim() === '' ? null : value.trim()
  }
  events.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1
    const left = known.get(a.caseId)?.reference ?? ''
    const right = known.get(b.caseId)?.reference ?? ''
    if (left !== right) return left < right ? -1 : 1
    return a.caseId < b.caseId ? -1 : a.caseId > b.caseId ? 1 : 0
  })
  const out: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${CALENDAR_PRODID}`,
    'CALSCALE:GREGORIAN',
  ]
  for (const item of events) {
    const source = known.get(item.caseId)
    if (source === undefined) continue
    out.push(
      'BEGIN:VEVENT',
      `UID:${calendarUid(item.caseId, item.date)}`,
      `DTSTAMP:${stampText}`,
      `DTSTART;VALUE=DATE:${icsDate(item.date)}`,
      `DTEND;VALUE=DATE:${icsDate(nextDay(item.date))}`,
      `SUMMARY:${escapeIcsText(summaryOf(source, mode))}`,
      `DESCRIPTION:${escapeIcsText(descriptionOf(item, court(item.caseId)))}`,
      // The alarm's own text is only the kind of date, in the words the caller gives (today's English when none
      // are). A calendar's alert usually shows the event's title (SUMMARY) instead, which holds the party names
      // only when the advocate chose them.
      ...(reminder === 'day_before_9am'
        ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `TRIGGER;RELATED=START:${DAY_BEFORE_9AM_TRIGGER}`,
            `DESCRIPTION:${escapeIcsText(alarmWords[item.kind])}`, 'END:VALARM']
        : []),
      'END:VEVENT',
    )
  }
  out.push('END:VCALENDAR')
  return out.map(foldIcsLine).map((line) => `${line}\r\n`).join('')
}

/**
 * The name of the saved file. It is made of the day and nothing of the matter: a file name shows on a lock screen
 * and in a download list, exactly where the party names must not appear unless the advocate chose them.
 */
export const calendarFileName = (today: IsoDate, single: boolean): string =>
  isIsoDate(today)
    ? `arzi-${single ? 'hearing-date' : 'hearing-dates'}-${today}.ics`
    : `arzi-${single ? 'hearing-date' : 'hearing-dates'}.ics`
