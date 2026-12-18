// Admin gate (P3): nonces, the session binding, rate caps, idempotent repeat, audit rows and the 12-month sweep.
// Made-up emails, subs, hashes and ids only.
import { describe, expect, it } from 'vitest'
import {
  ADMIN_ACTS_PER_HOUR,
  ADMIN_ADDS_PER_DAY,
  ADMIN_IAT_SKEW_MS,
  ADMIN_NONCES_LIVE_MAX,
  ADMIN_NONCE_TTL_MS,
  AUDIT_KEEP_MONTHS,
  type AdminActResponse,
  type AuditRow,
} from '@arzi/core/apiAdmin'
import {
  ADMIN_NONCE_INDEX,
  AUDIT_SEQ,
  adminAddsKey,
  adminDayOf,
  adminDoneKey,
  adminHourOf,
  adminNonceKey,
  adminRateKey,
  appendAudit,
  auditKey,
  findDone,
  gateCheck,
  issueNonce,
  storedDoneRecord,
  sweepAdmin,
} from './ledgerAdminGate'
import type { AdminSessionClaim, DoneRecord } from './signaturesAdmin'

const EMAIL = 'advocate@example.com'
const SUB = 'sub-admin-0001'
const OTHER_SUB = 'sub-admin-0002'
const NONCE_HASH = 'a'.repeat(64)
const OTHER_NONCE_HASH = 'b'.repeat(64)
const TOKEN_HASH = 'c'.repeat(64)
const OTHER_TOKEN_HASH = 'd'.repeat(64)

// 2026-12-19T10:00:00.000Z
const AT = Date.UTC(2026, 11, 19, 10, 0, 0)
const EXP_MS = AT + 60 * 60 * 1000

const session = (over: Partial<AdminSessionClaim> = {}): AdminSessionClaim => ({
  email: EMAIL, sub: SUB, nonceHash: NONCE_HASH, tokenHash: TOKEN_HASH,
  iatSec: Math.floor(AT / 1000), expMs: EXP_MS, ...over,
})

/** Applies a writes map (null deletes) to the store, like the Durable Object would. */
function apply(data: Map<string, unknown>, writes: Map<string, unknown>): void {
  for (const [key, value] of writes) {
    if (value === null) data.delete(key)
    else data.set(key, value)
  }
}

function snap(data: Map<string, unknown>): string {
  return JSON.stringify([...data].sort(([x], [y]) => (x < y ? -1 : 1)))
}

function issue(data: Map<string, unknown>, nonceHash: string, nowMs: number) {
  const out = issueNonce(data, { nonceHash, nowMs })
  apply(data, out.writes)
  return out
}

