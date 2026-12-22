// Dictation ledger: daily seconds per account and per day over all accounts, in the same Durable Object as the
// usage counters. Its own keys, all under the one prefix `dictation:`; no money key is ever read or written here.
//
// Keys:
//   dictation:<day>:account:<account>  seconds used by one account on a UTC day
//   dictation:<day>:total              seconds used by all accounts on that day
//   dictation:<day>:open               index of outstanding claims (claimId -> claim summary); one read covers
//                                      every live claim, so a status read never scans the claim keys
//   dictation:<day>:claim:<claimId>    one outstanding claim, deleted the moment it is settled, released or swept
//   dictation:<day>:piece:<account>:<pieceId>  per-piece result of the day: claim state and text length only,
//                                      never the text. A repeat of the same account and piece id on the same day,
//                                      or on the day after the charge, is refused without a new claim or call.
//                                      A sweep that refunds an undispatched claim also deletes its reserved piece.
//   dictation:<day>:refund:<account>   refund_pending marker: claims whose seconds could not be given back when
//                                      the speech call failed; the next operation for that account and day
//                                      completes their refund and clears the marker.
// Admin page v1 (signaturesAdmin.ts): a claim and dictationLeft also read `dictation:<day>:bonus:<account>`, which
// raises the account's own limit for that day only, and `admin:pause` (PauseFlags), which refuses dictation with
// reason 'service_paused' and writes nothing. Settle, release and dispatch never read either.
//
// A claim reads both counters and the outstanding index, decides both limits together, and writes both counters,
// the claim and the index in one step: either both counters move or neither does. A release gives exactly one live
// claim back once, never below zero. Only a claim that was never dispatched is refunded by the sweep; a claim
// with a speech call behind it stays counted past the grace time. Old days are removed by the Durable Object's
// daily alarm.
import type { DictationClaim, DictationLedger, DictationLimits } from '@arzi/core/apiDictation'
import { isAmount, unreadable } from './ledger'
import { dictationBonusKey, PAUSE_KEY, effectiveLimits, pausedFor, readBonus } from './ledgerBonus'
import { applyOverride, overrideKey, overridesIgnored, readOverride } from './ledgerOverride'
import { SHARED_LIMITS_KEY, withSharedLimits } from './ledgerShared'
import { markDayUsed } from './ledgerSpendBy'

export const DICTATION_KEY_PREFIX = 'dictation:'
export const DICTATION_CLAIM_GRACE_MS = 120_000

/**
 * A claim refusal caused by a repeated piece id, not by the daily allowance, carries `refused`. A live
 * reservation (not expired, not dispatched) is `piece_pending`: no charge has landed yet, so a retry may come
 * back later; a settled piece with no text (`textLength === null`: the speech call failed and nothing was made)
 * is `piece_failed`, so Retry may send it as a new piece; a dispatched piece or a settled piece with a text
 * length is `piece_charged`. A refusal caused by the owner's pause (admin page v1) carries
 * `reason: 'service_paused'` and writes nothing.
 */
export type DictationClaimResult = Extract<DictationClaim, { ok: true }> | (Extract<DictationClaim, { ok: false }> & {
  refused?: 'piece_charged' | 'piece_pending' | 'piece_failed'
  pieceState?: 'reserved' | 'dispatched' | 'settled'
  reason?: 'service_paused'
})

export interface DictationLedgerWithSettle extends DictationLedger {
  claimDictation(account: string, day: string, seconds: number, limits: DictationLimits, pieceId?: string): Promise<DictationClaimResult>
  /** True only when the claim was found and is now dispatched; false when it was swept or cleaned. */
  dispatchDictation(account: string, day: string, claimId: string, pieceId?: string): Promise<boolean>
  releaseDictation(account: string, day: string, claimId: string, pieceId?: string): Promise<void>
  settleDictation(account: string, day: string, claimId: string, pieceId?: string, textLength?: number | null): Promise<void>
  /** Records a refund_pending marker: the next operation for the account and day completes this claim's refund. */
  markDictationRefund(account: string, day: string, claimId: string, pieceId?: string): Promise<void>
}

export type DictationLedgerOp =
  | { op: 'claimDictation'; account: string; day: string; seconds: number; limits: DictationLimits; claimId: string; nowMs: number; pieceId?: string }
  | { op: 'dispatchDictation'; account: string; day: string; claimId: string; pieceId?: string }
  | { op: 'releaseDictation'; account: string; day: string; claimId: string; pieceId?: string }
  | { op: 'settleDictation'; account: string; day: string; claimId: string; pieceId?: string; textLength?: number | null; nowMs?: number }
  | { op: 'dictationLeft'; account: string; day: string; limits: DictationLimits; nowMs: number }
  | { op: 'markDictationRefund'; account: string; day: string; claimId: string; pieceId?: string }

