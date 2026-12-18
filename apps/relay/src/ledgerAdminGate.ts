// Admin page v1, piece P3: the admin session, rate limits, idempotency and the audit rows inside the one ledger
// object. Pure, like ledger.ts: the Durable Object supplies the values and the storage; nothing here is I/O or a
// clock. The key names are the contract (signaturesAdmin.ts).
//
// Stored shapes (private to this file; the public types are in signaturesAdmin.ts):
//   adminNonce:<sha256>  { issuedAtMs, expiresAtMs }                  an unbound nonce, live for ADMIN_NONCE_TTL_MS
//                        { issuedAtMs, sub, tokenHash, expMs }        once bound: a session for one ID token
//   adminNonces          { <sha256>: expiresAtMs }                    the live unbound nonces, at most 20
//   audit:<month>:<seq>  AuditRow                                      the row; id is <month>:<seq>
//   auditSeq             number                                        the last seq given out (missing: 0)
//   adminDone:<id>       { response, kvStep, outcome, atMs }           the first answer; atMs is used only to sweep
//   adminRate:<sub>:<hour>  number                                     changes in a UTC hour (ADMIN_ACTS_PER_HOUR)
//   adminAdds:<sub>:<day>   number                                     adds in a UTC day (ADMIN_ADDS_PER_DAY)
//
// A stored value of the wrong shape, negative or not a safe integer makes the op throw and write nothing, as in
// ledger.ts. A refusal writes nothing either: the first call with a live nonce binds it only when it passes.
import type { MonthKey } from '@arzi/core/types'
import {
  ADMIN_ACTS_PER_HOUR,
  ADMIN_ADDS_PER_DAY,
  ADMIN_IAT_SKEW_MS,
  ADMIN_NONCES_LIVE_MAX,
  ADMIN_NONCE_TTL_MS,
  AUDIT_KEEP_MONTHS,
  type AdminService,
  type AuditAction,
  type AuditOutcome,
  type AuditRow,
  type BonusKind,
} from '@arzi/core/apiAdmin'
import { isAmount, unreadable } from './ledger'
import type {
  AppendAudit,
  DoneRecord,
  FindDone,
  GateCheck,
  GateResult,
  IssueNonce,
  KvStep,
  NonceIssueResult,
} from './signaturesAdmin'

/** Holds the nonce's record for ADMIN_NONCE_TTL_MS: issued, then bound to {sub, tokenHash, expMs}. */
export const adminNonceKey = (nonceHash: string): string => `adminNonce:${nonceHash}`
/** The live nonce hashes with their expiry, so the cap of ADMIN_NONCES_LIVE_MAX is read from one key. */
export const ADMIN_NONCE_INDEX = 'adminNonces'
export const auditKey = (month: MonthKey, seq: number): string => `audit:${month}:${seq}`
export const AUDIT_SEQ = 'auditSeq'
export const adminDoneKey = (idempotencyId: string): string => `adminDone:${idempotencyId}`
/** hour: UTC 'YYYY-MM-DDTHH'. */
export const adminRateKey = (sub: string, hour: string): string => `adminRate:${sub}:${hour}`
/** day: UTC 'YYYY-MM-DD'. */
export const adminAddsKey = (sub: string, day: string): string => `adminAdds:${sub}:${day}`

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const pad2 = (value: number): string => String(value).padStart(2, '0')

/** Keys are split on ':', so a key part never carries one. */
function requireKeyPart(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.includes(':')) {
    throw new RangeError(`${name} must be a non-empty string without a colon`)
  }
  return value
}

function requireNow(value: unknown): number {
  if (!isAmount(value)) throw new RangeError('nowMs must be a non-negative safe integer')
  return value
}

/** The UTC hour 'YYYY-MM-DDTHH' of a moment, the hour the act count is kept for. */
export function adminHourOf(nowMs: number): string {
  const now = new Date(requireNow(nowMs))
  return `${String(now.getUTCFullYear())}-${pad2(now.getUTCMonth() + 1)}-${pad2(now.getUTCDate())}T${pad2(now.getUTCHours())}`
}

/** The UTC day 'YYYY-MM-DD' of a moment, the day the add count is kept for. */
export function adminDayOf(nowMs: number): string {
  const now = new Date(requireNow(nowMs))
  return `${String(now.getUTCFullYear())}-${pad2(now.getUTCMonth() + 1)}-${pad2(now.getUTCDate())}`
}