describe('issueNonce', () => {
  it('keeps the nonce record and its index entry for ten minutes', () => {
    const data = new Map<string, unknown>()
    const out = issue(data, NONCE_HASH, AT)
    expect(out.result).toEqual({ ok: true, expiresAtMs: AT + ADMIN_NONCE_TTL_MS })
    expect(data.get(adminNonceKey(NONCE_HASH))).toMatchObject({
      issuedAtMs: AT, expiresAtMs: AT + ADMIN_NONCE_TTL_MS,
    })
    expect(data.get(ADMIN_NONCE_INDEX)).toEqual({ [NONCE_HASH]: AT + ADMIN_NONCE_TTL_MS })
  })

  it(`caps live nonces at ${ADMIN_NONCES_LIVE_MAX} and refuses the next one with no writes`, () => {
    const data = new Map<string, unknown>()
    for (let i = 0; i < ADMIN_NONCES_LIVE_MAX; i += 1) {
      expect(issue(data, `${String(i).padStart(64, '0')}`, AT).result.ok).toBe(true)
    }
    const before = snap(data)
    const out = issueNonce(data, { nonceHash: NONCE_HASH, nowMs: AT + 1 })
    expect(out.result).toEqual({ ok: false, reason: 'rate_limited' })
    expect(out.writes.size).toBe(0)
    expect(snap(data)).toBe(before)
  })

  it('an expired nonce frees its slot and the pruned index is saved', () => {
    const data = new Map<string, unknown>()
    for (let i = 0; i < ADMIN_NONCES_LIVE_MAX; i += 1) {
      expect(issue(data, `${String(i).padStart(64, '0')}`, AT).result.ok).toBe(true)
    }
    const later = AT + ADMIN_NONCE_TTL_MS
    const out = issue(data, NONCE_HASH, later)
    expect(out.result).toEqual({ ok: true, expiresAtMs: later + ADMIN_NONCE_TTL_MS })
    expect(data.get(ADMIN_NONCE_INDEX)).toEqual({ [NONCE_HASH]: later + ADMIN_NONCE_TTL_MS })
  })

  it('rejects a malformed nonce hash or clock as a caller bug', () => {
    const data = new Map<string, unknown>()
    expect(() => issueNonce(data, { nonceHash: '', nowMs: AT })).toThrow(RangeError)
    expect(() => issueNonce(data, { nonceHash: 'bad:hash', nowMs: AT })).toThrow(RangeError)
    expect(() => issueNonce(data, { nonceHash: NONCE_HASH, nowMs: -1 })).toThrow(RangeError)
  })
})

describe('gateCheck: the nonce and the session', () => {
  it('an unknown nonce is no_session and writes nothing', () => {
    const data = new Map<string, unknown>()
    const out = gateCheck(data, { session: session(), nowMs: AT, use: 'read' })
    expect(out.result).toEqual({ ok: false, reason: 'no_session' })
    expect(out.writes.size).toBe(0)
  })

  it('an expired nonce is no_session and writes nothing', () => {
    const data = new Map<string, unknown>()
    issue(data, NONCE_HASH, AT)
    const before = snap(data)
    const out = gateCheck(data, { session: session(), nowMs: AT + ADMIN_NONCE_TTL_MS, use: 'read' })
    expect(out.result).toEqual({ ok: false, reason: 'no_session' })
    expect(out.writes.size).toBe(0)
    expect(snap(data)).toBe(before)
  })

  it('binds a live nonce to the first token once and accepts later calls with the same token', () => {
    const data = new Map<string, unknown>()
    issue(data, NONCE_HASH, AT)
    const first = gateCheck(data, { session: session(), nowMs: AT + 1000, use: 'read' })
    expect(first.result).toEqual({ ok: true })
    apply(data, first.writes)
    expect(data.get(adminNonceKey(NONCE_HASH))).toMatchObject({
      sub: SUB, tokenHash: TOKEN_HASH, expMs: EXP_MS,
    })

    const again = gateCheck(data, { session: session(), nowMs: AT + 2000, use: 'read' })
    expect(again.result).toEqual({ ok: true })
    // A read counts nothing and the binding is not written twice.
    expect(again.writes.size).toBe(0)
  })

  it('refuses another token, another sub or another expiry against the bound nonce', () => {
    const data = new Map<string, unknown>()
    issue(data, NONCE_HASH, AT)
    apply(data, gateCheck(data, { session: session(), nowMs: AT, use: 'read' }).writes)
    const before = snap(data)
    for (const over of [{ tokenHash: OTHER_TOKEN_HASH }, { sub: OTHER_SUB }, { expMs: EXP_MS + 1000 }]) {
      const out = gateCheck(data, { session: session(over), nowMs: AT + 1000, use: 'read' })
      expect(out.result).toEqual({ ok: false, reason: 'no_session' })
      expect(out.writes.size).toBe(0)
    }
    expect(snap(data)).toBe(before)
  })

  it('refuses a token whose iat is older than the nonce by more than the skew', () => {
    const data = new Map<string, unknown>()
    issue(data, NONCE_HASH, AT)
    const okIat = session({ iatSec: Math.floor((AT - ADMIN_IAT_SKEW_MS) / 1000) })
    expect(gateCheck(data, { session: okIat, nowMs: AT, use: 'read' }).result).toEqual({ ok: true })
    const data2 = new Map<string, unknown>()
    issue(data2, NONCE_HASH, AT)
    const before = snap(data2)
    const oldIat = session({ iatSec: Math.floor((AT - ADMIN_IAT_SKEW_MS - 1000) / 1000) })
    const out = gateCheck(data2, { session: oldIat, nowMs: AT, use: 'read' })
    expect(out.result).toEqual({ ok: false, reason: 'no_session' })
    expect(out.writes.size).toBe(0)
    expect(snap(data2)).toBe(before)
  })

  it('a bound session lasts one ID token: after the nonce TTL it still passes until expMs', () => {
    const data = new Map<string, unknown>()
    issue(data, NONCE_HASH, AT)
    apply(data, gateCheck(data, { session: session(), nowMs: AT, use: 'read' }).writes)
    const afterTtl = AT + ADMIN_NONCE_TTL_MS + 1000
    expect(afterTtl).toBeLessThan(EXP_MS)
    expect(gateCheck(data, { session: session(), nowMs: afterTtl, use: 'read' }).result).toEqual({ ok: true })
    const expired = gateCheck(data, { session: session(), nowMs: EXP_MS, use: 'read' })
    expect(expired.result).toEqual({ ok: false, reason: 'no_session' })
    expect(expired.writes.size).toBe(0)
  })

  it('a damaged stored nonce record throws', () => {
    const data = new Map<string, unknown>()
    data.set(adminNonceKey(NONCE_HASH), { issuedAtMs: 'nope' })
    expect(() => gateCheck(data, { session: session(), nowMs: AT, use: 'read' })).toThrow()
  })
})

