// Admin page v1, piece P3, fix round AF2: the admin session, rate limits, idempotency and the audit rows inside the
// one ledger object. Pure, like ledger.ts: the Durable Object supplies the values and the storage; nothing here is
// I/O or a clock. The key names are the contract (signaturesAdmin.ts).
//
// Decision (fix round AF2, stateless nonce): /v1/admin/nonce is signed (adminNonce.ts) and writes nothing, so there is
// no issueNonce, no live-nonce index and no ADMIN_NONCES_LIVE_MAX. The gate receives the already verified
// {nonceHash, issuedAtMs}; the first admin call binds adminNonce:<nonceHash> to {issuedAtMs, sub, tokenHash, expMs}.
//
// Stored shapes (private to this file; the public types are in signaturesAdmin.ts):
//   adminNonce:<sha256>  { issuedAtMs, sub, tokenHash, expMs, ended? }   one session for one ID token
//                        { issuedAtMs, expiresAtMs }                      an old unbound record (bound on next use)
//   adminOwner:<email>   <sub>                                           the first-use pin, written once, never swept
//   audit:<month>:<seq>  AuditRow                                        the row; id is <month>:<seq>
//   auditSeq             number                                          the last seq given out (missing: 0)
//   adminDone:<id>       { response, kvStep, outcome, atMs, bodyHash }   the first answer and the body it was for
//   adminRate:<sub>:<hour>  number                                       changes in a UTC hour (ADMIN_ACTS_PER_HOUR)
//   adminAdds:<sub>:<day>   number                                       adds in a UTC day (ADMIN_ADDS_PER_DAY)
//
// A stored value of the wrong shape, negative or not a safe integer makes the op throw and write nothing, as in
// ledger.ts. A refusal writes nothing either: the first call with a live nonce binds it only when it passes.
import type { MonthKey } from '@arzi/core/types'
import {
  ADMIN_ACTS_PER_HOUR,
  ADMIN_ADDS_PER_DAY,
  ADMIN_IAT_SKEW_MS,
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
  KvStep,
  RateCheck,
} from './signaturesAdmin'

/** Holds the session's record for one ID token: bound to {sub, tokenHash, expMs}, ended on sign-out. */
export const adminNonceKey = (nonceHash: string): string => `adminNonce:${nonceHash}`
/** The first-use owner pin of a {"sub":null} admin email: the sub, written once inside the DO transaction. */
export const adminOwnerKey = (email: string): string => `adminOwner:${email}`
export const auditKey = (month: MonthKey, seq: number): string => `audit:${month}:${seq}`
export const AUDIT_SEQ = 'auditSeq'
export const adminDoneKey = (idempotencyId: string): string => `adminDone:${idempotencyId}`
/** hour: UTC 'YYYY-MM-DDTHH'. */
export const adminRateKey = (sub: string, hour: string): string => `adminRate:${sub}:${hour}`
/** day: UTC 'YYYY-MM-DD'. */
export const adminAddsKey = (sub: string, day: string): string => `adminAdds:${sub}:${day}`
/** The latest completed allow-list change of an email (set when an allowFinish records ok). */
export const adminAllowLatestKey = (email: string): string => `adminAllowLatest:${email}`
/** The last allow-list order number given to a change of an email (SG6): seq = stored + 1 at allowStart. */
export const adminAllowSeqKey = (email: string): string => `adminAllowSeq:${email}`
/** The per-email in-flight allow-list lock (SG7): one change per email at a time hold it while its KV step is owed. */
export const adminAllowBusyKey = (email: string): string => `adminAllowBusy:${email}`
/** SG7: the per-email in-flight lock is stale after this long; a new change may then start. */
export const ALLOW_BUSY_MS = 60_000

const DAY_MS = 24 * 60 * 60 * 1000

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

// ---- nonce records -----------------------------------------------------------------------------------------------

interface NonceRecord {
  issuedAtMs: number
  /** The record's own expiry: issuedAtMs + TTL while unbound (old shape), expMs once bound. */
  expiresAtMs: number
  bound: { sub: string; tokenHash: string; expMs: number } | null
  /** Sign-out marks the bound record ended: every later call with that token is no_session. */
  ended: boolean
}

