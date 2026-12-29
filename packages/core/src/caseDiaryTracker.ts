// The next date rule of the case diary (piece S4A-3). Pure: no I/O, no clock, no date arithmetic.
//
// A draft's tracker row, its due list and the week read DraftMeta.nextDate and nothing else. So the diary does not add
// rows anywhere: it fills that one value, and every matter still stands in the lists exactly once however many hearings
// its diary holds. This module says which value the meta should hold, and the caller writes it (piece S4A-5).
//
// The latest next date: among the live entries that name a next date, the one whose date of hearing is the latest,
// and the next date that entry names. An entry with no date of hearing ranks below every entry with one; two entries
// with the same date of hearing are settled by the later updatedAt, then the id ascending, so the answer never depends
// on how the list was stored. When no live entry names a next date the answer is no date at all.
//
// Who owns the value (DiaryMetaNextDate.nextDateFrom):
//   'diary'        the diary fills it, and keeps it current: when the diary no longer names a next date the value is
//                  cleared, with the same marker, so the field never keeps a day the diary has forgotten.
//   'advocate'     the advocate set it by hand, so the diary never touches it, even while it is empty.
//   absent         the advocate owns it when it holds a date: that is a draft saved before this feature, whose next
//                  date the advocate typed. It is the diary's to fill only while it is empty.
//
// Nothing else is ever written: not the due date, not the order note, not the document type. And no date is worked out:
// a next date is a value an entry names, never a hearing date plus an interval, and no limitation date is computed
// anywhere in this stream.
import type { IsoDate } from './types'
import type { DiaryEntry } from './caseDiary'
import type { DiaryMetaNextDate, DiaryNextDateFn, NextDatePatchFn } from './signaturesS4A'
import { isIsoDate, isIsoDateTime } from './drafts'

// Plain code point order, never a locale's: the order of two ids must be the same on every device.
const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

// A tombstone keeps its place in the list (caseDiary.ts), and any stamp that is not a value reads as one too, so a
// damaged removal never shows a removed hearing as the latest one again.
const isLive = (entry: DiaryEntry): boolean => {
  const removed = entry.removedAt as unknown
  return removed === null || removed === undefined || removed === ''
}

// A date is a value the entry names and nothing else: an unreadable one is no date at all, and never a day to guess at.
const ownDate = (value: unknown): IsoDate | null => (isIsoDate(value) ? value : null)

// The stamp of the last change, as an instant. A stamp this build cannot read ranks below every real one, and two
// unreadable stamps rank as equal, so the id settles them and the answer stays the same on every run.
const stampOf = (entry: DiaryEntry): number => {
  const stamp = isIsoDateTime(entry.updatedAt) ? Date.parse(entry.updatedAt) : Number.NaN
  return Number.isFinite(stamp) ? stamp : Number.NEGATIVE_INFINITY
}

// True when `a` outranks `b` as the latest hearing: a hearing outranks no hearing, a later hearing outranks an earlier
// one, then the later stamp, then the smaller id. A total order, so no two live entries ever tie.
const outranks = (a: DiaryEntry, b: DiaryEntry): boolean => {
  const hearingA = ownDate(a.hearingDate)
  const hearingB = ownDate(b.hearingDate)
  if (hearingA !== hearingB) {
    if (hearingA === null) return false
    if (hearingB === null) return true
    return hearingA > hearingB
  }
  const stampA = stampOf(a)
  const stampB = stampOf(b)
  if (stampA !== stampB) return stampA > stampB
  return byText(String(a.id), String(b.id)) < 0
}

/** The next date the diary names, or null when no live entry names one. No interval is ever added to a hearing date. */
export const diaryNextDate: DiaryNextDateFn = (entries) => {
  // A field this build cannot read reads as an empty diary: a damaged list is dropped, never thrown over.
  if (!Array.isArray(entries)) return null
  let best: DiaryEntry | null = null
  let answer: IsoDate | null = null
  for (const entry of entries) {
    if (entry === null || typeof entry !== 'object' || !isLive(entry)) continue
    const next = ownDate(entry.nextDate)
    // The entry names no next date, so it has nothing to say about the value, whatever its hearing date is.
    if (next === null) continue
    if (best === null || outranks(entry, best)) {
      best = entry
      answer = next
    }
  }
  return answer
}

/**
 * What the caller should write to the meta, or null when the meta already holds it. Never returns a due date, an order
 * note or any other field, so a draft's tracker row and its due date keep the rule they always had.
 */
export const nextDatePatch: NextDatePatchFn = (meta, entries) => {
  // A meta this build cannot read is left alone: no value is invented for a draft that did not load.
  if (meta === null || typeof meta !== 'object') return null
  const held = ownDate((meta as DiaryMetaNextDate).nextDate)
  const wanted = diaryNextDate(entries)
  // Only this exact word makes the diary the owner; 'Diary', ' diary', 'diary ' and true all mean the advocate's own
  // date, and so does a marker this build does not know.
  if (meta.nextDateFrom === 'diary') {
    return held === wanted ? null : { nextDate: wanted, nextDateFrom: 'diary' }
  }
  // A marker present at all, other than the diary's word, says the advocate owns the value: the diary never touches it,
  // not even an empty one, because the advocate cleared it on purpose.
  if (meta.nextDateFrom !== undefined) return null
  // A draft saved before this feature carries no marker: it owns a date it holds, and the diary fills it only while it
  // is empty, and only when the diary names a date. An empty diary leaves it empty instead of stamping a marker on
  // nothing.
  if (held !== null || wanted === null) return null
  return { nextDate: wanted, nextDateFrom: 'diary' }
}