describe('gateCheck: the rate caps', () => {
  function boundData(): Map<string, unknown> {
    const data = new Map<string, unknown>()
    issue(data, NONCE_HASH, AT)
    apply(data, gateCheck(data, { session: session(), nowMs: AT, use: 'read' }).writes)
    return data
  }

  it("'read' counts nothing", () => {
    const data = boundData()
    for (let i = 0; i < ADMIN_ACTS_PER_HOUR * 2; i += 1) {
      expect(gateCheck(data, { session: session(), nowMs: AT + i, use: 'read' }).result).toEqual({ ok: true })
    }
    expect([...data.keys()].some((key) => key.startsWith('adminRate:'))).toBe(false)
    expect([...data.keys()].some((key) => key.startsWith('adminAdds:'))).toBe(false)
  })

  it(`'act' allows ${ADMIN_ACTS_PER_HOUR} changes an hour and refuses the next with no writes`, () => {
    const data = boundData()
    const hour = adminHourOf(AT)
    expect(hour).toBe('2026-12-19T10')
    for (let i = 0; i < ADMIN_ACTS_PER_HOUR; i += 1) {
      const out = gateCheck(data, { session: session(), nowMs: AT + i, use: 'act' })
      expect(out.result).toEqual({ ok: true })
      apply(data, out.writes)
    }
    expect(data.get(adminRateKey(SUB, hour))).toBe(ADMIN_ACTS_PER_HOUR)
    const before = snap(data)
    const refused = gateCheck(data, { session: session(), nowMs: AT + 100, use: 'act' })
    expect(refused.result).toEqual({ ok: false, reason: 'rate_limited' })
    expect(refused.writes.size).toBe(0)
    expect(snap(data)).toBe(before)
  })

  it('a new UTC hour starts the act count again', () => {
    // A token issued before the hour boundary and still valid after it (two hours of life).
    const long = session({ expMs: AT + 2 * 60 * 60 * 1000 })
    const data = new Map<string, unknown>()
    issue(data, NONCE_HASH, AT)
    apply(data, gateCheck(data, { session: long, nowMs: AT, use: 'read' }).writes)
    for (let i = 0; i < ADMIN_ACTS_PER_HOUR; i += 1) {
      apply(data, gateCheck(data, { session: long, nowMs: AT, use: 'act' }).writes)
    }
    const nextHour = AT + 60 * 60 * 1000
    expect(adminHourOf(nextHour)).toBe('2026-12-19T11')
    const out = gateCheck(data, { session: long, nowMs: nextHour, use: 'act' })
    expect(out.result).toEqual({ ok: true })
    expect(out.writes.get(adminRateKey(SUB, '2026-12-19T11'))).toBe(1)
  })

  it(`'add' allows ${ADMIN_ADDS_PER_DAY} adds a day, counts an act too, and refuses the next`, () => {
    const data = boundData()
    const day = adminDayOf(AT)
    expect(day).toBe('2026-12-19')
    for (let i = 0; i < ADMIN_ADDS_PER_DAY; i += 1) {
      const out = gateCheck(data, { session: session(), nowMs: AT + i, use: 'add' })
      expect(out.result).toEqual({ ok: true })
      apply(data, out.writes)
    }
    expect(data.get(adminAddsKey(SUB, day))).toBe(ADMIN_ADDS_PER_DAY)
    expect(data.get(adminRateKey(SUB, adminHourOf(AT)))).toBe(ADMIN_ADDS_PER_DAY)
    const before = snap(data)
    const refused = gateCheck(data, { session: session(), nowMs: AT + 100, use: 'add' })
    expect(refused.result).toEqual({ ok: false, reason: 'rate_limited' })
    expect(refused.writes.size).toBe(0)
    expect(snap(data)).toBe(before)
  })

  it("'add' is also refused when the hour's changes are used up", () => {
    const data = boundData()
    for (let i = 0; i < ADMIN_ACTS_PER_HOUR; i += 1) {
      apply(data, gateCheck(data, { session: session(), nowMs: AT + i, use: 'act' }).writes)
    }
    const out = gateCheck(data, { session: session(), nowMs: AT + 100, use: 'add' })
    expect(out.result).toEqual({ ok: false, reason: 'rate_limited' })
    expect(out.writes.size).toBe(0)
  })

  it('rate keys are per sub', () => {
    const data = boundData()
    const out = gateCheck(data, { session: session(), nowMs: AT, use: 'act' })
    apply(data, out.writes)
    expect(data.get(adminRateKey(SUB, adminHourOf(AT)))).toBe(1)
    expect(data.has(adminRateKey(OTHER_SUB, adminHourOf(AT)))).toBe(false)
  })
})