/** The UTC month 'YYYY-MM' of a moment. */
function monthOfMs(nowMs: number): MonthKey {
  const now = new Date(nowMs)
  return `${String(now.getUTCFullYear())}-${pad2(now.getUTCMonth() + 1)}`
}

/** A month 'YYYY-MM' as a running month number, or null when malformed. */
function monthIndexOf(month: string): number | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month)
  if (!match) return null
  const year = Number(match[1])
  const monthNumber = Number(match[2])
  if (monthNumber < 1 || monthNumber > 12) return null
  return year * 12 + (monthNumber - 1)
}

function monthIndexOfMs(nowMs: number): number {
  return monthIndexOf(monthOfMs(nowMs)) as number
}

// ---- nonce records and the live index ---------------------------------------------------------------------------

interface NonceRecord {
  issuedAtMs: number
  /** The record's own expiry: issuedAtMs + TTL while unbound, expMs once bound. */
  expiresAtMs: number
  bound: { sub: string; tokenHash: string; expMs: number } | null
}

function readNonce(raw: unknown, key: string): NonceRecord | null {
  if (raw === undefined) return null
  if (!isRecord(raw)) throw unreadable(key)
  if (!isAmount(raw.issuedAtMs)) throw unreadable(key)
  const hasSub = raw.sub !== undefined
  const hasToken = raw.tokenHash !== undefined
  const hasExp = raw.expMs !== undefined
  if (hasSub || hasToken || hasExp) {
    if (!hasSub || !hasToken || !hasExp) throw unreadable(key)
    if (typeof raw.sub !== 'string' || raw.sub.length === 0 || raw.sub.includes(':')) throw unreadable(key)
    if (typeof raw.tokenHash !== 'string' || raw.tokenHash.length === 0 || raw.tokenHash.includes(':')) {
      throw unreadable(key)
    }
    if (!isAmount(raw.expMs)) throw unreadable(key)
    return {
      issuedAtMs: raw.issuedAtMs,
      expiresAtMs: raw.expMs,
      bound: { sub: raw.sub, tokenHash: raw.tokenHash, expMs: raw.expMs },
    }
  }
  if (!isAmount(raw.expiresAtMs) || raw.expiresAtMs <= raw.issuedAtMs) throw unreadable(key)
  return { issuedAtMs: raw.issuedAtMs, expiresAtMs: raw.expiresAtMs, bound: null }
}

/** Lenient read for the sweep: a damaged record is left alone, never deleted by guess. */
function readableNonce(raw: unknown): NonceRecord | null {
  try {
    return readNonce(raw, ADMIN_NONCE_INDEX)
  } catch {
    return null
  }
}

/** The live nonce index: nonceHash -> expiry ms. Missing reads as empty; a damaged index throws. */
function readNonceIndex(values: ReadonlyMap<string, unknown>): Record<string, number> {
  const raw = values.get(ADMIN_NONCE_INDEX)
  if (raw === undefined) return {}
  if (!isRecord(raw)) throw unreadable(ADMIN_NONCE_INDEX)
  const out: Record<string, number> = {}
  for (const [hash, expiry] of Object.entries(raw)) {
    if (hash.length === 0 || hash.includes(':')) throw unreadable(ADMIN_NONCE_INDEX)
    if (!isAmount(expiry)) throw unreadable(ADMIN_NONCE_INDEX)
    out[hash] = expiry
  }
  return out
}

// ---- issueNonce -------------------------------------------------------------------------------------------------

export const issueNonce: IssueNonce = (values, input) => {
  const nonceHash = requireKeyPart(input.nonceHash, 'nonceHash')
  const nowMs = requireNow(input.nowMs)
  const expiresAtMs = nowMs + ADMIN_NONCE_TTL_MS
  if (!Number.isSafeInteger(expiresAtMs)) throw new RangeError('nowMs is out of range')
  const index = readNonceIndex(values)
  const kept: Record<string, number> = {}
  for (const [hash, expiry] of Object.entries(index)) if (expiry > nowMs) kept[hash] = expiry
  // A live hash being reissued takes its own slot; a new one needs a free slot under the cap.
  if (kept[nonceHash] === undefined && Object.keys(kept).length >= ADMIN_NONCES_LIVE_MAX) {
    const result: NonceIssueResult = { ok: false, reason: 'rate_limited' }
    return { result, writes: new Map() }
  }
  const writes = new Map<string, unknown>()
  writes.set(adminNonceKey(nonceHash), { issuedAtMs: nowMs, expiresAtMs })
  writes.set(ADMIN_NONCE_INDEX, { ...kept, [nonceHash]: expiresAtMs })
  const result: NonceIssueResult = { ok: true, expiresAtMs }
  return { result, writes }
}

