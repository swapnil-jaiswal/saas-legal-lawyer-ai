// P1-1 STORE. Contract: ./contract.ts. The list kept with the draft; damaged and newer entries are held, never thrown.
import { isIsoDateTime } from '../drafts'
import { REFERENCE_PAPER_VERSION } from './contract'
import type { PaperEntriesOfFn, PaperEntry, ReferencePaper, WithPaperEntriesFn } from './contract'

const HASH = /^[0-9a-f]{64}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SOURCES = ['pdf', 'docx', 'text'] as const
const UNIT_KINDS = ['page', 'para'] as const
const UNREAD_STATUSES = ['scanned', 'unreadable'] as const

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const isOneOf = <T extends string>(value: unknown, allowed: readonly T[]): value is T =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value)

const isWhole = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value)

const isText = (value: unknown): value is string => typeof value === 'string'

/** The stored name when it is text, else null; never throws. */
const nameOf = (raw: unknown): string | null => {
  try {
    if (isRecord(raw) && isText(raw.name)) return raw.name
  } catch {
    return null
  }
  return null
}

interface UnitRule { unitCount: number; unread: ReadonlySet<number> }

/** A decision's own rules. Against a paper: typed and not_needed only on an unread unit, left_out only on a read one.
 *  Without a paper (set aside: its file is gone): only the shape, because the old file's reading is not known. */
const decisionOk = (raw: unknown, rule: UnitRule | null): boolean => {
  if (!isRecord(raw)) return false
  const n = raw.n
  if (!isWhole(n) || n < 1) return false
  if (!isText(raw.at) || !isIsoDateTime(raw.at)) return false
  if (rule !== null) {
    if (n > rule.unitCount) return false
    const wasUnread = rule.unread.has(n)
    if (raw.kind === 'typed') return wasUnread && isText(raw.text)
    if (raw.kind === 'not_needed') return wasUnread
    if (raw.kind === 'left_out') return !wasUnread
    return false
  }
  if (raw.kind === 'typed') return isText(raw.text)
  return raw.kind === 'not_needed' || raw.kind === 'left_out'
}

/** Every rule of ReferencePaper above version 1, with the ids of the papers already opened. */
const isPaper = (raw: unknown, taken: ReadonlySet<string>): boolean => {
  if (!isRecord(raw)) return false
  if (raw.v !== REFERENCE_PAPER_VERSION) return false
  if (!isText(raw.id) || !UUID.test(raw.id) || taken.has(raw.id)) return false
  if (!isText(raw.name) || raw.name.length === 0) return false
  if (!isOneOf(raw.source, SOURCES)) return false
  if (!isText(raw.fingerprint) || !HASH.test(raw.fingerprint)) return false
  if (!isText(raw.addedAt) || !isIsoDateTime(raw.addedAt)) return false
  if (!isOneOf(raw.unitKind, UNIT_KINDS)) return false
  const unitCount = raw.unitCount
  if (!isWhole(unitCount) || unitCount < 1) return false
  const unreadRaw = raw.unread
  const decisionsRaw = raw.decisions
  const setAsideRaw = raw.setAside
  if (!Array.isArray(unreadRaw) || !Array.isArray(decisionsRaw) || !Array.isArray(setAsideRaw)) return false
  const unread = new Set<number>()
  let last = 0
  for (const one of unreadRaw) {
    if (!isRecord(one)) return false
    const n = one.n
    // Ascending by n: each one is above the last, so none repeats and all are at least 1.
    if (!isWhole(n) || n <= last || n > unitCount) return false
    if (!isOneOf(one.status, UNREAD_STATUSES)) return false
    unread.add(n)
    last = n
  }
  const rule: UnitRule = { unitCount, unread }
  last = 0
  for (const one of decisionsRaw) {
    if (!decisionOk(one, rule)) return false
    const n = (one as { n: number }).n
    // Ascending by n: at most one decision on a unit.
    if (n <= last) return false
    last = n
  }
  for (const one of setAsideRaw) if (!decisionOk(one, null)) return false
  return true
}

const heldOf = (raw: unknown, index: number, reason: 'damaged' | 'newer'): PaperEntry =>
  ({ kind: 'held', key: `held-${index}`, reason, name: nameOf(raw), raw })

const isNewer = (raw: unknown): boolean => {
  if (!isRecord(raw)) return false
  const v = raw.v
  return isWhole(v) && v > REFERENCE_PAPER_VERSION
}

const entryAt = (raw: unknown, index: number, taken: Set<string>): PaperEntry => {
  try {
    if (isNewer(raw)) return heldOf(raw, index, 'newer')
    if (isPaper(raw, taken)) {
      const paper = raw as ReferencePaper
      taken.add(paper.id)
      return { kind: 'paper', key: paper.id, paper }
    }
    return heldOf(raw, index, 'damaged')
  } catch {
    return heldOf(raw, index, 'damaged')
  }
}

export const paperEntriesOf: PaperEntriesOfFn = (body) => {
  let value: unknown
  try {
    value = body === null || body === undefined ? undefined : body.referencePapers
  } catch {
    return []
  }
  if (value === undefined || value === null) return []
  let isList: boolean
  try {
    isList = Array.isArray(value)
  } catch {
    isList = false
  }
  // Not a list: one damaged entry holds the whole value, written back as it was.
  if (!isList) return [heldOf(value, 0, 'damaged')]
  const list = value as unknown[]
  const taken = new Set<string>()
  const entries: PaperEntry[] = []
  for (let index = 0; index < list.length; index += 1) {
    let raw: unknown
    try {
      raw = list[index]
    } catch {
      entries.push(heldOf(undefined, index, 'damaged'))
      continue
    }
    entries.push(entryAt(raw, index, taken))
  }
  return entries
}

export const withPaperEntries: WithPaperEntriesFn = (body, entries) => {
  // A new body: the one passed in is never changed, and no entries removes the key.
  const next: Record<string, unknown> = { ...body }
  if (entries.length === 0) {
    delete next.referencePapers
    return next as unknown as typeof body
  }
  next.referencePapers = entries.map((one) => (one.kind === 'paper' ? one.paper : one.raw))
  return next as unknown as typeof body
}
