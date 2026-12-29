// The case diary: the list of hearings kept with one draft (stream S4A, piece S4A-1).
//
// Today a draft holds one next date (DraftMeta.nextDate) and one short order note (DraftMeta.orderNote). This module
// adds a list of entries beside them, and the two stored values are never rewritten or moved: they stay in the meta,
// and the screen shows them as a first row of its own (diaryRows below). A draft that never keeps a diary therefore
// stores exactly what it stored before.
//
// Decisions taken here, and why:
//
// 1. An entry is a leaf of plain data: the date of hearing, the order in short, the next date, and three optional
//    lines (court or judge, and what is to be done). Every one of them is a client fact, so the list travels only
//    inside the matter body: with the draft to the advocate's own Drive, and into the encrypted backup. It is not a
//    field of PromptMatter, so it can never reach the relay or a model, and no printed part reads it, so it can never
//    reach the Word file. Pieces S4A-3 and S4A-4 prove both.
// 2. An entry is never destroyed by a removal. removeEntry sets removedAt and leaves the entry in the list as a
//    tombstone, because a device that never saw the removal would otherwise add the entry back at the next merge.
//    The screen hides tombstones (openEntries, diaryRows); undoRemove clears the stamp. Only the merge (caseDiaryMerge.ts)
//    may drop a tombstone, and only when the list is longer than MAX_DIARY_ENTRIES.
// 3. Every change restamps updatedAt. That stamp is the whole rule of the merge: the later change wins, so a list that
//    was changed twice is settled the same way on every device. A change that changes nothing keeps the array as it is
//    and stamps nothing, so an idle save never wins a merge against real text.
// 4. Nothing here reads a clock, invents a date or works one out. A next date is a value an entry names or nothing at
//    all, and no limitation date, period or interval is ever computed from a hearing date.
// 5. A stored list is read tolerantly (readDiary): a damaged entry is dropped, an unreadable date becomes no date, and
//    the read never throws. A field this build does not know is dropped. A damaged list never blocks opening a draft:
//    the body itself keeps the field, and matterOps gives this reader the field only (piece S4A-5).
// 6. Text is trimmed at both ends and cut to its limit, never refused, so a paste of a long order keeps the words the
//    advocate can see in the box. The cut never splits a surrogate pair.
import type { IsoDate, IsoDateTime } from './types'
import type {
  AddDiaryEntryFn, ChangeDiaryEntryFn, DiaryRowsFn, LastRemovedFn, OpenEntriesFn, ReadDiaryFn,
  RemoveDiaryEntryFn, UndoRemoveFn,
} from './signaturesS4A'
import { isIsoDate, isIsoDateTime } from './drafts'

/** The longest order note one entry keeps, the same limit the draft's own orderNote has. */
export const DIARY_NOTE_MAX = 280
/** The longest court or judge, or to do line one entry keeps. */
export const DIARY_TEXT_MAX = 120
/** The most entries one draft stores, tombstones included. addEntry throws at the limit, never drops a word. */
export const MAX_DIARY_ENTRIES = 200

/**
 * One hearing. Removed entries stay in the list with removedAt set: the merge needs them, and the screen never shows
 * them. `courtOrJudge` and `toDo` are optional lines, stored as '' when the advocate leaves them empty.
 */
export interface DiaryEntry {
  id: string
  hearingDate: IsoDate | null
  orderNote: string
  nextDate: IsoDate | null
  courtOrJudge: string
  toDo: string
  createdAt: IsoDateTime
  /** The stamp of the last change to this entry. The merge reads it and nothing else compares it. */
  updatedAt: IsoDateTime
  /** A tombstone: the entry was removed and is kept so that another device cannot add it back. */
  removedAt: IsoDateTime | null
}

/** What the advocate types for a new entry. Every field is required of the caller, empty where not known. */
export interface DiaryEntryInput {
  hearingDate: IsoDate | null
  orderNote: string
  nextDate: IsoDate | null
  courtOrJudge: string
  toDo: string
}

/** A change to one entry: only the fields named are replaced, the rest keep their stored value. */
export type DiaryEntryPatch = Partial<DiaryEntryInput>

/** The two values the draft already stores. Shown as the first row, read from the meta, never written back. */
export interface DiaryLegacy {
  nextDate: IsoDate | null
  orderNote: string
}

/** One row of the panel. The legacy row is a view only: it has no inputs, so nothing can rewrite the meta's values. */
export interface DiaryRow {
  id: string
  hearingDate: IsoDate | null
  orderNote: string
  nextDate: IsoDate | null
  courtOrJudge: string
  toDo: string
  /** True for the draft's own next date and note: shown first, read only, and the meta keeps those exact values. */
  legacy: boolean
}