describe('findDone and the stored first answer', () => {
  const first: AdminActResponse<number> = { result: 'applied', before: 10, after: 15 }
  // Decision (admin page v1, AWR): DoneRecord now carries atMs, written on every new adminDone record so the daily
  // sweep can age it; findDone returns it with the answer.
  const done: DoneRecord = { response: first, kvStep: null, outcome: 'applied', atMs: AT }

  it('is null when the idempotency id was never done', () => {
    expect(findDone(new Map(), 'id-0001')).toBeNull()
  })

  it('returns the first answer, the KV step, the outcome and atMs for the same id', () => {
    const data = new Map<string, unknown>()
    data.set(adminDoneKey('id-0001'), storedDoneRecord(done, AT))
    expect(findDone(data, 'id-0001')).toEqual(done)
    expect(findDone(data, 'id-0002')).toBeNull()
  })

  it('keeps the allow-list KV step owed by a failed first attempt', () => {
    const allow: DoneRecord = {
      response: { result: 'applied', before: false, after: true }, kvStep: 'put', outcome: 'started', atMs: AT,
    }
    const data = new Map<string, unknown>()
    data.set(adminDoneKey('id-allow'), storedDoneRecord(allow, AT))
    expect(findDone(data, 'id-allow')).toEqual(allow)
  })

  it('reads an old record without atMs as fresh: found, with no time recorded', () => {
    const data = new Map<string, unknown>()
    data.set(adminDoneKey('id-old'), { response: first, kvStep: null, outcome: 'applied' })
    expect(findDone(data, 'id-old')).toEqual({ response: first, kvStep: null, outcome: 'applied', atMs: 0 })
  })

  it('a damaged stored answer throws', () => {
    const data = new Map<string, unknown>()
    data.set(adminDoneKey('id-bad'), { response: { result: 'applied', before: 'x', after: 1 }, kvStep: null, outcome: 'applied', atMs: AT })
    expect(() => findDone(data, 'id-bad')).toThrow()
    const data2 = new Map<string, unknown>()
    data2.set(adminDoneKey('id-bad'), storedDoneRecord(done, AT))
    const raw = data2.get(adminDoneKey('id-bad')) as Record<string, unknown>
    data2.set(adminDoneKey('id-bad'), { ...raw, kvStep: 'maybe' })
    expect(() => findDone(data2, 'id-bad')).toThrow()
  })
})

