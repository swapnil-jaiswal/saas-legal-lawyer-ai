// Due list, list ordering, metadata validation and the sync merge for drafts.
import type { DraftMeta, DraftRecord, DeviceId, IsoDate, IsoDateTime, MergeResult, NextDateFrom } from './types'
import type { BumpVersionFn, DueListFn, MergeDraftsFn, SortDraftsFn, ValidateMetaFn } from './signatures'
import type { DiaryMetaNextDate } from './signaturesS4A'
import type { DiaryEntry } from './caseDiary'
import type { ReadingRecord } from './reading/contract'
import { sanitizeReadings } from './reading/readingResult'
import { sha256Mark } from './hash'
import { readDiary } from './caseDiary'
import { mergeDiary } from './caseDiaryMerge'
import { nextDatePatch } from './caseDiaryTracker'
import { validateMarginOverride } from './margins'

export const ORDER_NOTE_MAX = 280

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
// A draft's own stamps keep milliseconds at most: Date.parse drops anything finer, so a finer stamp would
// compare as the same instant. A backup's export time has no such use and is checked by isIsoTimestamp.
const ISO_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?Z$/
const ISO_TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?Z$/

/** The earliest year a date box and the store accept. */
export const DATE_MIN = '1000-01-01'

/**
 * A date box value this app can store: empty clears the date, anything else must be a real four-digit-year date
 * no earlier than 1000-01-01. The form and the store share this one check, so they agree on what a date is.
 */
export const goodDate = (value: unknown): boolean =>
  typeof value === 'string' && (value === '' || (isIsoDate(value) && value >= DATE_MIN))

/**
 * A stored draft date that is not one this app stores: an empty string, anything but a real four-digit-year date
 * from 1000-01-01, or a missing key (an old draft saved before the key was kept), which is repaired to null. The same
 * check the form, the store, the import, the sync and the export use.
 */
export const badStoredDate = (value: unknown): boolean =>
  value !== null && (value === '' || !goodDate(value))

/**
 * A copy of a draft whose dueDate or nextDate is not a stored date, including a missing key, set to null; the same
 * record when both are fine. The input is never changed.
 */
export const clearBadDraftDates = (draft: DraftRecord): DraftRecord => {
  const meta = draft.meta as unknown as Record<string, unknown>
  const dueBad = badStoredDate(meta.dueDate)
  const nextBad = badStoredDate(meta.nextDate)
  if (!dueBad && !nextBad) return draft
  return {
    ...draft,
    meta: {
      ...draft.meta,
      ...(dueBad ? { dueDate: null } : {}),
      ...(nextBad ? { nextDate: null } : {}),
    },
  } as DraftRecord
}

export const isIsoDate = (value: unknown): value is IsoDate => {
  if (typeof value !== 'string') return false
  const match = ISO_DATE.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  // Date.UTC reads the years 0 to 99 as 1900 to 1999, so the calendar is read on a leap year of the same
  // 400-year cycle and the year is set afterwards: 0050 is year 50, and February keeps its real length.
  const utc = new Date(Date.UTC(2000, month - 1, day))
  utc.setUTCFullYear(year)
  return utc.getUTCFullYear() === year && utc.getUTCMonth() === month - 1 && utc.getUTCDate() === day
}

/** A clock time that exists: a day has no hour 24 and no minute 60. */
const isRealClockTime = (hour: string, minute: string, second: string): boolean =>
  Number(hour) <= 23 && Number(minute) <= 59 && Number(second) <= 59

const matchesExactInstant = (match: RegExpExecArray): boolean => {
  const [, year = '', month = '', day = '', hour = '', minute = '', second = ''] = match
  return isIsoDate(`${year}-${month}-${day}`) && isRealClockTime(hour, minute, second)
}

export const isIsoDateTime = (value: unknown): value is IsoDateTime => {
  if (typeof value !== 'string') return false
  const match = ISO_DATE_TIME.exec(value)
  // The date and the time must both exist in the calendar: 2031-02-30 and 24:00 are not instants.
  return match !== null && matchesExactInstant(match)
}

/** A backup's export time: any number of fraction digits, and a date and time that exist in the calendar. */
export const isIsoTimestamp = (value: unknown): value is IsoDateTime => {
  if (typeof value !== 'string') return false
  const match = ISO_TIMESTAMP.exec(value)
  return match !== null && matchesExactInstant(match)
}