function readNonce(raw: unknown, key: string): NonceRecord | null {
  if (raw === undefined) return null
  if (!isRecord(raw)) throw unreadable(key)
  if (!isAmount(raw.issuedAtMs)) throw unreadable(key)
  let ended = false
  if (raw.ended !== undefined) {
    if (typeof raw.ended !== 'boolean') throw unreadable(key)
    ended = raw.ended
  }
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
      ended,
    }
  }
  if (!isAmount(raw.expiresAtMs) || raw.expiresAtMs <= raw.issuedAtMs) throw unreadable(key)
  return { issuedAtMs: raw.issuedAtMs, expiresAtMs: raw.expiresAtMs, bound: null, ended }
}

/** Lenient read for the sweep: a damaged record is left alone, never deleted by guess. */
function readableNonce(raw: unknown): NonceRecord | null {
  try {
    return readNonce(raw, 'adminNonce')
  } catch {
    return null
  }
}

// ---- gateCheck: the session check and the first-use pin -----------------------------------------------------------

const NO_SESSION: GateResult = { ok: false, reason: 'no_session' }
const RATE_LIMITED: GateResult = { ok: false, reason: 'rate_limited' }

export const gateCheck: GateCheck = (values, input) => {
  const { session } = input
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
  const issuedAtMs = requireNow(session.issuedAtMs)

  const key = adminNonceKey(nonceHash)
  const nonce = readNonce(values.get(key), key)
  if (nonce !== null) {
    if (nonce.ended) return { result: NO_SESSION, writes: new Map() }
    if (nonce.issuedAtMs !== issuedAtMs) return { result: NO_SESSION, writes: new Map() }
    if (nowMs >= nonce.expiresAtMs) return { result: NO_SESSION, writes: new Map() }
    if (nowMs >= session.expMs) return { result: NO_SESSION, writes: new Map() }
    if (session.iatSec * 1000 < issuedAtMs - ADMIN_IAT_SKEW_MS) return { result: NO_SESSION, writes: new Map() }
    if (nonce.bound !== null) {
      if (nonce.bound.sub !== sub || nonce.bound.tokenHash !== session.tokenHash
        || nonce.bound.expMs !== session.expMs) {
        return { result: NO_SESSION, writes: new Map() }
      }
    }
  } else {
    // First use of a verified stateless nonce: it must still be inside its 10 minutes, and the token fresh enough.
    if (nowMs > issuedAtMs + ADMIN_NONCE_TTL_MS) return { result: NO_SESSION, writes: new Map() }
    if (nowMs >= session.expMs) return { result: NO_SESSION, writes: new Map() }
    if (session.iatSec * 1000 < issuedAtMs - ADMIN_IAT_SKEW_MS) return { result: NO_SESSION, writes: new Map() }
  }

  const writes = new Map<string, unknown>()
  // First-use owner pin: a {"sub":null} admin email is pinned to the first sub that signs in, written once.
  if (session.pinSub) {
    const ownerKey = adminOwnerKey(session.email)
    const owner = values.get(ownerKey)
    if (owner === undefined) {
      writes.set(ownerKey, sub)
    } else {
      if (typeof owner !== 'string' || owner.length === 0 || owner.includes(':')) throw unreadable(ownerKey)
      if (owner !== sub) return { result: NO_SESSION, writes: new Map() }
    }
  }
  if (nonce === null || nonce.bound === null) {
    writes.set(key, { issuedAtMs, sub, tokenHash: session.tokenHash, expMs: session.expMs })
  }
  return { result: { ok: true }, writes }
}

// ---- rateCheck: the rate caps ------------------------------------------------------------------------------------

function readCount(values: ReadonlyMap<string, unknown>, key: string): number {
  const raw = values.get(key)
  if (raw === undefined) return 0
  if (!isAmount(raw)) throw unreadable(key)
  return raw
}

export const rateCheck: RateCheck = (values, input) => {
  const { use } = input
  if (use !== 'read' && use !== 'act' && use !== 'add') throw new RangeError('use must be read, act or add')
  const nowMs = requireNow(input.nowMs)
  const sub = requireKeyPart(input.sub, 'sub')
  if (use === 'read') return { result: { ok: true }, writes: new Map() }
  // A read counts nothing, an act one change, an add one change and one add. A refusal writes nothing.
  const hourKey = adminRateKey(sub, adminHourOf(nowMs))
  const hourCount = readCount(values, hourKey)
  if (hourCount >= ADMIN_ACTS_PER_HOUR) return { result: RATE_LIMITED, writes: new Map() }
  const writes = new Map<string, unknown>()
  let dayKey: string | null = null
  let dayCount = 0
  if (use === 'add') {
    dayKey = adminAddsKey(sub, adminDayOf(nowMs))
    dayCount = readCount(values, dayKey)
    if (dayCount >= ADMIN_ADDS_PER_DAY) return { result: RATE_LIMITED, writes: new Map() }
  }
  writes.set(hourKey, hourCount + 1)
  if (dayKey !== null) writes.set(dayKey, dayCount + 1)
  return { result: { ok: true }, writes }
}

