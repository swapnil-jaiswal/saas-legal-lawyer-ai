// Dictation ledger: daily seconds per account and per day over all accounts, in the same Durable Object as the
// usage counters. Its own keys, all under the one prefix `dictation:`; no money key is ever read or written here.
//
// Keys:
//   dictation:<day>:account:<account>  seconds used by one account on a UTC day
//   dictation:<day>:total              seconds used by all accounts on that day
//   dictation:<day>:claim:<claimId>    the claim itself, live or released
//
// A claim reads both counters, decides both limits together, and writes both counters and the claim in one step:
// either both counters move or neither does. A release gives exactly one live claim back once, never below zero.
// Keys of days older than three days are removed by the Durable Object when a claim is written.
import type { DictationClaim, DictationLedger, DictationLimits } from '@arzi/core/apiDictation'
import { isAmount, unreadable } from './ledger'

export const DICTATION_KEY_PREFIX = 'dictation:'
export const DICTATION_CLAIM_GRACE_MS = 120_000

export interface DictationLedgerWithSettle extends DictationLedger {
  settleDictation(account: string, day: string, claimId: string): Promise<void>
}

export type DictationLedgerOp =
  | { op: 'claimDictation'; account: string; day: string; seconds: number; limits: DictationLimits; claimId: string; nowMs: number }
  | { op: 'releaseDictation'; account: string; day: string; claimId: string }
  | { op: 'settleDictation'; account: string; day: string; claimId: string }
  | { op: 'dictationLeft'; account: string; day: string; limits: DictationLimits; nowMs: number }

export interface DictationLedgerResults {
  claimDictation: DictationClaim
  releaseDictation: null
  settleDictation: null
  dictationLeft: number
}

export type DictationLedgerKeys = (op: DictationLedgerOp) => string[]
export type ApplyDictationLedgerOp = <O extends DictationLedgerOp>(values: ReadonlyMap<string, unknown>, op: O)
  => { result: DictationLedgerResults[O['op']]; writes: Map<string, unknown> }

export const dictationAccountKey = (day: string, account: string): string =>
  `${DICTATION_KEY_PREFIX}${day}:account:${account}`
export const dictationTotalKey = (day: string): string => `${DICTATION_KEY_PREFIX}${day}:total`
export const dictationClaimKey = (day: string, claimId: string): string =>
  `${DICTATION_KEY_PREFIX}${day}:claim:${claimId}`

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/
const DAY_MS = 24 * 60 * 60 * 1000
const KEEP_DAYS = 3

/** A real UTC day 'YYYY-MM-DD'. A malformed day is a caller bug (RangeError), never a fresh key. */
function requireDay(value: unknown): string {
  if (typeof value !== 'string') throw new RangeError('day must be a UTC day')
  const match = DAY.exec(value)
  if (!match) throw new RangeError('day must be a UTC day')
  const year = Number(match[1])
  const month = Number(match[2])
  const date = Number(match[3])
  const stamp = Date.UTC(year, month - 1, date)
  const parsed = new Date(stamp)
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== date) {
    throw new RangeError('day must be a UTC day')
  }
  return value
}

/** Account ids are opaque, but a colon would make the key ambiguous; none is ever written by the product. */
function requireAccount(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.includes(':')) {
    throw new RangeError('account must be a non-empty string without a colon')
  }
  return value
}

function requireSeconds(value: unknown): number {
  if (!isAmount(value)) throw new RangeError('seconds must be a non-negative safe integer')
  return value
}

function requireLimit(value: unknown): number {
  if (!isAmount(value)) throw new RangeError('limit must be a non-negative safe integer')
  return value
}

function requireNow(value: unknown): number {
  if (!isAmount(value)) throw new RangeError('nowMs must be a non-negative safe integer')
  return value
}

function readLimits(limits: unknown): DictationLimits {
  if (typeof limits !== 'object' || limits === null) throw new RangeError('limits are required')
  const { secondsPerDayPerAccount, secondsPerDayTotal } = limits as Record<string, unknown>
  return {
    secondsPerDayPerAccount: requireLimit(secondsPerDayPerAccount),
    secondsPerDayTotal: requireLimit(secondsPerDayTotal),
  }
}

/** Seconds used on a day, or 0 when nothing was stored. A damaged value is an error, never read as zero. */
function readUsed(values: ReadonlyMap<string, unknown>, key: string): number {
  const raw = values.get(key)
  if (raw === undefined) return 0
  if (!isAmount(raw)) throw unreadable(key)
  return raw
}

interface StoredClaim {
  state: 'live' | 'released' | 'settled'
  account: string
  day: string
  seconds: number
  madeAtMs: number
}