/** The id of the legacy row. A stored entry carrying it is kept under a distinct id when read (readDiary). */
export const LEGACY_ROW_ID = 'legacy'

/** A stamp as an instant, because two stamps of one instant may be written differently. An odd stamp reads as 0. */
const timeOf = (value: IsoDateTime): number => {
  if (!isIsoDateTime(value)) return 0
  const ms = Date.parse(value)
  return Number.isNaN(ms) ? 0 : ms
}

/** The instant a stamp names, or 0 for no stamp at all. */
const timeOrZero = (value: IsoDateTime | null): number => (value === null ? 0 : timeOf(value))

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

const LAST_STAMP = Date.parse('9999-12-31T23:59:59.999Z')

/**
 * The stamp of a change to a stored entry: the clock's, but always later than the entry it was made from. That entry
 * may carry the stamp of a device whose clock runs ahead, and the merge would then take the old entry over this change,
 * bringing back a removed hearing.
 */
const stampAfter = (held: DiaryEntry, now: IsoDateTime): IsoDateTime => {
  const before = timeOf(held.updatedAt)
  // Past the year 9999 a stamp can't be read back, and the entry would be dropped with it.
  return before > Date.parse(now) && before < LAST_STAMP ? new Date(before + 1).toISOString() : now
}

/**
 * Text cut to its limit, and trimmed at both ends. The cut lands on a whole character: when the last place kept would
 * hold the first half of a surrogate pair, that place is left out instead, so no half of a character is ever stored.
 */
const limitText = (text: string, max: number): string => {
  const trimmed = text.trim()
  if (trimmed.length <= max) return trimmed
  const lastKept = trimmed.charCodeAt(max - 1)
  const end = lastKept >= 0xD800 && lastKept <= 0xDBFF ? max - 1 : max
  return trimmed.slice(0, end).trimEnd()
}

/** The text of a field the advocate types: trimmed and cut, and empty when the value it holds is not text. */
const cleanText = (value: unknown, max: number): string => (typeof value === 'string' ? limitText(value, max) : '')

/** A text read from storage is kept as it is: a read never rewrites the words the advocate saved. */
const readText = (value: unknown): string => (typeof value === 'string' ? value : '')

/** Only a real day is a date: 2026-02-30 and 2026-13-01 are not days, and year 0050 is. */
const dateOrNull = (value: unknown): IsoDate | null => (isIsoDate(value) ? value : null)

/** A stamp that names an instant, else null. */
const stampOrNull = (value: unknown): IsoDateTime | null => (isIsoDateTime(value) ? value : null)

/** A value that can hold fields, or null for a primitive or a list, which is never an entry. */
const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null

/** One entry of a stored list, with only the fields this build knows, or null when it cannot be read as one. */
const readEntry = (value: unknown): DiaryEntry | null => {
  const raw = asRecord(value)
  if (raw === null) return null
  const id = raw.id
  if (typeof id !== 'string' || id.trim() === '') return null
  const createdAt = stampOrNull(raw.createdAt)
  const updatedAt = stampOrNull(raw.updatedAt)
  // A stamp no merge could place is not read as a guess: the entry is dropped.
  if (createdAt === null || updatedAt === null) return null
  const removedAt = raw.removedAt === null || raw.removedAt === undefined
    ? null
    : stampOrNull(raw.removedAt) ?? updatedAt
  return {
    id,
    hearingDate: dateOrNull(raw.hearingDate),
    orderNote: readText(raw.orderNote),
    nextDate: dateOrNull(raw.nextDate),
    courtOrJudge: readText(raw.courtOrJudge),
    toDo: readText(raw.toDo),
    createdAt,
    updatedAt,
    removedAt,
  }
}

/** A read of one entry that a hostile stored value cannot stop: a field that throws drops that entry alone. */
const readEntrySafely = (value: unknown): DiaryEntry | null => {
  try {
    return readEntry(value)
  } catch {
    return null
  }
}

/** The caller's own list, kept as the contract asks when a change changes nothing. */
const sameList = (entries: readonly DiaryEntry[]): DiaryEntry[] => entries as DiaryEntry[]

/** The index of the one entry an id names, or -1. */
const indexOfId = (entries: readonly DiaryEntry[], id: string): number =>
  entries.findIndex((entry) => entry.id === id)

