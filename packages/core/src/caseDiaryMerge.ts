// The merge of a case diary stored on two devices (piece S4A-2). Pure: no I/O, no clock, no crypto, no ids.
//
// The rule, in the order it is applied, to every entry id the two sides hold between them:
//
// 1. An id that only one side holds is kept as that side has it, tombstone included. An entry added while the other
//    device was away is never lost.
// 2. Both sides hold it: the greater updatedAt wins. Every change restamps updatedAt (caseDiary.ts), so this is "the
//    later change wins", and both devices reach the same answer without a clock of their own.
// 3. The stamps are equal and the content differs: a tombstone wins over a live entry, so a removal an advocate made is
//    never undone by a device that cannot tell which came first. Two live entries with equal stamps are settled by
//    their canonical JSON, the greater one winning, so both devices pick the same side and neither copy is lost.
// 4. Removal against a change: the stamps decide, and nothing else. A change stamped after the removal brings the
//    entry back, because the advocate wrote about that hearing after deleting it; a removal stamped after the change
//    removes it.
//
// The result is sorted by id ascending, so the same two lists always produce exactly the same array whatever order each
// side stored them in, and merge(a, b) equals merge(b, a). Only when the merged list is longer than MAX_DIARY_ENTRIES
// is anything dropped: the oldest by updatedAt go first, so a tombstone that is still the newest thing a device heard
// about is kept.
import { MAX_DIARY_ENTRIES } from './caseDiary'
import type { DiaryEntry } from './caseDiary'
import { isIsoDateTime } from './drafts'
import type { MergeDiaryFn } from './signaturesS4A'

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

// JSON with every object's keys sorted (the house rule of drafts.ts), so two entries that hold the same data compare
// equal whatever order they were built in, and the last tie-break of rule 3 picks the same side on both devices.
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

// The instant a stamp names. A stamp this build cannot read is not an instant: a readable stamp is the later change
// against it, so a damaged copy never beats the good one, and two damaged stamps fall through to rule 3.
const instant = (value: unknown): number => (isIsoDateTime(value) ? Date.parse(value) : Number.NaN)

const byStamp = (a: unknown, b: unknown): number => {
  const left = instant(a)
  const right = instant(b)
  const leftReads = Number.isFinite(left)
  const rightReads = Number.isFinite(right)
  if (leftReads !== rightReads) return leftReads ? 1 : -1
  if (!leftReads || left === right) return 0
  return left > right ? 1 : -1
}

// A damaged removedAt still counts as a removal (caseDiary.ts), so a tombstone is never shown again as a hearing.
const isTombstone = (entry: DiaryEntry): boolean => {
  const removed = entry.removedAt as unknown
  return removed !== null && removed !== undefined && removed !== ''
}

// Rules 2, 3 and 4 as one total order on two copies of the same id: the greater value wins.
const compareEntries = (a: DiaryEntry, b: DiaryEntry): number => {
  const stamp = byStamp(a.updatedAt, b.updatedAt)
  if (stamp !== 0) return stamp
  const aGone = isTombstone(a)
  const bGone = isTombstone(b)
  if (aGone !== bGone) return aGone ? 1 : -1
  return byText(canonicalJson(a), canonicalJson(b))
}

const asList = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : [])

// The cap: the excess is taken from the least recent end of the same order, so the drop is the same on both devices.
const capDiary = (merged: DiaryEntry[]): DiaryEntry[] => {
  const excess = merged.length - MAX_DIARY_ENTRIES
  if (excess <= 0) return merged
  const least = [...merged].sort(compareEntries).slice(0, excess)
  const dropped = new Set(least.map((row) => row.id))
  return merged.filter((row) => !dropped.has(row.id))
}

/**
 * Every entry either side holds, one per id, settled by rules 1 to 4 of the head comment, sorted by id ascending.
 * With a list longer than MAX_DIARY_ENTRIES the oldest stamps are dropped last first. Never throws.
 */
export const mergeDiary: MergeDiaryFn = (local, remote): DiaryEntry[] => {
  const kept = new Map<string, DiaryEntry>()
  const offer = (value: unknown): void => {
    if (value === null || typeof value !== 'object') return
    const entry = value as DiaryEntry
    // An entry with no id cannot be settled against another device, and a made-up one is never invented here.
    if (typeof entry.id !== 'string' || entry.id === '') return
    const held = kept.get(entry.id)
    if (held === undefined) {
      kept.set(entry.id, entry)
      return
    }
    // Rule 1 for the first copy, rules 2 to 4 for every copy after it: the same fold whichever side came first.
    if (compareEntries(entry, held) > 0) kept.set(entry.id, entry)
  }
  // A finished entry could never have stored the same id twice; one damaged list that did settles the same way here.
  for (const row of asList(local)) offer(row)
  for (const row of asList(remote)) offer(row)
  const merged = [...kept.values()].sort((a, b) => byText(a.id, b.id))
  return capDiary(merged)
}