function readClaim(values: ReadonlyMap<string, unknown>, key: string): StoredClaim | null {
  const raw = values.get(key)
  if (raw === undefined) return null
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw unreadable(key)
  const record = raw as Record<string, unknown>
  if (record.state !== 'live' && record.state !== 'released' && record.state !== 'settled') throw unreadable(key)
  if (record.state !== 'live') {
    return { state: record.state, account: '', day: '', seconds: 0, madeAtMs: 0 }
  }
  if (typeof record.account !== 'string' || typeof record.day !== 'string') throw unreadable(key)
  if (!isAmount(record.seconds) || !isAmount(record.madeAtMs)) throw unreadable(key)
  return { state: 'live', account: record.account, day: record.day, seconds: record.seconds, madeAtMs: record.madeAtMs }
}

const claimPrefix = (day: string): string => `${DICTATION_KEY_PREFIX}${day}:claim:`

/**
 * Live claims older than the grace time that were never settled count as given back. Their seconds are removed
 * from both counters here and the claim is marked released so a later op cannot remove them twice.
 */
function sweepStaleClaims(
  values: ReadonlyMap<string, unknown>,
  day: string,
  nowMs: number,
): { used: Map<string, number>; writes: Map<string, unknown> } {
  const used = new Map<string, number>()
  const writes = new Map<string, unknown>()
  const prefix = claimPrefix(day)
  for (const [key, raw] of values) {
    if (!key.startsWith(prefix) || raw === undefined) continue
    const stored = readClaim(values, key)
    if (stored === null || stored.state !== 'live' || stored.day !== day) continue
    if (nowMs - stored.madeAtMs <= DICTATION_CLAIM_GRACE_MS) continue
    const accountKey = dictationAccountKey(day, stored.account)
    const totalKey = dictationTotalKey(day)
    const accountUsed = used.get(accountKey) ?? readUsed(values, accountKey)
    const totalUsed = used.get(totalKey) ?? readUsed(values, totalKey)
    const accountLeft = Math.max(0, accountUsed - stored.seconds)
    const totalLeft = Math.max(0, totalUsed - stored.seconds)
    used.set(accountKey, accountLeft)
    used.set(totalKey, totalLeft)
    writes.set(accountKey, accountLeft)
    writes.set(totalKey, totalLeft)
    writes.set(key, { state: 'released' })
  }
  return { used, writes }
}

/** What is left for this account: no more than its own room and no more than the room left for all accounts. */
function leftOf(accountUsed: number, totalUsed: number, limits: DictationLimits): number {
  const byAccount = Math.max(0, limits.secondsPerDayPerAccount - accountUsed)
  const byTotal = Math.max(0, limits.secondsPerDayTotal - totalUsed)
  return Math.min(byAccount, byTotal)
}

type Applied = { result: DictationClaim | number | null; writes: Map<string, unknown> }

function claim(values: ReadonlyMap<string, unknown>, op: Extract<DictationLedgerOp, { op: 'claimDictation' }>): Applied {
  const account = requireAccount(op.account)
  const day = requireDay(op.day)
  const seconds = requireSeconds(op.seconds)
  const limits = readLimits(op.limits)
  const nowMs = requireNow(op.nowMs)
  if (typeof op.claimId !== 'string' || op.claimId.length === 0 || op.claimId.includes(':')) {
    throw new RangeError('claimId must be a non-empty string without a colon')
  }

  const accountKey = dictationAccountKey(day, account)
  const totalKey = dictationTotalKey(day)
  const swept = sweepStaleClaims(values, day, nowMs)
  const accountUsed = swept.used.get(accountKey) ?? readUsed(values, accountKey)
  const totalUsed = swept.used.get(totalKey) ?? readUsed(values, totalKey)

  // Both limits are judged on the same values. A sum that would leave the safe integer range is past any limit.
  const accountAfter = accountUsed + seconds
  const totalAfter = totalUsed + seconds
  const fits = Number.isSafeInteger(accountAfter) && Number.isSafeInteger(totalAfter) &&
    accountAfter <= limits.secondsPerDayPerAccount && totalAfter <= limits.secondsPerDayTotal
  if (!fits) {
    return { result: { ok: false, secondsLeft: leftOf(accountUsed, totalUsed, limits) }, writes: swept.writes }
  }

  const writes = new Map<string, unknown>(swept.writes)
  writes.set(accountKey, accountAfter)
  writes.set(totalKey, totalAfter)
  writes.set(dictationClaimKey(day, op.claimId), { state: 'live', account, day, seconds, madeAtMs: nowMs })
  return {
    result: { ok: true, claimId: op.claimId, secondsLeft: leftOf(accountAfter, totalAfter, limits) },
    writes,
  }
}