export interface DictationLedgerResults {
  claimDictation: DictationClaimResult
  dispatchDictation: boolean
  releaseDictation: null
  settleDictation: null
  dictationLeft: number
  markDictationRefund: null
}

export type DictationLedgerKeys = (op: DictationLedgerOp) => string[]
export type ApplyDictationLedgerOp = <O extends DictationLedgerOp>(values: ReadonlyMap<string, unknown>, op: O)
  => { result: DictationLedgerResults[O['op']]; writes: Map<string, unknown> }

export const dictationAccountKey = (day: string, account: string): string =>
  `${DICTATION_KEY_PREFIX}${day}:account:${account}`
export const dictationTotalKey = (day: string): string => `${DICTATION_KEY_PREFIX}${day}:total`
export const dictationClaimKey = (day: string, claimId: string): string =>
  `${DICTATION_KEY_PREFIX}${day}:claim:${claimId}`
export const dictationOpenKey = (day: string): string => `${DICTATION_KEY_PREFIX}${day}:open`
export const dictationPieceKey = (day: string, account: string, pieceId: string): string =>
  `${DICTATION_KEY_PREFIX}${day}:piece:${account}:${pieceId}`
export const dictationRefundKey = (day: string, account: string): string =>
  `${DICTATION_KEY_PREFIX}${day}:refund:${account}`
/** The day-used counting key of PLAN3 K7 (`daysUsed:<month>:<account>`), the same key ledgerSpendBy writes. */
const daysUsedKey = (month: string, account: string): string => `daysUsed:${month}:${account}`

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/
const DAY_MS = 24 * 60 * 60 * 1000
const KEEP_DAYS = 3