/** A copy of one entry with only the fields named replaced, so no stray stored key is carried along. */
const copyEntry = (entry: DiaryEntry, over: Partial<DiaryEntry>): DiaryEntry => ({
  id: entry.id,
  hearingDate: entry.hearingDate,
  orderNote: entry.orderNote,
  nextDate: entry.nextDate,
  courtOrJudge: entry.courtOrJudge,
  toDo: entry.toDo,
  createdAt: entry.createdAt,
  updatedAt: entry.updatedAt,
  removedAt: entry.removedAt,
  ...over,
})

/** The same entry as the list holds, field by field, so a patch that names its stored values changes nothing. */
const sameContent = (a: DiaryEntry, b: DiaryEntry): boolean =>
  a.hearingDate === b.hearingDate && a.orderNote === b.orderNote && a.nextDate === b.nextDate
  && a.courtOrJudge === b.courtOrJudge && a.toDo === b.toDo

/**
 * The list a stored field holds, in the order it is stored: a value that is not a list reads as no entries at all.
 * Unknown keys of an entry and a damaged entry are dropped, an unreadable date reads as no date, and an unreadable
 * removedAt reads as the entry's own updatedAt, so a damaged tombstone is never shown again as a live hearing.
 */
export const readDiary: ReadDiaryFn = (value) => {
  if (!Array.isArray(value)) return []
  const list: unknown[] = value
  const entries: DiaryEntry[] = []
  const seen = new Set<string>()
  for (const item of list) {
    if (entries.length >= MAX_DIARY_ENTRIES) break
    const entry = readEntrySafely(item)
    // The first of two entries with one id is kept, so one id never names two rows.
    if (entry === null || seen.has(entry.id)) continue
    seen.add(entry.id)
    entries.push(entry)
  }
  // A stored entry keeps its own id on read: the synthetic legacy row gets a non-colliding id in diaryRows.
  return entries
}

/** The entries the screen shows: the stored order, tombstones left out. */
export const openEntries: OpenEntriesFn = (entries) => entries.filter((entry) => entry.removedAt === null)

/**
 * Adds one entry. The id and the stamps come from the caller. The text is trimmed and cut to its limit and a date
 * that is not a real day is stored as no date. Throws 'diary is full' when the list already holds MAX_DIARY_ENTRIES.
 */
export const addEntry: AddDiaryEntryFn = (entries, input, now, newId) => {
  if (entries.length >= MAX_DIARY_ENTRIES) throw new Error('diary is full')
  const entry: DiaryEntry = {
    id: newId(),
    hearingDate: dateOrNull(input.hearingDate),
    orderNote: cleanText(input.orderNote, DIARY_NOTE_MAX),
    nextDate: dateOrNull(input.nextDate),
    courtOrJudge: cleanText(input.courtOrJudge, DIARY_TEXT_MAX),
    toDo: cleanText(input.toDo, DIARY_TEXT_MAX),
    createdAt: now,
    updatedAt: now,
    removedAt: null,
  }
  return [...entries, entry]
}

/**
 * A text field after a patch: the stored text when the patch does not name it, or names exactly the text already
 * stored, and the cleaned text otherwise.
 *
 * Why the second case matters: readDiary keeps a note written before the limit was set exactly as the advocate saved
 * it, whole. A screen that re-renders its box names that note back unchanged, and cutting it here would turn a
 * re-render into a real change: the advocate's own words would be lost and the idle save would win the next merge
 * against another device's real text. A value that is already stored is not a change, so it is kept as it is.
 * A text that was already longer than the limit may be edited and may get shorter, but it is never cut to the limit by a
 * small correction: only what goes past its own length is refused.
 */
const patchedText = (value: string | undefined, held: string, max: number): string =>
  value === undefined || value === held ? held : cleanText(value, Math.max(max, held.length))

/**
 * Changes the fields the patch names and restamps updatedAt. An empty patch changes nothing and returns the array as
 * it is, and so does a patch that names exactly the values already stored. Throws for an id this list does not hold
 * and for a removed entry: a stale screen never brings one back.
 */