// ---- gateCheck --------------------------------------------------------------------------------------------------

function readCount(values: ReadonlyMap<string, unknown>, key: string): number {
  const raw = values.get(key)
  if (raw === undefined) return 0
  if (!isAmount(raw)) throw unreadable(key)
  return raw
}

const NO_SESSION: GateResult = { ok: false, reason: 'no_session' }
const RATE_LIMITED: GateResult = { ok: false, reason: 'rate_limited' }

export const gateCheck: GateCheck = (values, input) => {
  const { session, use } = input
  if (use !== 'read' && use !== 'act' && use !== 'add') throw new RangeError('use must be read, act or add')
  const nowMs = requireNow(input.nowMs)
  if (typeof session.email !== 'string' || session.email.length === 0) {
    throw new RangeError('email must be a non-empty string')
  }
  const sub = requireKeyPart(session.sub, 'sub')
  const nonceHash = requireKeyPart(session.nonceHash, 'nonceHash')
  requireKeyPart(session.tokenHash, 'tokenHash')
  if (!isAmount(session.iatSec) || !Number.isSafeInteger(session.iatSec * 1000)) {
    throw new RangeError('iatSec must be a non-negative safe integer of seconds')
  }
  if (!isAmount(session.expMs)) throw new RangeError('expMs must be a non-negative safe integer')

  const key = adminNonceKey(nonceHash)
  const nonce = readNonce(values.get(key), key)
  if (nonce === null) return { result: NO_SESSION, writes: new Map() }
  // An unbound nonce lives for its TTL; a bound one is a session for one ID token.
  if (nowMs >= nonce.expiresAtMs) return { result: NO_SESSION, writes: new Map() }
  if (nowMs >= session.expMs) return { result: NO_SESSION, writes: new Map() }
  // The token must have been issued no earlier than the nonce, allowing the skew.
  if (session.iatSec * 1000 < nonce.issuedAtMs - ADMIN_IAT_SKEW_MS) {
    return { result: NO_SESSION, writes: new Map() }
  }
  if (nonce.bound !== null) {
    if (nonce.bound.sub !== sub || nonce.bound.tokenHash !== session.tokenHash
      || nonce.bound.expMs !== session.expMs) {
      return { result: NO_SESSION, writes: new Map() }
    }
  }

  // Rate caps: a read counts nothing, an act one change, an add one change and one add. A refusal writes nothing.
  const writes = new Map<string, unknown>()
  if (use === 'act' || use === 'add') {
    const hourKey = adminRateKey(sub, adminHourOf(nowMs))
    const hourCount = readCount(values, hourKey)
    if (hourCount >= ADMIN_ACTS_PER_HOUR) return { result: RATE_LIMITED, writes: new Map() }
    let dayKey: string | null = null
    let dayCount = 0
    if (use === 'add') {
      dayKey = adminAddsKey(sub, adminDayOf(nowMs))
      dayCount = readCount(values, dayKey)
      if (dayCount >= ADMIN_ADDS_PER_DAY) return { result: RATE_LIMITED, writes: new Map() }
    }
    writes.set(hourKey, hourCount + 1)
    if (dayKey !== null) writes.set(dayKey, dayCount + 1)
  }
  if (nonce.bound === null) {
    writes.set(key, {
      issuedAtMs: nonce.issuedAtMs, sub, tokenHash: session.tokenHash, expMs: session.expMs,
    })
  }
  return { result: { ok: true }, writes }
}

// ---- appendAudit ------------------------------------------------------------------------------------------------

