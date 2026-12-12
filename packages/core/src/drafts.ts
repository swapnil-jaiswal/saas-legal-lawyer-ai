// Due list, list ordering, metadata validation and the sync merge for drafts.
import type { DraftMeta, DraftRecord, DeviceId, IsoDate, IsoDateTime, MergeResult } from './types'
import type { BumpVersionFn, DueListFn, MergeDraftsFn, SortDraftsFn, ValidateMetaFn } from './signatures'
import { sha256Mark } from './hash'

export const ORDER_NOTE_MAX = 280

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
// Milliseconds at most: Date.parse drops anything finer, so a finer stamp would compare as the same instant.
const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/

export const isIsoDate = (value: unknown): value is IsoDate => {
  if (typeof value !== 'string') return false
  const match = ISO_DATE.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const utc = new Date(Date.UTC(year, month - 1, day))
  return utc.getUTCFullYear() === year && utc.getUTCMonth() === month - 1 && utc.getUTCDate() === day
}

export const isIsoDateTime = (value: unknown): value is IsoDateTime =>
  typeof value === 'string' && ISO_DATE_TIME.test(value) && !Number.isNaN(Date.parse(value))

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

const sumVector = (versions: Record<string, number>): number =>
  Object.values(versions).reduce((total, count) => total + count, 0)

export const validateMeta: ValidateMetaFn = (meta) => {
  const errors: string[] = []
  if (typeof meta.id !== 'string' || meta.id.trim() === '') errors.push('id is required')
  if (typeof meta.title !== 'string' || meta.title.trim() === '') errors.push('title is required')
  if (meta.status !== 'in_progress' && meta.status !== 'ready' && meta.status !== 'filed' && meta.status !== 'archived') {
    errors.push('status is not a known status')
  }
  if (meta.paperSize !== 'A4' && meta.paperSize !== 'legal') errors.push('paperSize is not a known size')
  if (meta.dueDate !== null && !isIsoDate(meta.dueDate)) errors.push('dueDate is not a valid date')
  if (meta.nextDate !== null && !isIsoDate(meta.nextDate)) errors.push('nextDate is not a valid date')
  if (!isIsoDateTime(meta.createdAt)) errors.push('createdAt is not a valid date and time')
  if (!isIsoDateTime(meta.updatedAt)) errors.push('updatedAt is not a valid date and time')
  // A string would be read as a liveliness flag, so a hand-edited backup could hide a record as a tombstone.
  if (typeof meta.deleted !== 'boolean') errors.push('deleted must be true or false')
  if (typeof meta.urgent !== 'boolean') errors.push('urgent must be true or false')
  if (typeof meta.orderNote !== 'string') errors.push('orderNote is required')
  else if (meta.orderNote.length > ORDER_NOTE_MAX) errors.push('orderNote too long')

  // Only a clean vector can be summed, so the sum check is skipped when the counts are wrong.
  if (!isCountMap(meta.versions)) {
    errors.push('versions is required')
  } else if (!Object.values(meta.versions).every((count) => Number.isInteger(count) && count > 0)) {
    errors.push('versions counts must be positive whole numbers')
  } else if (meta.revision !== sumVector(meta.versions)) {
    errors.push('revision does not equal the sum of versions')
  }
  return errors
}

// The revision is derived from the vector, not carried across, so it always matches the sum.
export const bumpVersion: BumpVersionFn = (meta, device, now) => {
  const versions = { ...meta.versions, [device]: (meta.versions[device] ?? 0) + 1 }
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
  return {
    schemaVersion: 1,
    meta: {
      ...loser.meta,
      id,
      title: `${loser.meta.title} (conflict copy)`,
      versions: { [id]: 1 },
      revision: 1,
      createdAt: now,
      updatedAt: now,
      deleted: false,
    },
    body: cloneJson(loser.body),
  }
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