export const changeEntry: ChangeDiaryEntryFn = (entries, id, patch, now) => {
  const index = indexOfId(entries, id)
  const held = index === -1 ? undefined : entries[index]
  if (held === undefined) throw new Error(`unknown diary entry: ${id}`)
  if (held.removedAt !== null) throw new Error(`diary entry is removed: ${id}`)
  const next: DiaryEntry = {
    id: held.id,
    hearingDate: patch.hearingDate === undefined ? held.hearingDate : dateOrNull(patch.hearingDate),
    orderNote: patchedText(patch.orderNote, held.orderNote, DIARY_NOTE_MAX),
    nextDate: patch.nextDate === undefined ? held.nextDate : dateOrNull(patch.nextDate),
    courtOrJudge: patchedText(patch.courtOrJudge, held.courtOrJudge, DIARY_TEXT_MAX),
    toDo: patchedText(patch.toDo, held.toDo, DIARY_TEXT_MAX),
    createdAt: held.createdAt,
    updatedAt: stampAfter(held, now),
    removedAt: null,
  }
  // Nothing named differs from what is stored: no word changed, so no stamp moves and no merge is won.
  if (sameContent(held, next)) return sameList(entries)
  const list = [...entries]
  list[index] = next
  return list
}

/** Removes one entry by stamping removedAt. Removing a removed entry changes nothing and returns the array as it is. */
export const removeEntry: RemoveDiaryEntryFn = (entries, id, now) => {
  const index = indexOfId(entries, id)
  const held = index === -1 ? undefined : entries[index]
  if (held === undefined) throw new Error(`unknown diary entry: ${id}`)
  if (held.removedAt !== null) return sameList(entries)
  const list = [...entries]
  const stamp = stampAfter(held, now)
  list[index] = copyEntry(held, { removedAt: stamp, updatedAt: stamp })
  return list
}

/** Brings one removed entry back by clearing removedAt. A live entry is left as it is. */
export const undoRemove: UndoRemoveFn = (entries, id, now) => {
  const index = indexOfId(entries, id)
  const held = index === -1 ? undefined : entries[index]
  if (held === undefined) throw new Error(`unknown diary entry: ${id}`)
  if (held.removedAt === null) return sameList(entries)
  const list = [...entries]
  list[index] = copyEntry(held, { removedAt: null, updatedAt: stampAfter(held, now) })
  return list
}

/**
 * The entry the last removal took away, while it can still be brought back: one step of undo, else null. Two removals
 * stamped in the same millisecond are settled by the later updatedAt, then by the id ascending, so the answer is one
 * answer and the same one on every run whatever order the list was stored in.
 */
export const lastRemoved: LastRemovedFn = (entries) => {
  let last: DiaryEntry | null = null
  for (const entry of entries) {
    if (entry.removedAt === null) continue
    if (last === null) {
      last = entry
      continue
    }
    const instant = timeOrZero(entry.removedAt) - timeOrZero(last.removedAt)
    const settled = instant !== 0 ? instant : timeOf(entry.updatedAt) - timeOf(last.updatedAt)
    const wins = settled !== 0 ? settled > 0 : byText(entry.id, last.id) < 0
    if (wins) last = entry
  }
  return last
}

/** A hearing date sorted newest first, and an entry with no date of hearing below every entry that has one. */
const byHearing = (a: DiaryEntry, b: DiaryEntry): number => {
  if (a.hearingDate === b.hearingDate) return 0
  if (a.hearingDate === null) return 1
  if (b.hearingDate === null) return -1
  return a.hearingDate < b.hearingDate ? 1 : -1
}

const byRow = (a: DiaryEntry, b: DiaryEntry): number =>
  byHearing(a, b) || timeOf(b.updatedAt) - timeOf(a.updatedAt) || byText(a.id, b.id)

/**
 * The rows of the panel, newest first: the legacy row first when the draft holds a next date or a note, then the live
 * entries by the date of hearing (a date before no date, later days first), then by updatedAt (later first), then by
 * id (ascending, so the order never depends on how a list was stored). A total order.
 */
export const diaryRows: DiaryRowsFn = (entries, legacy) => {
  const rows: DiaryRow[] = []
  const note = readText(legacy.orderNote)
  const nextDate = dateOrNull(legacy.nextDate)
  if (note.trim() !== '' || nextDate !== null) {
    const taken = new Set(entries.map((entry) => entry.id))
    let legacyId = LEGACY_ROW_ID
    let suffix = 2
    while (taken.has(legacyId)) {
      legacyId = `${LEGACY_ROW_ID}-${suffix}`
      suffix += 1
    }
    rows.push({
      id: legacyId, hearingDate: null, orderNote: note, nextDate, courtOrJudge: '', toDo: '', legacy: true,
    })
  }
  const live = entries.filter((entry) => entry.removedAt === null).sort(byRow)
  for (const entry of live) {
    rows.push({
      id: entry.id, hearingDate: entry.hearingDate, orderNote: entry.orderNote, nextDate: entry.nextDate,
      courtOrJudge: entry.courtOrJudge, toDo: entry.toDo, legacy: false,
    })
  }
  return rows
}
