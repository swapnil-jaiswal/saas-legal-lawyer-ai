// Admin page v1, piece P3: the admin session, rate limits, idempotency and the audit rows inside the one ledger
// object. Contract stub (A0): the key names are the contract (signaturesAdmin.ts); the functions throw until P3
// builds them. Nothing calls them yet.
import type { MonthKey } from '@arzi/core/types'
import type { AppendAudit, FindDone, GateCheck, IssueNonce } from './signaturesAdmin'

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

export const gateCheck: GateCheck = (_values, _input) => {
  throw new Error('not built yet')
}

export const issueNonce: IssueNonce = (_values, _input) => {
  throw new Error('not built yet')
}

export const appendAudit: AppendAudit = (_values, _row) => {
  throw new Error('not built yet')
}

export const findDone: FindDone = (_values, _idempotencyId) => {
  throw new Error('not built yet')
}