// YYYY-MM-DD strings sort and compare as dates, so day arithmetic stays in UTC.
const addDays = (date: IsoDate, days: number): IsoDate => {
  const [year, month, day] = date.split('-').map(Number)
  const utc = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, (day ?? 1) + days))
  const pad = (n: number, width: number): string => String(n).padStart(width, '0')
  return `${pad(utc.getUTCFullYear(), 4)}-${pad(utc.getUTCMonth() + 1, 2)}-${pad(utc.getUTCDate(), 2)}`
}

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

const timeOf = (value: IsoDateTime): number => {
  const ms = Date.parse(value)
  return Number.isNaN(ms) ? 0 : ms
}

// The nearest of the two dates a draft is waiting on, or null when it waits on nothing.
const dueDateOf = (meta: DraftMeta): IsoDate | null => {
  const dates = [meta.dueDate, meta.nextDate].filter((d): d is IsoDate => typeof d === 'string' && isIsoDate(d))
  if (dates.length === 0) return null
  return dates.reduce((earliest, next) => (next < earliest ? next : earliest))
}

const isOpen = (meta: DraftMeta): boolean =>
  !meta.deleted && meta.status !== 'filed' && meta.status !== 'archived'

export const dueList: DueListFn = (drafts, today, horizonDays) => {
  const lastDay = addDays(today, horizonDays)
  const due = drafts
    .filter((meta) => isOpen(meta))
    .map((meta) => ({ meta, due: dueDateOf(meta) }))
    .filter((entry): entry is { meta: DraftMeta; due: IsoDate } => entry.due !== null)
    .filter((entry) => entry.due <= lastDay) // overdue (earlier than today) always passes
    .sort((a, b) => {
      if (a.meta.urgent !== b.meta.urgent) return a.meta.urgent ? -1 : 1
      return byText(a.due, b.due) || byText(a.meta.title, b.meta.title) || byText(a.meta.id, b.meta.id)
    })
  return due.map((entry) => entry.meta)
}

export const sortDrafts: SortDraftsFn = (drafts) => {
  // Live drafts first, newest edit on top; tombstones sink to the bottom.
  return [...drafts].sort((a, b) => {
    if (a.deleted !== b.deleted) return a.deleted ? 1 : -1
    return timeOf(b.updatedAt) - timeOf(a.updatedAt) || byText(a.title, b.title) || byText(a.id, b.id)
  })
}

const isCountMap = (value: unknown): value is Record<string, number> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/** A count is a whole number of at least one that can be added to exactly, which plain integers are not. */
const isExactCount = (count: unknown): count is number =>
  typeof count === 'number' && Number.isSafeInteger(count) && count >= 1

const SUM_TOO_LARGE = 'versions add up beyond the largest exact whole number'

/**
 * The sum of the counts, or null when it leaves the exactly countable whole numbers. Past that point adding one
 * to a number does not change it, so a revision there would stop moving and a save would stand still.
 */
const exactSum = (versions: Record<string, number>): number | null => {
  let total = 0
  for (const count of Object.values(versions)) {
    total += count
    if (!Number.isSafeInteger(total)) return null
  }
  return total
}

/** The revision of a vector. A sum that cannot be exact is an error, never a number that stands still. */
const sumVector = (versions: Record<string, number>): number => {
  const total = exactSum(versions)
  if (total === null) throw new Error(SUM_TOO_LARGE)
  return total
}