/** The UTC day 'YYYY-MM-DD' of a moment, the day the daily allowance is kept for. */
export function dictationDayOf(nowMs: number): string {
  const now = new Date(nowMs)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${String(now.getUTCFullYear())}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`
}

/** The UTC day just before a valid UTC day, so a retry that crosses midnight still finds yesterday's piece. */
function dayBefore(day: string): string {
  const stamp = Date.UTC(
    Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)),
  ) - DAY_MS
  return dictationDayOf(stamp)
}

/** A real UTC day 'YYYY-MM-DD'. */
function isValidDay(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const match = DAY.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const date = Number(match[3])
  const parsed = new Date(Date.UTC(year, month - 1, date))
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === date
}

/** The UTC day just before a valid UTC day, or null for a malformed day. */
export function dictationPreviousDay(day: unknown): string | null {
  return isValidDay(day) ? dayBefore(day) : null
}

/** A real UTC day 'YYYY-MM-DD'. A malformed day is a caller bug (RangeError), never a fresh key. */
function requireDay(value: unknown): string {
  if (!isValidDay(value)) throw new RangeError('day must be a UTC day')
  return value
}

/** Account ids are opaque, but a colon would make the key ambiguous; none is ever written by the product. */
function requireAccount(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.includes(':')) {
    throw new RangeError('account must be a non-empty string without a colon')
  }
  return value
}

/** A client-made, random piece id: short, opaque, and safe inside a key. Absent means no piece tracking. */
function optionalPieceId(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string' || value.length === 0 || value.length > 64 || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new RangeError('pieceId must be a short string of letters, digits, underscore or hyphen')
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

function requireClaimId(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.includes(':')) return null
  return value
}

/** A whole-number cap factor from 1 to 20, the same range parseDictationLimits accepts. */
function requireFactor(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 20) {
    throw new RangeError('overrideMaxFactor must be a whole number from 1 to 20')
  }
  return value
}

function readLimits(limits: unknown): DictationLimits {
  if (typeof limits !== 'object' || limits === null) throw new RangeError('limits are required')
  const raw = limits as Record<string, unknown>
  const out: DictationLimits = {
    secondsPerDayPerAccount: requireLimit(raw.secondsPerDayPerAccount),
    secondsPerDayTotal: requireLimit(raw.secondsPerDayTotal),
  }
  // AF-1: carry the parsed override cap factor (whole number 1-20 when present) so an override is capped by the
  // live setting, not always by the default 4. The admin switch (overridesOff) rides along untouched.
  if (raw.overrideMaxFactor !== undefined) out.overrideMaxFactor = requireFactor(raw.overrideMaxFactor)
  // The highest day total the admin page may set: without it a claim would clamp a stored value at the built-in highest
  // while the page shows the configured one.
  if (raw.secondsPerDayTotalMax !== undefined) out.secondsPerDayTotalMax = requireLimit(raw.secondsPerDayTotalMax)
  if (raw.overridesOff === true) (out as DictationLimits & { overridesOff?: boolean }).overridesOff = true
  return out
}

/** Seconds used on a day, or 0 when nothing was stored. A damaged value is an error, never read as zero. */
function readUsed(values: ReadonlyMap<string, unknown>, key: string): number {
  const raw = values.get(key)
  if (raw === undefined) return 0
  if (!isAmount(raw)) throw unreadable(key)
  return raw
}

/**
 * Decision (admin page v1, AWR): `admin:pause` and the bonus keys have one reader, P1's ledgerBonus.ts (pausedFor,
 * readBonus, effectiveLimits). Dictation names only its own day bonus key, so the month bonus key readBonus also
 * looks for is not loaded here and reads as zero; the day total is never raised.
 */
const monthOfDay = (day: string): string => day.slice(0, 7)

/** The limits with this account's override (admin page LATER, AL-1) and day bonus (v1): the per-account limit
 *  only, never the day total. The override replaces the base limit first, the bonus is added on top. */
function dictationLimitsFor(values: ReadonlyMap<string, unknown>, account: string, day: string,
  limits: DictationLimits): DictationLimits {
  // Admin page shared limits (S3): the day total set on the admin page applies BEFORE applyOverride, which drops
  // the flag that says the admin is off. withSharedLimits leaves the limits untouched while the admin is off.
  const shared = withSharedLimits(limits, values)
  // Admin off (AF-1): the router flags the limits, so a stored override is never read or applied while off.
  const over = overridesIgnored(shared) ? { ...shared } : applyOverride(shared, readOverride(values, account))
  return effectiveLimits(over, readBonus(values, account, monthOfDay(day), day))
}

interface ClaimRecord {
  account: string
  day: string
  seconds: number
  madeAtMs: number
  dispatched: boolean
  pieceId?: string
}

function readClaimRecord(raw: unknown, key: string): ClaimRecord | null {
  if (raw === undefined) return null
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw unreadable(key)
  const record = raw as Record<string, unknown>
  // A finished record from an earlier version is no claim at all.
  if (record.state === 'settled' || record.state === 'released') return null
  if (typeof record.account !== 'string' || typeof record.day !== 'string') throw unreadable(key)
  if (!isAmount(record.seconds) || !isAmount(record.madeAtMs)) throw unreadable(key)
  // A live record from an earlier version has no dispatch flag: never assume it was never dispatched.
  const dispatched = record.dispatched === undefined ? true : record.dispatched
  if (typeof dispatched !== 'boolean') throw unreadable(key)
  let pieceId: string | undefined
  if (record.pieceId !== undefined) {
    if (typeof record.pieceId !== 'string') throw unreadable(key)
    pieceId = record.pieceId
  }
  return {
    account: record.account, day: record.day, seconds: record.seconds, madeAtMs: record.madeAtMs,
    dispatched, ...(pieceId === undefined ? {} : { pieceId }),
  }
}

function readClaim(values: ReadonlyMap<string, unknown>, key: string): ClaimRecord | null {
  return readClaimRecord(values.get(key), key)
}

interface PieceRecord {
  state: 'reserved' | 'dispatched' | 'settled'
  textLength: number | null
}

function readPiece(values: ReadonlyMap<string, unknown>, key: string): PieceRecord | null {
  const raw = values.get(key)
  if (raw === undefined) return null
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw unreadable(key)
  const record = raw as Record<string, unknown>
  if (record.state !== 'reserved' && record.state !== 'dispatched' && record.state !== 'settled') throw unreadable(key)
  if (record.textLength !== null && !isAmount(record.textLength)) throw unreadable(key)
  return { state: record.state, textLength: record.textLength }
}

interface OpenEntry {
  account: string
  seconds: number
  madeAtMs: number
  dispatched: boolean
  pieceId?: string
}

type OpenIndex = Record<string, OpenEntry>

function readOpenIndex(values: ReadonlyMap<string, unknown>, key: string): OpenIndex {
  const raw = values.get(key)
  if (raw === undefined) return {}
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw unreadable(key)
  const out: OpenIndex = {}
  for (const [claimId, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) throw unreadable(key)
    const record = entry as Record<string, unknown>
    if (typeof record.account !== 'string' || !isAmount(record.seconds) || !isAmount(record.madeAtMs)) {
      throw unreadable(key)
    }
    const dispatched = record.dispatched === undefined ? true : record.dispatched
    if (typeof dispatched !== 'boolean') throw unreadable(key)
    if (record.pieceId !== undefined && typeof record.pieceId !== 'string') throw unreadable(key)
    out[claimId] = {
      account: record.account, seconds: record.seconds, madeAtMs: record.madeAtMs, dispatched,
      ...(record.pieceId === undefined ? {} : { pieceId: record.pieceId }),
    }
  }
  return out
}

/**
 * Account keys the sweep may need to read: a stale, never-dispatched claim belonging to an account other than the
 * requester needs that account's own counter loaded before any refund, or the missing counter would read as zero.
 */
export function sweepAccountKeys(
  values: ReadonlyMap<string, unknown>,
  day: string,
  nowMs: number,
): string[] {
  const index = readOpenIndex(values, dictationOpenKey(day))
  const keys = new Set<string>()
  for (const entry of Object.values(index)) {
    if (entry.dispatched) continue
    if (nowMs - entry.madeAtMs <= DICTATION_CLAIM_GRACE_MS) continue
    const accountKey = dictationAccountKey(day, entry.account)
    if (!values.has(accountKey)) keys.add(accountKey)
  }
  return [...keys]
}

interface PendingRefund {
  claimId: string
  pieceId?: string
}

/** The refund_pending marker for one account and day: claims whose give-back failed and must be completed. */
function readPendingRefunds(values: ReadonlyMap<string, unknown>, key: string): PendingRefund[] {
  const raw = values.get(key)
  if (raw === undefined) return []
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw unreadable(key)
  const list = (raw as Record<string, unknown>).claims
  if (!Array.isArray(list)) throw unreadable(key)
  const out: PendingRefund[] = []
  for (const item of list) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) throw unreadable(key)
    const record = item as Record<string, unknown>
    const claimId = requireClaimId(record.claimId)
    if (claimId === null) throw unreadable(key)
    let pieceId: string | undefined
    if (record.pieceId !== undefined) {
      if (typeof record.pieceId !== 'string' || record.pieceId.length === 0 || record.pieceId.length > 64
        || !/^[A-Za-z0-9_-]+$/.test(record.pieceId)) throw unreadable(key)
      pieceId = record.pieceId
    }
    out.push({ claimId, ...(pieceId === undefined ? {} : { pieceId }) })
  }
  return out
}

/** Claim keys of pending refunds for this account and day that are not loaded yet. */
function refundPendingKeys(values: ReadonlyMap<string, unknown>, account: unknown, day: unknown): string[] {
  if (typeof account !== 'string' || account.length === 0 || account.includes(':')) return []
  if (!isValidDay(day)) return []
  const pending = readPendingRefunds(values, dictationRefundKey(day, account))
  return pending.map((item) => dictationClaimKey(day, item.claimId)).filter((key) => !values.has(key))
}

/**
 * Keys an op must load beyond its own: the account counters a sweep of another account's stale claim needs (today,
 * and yesterday for a piece retry), and the claim keys a pending refund for this account and day still needs.
 */
export function dictationExtraKeys(values: ReadonlyMap<string, unknown>, op: DictationLedgerOp): string[] {
  const keys = new Set<string>()
  if (op.op === 'claimDictation' || op.op === 'dictationLeft') {
    for (const key of sweepAccountKeys(values, op.day, op.nowMs)) keys.add(key)
    if (op.op === 'claimDictation' && op.pieceId !== undefined) {
      const prev = dictationPreviousDay(op.day)
      if (prev !== null) {
        for (const key of sweepAccountKeys(values, prev, op.nowMs)) keys.add(key)
        // A refund_pending marker left on the previous day must complete before its piece id is deduped, so load
        // its claim records and, when there are any, the previous day's counter it refunds.
        const pending = refundPendingKeys(values, op.account, prev)
        if (pending.length > 0) {
          for (const key of pending) keys.add(key)
          if (typeof op.account === 'string' && op.account.length > 0 && !op.account.includes(':')) {
            keys.add(dictationAccountKey(prev, op.account))
          }
        }
      }
    }
  }
  if (op.op !== 'dispatchDictation') {
    for (const key of refundPendingKeys(values, op.account, op.day)) keys.add(key)
  }
  return [...keys].filter((key) => !values.has(key))
}

interface Carried {
  values: ReadonlyMap<string, unknown>
  writes: Map<string, unknown>
}

/**
 * Completes every refund_pending marker of one account and day before the op is applied: a claim that still
 * exists gives its seconds back to both counters, leaves the open index, and its claim and piece keys are
 * deleted. A claim that is already gone was refunded when it was released, so only its piece and the marker go.
 */
function carryPendingRefunds(values: ReadonlyMap<string, unknown>, account: string, day: string): Carried {
  const markerKey = dictationRefundKey(day, account)
  const pending = readPendingRefunds(values, markerKey)
  if (pending.length === 0) return { values, writes: new Map() }
  const safeAccount = typeof account === 'string' && account.length > 0 && !account.includes(':') ? account : null
  if (safeAccount === null) return { values, writes: new Map() }
  const view = new Map(values)
  const writes = new Map<string, unknown>()
  const accountKey = dictationAccountKey(day, safeAccount)
  const totalKey = dictationTotalKey(day)
  const openKey = dictationOpenKey(day)
  let accountUsed = readUsed(values, accountKey)
  let totalUsed = readUsed(values, totalKey)
  let index: OpenIndex | null = null
  let countersChanged = false
  let indexChanged = false
  for (const item of pending) {
    const claimKey = dictationClaimKey(day, item.claimId)
    const stored = readClaim(values, claimKey)
    const pieceKey = item.pieceId === undefined ? null : dictationPieceKey(day, safeAccount, item.pieceId)
    if (stored !== null && stored.account === safeAccount && stored.day === day) {
      accountUsed = Math.max(0, accountUsed - stored.seconds)
      totalUsed = Math.max(0, totalUsed - stored.seconds)
      countersChanged = true
      writes.set(claimKey, null)
      view.delete(claimKey)
      const piece = stored.pieceId ?? item.pieceId
      if (piece !== undefined) {
        const storedPieceKey = dictationPieceKey(day, safeAccount, piece)
        writes.set(storedPieceKey, null)
        view.delete(storedPieceKey)
      }
    } else if (pieceKey !== null) {
      writes.set(pieceKey, null)
      view.delete(pieceKey)
    }
    if (index === null) index = readOpenIndex(values, openKey)
    if (index[item.claimId] !== undefined) {
      delete index[item.claimId]
      indexChanged = true
    }
  }
  if (countersChanged) {
    writes.set(accountKey, accountUsed)
    view.set(accountKey, accountUsed)
    writes.set(totalKey, totalUsed)
    view.set(totalKey, totalUsed)
  }
  if (indexChanged) {
    const nextIndex = index ?? {}
    writes.set(openKey, nextIndex)
    view.set(openKey, nextIndex)
  }
  writes.set(markerKey, null)
  view.delete(markerKey)
  return { values: view, writes }
}

interface Swept {
  index: OpenIndex
  used: Map<string, number>
  writes: Map<string, unknown>
}

/**
 * Claims past the grace time that were never dispatched count as given back. Their seconds are removed from both
 * counters here, their claim keys are deleted and they leave the index, so no later op can remove them twice.
 * A claim that was dispatched is never refunded by the sweep, however long the call runs.
 */
function sweepStaleClaims(values: ReadonlyMap<string, unknown>, day: string, nowMs: number): Swept {
  const openKey = dictationOpenKey(day)
  const index = readOpenIndex(values, openKey)
  const used = new Map<string, number>()
  const writes = new Map<string, unknown>()
  let changed = false
  for (const [claimId, entry] of Object.entries(index)) {
    if (entry.dispatched) continue
    if (nowMs - entry.madeAtMs <= DICTATION_CLAIM_GRACE_MS) continue
    const accountKey = dictationAccountKey(day, entry.account)
    const totalKey = dictationTotalKey(day)
    const accountUsed = used.get(accountKey) ?? readUsed(values, accountKey)
    const totalUsed = used.get(totalKey) ?? readUsed(values, totalKey)
    const accountLeft = Math.max(0, accountUsed - entry.seconds)
    const totalLeft = Math.max(0, totalUsed - entry.seconds)
    used.set(accountKey, accountLeft)
    used.set(totalKey, totalLeft)
    writes.set(accountKey, accountLeft)
    writes.set(totalKey, totalLeft)
    writes.set(dictationClaimKey(day, claimId), null)
    // The piece was only reserved, never charged: forget it so a retry of the same piece id is accepted.
    if (entry.pieceId !== undefined) {
      writes.set(dictationPieceKey(day, entry.account, entry.pieceId), null)
    }
    delete index[claimId]
    changed = true
  }
  if (changed) writes.set(openKey, index)
  return { index, used, writes }
}

/** What is left for this account: no more than its own room and no more than the room left for all accounts. */
function leftOf(accountUsed: number, totalUsed: number, limits: DictationLimits): number {
  const byAccount = Math.max(0, limits.secondsPerDayPerAccount - accountUsed)
  const byTotal = Math.max(0, limits.secondsPerDayTotal - totalUsed)
  return Math.min(byAccount, byTotal)
}

type Applied = { result: DictationClaimResult | number | boolean | null; writes: Map<string, unknown> }

function entryOf(record: ClaimRecord): OpenEntry {
  return {
    account: record.account, seconds: record.seconds, madeAtMs: record.madeAtMs,
    dispatched: record.dispatched, ...(record.pieceId === undefined ? {} : { pieceId: record.pieceId }),
  }
}

function claim(values: ReadonlyMap<string, unknown>, op: Extract<DictationLedgerOp, { op: 'claimDictation' }>): Applied {
  const account = requireAccount(op.account)
  const day = requireDay(op.day)
  const seconds = requireSeconds(op.seconds)
  // The owner's bonus for this account and day raises its own limit only; the day total never changes.
  const limits = dictationLimitsFor(values, account, day, readLimits(op.limits))
  const nowMs = requireNow(op.nowMs)
  const pieceId = optionalPieceId(op.pieceId)
  if (typeof op.claimId !== 'string' || op.claimId.length === 0 || op.claimId.includes(':')) {
    throw new RangeError('claimId must be a non-empty string without a colon')
  }

  const accountKey = dictationAccountKey(day, account)
  const totalKey = dictationTotalKey(day)
  const prevDay = pieceId === undefined ? null : dayBefore(day)
  // A refund_pending marker left on the previous day is completed before its piece is deduped: a refunded piece
  // is not charged, so a retry that crosses midnight UTC is judged as new and charged once.
  const prevRefund = prevDay === null
    ? { values, writes: new Map<string, unknown>() }
    : carryPendingRefunds(values, account, prevDay)
  const base = prevRefund.values
  const swept = sweepStaleClaims(base, day, nowMs)
  // A reservation left undispatched on the previous day is swept too (when a piece id is being checked), so a
  // retry that crosses midnight UTC is not refused by a reservation that was already given back.
  const prevSwept = prevDay === null ? null : sweepStaleClaims(base, prevDay, nowMs)
  const sweepWrites = new Map<string, unknown>(prevRefund.writes)
  for (const [key, value] of swept.writes) sweepWrites.set(key, value)
  if (prevSwept !== null) for (const [key, value] of prevSwept.writes) sweepWrites.set(key, value)
  // The dedupe check reads the post-sweep state: a reservation swept by this very operation is already gone.
  const view = new Map(values)
  for (const [key, value] of sweepWrites) {
    if (value === null) view.delete(key)
    else view.set(key, value)
  }
  const accountUsed = swept.used.get(accountKey) ?? readUsed(view, accountKey)
  const totalUsed = swept.used.get(totalKey) ?? readUsed(view, totalKey)
  const secondsLeft = leftOf(accountUsed, totalUsed, limits)

  // A repeat of the same account and piece id on the same day, or on the day after its charge (a retry that
  // crosses midnight UTC): answer from the stored piece state only. A live reservation has not charged the
  // advocate yet, so it is reported as pending (retryable) rather than as already charged. A settled piece with
  // no text is failed (retryable as a new piece): no words exist to charge again.
  if (pieceId !== undefined) {
    const piece = readPiece(view, dictationPieceKey(day, account, pieceId))
      ?? readPiece(view, dictationPieceKey(dayBefore(day), account, pieceId))
    if (piece !== null) {
      const refused = piece.state === 'reserved'
        ? 'piece_pending'
        : piece.state === 'settled' && piece.textLength === null
          ? 'piece_failed'
          : 'piece_charged'
      return { result: { ok: false, secondsLeft, refused, pieceState: piece.state }, writes: sweepWrites }
    }
  }

  // Both limits are judged on the same values. A sum that would leave the safe integer range is past any limit.
  const accountAfter = accountUsed + seconds
  const totalAfter = totalUsed + seconds
  const fits = Number.isSafeInteger(accountAfter) && Number.isSafeInteger(totalAfter) &&
    accountAfter <= limits.secondsPerDayPerAccount && totalAfter <= limits.secondsPerDayTotal
  if (!fits) {
    return { result: { ok: false, secondsLeft }, writes: sweepWrites }
  }

  const record: ClaimRecord = {
    account, day, seconds, madeAtMs: nowMs, dispatched: false,
    ...(pieceId === undefined ? {} : { pieceId }),
  }
  const writes = new Map<string, unknown>(sweepWrites)
  writes.set(accountKey, accountAfter)
  writes.set(totalKey, totalAfter)
  writes.set(dictationClaimKey(day, op.claimId), { ...record })
  writes.set(dictationOpenKey(day), { ...swept.index, [op.claimId]: entryOf(record) })
  if (pieceId !== undefined) {
    writes.set(dictationPieceKey(day, account, pieceId), { state: 'reserved', textLength: null })
  }
  return {
    result: { ok: true, claimId: op.claimId, secondsLeft: leftOf(accountAfter, totalAfter, limits) },
    writes,
  }
}

function dispatch(values: ReadonlyMap<string, unknown>, op: Extract<DictationLedgerOp, { op: 'dispatchDictation' }>): Applied {
  const account = requireAccount(op.account)
  const day = requireDay(op.day)
  const pieceId = optionalPieceId(op.pieceId)
  const claimId = requireClaimId(op.claimId)
  if (claimId === null) return { result: false, writes: new Map() }
  const claimKey = dictationClaimKey(day, claimId)
  const stored = readClaim(values, claimKey)
  if (stored === null || stored.account !== account || stored.day !== day) return { result: false, writes: new Map() }
  if (stored.dispatched) return { result: true, writes: new Map() }

  const writes = new Map<string, unknown>()
  const next: ClaimRecord = { ...stored, dispatched: true }
  writes.set(claimKey, { ...next })
  const openKey = dictationOpenKey(day)
  const index = readOpenIndex(values, openKey)
  if (index[claimId] !== undefined) {
    writes.set(openKey, { ...index, [claimId]: entryOf(next) })
  }
  if (pieceId !== undefined && stored.pieceId === pieceId) {
    const pieceKey = dictationPieceKey(day, account, pieceId)
    if (readPiece(values, pieceKey) !== null) writes.set(pieceKey, { state: 'dispatched', textLength: null })
  }
  return { result: true, writes }
}

function release(values: ReadonlyMap<string, unknown>, op: Extract<DictationLedgerOp, { op: 'releaseDictation' }>): Applied {
  const account = requireAccount(op.account)
  const day = requireDay(op.day)
  const pieceId = optionalPieceId(op.pieceId)
  // An unknown or malformed claim id is an unknown claim: it changes nothing.
  const claimId = requireClaimId(op.claimId)
  if (claimId === null) return { result: null, writes: new Map() }
  const claimKey = dictationClaimKey(day, claimId)
  const stored = readClaim(values, claimKey)
  if (stored === null || stored.account !== account || stored.day !== day) {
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
  writes.set(claimKey, null)
  const openKey = dictationOpenKey(day)
  const index = readOpenIndex(values, openKey)
  if (index[claimId] !== undefined) {
    const next = { ...index }
    delete next[claimId]
    writes.set(openKey, next)
  }
  if (pieceId !== undefined && stored.pieceId === pieceId) {
    writes.set(dictationPieceKey(day, account, pieceId), null)
  }
  return { result: null, writes }
}

function settle(values: ReadonlyMap<string, unknown>, op: Extract<DictationLedgerOp, { op: 'settleDictation' }>): Applied {
  const account = requireAccount(op.account)
  const day = requireDay(op.day)
  const pieceId = optionalPieceId(op.pieceId)
  const textLength = op.textLength === undefined || op.textLength === null ? null : requireSeconds(op.textLength)
  const claimId = requireClaimId(op.claimId)
  if (claimId === null) return { result: null, writes: new Map() }
  const claimKey = dictationClaimKey(day, claimId)
  const stored = readClaim(values, claimKey)
  if (stored === null || stored.account !== account || stored.day !== day) {
    return { result: null, writes: new Map() }
  }
  // A settled claim stays used: its seconds stay in both counters and it is never swept as stale.
  const writes = new Map<string, unknown>()
  writes.set(claimKey, null)
  const openKey = dictationOpenKey(day)
  const index = readOpenIndex(values, openKey)
  if (index[claimId] !== undefined) {
    const next = { ...index }
    delete next[claimId]
    writes.set(openKey, next)
  }
  if (pieceId !== undefined && stored.pieceId === pieceId) {
    // Only the claim state and the length of the answer are kept, never the text itself.
    writes.set(dictationPieceKey(day, account, pieceId), { state: 'settled', textLength })
  }
  // PLAN3 K7 (piece A6): a settled dictation marks the day as used, in the month of its day and on the IST day of
  // nowMs (the Durable Object stamps it; a direct call without a clock leaves the counting key alone). The stored
  // daysUsed value only COUNTS: a damaged one is left as it is and the settle goes on (COMMON3 rule 3).
  if (op.nowMs !== undefined) {
    const nowMs = requireNow(op.nowMs)
    try {
      for (const [key, value] of markDayUsed(values, account, day.slice(0, 7), 'dictation', nowMs)) writes.set(key, value)
    } catch {
      // Damaged daysUsed: left alone; nothing about the claim, the counters or the piece changes.
    }
  }
  return { result: null, writes }
}

function left(values: ReadonlyMap<string, unknown>, op: Extract<DictationLedgerOp, { op: 'dictationLeft' }>): Applied {
  const account = requireAccount(op.account)
  const day = requireDay(op.day)
  const limits = dictationLimitsFor(values, account, day, readLimits(op.limits))
  const nowMs = requireNow(op.nowMs)
  const swept = sweepStaleClaims(values, day, nowMs)
  const accountUsed = swept.used.get(dictationAccountKey(day, account)) ?? readUsed(values, dictationAccountKey(day, account))
  const totalUsed = swept.used.get(dictationTotalKey(day)) ?? readUsed(values, dictationTotalKey(day))
  return { result: leftOf(accountUsed, totalUsed, limits), writes: swept.writes }
}

function markRefund(values: ReadonlyMap<string, unknown>, op: Extract<DictationLedgerOp, { op: 'markDictationRefund' }>): Applied {
  const account = requireAccount(op.account)
  const day = requireDay(op.day)
  const pieceId = optionalPieceId(op.pieceId)
  const claimId = requireClaimId(op.claimId)
  if (claimId === null) return { result: null, writes: new Map() }
  const key = dictationRefundKey(day, account)
  const existing = readPendingRefunds(values, key)
  if (existing.some((item) => item.claimId === claimId)) return { result: null, writes: new Map() }
  const claims = [...existing, { claimId, ...(pieceId === undefined ? {} : { pieceId }) }]
  return { result: null, writes: new Map([[key, { claims }]]) }
}

function applyOp(values: ReadonlyMap<string, unknown>, op: DictationLedgerOp): Applied {
  switch (op.op) {
    case 'claimDictation':
      return claim(values, op)
    case 'dispatchDictation':
      return dispatch(values, op)
    case 'releaseDictation':
      return release(values, op)
    case 'settleDictation':
      return settle(values, op)
    case 'dictationLeft':
      return left(values, op)
    case 'markDictationRefund':
      return markRefund(values, op)
  }
}

/**
 * Every op that reads the counters first completes any refund_pending marker for its account and day, so a
 * give-back that failed twice is made good on the next operation. Dispatch reads no counter and is not one.
 */
function apply(values: ReadonlyMap<string, unknown>, op: DictationLedgerOp): Applied {
  const account = requireAccount(op.account)
  const day = requireDay(op.day)
  if (op.op === 'dispatchDictation') return applyOp(values, op)
  // The owner's pause refuses first and writes nothing at all: no refund marker is carried out, no sweep is written.
  // A paused claim answers service_paused with zero seconds left; a paused dictationLeft answers zero.
  if (op.op === 'claimDictation' || op.op === 'dictationLeft') {
    if (pausedFor(values, 'dictation')) {
      const result: DictationClaimResult | number = op.op === 'claimDictation'
        ? { ok: false, secondsLeft: 0, reason: 'service_paused' }
        : 0
      return { result, writes: new Map() }
    }
  }
  const carried = carryPendingRefunds(values, account, day)
  const inner = applyOp(carried.values, op)
  if (carried.writes.size === 0) return inner
  const writes = new Map(carried.writes)
  for (const [key, value] of inner.writes) writes.set(key, value)
  return { result: inner.result, writes }
}

const pieceKeysFor = (op: { day: string; account: string; pieceId?: string }): string[] => {
  const pieceId = optionalPieceId(op.pieceId)
  return pieceId === undefined ? [] : [dictationPieceKey(op.day, op.account, pieceId)]
}

/** A claim reads today's piece, and yesterday's too so a retry crossing midnight UTC is still refused. */
const claimPieceKeysFor = (op: { day: string; account: string; pieceId?: string }): string[] => {
  const keys = pieceKeysFor(op)
  if (keys.length === 0 || !DAY.test(op.day)) return keys
  const pieceId = optionalPieceId(op.pieceId) as string
  keys.push(dictationPieceKey(dayBefore(op.day), op.account, pieceId))
  return keys
}

export const dictationLedgerKeys: DictationLedgerKeys = (op) => {
  const account = typeof op.account === 'string' ? op.account : ''
  const refundKey = dictationRefundKey(op.day, account)
  switch (op.op) {
    case 'claimDictation': {
      const keys = [dictationAccountKey(op.day, op.account), dictationTotalKey(op.day), dictationOpenKey(op.day),
        refundKey, dictationBonusKey(op.day, account), PAUSE_KEY, overrideKey(account), SHARED_LIMITS_KEY,
        ...claimPieceKeysFor(op)]
      if (op.pieceId !== undefined) {
        const prev = dictationPreviousDay(op.day)
        if (prev !== null) {
          keys.push(dictationOpenKey(prev), dictationTotalKey(prev), dictationRefundKey(prev, account))
        }
      }
      return keys
    }
    case 'dispatchDictation':
      return [dictationClaimKey(op.day, typeof op.claimId === 'string' ? op.claimId : ''), dictationOpenKey(op.day),
        ...pieceKeysFor(op)]
    case 'releaseDictation':
      return [
        dictationClaimKey(op.day, typeof op.claimId === 'string' ? op.claimId : ''),
        dictationAccountKey(op.day, op.account),
        dictationTotalKey(op.day),
        dictationOpenKey(op.day),
        refundKey,
        ...pieceKeysFor(op),
      ]
    case 'settleDictation': {
      const keys = [
        dictationClaimKey(op.day, typeof op.claimId === 'string' ? op.claimId : ''),
        dictationAccountKey(op.day, op.account),
        dictationTotalKey(op.day),
        dictationOpenKey(op.day),
        refundKey,
        ...pieceKeysFor(op),
      ]
      // The day-used counter read by the settle that marks it (PLAN3 K7); only when the op carries its clock.
      if (typeof op.nowMs === 'number' && typeof op.day === 'string' && typeof op.account === 'string') {
        keys.push(daysUsedKey(op.day.slice(0, 7), op.account))
      }
      return keys
    }
    case 'dictationLeft':
      return [dictationAccountKey(op.day, op.account), dictationTotalKey(op.day), dictationOpenKey(op.day), refundKey,
        dictationBonusKey(op.day, account), PAUSE_KEY, overrideKey(account), SHARED_LIMITS_KEY]
    case 'markDictationRefund':
      return [
        refundKey,
        dictationAccountKey(op.day, op.account),
        dictationTotalKey(op.day),
        dictationOpenKey(op.day),
      ]
  }
}

export const applyDictationLedgerOp: ApplyDictationLedgerOp = apply as unknown as ApplyDictationLedgerOp

/**
 * Keys of days older than three days, for the Durable Object's daily alarm. Only keys under `dictation:` whose
 * second part is a real day are considered; a money key or a key of another shape is left alone.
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