const ACTIONS: readonly AuditAction[] = ['give-bonus', 'pause', 'allow-add', 'allow-remove']
const OUTCOMES: readonly AuditOutcome[] = ['applied', 'started', 'ok', 'kv_failed']
const SERVICES: readonly AdminService[] = ['drafting', 'ik', 'dictation']
const KINDS: readonly BonusKind[] = ['drafts', 'summaryReview', 'ikMicroUsd', 'dictationSeconds']

function failRow(): RangeError {
  return new RangeError('audit row does not match its action')
}

function requireText(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) throw failRow()
  return value
}

/** Checks the row's fields and their action; returns a clean copy with only the fields of the row. */
function cleanRow(row: Omit<AuditRow, 'id'>): Omit<AuditRow, 'id'> {
  if (!isRecord(row)) throw failRow()
  if (!isAmount(row.atMs)) throw failRow()
  const by = requireText(row.by)
  if (!ACTIONS.includes(row.action)) throw failRow()
  if (!OUTCOMES.includes(row.outcome)) throw failRow()
  if (row.action === 'give-bonus') {
    if (row.outcome !== 'applied') throw failRow()
    if (row.service !== null || row.paused !== null) throw failRow()
    if (row.amount === null || !isAmount(row.amount)) throw failRow()
    if (row.kind === null || !KINDS.includes(row.kind)) throw failRow()
    return {
      atMs: row.atMs, by, action: row.action, outcome: row.outcome,
      email: requireText(row.email), service: null, kind: row.kind, amount: row.amount, paused: null,
    }
  }
  if (row.action === 'pause') {
    if (row.outcome !== 'applied') throw failRow()
    if (row.email !== null || row.kind !== null || row.amount !== null) throw failRow()
    if (row.service === null || !SERVICES.includes(row.service)) throw failRow()
    if (typeof row.paused !== 'boolean') throw failRow()
    return {
      atMs: row.atMs, by, action: row.action, outcome: row.outcome,
      email: null, service: row.service, kind: null, amount: null, paused: row.paused,
    }
  }
  // allow-add and allow-remove: started, ok or kv_failed.
  if (row.outcome === 'applied') throw failRow()
  if (row.service !== null || row.kind !== null || row.amount !== null || row.paused !== null) throw failRow()
  return {
    atMs: row.atMs, by, action: row.action, outcome: row.outcome,
    email: requireText(row.email), service: null, kind: null, amount: null, paused: null,
  }
}

export const appendAudit: AppendAudit = (values, row) => {
  const clean = cleanRow(row)
  const rawSeq = values.get(AUDIT_SEQ)
  if (rawSeq !== undefined && !isAmount(rawSeq)) throw unreadable(AUDIT_SEQ)
  const seq = rawSeq === undefined ? 0 : rawSeq
  const next = seq + 1
  if (!Number.isSafeInteger(next)) throw unreadable(AUDIT_SEQ)
  const month = monthOfMs(clean.atMs)
  const id = `${month}:${next}`
  const key = auditKey(month, next)
  // A row already sitting under the next sequence is damaged state: never overwrite an audit row.
  if (values.get(key) !== undefined) throw unreadable(key)
  const writes = new Map<string, unknown>()
  writes.set(AUDIT_SEQ, next)
  writes.set(key, { id, ...clean })
  return { id, writes }
}

// ---- findDone and the stored first answer ----------------------------------------------------------------------

/**
 * Decision (admin page v1, AWR): `adminDone:<idempotencyId>` stores { response, kvStep, outcome, atMs } and
 * DoneRecord requires atMs on new writes (P4 writes the current time). A record written before atMs existed has
 * no time to age, so it is treated as fresh: readDone returns it with atMs 0 and the sweep keeps it.
 */
export type StoredDoneRecord = DoneRecord

/** Builds the stored value of a done record; use this when writing adminDone in an op. */
export function storedDoneRecord(done: DoneRecord, atMs: number = done.atMs): StoredDoneRecord {
  if (!isAmount(atMs)) throw new RangeError('atMs must be a non-negative safe integer')
  return {
    response: { result: done.response.result, before: done.response.before, after: done.response.after },
    kvStep: done.kvStep,
    outcome: done.outcome,
    atMs,
  }
}

/** atMs 0 stands for an old record written before atMs was kept; it is treated as fresh, never as the epoch. */
export const DONE_AT_MS_UNKNOWN = 0