export const validateMeta: ValidateMetaFn = (meta) => {
  const errors: string[] = []
  if (typeof meta.id !== 'string' || meta.id.trim() === '') errors.push('id is required')
  if (typeof meta.title !== 'string' || meta.title.trim() === '') errors.push('title is required')
  if (meta.status !== 'in_progress' && meta.status !== 'ready' && meta.status !== 'filed' && meta.status !== 'archived') {
    errors.push('status is not a known status')
  }
  if (meta.paperSize !== 'A4' && meta.paperSize !== 'legal') errors.push('paperSize is not a known size')
  if (meta.margins !== undefined) errors.push(...validateMarginOverride(meta.margins))
  if (meta.marginsByDoc !== undefined) {
    const byDoc: unknown = meta.marginsByDoc
    if (typeof byDoc !== 'object' || byDoc === null || Array.isArray(byDoc)) errors.push('marginsByDoc is not an object')
    else {
      for (const entry of Object.values(byDoc)) {
        if (entry !== null) errors.push(...validateMarginOverride(entry).map((e) => `marginsByDoc entry: ${e}`))
      }
    }
  }
  if (meta.dueDate !== null && !isIsoDate(meta.dueDate)) errors.push('dueDate is not a valid date')
  if (meta.nextDate !== null && !isIsoDate(meta.nextDate)) errors.push('nextDate is not a valid date')
  if (!isIsoDateTime(meta.createdAt)) errors.push('createdAt is not a valid date and time')
  if (!isIsoDateTime(meta.updatedAt)) errors.push('updatedAt is not a valid date and time')
  // A string would be read as a liveliness flag, so a hand-edited backup could hide a record as a tombstone.
  if (typeof meta.deleted !== 'boolean') errors.push('deleted must be true or false')
  if (typeof meta.urgent !== 'boolean') errors.push('urgent must be true or false')
  if (typeof meta.orderNote !== 'string') errors.push('orderNote is required')
  else if (meta.orderNote.length > ORDER_NOTE_MAX) errors.push('orderNote too long')
  // Who set the next date (types.ts nextDateFrom). Only the two words mean anything to the reader, and every other
  // value is read as absent, never as an error: a hand-edited backup whose marker is not one of the two still restores
  // and still saves, and the case diary acts on the exact word 'diary' alone (caseDiaryTracker.nextDatePatch).

  // Only a clean vector can be summed, so the sum check is skipped when the counts are wrong.
  if (!isCountMap(meta.versions)) {
    errors.push('versions is required')
  } else if (!Object.values(meta.versions).every(isExactCount)) {
    errors.push('versions counts must be positive whole numbers')
  } else {
    const sum = exactSum(meta.versions)
    if (sum === null) errors.push(SUM_TOO_LARGE)
    else if (meta.revision !== sum) errors.push('revision does not equal the sum of versions')
  }
  return errors
}

// The revision is derived from the vector, not carried across, so it always matches the sum.
export const bumpVersion: BumpVersionFn = (meta, device, now) => {
  const saved = (meta.versions[device] ?? 0) + 1
  // A count past the exactly countable whole numbers cannot be told from the same number plus one, so a save
  // there would advance nothing. It throws instead of standing still, and the sum check below covers the
  // revision, which can leave the range while each count is still exact.
  if (!Number.isSafeInteger(saved)) throw new Error('a version count cannot go past the largest exact whole number')
  const versions = { ...meta.versions, [device]: saved }
  return { ...meta, versions, revision: sumVector(versions), updatedAt: now }
}

// A copy for a record that may hold an own "__proto__" key: assigning that key would set the prototype
// instead, so the pairs go in as data properties and the key survives as one.
const cloneJson = <T>(value: T): T => {
  if (Array.isArray(value)) return value.map((item) => cloneJson(item)) as unknown as T
  if (value !== null && typeof value === 'object') {
    const pairs = Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, cloneJson(item)] as const)
    return Object.fromEntries(pairs) as T
  }
  return value
}

// A missing device is a zero, so the union of the keys covers both vectors.
const devicesIn = (a: Record<DeviceId, number>, b: Record<DeviceId, number>): string[] =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])]

const sameVector = (a: Record<DeviceId, number>, b: Record<DeviceId, number>): boolean =>
  devicesIn(a, b).every((device) => (a[device] ?? 0) === (b[device] ?? 0))

const atLeast = (a: Record<DeviceId, number>, b: Record<DeviceId, number>): boolean =>
  devicesIn(a, b).every((device) => (a[device] ?? 0) >= (b[device] ?? 0))

const maxVector = (a: Record<DeviceId, number>, b: Record<DeviceId, number>): Record<DeviceId, number> => {
  const merged: Record<DeviceId, number> = {}
  for (const device of devicesIn(a, b)) merged[device] = Math.max(a[device] ?? 0, b[device] ?? 0)
  return merged
}

// Sorted "id:count" pairs. Used only to break a tie on updatedAt, so both devices pick the same winner.
const vectorKey = (versions: Record<DeviceId, number>): string =>
  Object.keys(versions).sort().map((device) => `${device}:${versions[device]}`).join(',')

