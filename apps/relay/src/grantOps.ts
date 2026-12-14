// One sign-in: the pure storage step for a sealed refresh token grant. Contract: ./signaturesAuth.ts.
//
// A grant lives under its own key prefix in its own Durable Object instance, so a ledger key and a grant key can
// never name the same record. Nothing here is I/O, a clock or a secret: applyGrantOp only decides the result and
// the writes from the values it is given, and the Durable Object does the storage call.
import type { GrantOp, SealedGrant } from './signaturesAuth'
import type { AccountId } from './signatures'

/** An account id is a non-empty string of at most 255 characters, as the brief asks. */
export const isValidAccount = (value: unknown): value is AccountId =>
  typeof value === 'string' && value.length > 0 && value.length <= 255

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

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

/** The storage key of one account's grant. Ledger keys start with usage:, spend: or reservation:, never with this. */
export const grantKey = (account: AccountId): string => 'grant:' + account

export const grantKeys = (op: GrantOp): string[] => [grantKey(op.account)]

const GRANT_OP_NAMES: ReadonlySet<string> = new Set(['grantGet', 'grantPut', 'grantDelete'])

/**
 * True only for a grant op that is well formed enough to run. The Durable Object checks this before it reads
 * storage and answers 400 to anything else, without repeating what was sent back.
 */
export const isGrantOp = (value: unknown): value is GrantOp => {
  if (!isRecord(value) || typeof value.op !== 'string' || !GRANT_OP_NAMES.has(value.op)) return false
  if (!isValidAccount(value.account)) return false
  if (value.op === 'grantPut') return isSealedGrant(value.sealed)
  if (value.op === 'grantDelete') return value.id === null || (typeof value.id === 'string' && value.id.length > 0)
  return value.op === 'grantGet'
}

export interface GrantApplied {
  result: SealedGrant | null
  /** A null value means the key is deleted; anything else is the new stored value. */
  writes: Map<string, unknown>
}

export function applyGrantOp(values: ReadonlyMap<string, unknown>, op: GrantOp): GrantApplied {
  if (!isGrantOp(op)) throw new RangeError('bad grant op')
  const key = grantKey(op.account)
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
    writes.set(key, { v: 1, id: op.sealed.id, iv: op.sealed.iv, data: op.sealed.data, savedAt: op.sealed.savedAt })
    return { result: null, writes }
  }
  // grantDelete: with no id, whatever is there goes; with an id, only a grant that still carries that id goes,
  // so a delete of an older grant can never remove the newer one a sign-in stored meanwhile.
  const stored = values.get(key)
  const writes = new Map<string, unknown>()
  if (op.id === null) writes.set(key, null)
  else if (isSealedGrant(stored) && stored.id === op.id) writes.set(key, null)
  return { result: null, writes }
}