function readDone(raw: unknown, key: string): StoredDoneRecord | null {
  if (raw === undefined) return null
  if (!isRecord(raw)) throw unreadable(key)
  const { response, kvStep, outcome, atMs } = raw
  if (atMs !== undefined && !isAmount(atMs)) throw unreadable(key)
  if (kvStep !== 'put' && kvStep !== 'delete' && kvStep !== null) throw unreadable(key)
  if (!OUTCOMES.includes(outcome as AuditOutcome)) throw unreadable(key)
  if (!isRecord(response)) throw unreadable(key)
  if (response.result !== 'applied' && response.result !== 'repeat') throw unreadable(key)
  const { before, after } = response
  const bothBoolean = typeof before === 'boolean' && typeof after === 'boolean'
  const bothAmounts = isAmount(before) && isAmount(after)
  if (!bothBoolean && !bothAmounts) throw unreadable(key)
  return {
    response: { result: response.result, before, after } as DoneRecord['response'],
    kvStep: kvStep as KvStep,
    outcome: outcome as AuditOutcome,
    atMs: atMs === undefined ? DONE_AT_MS_UNKNOWN : atMs,
  }
}

/** Lenient read for the sweep: a damaged done record is left alone, never deleted by guess. */
function readableDone(raw: unknown, key: string): StoredDoneRecord | null {
  try {
    return readDone(raw, key)
  } catch {
    return null
  }
}

export const findDone: FindDone = (values, idempotencyId) => {
  const id = requireKeyPart(idempotencyId, 'idempotencyId')
  const key = adminDoneKey(id)
  return readDone(values.get(key), key)
}

// ---- the sweep: audit rows and done keys kept 12 months, expired nonces cleared ---------------------------------

/** Lenient read for the sweep: a damaged index is left alone. */
function readableIndex(values: ReadonlyMap<string, unknown>): Record<string, number> | null {
  try {
    return readNonceIndex(values)
  } catch {
    return null
  }
}

const AUDIT_KEY = /^audit:(\d{4})-(\d{2}):(\d+)$/

function auditMonthIndexOfKey(key: string): number | null {
  const match = AUDIT_KEY.exec(key)
  if (!match) return null
  return monthIndexOf(`${match[1]}-${match[2]}`)
}

/**
 * Keys the daily alarm deletes, as a writes map of nulls: audit rows and adminDone records whose UTC month is
 * AUDIT_KEEP_MONTHS or more behind the current month (a row of the current month and the 11 before it are kept),
 * expired adminNonce records, and expired entries of adminNonces (written back pruned, or deleted when none is
 * left). auditSeq is never touched, so the sequence keeps counting up. A damaged value is left alone, and so is a
 * key of another shape.
 */
export function sweepAdmin(values: ReadonlyMap<string, unknown>, nowMs: number): Map<string, unknown> {
  const current = monthIndexOfMs(requireNow(nowMs))
  const writes = new Map<string, unknown>()
  for (const [key, value] of values) {
    if (key.startsWith('audit:')) {
      const monthIndex = auditMonthIndexOfKey(key)
      if (monthIndex !== null && current - monthIndex >= AUDIT_KEEP_MONTHS) writes.set(key, null)
    } else if (key.startsWith('adminDone:')) {
      const done = readableDone(value, key)
      // atMs 0: an old record without a time, treated as fresh (never deleted by guess).
      if (done !== null && done.atMs !== DONE_AT_MS_UNKNOWN
        && current - monthIndexOfMs(done.atMs) >= AUDIT_KEEP_MONTHS) writes.set(key, null)
    } else if (key.startsWith('adminNonce:')) {
      const nonce = readableNonce(value)
      if (nonce !== null && nowMs >= nonce.expiresAtMs) writes.set(key, null)
    }
  }
  if (values.get(ADMIN_NONCE_INDEX) !== undefined) {
    const index = readableIndex(values)
    if (index !== null) {
      const kept: Record<string, number> = {}
      let changed = false
      for (const [hash, expiry] of Object.entries(index)) {
        if (expiry > nowMs) kept[hash] = expiry
        else changed = true
      }
      if (changed) writes.set(ADMIN_NONCE_INDEX, Object.keys(kept).length > 0 ? kept : null)
    }
  }
  return writes
}