// ---- appendAudit ------------------------------------------------------------------------------------------------

const ACTIONS: readonly AuditAction[] = ['give-bonus', 'pause', 'allow-add', 'allow-remove', 'set-override', 'announce',
  'set-limit', 'pause-all', 'set-note',
  'renew-period', 'set-advocate-plan', 'close-request', 'reset-counter',
  'papers-on', 'papers-off', 'set-model-group'] // PLAN3 3b/3c (limits.ts); S-2 reference papers; M2b set-model-group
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
 * Decision (admin page v1, AWR; fix round AF2): `adminDone:<idempotencyId>` stores
 * { response, kvStep, outcome, atMs, bodyHash }. bodyHash is the hash of (path + canonical JSON body without
 * idempotencyId) the first answer was for; a repeat with another hash is bad_request. A record written before atMs
 * or bodyHash existed is treated as fresh (atMs 0) and as matching any body (bodyHash '').
 */
/** SG6: an allow-list done record also carries the per-email order number `seq`; absent on give-bonus and pause. */
export type StoredDoneRecord = DoneRecord & { seq?: number }

/** Builds the stored value of a done record; use this when writing adminDone in an op. */
export function storedDoneRecord(done: DoneRecord, atMs: number = done.atMs): StoredDoneRecord {
  if (!isAmount(atMs)) throw new RangeError('atMs must be a non-negative safe integer')
  const stored: StoredDoneRecord = {
    response: { result: done.response.result, before: done.response.before, after: done.response.after },
    kvStep: done.kvStep,
    outcome: done.outcome,
    atMs,
    bodyHash: done.bodyHash,
  }
  const seq = (done as { seq?: unknown }).seq
  if (typeof seq === 'number') stored.seq = seq
  return stored
}

/** atMs 0 stands for an old record written before atMs was kept; it is treated as fresh, never as the epoch. */
export const DONE_AT_MS_UNKNOWN = 0
/** '' stands for an old record written before the body hash was kept; it matches any body. */
export const DONE_BODY_HASH_UNKNOWN = ''

function readDone(raw: unknown, key: string): StoredDoneRecord | null {
  if (raw === undefined) return null
  if (!isRecord(raw)) throw unreadable(key)
  const { response, kvStep, outcome, atMs, bodyHash, seq } = raw
  if (atMs !== undefined && !isAmount(atMs)) throw unreadable(key)
  if (bodyHash !== undefined && (typeof bodyHash !== 'string' || bodyHash.length === 0)) throw unreadable(key)
  if (seq !== undefined && (!isAmount(seq) || seq < 1)) throw unreadable(key)
  if (kvStep !== 'put' && kvStep !== 'delete' && kvStep !== null) throw unreadable(key)
  if (!OUTCOMES.includes(outcome as AuditOutcome)) throw unreadable(key)
  if (!isRecord(response)) throw unreadable(key)
  if (response.result !== 'applied' && response.result !== 'repeat') throw unreadable(key)
  const { before, after } = response
  const bothBoolean = typeof before === 'boolean' && typeof after === 'boolean'
  const bothAmounts = isAmount(before) && isAmount(after)
  if (!bothBoolean && !bothAmounts) throw unreadable(key)
  const done: StoredDoneRecord = {
    response: { result: response.result, before, after } as DoneRecord['response'],
    kvStep: kvStep as KvStep,
    outcome: outcome as AuditOutcome,
    atMs: atMs === undefined ? DONE_AT_MS_UNKNOWN : atMs,
    bodyHash: bodyHash === undefined ? DONE_BODY_HASH_UNKNOWN : bodyHash,
  }
  if (seq !== undefined) done.seq = seq
  return done
}

/** Lenient read for the sweep: a damaged done record is left alone, never deleted by guess. */
function readableDone(raw: unknown): StoredDoneRecord | null {
  try {
    return readDone(raw, 'adminDone')
  } catch {
    return null
  }
}