describe('appendAudit', () => {
  const row: Omit<AuditRow, 'id'> = {
    atMs: AT, by: EMAIL, action: 'give-bonus', outcome: 'applied',
    email: ('other' + '@' + 'example.com'), service: null, kind: 'drafts', amount: 5, paused: null,
  }

  it('numbers rows from auditSeq and files each under the UTC month of its time', () => {
    const data = new Map<string, unknown>()
    const first = appendAudit(data, row)
    expect(first.id).toBe('2026-12:1')
    expect(first.writes.get(AUDIT_SEQ)).toBe(1)
    expect(first.writes.get(auditKey('2026-12', 1))).toEqual({ id: '2026-12:1', ...row })
    apply(data, first.writes)

    const jan = appendAudit(data, { ...row, atMs: Date.UTC(2027, 0, 2, 0, 0, 0) })
    expect(jan.id).toBe('2027-01:2')
    expect(jan.writes.get(AUDIT_SEQ)).toBe(2)
    expect(jan.writes.get(auditKey('2027-01', 2))).toEqual({ id: '2027-01:2', ...row, atMs: Date.UTC(2027, 0, 2) })
  })

  it('accepts the pause and allow-list row shapes', () => {
    const data = new Map<string, unknown>()
    // The first call's test above did not apply its writes; apply between calls here.
    const one = appendAudit(data, {
      atMs: AT, by: EMAIL, action: 'pause', outcome: 'applied',
      email: null, service: 'ik', kind: null, amount: null, paused: true,
    })
    expect(one.id).toBe('2026-12:1')
    apply(data, one.writes)
    expect(appendAudit(data, {
      atMs: AT, by: EMAIL, action: 'allow-add', outcome: 'started',
      email: ('other' + '@' + 'example.com'), service: null, kind: null, amount: null, paused: null,
    }).id).toBe('2026-12:2')
  })

  it('refuses a row with the wrong fields for its action and writes nothing', () => {
    const data = new Map<string, unknown>()
    // give-bonus must not carry a service
    expect(() => appendAudit(data, { ...row, service: 'ik' })).toThrow(RangeError)
    // pause must carry service and paused only
    expect(() => appendAudit(data, {
      atMs: AT, by: EMAIL, action: 'pause', outcome: 'applied',
      email: null, service: 'ik', kind: null, amount: null, paused: null,
    })).toThrow(RangeError)
    // an allow-list row is never applied directly
    expect(() => appendAudit(data, {
      atMs: AT, by: EMAIL, action: 'allow-add', outcome: 'applied',
      email: ('other' + '@' + 'example.com'), service: null, kind: null, amount: null, paused: null,
    })).toThrow(RangeError)
    expect(data.size).toBe(0)
  })

  it('a damaged auditSeq throws', () => {
    const data = new Map<string, unknown>([[AUDIT_SEQ, 'many']])
    expect(() => appendAudit(data, row)).toThrow()
  })
})