// JSON with every object's keys sorted, so records that hold the same data compare equal whatever
// order they were built in, and the last tie-break picks the same side on both devices.
const canonicalJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const pairs = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => byText(a, b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`)
    return `{${pairs.join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

const sameContent = (a: DraftRecord, b: DraftRecord): boolean => canonicalJson(a) === canonicalJson(b)

// A record's body, and its meta, without the case diary and the one value that diary fills. Two devices that each added
// a hearing hold the same draft's text in every other field: they differ only here.
const WITHOUT_DIARY = new Set(['versions', 'revision', 'updatedAt', 'nextDate', 'nextDateFrom'])
const beyondTheDiary = (record: DraftRecord): string => canonicalJson({
  // The form the record is stored in is compared too: two devices that read the draft with different builds differ in
  // something that is not the diary, and that difference keeps the copy rule every other field has.
  schemaVersion: record.schemaVersion,
  meta: Object.fromEntries(Object.entries(record.meta).filter(([key]) => !WITHOUT_DIARY.has(key))),
  body: Object.fromEntries(Object.entries(record.body).filter(([key]) => key !== 'diary')),
})

/**
 * True when the advocate owns the next date rather than the diary (caseDiaryTracker.ts reads the same rule).
 *
 * The marker says it: anything but the diary's word, and 'advocate' above all, means the advocate's own, even when the
 * date is empty because it was cleared by hand. A draft saved before the marker existed carries none, and a date it
 * already holds is one the advocate typed: the diary fills only an empty one. So a date the diary gave can never take
 * a date the advocate typed, whichever record is the newer, and an empty date the advocate cleared is never filled.
 */
const typedNextDate = (meta: DraftMeta): boolean =>
  meta.nextDateFrom !== 'diary'
  && (meta.nextDateFrom !== undefined || (typeof meta.nextDate === 'string' && meta.nextDate !== ''))

/** The two fields the diary owns, written from one meta onto another: the marker goes with the date, or with neither. */
const withNextDateOf = (meta: DraftMeta, source: DiaryMetaNextDate): DraftMeta => {
  const next: DraftMeta = { ...meta, nextDate: source.nextDate ?? null }
  if (source.nextDateFrom === undefined) delete next.nextDateFrom
  else next.nextDateFrom = source.nextDateFrom as NextDateFrom
  return next
}

/**
 * The ids of the entries whose removal this list cannot read, in a diary that was stored damaged.
 *
 * caseDiary.ts reads a damaged removedAt as the entry's own updatedAt, so the screen never shows such an entry again as
 * a live hearing. That reading is a guess about a value nobody wrote, so it is never allowed to speak for the other
 * device in a merge: the stamp is a valid instant and reads as the latest thing either side knows, which would delete
 * the other side's live entry. This set names exactly those entries.
 */
const damagedRemovals = (value: unknown): Set<string> => {
  const ids = new Set<string>()
  if (!Array.isArray(value)) return ids
  for (const item of value) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) continue
    const raw = item as Record<string, unknown>
    if (typeof raw.id !== 'string') continue
    const removed = raw.removedAt
    if (removed === null || removed === undefined) continue
    if (!isIsoDateTime(removed)) ids.add(raw.id)
  }
  return ids
}

/**
 * The joined diary with every version the join left out put back in its place, or null when nothing was left out.
 *
 * Both devices can write over the same hearing, and the later stamp takes the whole entry. A version counts as left out
 * when the kept entry no longer holds its words or its dates. An entry never edited is the text the other side started
 * from, and a removed one holds words the advocate took away, so neither counts. Either record may hold such a version,
 * the newer one too, so the list is built from both.
 */
const leftOutDiary = (local: DraftRecord, remote: DraftRecord, joined: readonly DiaryEntry[]): DiaryEntry[] | null => {
  const kept = new Map(joined.map((entry) => [entry.id, entry]))
  const left = new Map<string, DiaryEntry>()
  for (const entry of [...readDiary(local.body.diary), ...readDiary(remote.body.diary)]) {
    const held = kept.get(entry.id)
    if (held === undefined || entry.removedAt !== null || entry.updatedAt === entry.createdAt) continue
    if ((['orderNote', 'courtOrJudge', 'toDo'] as const).some((field) => !held[field].includes(entry[field]))
      || (['hearingDate', 'nextDate'] as const).some((field) => entry[field] !== null && entry[field] !== held[field])) {
      left.set(entry.id, entry)
    }
  }
  return left.size === 0 ? null : joined.map((entry) => left.get(entry.id) ?? entry)
}

/**
 * The diary the two records' entries join to, or null when the records differ in anything but the diary.
 *
 * Two devices that each add a hearing while apart once cost one of them a conflict copy of the whole draft. When the
 * only difference is the diary, the entries are joined by id (caseDiaryMerge.ts) instead: ids only one side holds are
 * kept, and where both sides hold an id the later change wins, so neither device's hearing is lost and no copy is made.
 * A removal one side stored damaged is never trusted to delete the other side's live entry (damagedRemovals).
 */
const joinedDiary = (local: DraftRecord, remote: DraftRecord): DiaryEntry[] | null => {
  if (beyondTheDiary(local) !== beyondTheDiary(remote)) return null
  // Two dates the advocate typed, and they differ: that difference is the advocate's own and not the diary's, so it
  // keeps the copy rule every other field has, and both dates survive as two records.
  if (typedNextDate(local.meta) && typedNextDate(remote.meta)
    && (local.meta.nextDate ?? null) !== (remote.meta.nextDate ?? null)) return null
  const localEntries = readDiary(local.body.diary)
  const remoteEntries = readDiary(remote.body.diary)
  const joined = mergeDiary(localEntries, remoteEntries)
  // A diary that reads nothing on either side is damaged fields, which is no reason to write an empty list over them.
  if (joined.length === 0) return null
  const damaged = new Set([...damagedRemovals(local.body.diary), ...damagedRemovals(remote.body.diary)])
  if (damaged.size === 0) return joined
  const both = [...localEntries, ...remoteEntries]
  // The screen's reading of a damaged tombstone is kept on its own device, and the other device's live entry is joined
  // beside it: an entry is deleted only by a removal somebody stored, never by one nobody could read.
  return joined.map((entry) => {
    if (entry.removedAt === null || damaged.has(entry.id) === false) return entry
    return both.find((one) => one.id === entry.id && one.removedAt === null) ?? entry
  })
}

// A fixed 128-bit mark (SHA-256 cut to 32 hex characters) so both devices name the same entry: synchronous,
// deterministic and without a package. Two writers shared a device id, so both vectors are equal but the texts
// differ. The winner records the pair under one entry both devices compute, so the result is ahead of both
// sides and no save was seen.
const collisionEntry = (a: DraftRecord, b: DraftRecord): string => {
  const left = canonicalJson(a)
  const right = canonicalJson(b)
  return `m:${sha256Mark(left <= right ? left + right : right + left)}`
}

const withVector = (record: DraftRecord, versions: Record<DeviceId, number>): DraftRecord => ({
  schemaVersion: record.schemaVersion,
  meta: { ...record.meta, versions, revision: sumVector(versions) },
  body: cloneJson(record.body),
})

const conflictCopyOf = (loser: DraftRecord, now: IsoDateTime, newId: () => string): DraftRecord => {
  const id = newId()
  const meta = {
    ...loser.meta,
    id,
    title: `${loser.meta.title} (conflict copy)`,
    versions: { [id]: 1 },
    revision: 1,
    createdAt: now,
    updatedAt: now,
    deleted: false,
    // The draft this copy came from: conflictCopies.ts matches a new copy by this id, and an older build
    // ignores the field and still opens the copy by its title.
    conflictOf: loser.meta.id,
  }
  return { schemaVersion: 1, meta, body: cloneJson(loser.body) }
}

export const mergeDrafts: MergeDraftsFn = (local, remote, now, newId): MergeResult => {
  if (local === null && remote === null) return { winner: 'none', record: null, conflictCopy: null }
  if (remote === null) return { winner: 'local', record: local, conflictCopy: null }
  if (local === null) return { winner: 'remote', record: remote, conflictCopy: null }

  const localVersions = local.meta.versions
  const remoteVersions = remote.meta.versions
  const equalVectors = sameVector(localVersions, remoteVersions)

  // The same saves and the same content: both sides already hold them, so neither has anything to write.
  if (equalVectors && sameContent(local, remote)) return { winner: 'none', record: local, conflictCopy: null }

  // One side saw every save the other saw: it wins as it is, nothing to keep. Equal vectors with
  // different content are not that case: two writers shared a device id, so both edits are kept.
  if (!equalVectors) {
    if (atLeast(localVersions, remoteVersions)) return { winner: 'local', record: local, conflictCopy: null }
    if (atLeast(remoteVersions, localVersions)) return { winner: 'remote', record: remote, conflictCopy: null }
  }

  // Concurrent edits. Choose the winner the same way on both devices.
  let localWins: boolean
  if (local.meta.deleted !== remote.meta.deleted) {
    localWins = !local.meta.deleted // a deletion never beats an edit it has not seen
  } else {
    const localTime = timeOf(local.meta.updatedAt)
    const remoteTime = timeOf(remote.meta.updatedAt)
    const localKey = vectorKey(localVersions)
    const remoteKey = vectorKey(remoteVersions)
    // Every tie-break is a total order on the two sides, so the two devices never disagree.
    localWins =
      localTime !== remoteTime ? localTime > remoteTime
      : localKey !== remoteKey ? localKey > remoteKey
      : canonicalJson(local) > canonicalJson(remote)
  }

  const winner = localWins ? local : remote
  const loser = localWins ? remote : local
  // Both devices added a hearing and nothing else changed: the diaries join, and a copy is made only when both had
  // written over the same hearing, so that the words the join left out are kept. The next date is then the one the
  // joined diary names (caseDiaryTracker.ts), which writes nothing over a date the advocate set by hand.
  const joined = joinedDiary(local, remote)
  if (joined !== null) {
    const versions = maxVector(localVersions, remoteVersions)
    if (equalVectors) versions[collisionEntry(local, remote)] = 1
    // A date one side typed and the other side left to the diary is not the diary's to settle: the typed one wins
    // whichever record is newer, and a date cleared by hand stays cleared. When both sides typed the same date, or
    // neither typed one, the winner's own rule decides (caseDiaryTracker.ts), which takes the joined diary's date.
    const localTyped = typedNextDate(local.meta)
    const remoteTyped = typedNextDate(remote.meta)
    const dateSource: DiaryMetaNextDate = localTyped !== remoteTyped ? (localTyped ? local.meta : remote.meta) : winner.meta
    const meta = withNextDateOf(winner.meta, nextDatePatch(dateSource, joined) ?? dateSource)
    const leftOut = leftOutDiary(local, remote, joined)
    return {
      winner: localWins ? 'local' : 'remote',
      record: withVector({ ...winner, meta, body: { ...cloneJson(winner.body), diary: joined } }, versions),
      conflictCopy: leftOut === null ? null
        : conflictCopyOf({ ...loser, body: { ...loser.body, diary: leftOut } }, now, newId),
    }
  }
  // The winner keeps the saves both sides made, so its own count is not rolled back. Two writers sharing a
  // device id also get the collision entry, which is counted in the revision like every other entry.
  const versions = maxVector(localVersions, remoteVersions)
  if (equalVectors) versions[collisionEntry(local, remote)] = 1
  return {
    winner: localWins ? 'local' : 'remote',
    record: withVector(winner, versions),
    conflictCopy: loser.meta.deleted ? null : conflictCopyOf(loser, now, newId),
  }
}

// ---- Readings on a draft body (stream S1) ---------------------------------------------------------------------
// The readings of a draft are read through sanitizeReadings on every load, so a damaged entry is dropped and the
// draft still opens. The key is written only while there is a reading to keep: a draft without readings, and every
// draft saved before this field existed, serialise to exactly the same bytes.

/** The readings a body holds, damaged entries dropped. Never throws, whatever the stored value is. */
export const readingsOf = (body: { readings?: unknown }): ReadingRecord[] => sanitizeReadings(body.readings)

/**
 * The body with this list of readings. An empty list removes the key, so the draft saves exactly as it did before a
 * reading was made, and one list is never shared with the caller.
 */
export const withReadings = <B extends { readings?: ReadingRecord[] }>(body: B, readings: readonly ReadingRecord[]): B => {
  const { readings: _stored, ...rest } = body
  return (readings.length === 0 ? rest : { ...rest, readings: [...readings] }) as B
}