/**
 * The stored time of a done record of a later admin act (ledgerAdminLater.findLaterDone): announce carries two
 * strings; setOverride, setSharedLimit, pauseAll and setNote carry two objects. A record of any other shape returns
 * null and is never deleted by guess; a valid record with no stored time returns DONE_AT_MS_UNKNOWN (treated as
 * fresh, as for the old shape).
 */
function laterDoneAtMs(raw: unknown): number | null {
  if (!isRecord(raw)) return null
  const { op, response, kvStep, outcome, atMs, bodyHash } = raw
  const known = op === 'setOverride' || op === 'announce' || op === 'setSharedLimit' || op === 'pauseAll'
    || op === 'setNote' || op === 'renewPeriod' || op === 'setAdvocatePlan' || op === 'closeRequest'
    || op === 'resetCounter' || op === 'setPapers' || op === 'setModelGroup'
  if (!known) return null
  if (atMs !== undefined && !isAmount(atMs)) return null
  if (bodyHash !== undefined && (typeof bodyHash !== 'string' || bodyHash.length === 0)) return null
  if (kvStep !== 'put' && kvStep !== 'delete' && kvStep !== null) return null
  if (!OUTCOMES.includes(outcome as AuditOutcome)) return null
  if (!isRecord(response)) return null
  if (response.result !== 'applied' && response.result !== 'repeat') return null
  const { before, after } = response
  const bothStrings = typeof before === 'string' && typeof after === 'string'
  const bothRecords = isRecord(before) && isRecord(after)
  const requestState = (value: unknown): boolean => value === null || value === 'open' || value === 'done'
  let shapeOk: boolean
  if (op === 'announce') shapeOk = bothStrings
  else if (op === 'closeRequest') shapeOk = requestState(before) && requestState(after)
  else if (op === 'resetCounter') shapeOk = isAmount(before) && isAmount(after)
  else if (op === 'renewPeriod') shapeOk = (before === null || isRecord(before)) && isRecord(after)
  else shapeOk = bothRecords
  if (!shapeOk) return null
  return atMs === undefined ? DONE_AT_MS_UNKNOWN : atMs
}

/** Lenient read of a done record for the sweep: the old boolean/amount shape or a later act's shape. */
function sweepDoneAtMs(raw: unknown): number | null {
  const old = readableDone(raw)
  if (old !== null) return old.atMs
  return laterDoneAtMs(raw)
}

export const findDone: FindDone = (values, idempotencyId) => {
  const id = requireKeyPart(idempotencyId, 'idempotencyId')
  const key = adminDoneKey(id)
  return readDone(values.get(key), key)
}

// ---- the latest completed allow-list change of one email -----------------------------------------------------------

/** What `adminAllowLatest:<email>` keeps: the idempotencyId and change of the last allow-list change that finished
 *  ok. An older started change (its KV step still owed) is superseded by it and must never be completed. */
export interface LatestAllowChange {
  idempotencyId: string
  change: 'add' | 'remove'
  atMs: number
  /** SG6 order number assigned at allowStart; the latest wins only when its seq is greater. */
  seq: number
}

/** Reads the latest completed allow-list change of an email; null when none is stored; throws when damaged. */
export function findLatestAllowChange(values: ReadonlyMap<string, unknown>, email: string): LatestAllowChange | null {
  const key = adminAllowLatestKey(requireKeyPart(email, 'email'))
  const raw = values.get(key)
  if (raw === undefined) return null
  if (!isRecord(raw)) throw unreadable(key)
  const { idempotencyId, change, atMs, seq } = raw
  if (typeof idempotencyId !== 'string' || idempotencyId.length === 0 || idempotencyId.includes(':')) {
    throw unreadable(key)
  }
  if (change !== 'add' && change !== 'remove') throw unreadable(key)
  if (!isAmount(atMs)) throw unreadable(key)
  // SG6: a record without a valid order number is damaged state (nothing is live yet, so no migration).
  if (!isAmount(seq) || seq < 1) throw unreadable(key)
  return { idempotencyId, change, atMs, seq }
}

// ---- the per-email in-flight allow-list lock (SG7) ---------------------------------------------------------------