describe('the 12-month sweep', () => {
  it('removes audit rows and done keys older than the keep window and keeps auditSeq', () => {
    const now = Date.UTC(2026, 11, 19, 10, 0, 0) // 2026-12
    expect(AUDIT_KEEP_MONTHS).toBe(12)
    const base = {
      atMs: Date.UTC(2026, 10, 1), by: EMAIL, action: 'give-bonus' as const, outcome: 'applied' as const,
      email: ('other' + '@' + 'example.com'), service: null, kind: 'drafts' as const, amount: 1, paused: null,
    }
    const data = new Map<string, unknown>()
    data.set(AUDIT_SEQ, 9)
    data.set(auditKey('2025-12', 1), { id: '2025-12:1', ...base }) // 12 months back: gone
    data.set(auditKey('2026-01', 2), { id: '2026-01:2', ...base }) // 11 months back: kept
    data.set(auditKey('2026-12', 3), { id: '2026-12:3', ...base }) // this month: kept
    const done: DoneRecord = {
      response: { result: 'applied', before: 0, after: 1 }, kvStep: null, outcome: 'applied', atMs: AT,
    }
    data.set(adminDoneKey('old'), storedDoneRecord(done, Date.UTC(2025, 11, 31)))
    data.set(adminDoneKey('keep'), storedDoneRecord(done, Date.UTC(2026, 0, 1)))
    // Decision (admin page v1, AWR): an old record written before atMs existed has no time to age, so it is
    // treated as fresh and kept.
    data.set(adminDoneKey('legacy-no-time'), { response: { result: 'applied', before: 0, after: 1 }, kvStep: null,
      outcome: 'applied' })
    // Expired nonce records and stale index entries are cleared too.
    issue(data, OTHER_NONCE_HASH, now)
    // Issued on an older clock, so the index still lists both when the sweep runs.
    issue(data, NONCE_HASH, now - 2 * ADMIN_NONCE_TTL_MS)
    // Any other key is left alone.
    data.set('audit:not-a-month:1', { id: 'x' })
    data.set('usage:2025-12:sub-1', { month: '2025-12' })

    const writes = sweepAdmin(data, now)
    expect(writes.get(auditKey('2025-12', 1))).toBeNull()
    expect(writes.get(adminDoneKey('old'))).toBeNull()
    expect(writes.get(adminNonceKey(NONCE_HASH))).toBeNull()
    expect(writes.has(auditKey('2026-01', 2))).toBe(false)
    expect(writes.has(auditKey('2026-12', 3))).toBe(false)
    expect(writes.has(adminDoneKey('keep'))).toBe(false)
    expect(writes.has(adminDoneKey('legacy-no-time'))).toBe(false)
    expect(writes.has(adminNonceKey(OTHER_NONCE_HASH))).toBe(false)
    expect(writes.has(AUDIT_SEQ)).toBe(false)
    expect(writes.has('audit:not-a-month:1')).toBe(false)
    expect(writes.has('usage:2025-12:sub-1')).toBe(false)
    // The index keeps only the live nonce after the prune.
    const index = writes.get(ADMIN_NONCE_INDEX) as Record<string, unknown> | null | undefined
    expect(index === null ? {} : index).toEqual({ [OTHER_NONCE_HASH]: now + ADMIN_NONCE_TTL_MS })
  })

  it('leaves a damaged done record alone rather than deleting it by guess', () => {
    const now = Date.UTC(2026, 11, 19, 10, 0, 0)
    const data = new Map<string, unknown>([[adminDoneKey('bad'), { response: null }]])
    const writes = sweepAdmin(data, now)
    expect(writes.has(adminDoneKey('bad'))).toBe(false)
  })
})