function release(values: ReadonlyMap<string, unknown>, op: Extract<DictationLedgerOp, { op: 'releaseDictation' }>): Applied {
  const account = requireAccount(op.account)
  const day = requireDay(op.day)
  // An unknown or malformed claim id is an unknown claim: it changes nothing.
  if (typeof op.claimId !== 'string' || op.claimId.length === 0 || op.claimId.includes(':')) {
    return { result: null, writes: new Map() }
  }
  const claimKey = dictationClaimKey(day, op.claimId)
  const stored = readClaim(values, claimKey)
  if (stored === null || stored.state !== 'live' || stored.account !== account || stored.day !== day) {
    return { result: null, writes: new Map() }
  }

  const accountKey = dictationAccountKey(day, account)
  const totalKey = dictationTotalKey(day)
  const accountUsed = readUsed(values, accountKey)
  const totalUsed = readUsed(values, totalKey)

  const writes = new Map<string, unknown>()
  // Never below zero, even if a stored counter is lower than the claim being handed back.
  writes.set(accountKey, Math.max(0, accountUsed - stored.seconds))
  writes.set(totalKey, Math.max(0, totalUsed - stored.seconds))
  writes.set(claimKey, { state: 'released' })
  return { result: null, writes }
}

function settle(values: ReadonlyMap<string, unknown>, op: Extract<DictationLedgerOp, { op: 'settleDictation' }>): Applied {
  const account = requireAccount(op.account)
  const day = requireDay(op.day)
  if (typeof op.claimId !== 'string' || op.claimId.length === 0 || op.claimId.includes(':')) {
    return { result: null, writes: new Map() }
  }
  const claimKey = dictationClaimKey(day, op.claimId)
  const stored = readClaim(values, claimKey)
  if (stored === null || stored.state !== 'live' || stored.account !== account || stored.day !== day) {
    return { result: null, writes: new Map() }
  }
  // A settled claim stays used: its seconds stay in both counters and it is never swept as stale.
  const writes = new Map<string, unknown>()
  writes.set(claimKey, { state: 'settled' })
  return { result: null, writes }
}

function left(values: ReadonlyMap<string, unknown>, op: Extract<DictationLedgerOp, { op: 'dictationLeft' }>): Applied {
  const account = requireAccount(op.account)
  const day = requireDay(op.day)
  const limits = readLimits(op.limits)
  const nowMs = requireNow(op.nowMs)
  const swept = sweepStaleClaims(values, day, nowMs)
  const accountUsed = swept.used.get(dictationAccountKey(day, account)) ?? readUsed(values, dictationAccountKey(day, account))
  const totalUsed = swept.used.get(dictationTotalKey(day)) ?? readUsed(values, dictationTotalKey(day))
  return { result: leftOf(accountUsed, totalUsed, limits), writes: swept.writes }
}

function apply(values: ReadonlyMap<string, unknown>, op: DictationLedgerOp): Applied {
  switch (op.op) {
    case 'claimDictation':
      return claim(values, op)
    case 'releaseDictation':
      return release(values, op)
    case 'settleDictation':
      return settle(values, op)
    case 'dictationLeft':
      return left(values, op)
  }
}

export const dictationLedgerKeys: DictationLedgerKeys = (op) => {
  switch (op.op) {
    case 'claimDictation':
      return [dictationAccountKey(op.day, op.account), dictationTotalKey(op.day)]
    case 'releaseDictation':
      return [
        dictationClaimKey(op.day, typeof op.claimId === 'string' ? op.claimId : ''),
        dictationAccountKey(op.day, op.account),
        dictationTotalKey(op.day),
      ]
    case 'settleDictation':
      return [dictationClaimKey(op.day, typeof op.claimId === 'string' ? op.claimId : '')]
    case 'dictationLeft':
      return [dictationAccountKey(op.day, op.account), dictationTotalKey(op.day)]
  }
}

export const applyDictationLedgerOp: ApplyDictationLedgerOp = apply as unknown as ApplyDictationLedgerOp

/**
 * Keys of days older than three days, for the Durable Object to delete after it writes a claim. Only keys under
 * `dictation:` whose second part is a real day are considered; a money key or a key of another shape is left alone.
 * The given day itself is not checked here beyond this parse: the caller has already validated it.
 */
export function staleDictationKeys(keys: Iterable<string>, day: string): string[] {
  const current = Date.UTC(
    Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)),
  )
  const cutoff = current - KEEP_DAYS * DAY_MS
  const out: string[] = []
  for (const key of keys) {
    if (!key.startsWith(DICTATION_KEY_PREFIX)) continue
    const rest = key.slice(DICTATION_KEY_PREFIX.length)
    const head = rest.slice(0, 10)
    if (!DAY.test(head) || rest.charAt(10) !== ':') continue
    const stamp = Date.UTC(Number(head.slice(0, 4)), Number(head.slice(5, 7)) - 1, Number(head.slice(8, 10)))
    if (!Number.isFinite(stamp)) continue
    if (stamp < cutoff) out.push(key)
  }
  return out
}
