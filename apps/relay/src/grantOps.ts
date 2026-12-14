// One sign-in: the pure storage step for a sealed refresh token grant and renewable sessions. Contract:
// ./signaturesAuth.ts.
//
// Grants and sessions live under their own key prefixes in their own Durable Object instance, so a ledger key and
// a grant key can never name the same record. Nothing here is I/O, a clock or a secret: applyGrantOp only decides
// the result and the writes from the values it is given, and the Durable Object does the storage call.
import type { GrantOp, RenewableSession, SealedGrant } from './signaturesAuth'
import type { AccountId } from './signatures'

/** An account id is a non-empty string of at most 255 characters, as the brief asks. */
export const isValidAccount = (value: unknown): value is AccountId =>
  typeof value === 'string' && value.length > 0 && value.length <= 255

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isPositiveInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value > 0

const SEALED_FIELDS = ['v', 'id', 'iv', 'data', 'savedAt'] as const

/** Exactly the SealedGrant shape of version 1: every text field non-empty, and no other field at all. */
export const isSealedGrant = (value: unknown): value is SealedGrant => {
  if (!isRecord(value)) return false
  if (Object.keys(value).length !== SEALED_FIELDS.length) return false
  if (value.v !== 1) return false
  for (const field of ['id', 'iv', 'data', 'savedAt'] as const) {
    const text = value[field]
    if (typeof text !== 'string' || text.length === 0) return false
  }
  return true
}

const SESSION_HASH = /^[0-9a-f]{64}$/

/** A renewal key's SHA-256: exactly 64 lower-case hex characters. */
export const isSessionHash = (value: unknown): value is string =>
  typeof value === 'string' && SESSION_HASH.test(value)

const SESSION_FIELDS = ['hash', 'drive', 'endsAtMs'] as const

/** Exactly one RenewableSession: a valid hash, a boolean choice and a finite positive integer end. */
export const isRenewableSession = (value: unknown): value is RenewableSession => {
  if (!isRecord(value)) return false
  if (Object.keys(value).length !== SESSION_FIELDS.length) return false
  if (!isSessionHash(value.hash)) return false
  if (typeof value.drive !== 'boolean') return false
  return isPositiveInteger(value.endsAtMs)
}

export interface StoredSessions {
  v: 1
  list: RenewableSession[]
}

const isStoredSessions = (value: unknown): value is StoredSessions => {
  if (!isRecord(value)) return false
  if (Object.keys(value).length !== 2) return false
  if (value.v !== 1 || !Array.isArray(value.list)) return false
  return value.list.every(isRenewableSession)
}

const copySession = (session: RenewableSession): RenewableSession => ({
  hash: session.hash,
  drive: session.drive,
  endsAtMs: session.endsAtMs,
})

/** The storage key of one account's grant. Ledger keys start with usage:, spend: or reservation:, never with this. */
export const grantKey = (account: AccountId): string => 'grant:' + account

/** The storage key of one account's sessions: the same instance, a separate prefix. */
export const sessionKey = (account: AccountId): string => 'sessions:' + account

const SESSION_OPS: ReadonlySet<string> = new Set(['sessionAdd', 'sessionFind', 'sessionRemove', 'sessionEnd'])

/** The keys an op may read and write: a session op names the sessions key, a grant op the grant key, a sign-out both. */
export const grantKeys = (op: GrantOp): string[] => op.op === 'sessionEnd'
  ? [sessionKey(op.account), grantKey(op.account)]
  : [SESSION_OPS.has(op.op) ? sessionKey(op.account) : grantKey(op.account)]

const GRANT_OP_NAMES: ReadonlySet<string> = new Set(['grantGet', 'grantPut', 'grantDelete'])

/**
 * True only for an op that is well formed enough to run. The Durable Object checks this before it reads storage
 * and answers 400 to anything else, without repeating what was sent back.
 */
export const isGrantOp = (value: unknown): value is GrantOp => {
  if (!isRecord(value) || typeof value.op !== 'string') return false
  if (!isValidAccount(value.account)) return false
  const op = value.op
  if (GRANT_OP_NAMES.has(op)) {
    if (op === 'grantGet') return true
    if (op === 'grantPut') {
      if (!isSealedGrant(value.sealed)) return false
      return value.ifId === undefined || (typeof value.ifId === 'string' && value.ifId.length > 0)
    }
    return value.id === null || (typeof value.id === 'string' && value.id.length > 0)
  }
  if (!SESSION_OPS.has(op)) return false
  if (op === 'sessionAdd') {
    return isRenewableSession(value.session) && isPositiveInteger(value.nowMs)
  }
  if (op === 'sessionFind' || op === 'sessionEnd') {
    return isSessionHash(value.hash) && isPositiveInteger(value.nowMs)
  }
  return value.hash === null || isSessionHash(value.hash)
}