/**
 * What `adminAllowBusy:<email>` keeps: the one allow-list REQUEST currently in flight for the email, its order
 * number, the moment it took the lock and its own lock token (SG9, crypto.randomUUID). A request while this lock is
 * younger than ALLOW_BUSY_MS answers refusal 'busy' and writes nothing, so two changes of one email (even two
 * copies of the same idempotencyId) are never in flight at once; allowFinish and allowRepairDone release only when
 * the token they carry matches.
 */
export interface AllowBusyLock {
  idempotencyId: string
  seq: number
  atMs: number
  token: string
}

/** Reads the in-flight lock of an email; null when none is stored; throws when damaged. */
export function findAllowBusy(values: ReadonlyMap<string, unknown>, email: string): AllowBusyLock | null {
  const key = adminAllowBusyKey(requireKeyPart(email, 'email'))
  const raw = values.get(key)
  if (raw === undefined) return null
  if (!isRecord(raw)) throw unreadable(key)
  const { idempotencyId, seq, atMs, token } = raw
  if (typeof idempotencyId !== 'string' || idempotencyId.length === 0 || idempotencyId.includes(':')) {
    throw unreadable(key)
  }
  if (!isAmount(seq) || seq < 1) throw unreadable(key)
  if (!isAmount(atMs)) throw unreadable(key)
  // SG9: a lock without its per-request token is damaged state (nothing is live yet, so no migration).
  if (typeof token !== 'string' || token.length === 0 || token.includes(':')) throw unreadable(key)
  return { idempotencyId, seq, atMs, token }
}

// ---- the sweep: audit rows and done keys kept 12 months, expired nonces and day-old rate keys cleared --------

const AUDIT_KEY = /^audit:(\d{4})-(\d{2}):(\d+)$/
const RATE_KEY = /^adminRate:[^:]+:(\d{4})-(\d{2})-(\d{2})T(\d{2})$/
const ADDS_KEY = /^adminAdds:[^:]+:(\d{4})-(\d{2})-(\d{2})$/

function auditMonthIndexOfKey(key: string): number | null {
  const match = AUDIT_KEY.exec(key)
  if (!match) return null
  return monthIndexOf(`${match[1]}-${match[2]}`)
}

/** The UTC start of a matched hour or day key, in ms, or null when the date parts are not a real moment. */
function periodStartMs(match: RegExpExecArray): number | null {
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = match[4] === undefined ? 0 : Number(match[4])
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23) return null
  const start = Date.UTC(year, month - 1, day, hour)
  if (new Date(start).getUTCDate() !== day) return null
  return start
}

/**
 * Keys the daily alarm deletes, as a writes map of nulls: audit rows and adminDone records whose UTC month is
 * AUDIT_KEEP_MONTHS or more behind the current month (a row of the current month and the 11 before it are kept),
 * expired adminNonce records, and adminRate:/adminAdds: keys of a period that started more than a day ago.
 * adminOwner, auditSeq and every usage key are never touched. A damaged value is left alone, and so is a key of
 * another shape.
 */
export function sweepAdmin(values: ReadonlyMap<string, unknown>, nowMs: number): Map<string, unknown> {
  const current = monthIndexOfMs(requireNow(nowMs))
  const writes = new Map<string, unknown>()
  for (const [key, value] of values) {
    if (key.startsWith('audit:')) {
      const monthIndex = auditMonthIndexOfKey(key)
      if (monthIndex !== null && current - monthIndex >= AUDIT_KEEP_MONTHS) writes.set(key, null)
    } else if (key.startsWith('adminDone:')) {
      const atMs = sweepDoneAtMs(value)
      // atMs 0: an old record without a time, treated as fresh (never deleted by guess).
      if (atMs !== null && atMs !== DONE_AT_MS_UNKNOWN
        && current - monthIndexOfMs(atMs) >= AUDIT_KEEP_MONTHS) writes.set(key, null)
    } else if (key.startsWith('adminNonce:')) {
      const nonce = readableNonce(value)
      if (nonce !== null && nowMs >= nonce.expiresAtMs) writes.set(key, null)
    } else if (key.startsWith('adminRate:')) {
      const match = RATE_KEY.exec(key)
      if (match === null) continue
      const start = periodStartMs(match)
      if (start !== null && nowMs - start > DAY_MS) writes.set(key, null)
    } else if (key.startsWith('adminAdds:')) {
      const match = ADDS_KEY.exec(key)
      if (match === null) continue
      const start = periodStartMs(match)
      if (start !== null && nowMs - start > DAY_MS) writes.set(key, null)
    }
  }
  return writes
}