export type GrantOpResult = SealedGrant | RenewableSession | null

export interface GrantApplied {
  result: GrantOpResult
  /** A null value means the key is deleted; anything else is the new stored value. */
  writes: Map<string, unknown>
}

/** A damaged stored value reads as no sessions. */
const storedSessions = (values: ReadonlyMap<string, unknown>, key: string): RenewableSession[] => {
  const stored = values.get(key)
  if (!isStoredSessions(stored)) return []
  return stored.list.map(copySession)
}

const SESSION_LIMIT = 10

export function applyGrantOp(values: ReadonlyMap<string, unknown>, op: GrantOp): GrantApplied {
  if (!isGrantOp(op)) throw new RangeError('bad grant op')
  const key = SESSION_OPS.has(op.op) ? sessionKey(op.account) : grantKey(op.account)
  if (op.op === 'grantGet') {
    const stored = values.get(key)
    // A stored value of a shape this module did not write counts as nothing stored: there is no token to open.
    if (!isSealedGrant(stored)) return { result: null, writes: new Map() }
    return {
      result: { v: 1, id: stored.id, iv: stored.iv, data: stored.data, savedAt: stored.savedAt },
      writes: new Map(),
    }
  }
  if (op.op === 'grantPut') {
    const writes = new Map<string, unknown>()
    if (op.ifId === undefined) {
      writes.set(key, { v: 1, id: op.sealed.id, iv: op.sealed.iv, data: op.sealed.data, savedAt: op.sealed.savedAt })
    } else {
      const stored = values.get(key)
      if (isSealedGrant(stored) && stored.id === op.ifId) {
        writes.set(key, { v: 1, id: op.sealed.id, iv: op.sealed.iv, data: op.sealed.data, savedAt: op.sealed.savedAt })
      }
    }
    return { result: null, writes }
  }
  if (op.op === 'grantDelete') {
    // With no id, whatever is there goes; with an id, only a grant that still carries that id goes, so a delete
    // of an older grant can never remove the newer one a sign-in stored meanwhile.
    const stored = values.get(key)
    const writes = new Map<string, unknown>()
    if (op.id === null) writes.set(key, null)
    else if (isSealedGrant(stored) && stored.id === op.id) writes.set(key, null)
    return { result: null, writes }
  }
  if (op.op === 'sessionAdd') {
    // Ended sessions are dropped on every write, the same hash replaces its old entry, and the 10 newest stay.
    const kept = storedSessions(values, key).filter((one) => one.endsAtMs > op.nowMs && one.hash !== op.session.hash)
    if (op.session.endsAtMs > op.nowMs) kept.push(copySession(op.session))
    // Oldest first, ties keep their order so the later-added one stays newer; the tail is the newest 10.
    kept.sort((a, b) => a.endsAtMs - b.endsAtMs)
    const list = kept.slice(-SESSION_LIMIT)
    const writes = new Map<string, unknown>()
    writes.set(key, list.length === 0 ? null : { v: 1, list } satisfies StoredSessions)
    return { result: null, writes }
  }
  if (op.op === 'sessionFind') {
    // Changes nothing, even when a matching session has ended: an ended session reads as absent.
    const found = storedSessions(values, key).find((one) => one.hash === op.hash)
    if (found === undefined || found.endsAtMs <= op.nowMs) return { result: null, writes: new Map() }
    return { result: copySession(found), writes: new Map() }
  }
  if (op.op === 'sessionEnd') {
    const all = storedSessions(values, key)
    // A key nobody holds must not be able to delete anybody's grant.
    if (!all.some((one) => one.hash === op.hash)) return { result: null, writes: new Map() }
    const left = all.filter((one) => one.hash !== op.hash && one.endsAtMs > op.nowMs)
    if (left.length > 0) return { result: null, writes: new Map([[key, { v: 1, list: left } satisfies StoredSessions]]) }
    // The last one: nothing is left that could renew, so the sealed refresh token is not kept either.
    return { result: null, writes: new Map([[key, null], [grantKey(op.account), null]]) }
  }
  // sessionRemove: a null hash removes every session; removing the last session deletes the key.
  const writes = new Map<string, unknown>()
  if (op.hash === null) {
    writes.set(key, null)
    return { result: null, writes }
  }
  const existing = storedSessions(values, key)
  const remaining = existing.filter((one) => one.hash !== op.hash)
  if (remaining.length === 0) {
    writes.set(key, null)
  } else if (remaining.length !== existing.length) {
    writes.set(key, { v: 1, list: remaining } satisfies StoredSessions)
  }
  return { result: null, writes }
}
