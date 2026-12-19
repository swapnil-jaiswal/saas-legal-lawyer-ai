// Admin gate (P3, fix round AF2): the stateless-nonce session binding, the first-use owner pin, rate caps,
// idempotent repeat with a body hash, audit rows and the 12-month sweep. Made-up emails, subs, hashes and ids only.
import { describe, expect, it } from 'vitest'
import {
  ADMIN_ACTS_PER_HOUR,
  ADMIN_ADDS_PER_DAY,
  ADMIN_IAT_SKEW_MS,
  ADMIN_NONCE_TTL_MS,
  AUDIT_KEEP_MONTHS,
  type AdminActResponse,
  type AuditRow,
} from '@arzi/core/apiAdmin'
import {
  AUDIT_SEQ,
  adminAddsKey,
  adminAllowBusyKey,
  adminAllowLatestKey,
  adminDayOf,
  adminDoneKey,
  adminHourOf,
  adminNonceKey,
  adminOwnerKey,
  adminRateKey,
  appendAudit,
  auditKey,
  DONE_AT_MS_UNKNOWN,
  DONE_BODY_HASH_UNKNOWN,
  findAllowBusy,
  findDone,
  findLatestAllowChange,
  gateCheck,
  rateCheck,
  storedDoneRecord,
  sweepAdmin,
} from './ledgerAdminGate'
import type { AdminSessionClaim, DoneRecord } from './signaturesAdmin'

const EMAIL = 'advocate@example.com'
const OTHER_EMAIL = ('other' + '@' + 'example.com')
const SUB = 'sub-admin-0001'
const OTHER_SUB = 'sub-admin-0002'
const NONCE_HASH = 'a'.repeat(64)
const OTHER_NONCE_HASH = 'b'.repeat(64)
const TOKEN_HASH = 'c'.repeat(64)
const OTHER_TOKEN_HASH = 'd'.repeat(64)
const BODY_HASH = 'e'.repeat(64)

// 2026-12-19T10:00:00.000Z
const AT = Date.UTC(2026, 11, 19, 10, 0, 0)
const EXP_MS = AT + 60 * 60 * 1000

const session = (over: Partial<AdminSessionClaim> = {}): AdminSessionClaim => ({
  email: EMAIL, sub: SUB, nonceHash: NONCE_HASH, tokenHash: TOKEN_HASH,
  iatSec: Math.floor(AT / 1000), expMs: EXP_MS, issuedAtMs: AT, pinSub: false, ...over,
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

describe('gateCheck: the stateless nonce and the session', () => {
  it('binds a verified fresh nonce to the first token once and accepts later calls with the same token', () => {
    const data = new Map<string, unknown>()
    const first = gateCheck(data, { session: session(), nowMs: AT + 1000 })
    expect(first.result).toEqual({ ok: true })
    expect(first.writes.get(adminNonceKey(NONCE_HASH))).toEqual({
      issuedAtMs: AT, sub: SUB, tokenHash: TOKEN_HASH, expMs: EXP_MS,
    })
    apply(data, first.writes)

    const again = gateCheck(data, { session: session(), nowMs: AT + 2000 })
    expect(again.result).toEqual({ ok: true })
    expect(again.writes.size).toBe(0)
  })

  it(`refuses a nonce older than ${ADMIN_NONCE_TTL_MS / 60000} minutes at bind and writes nothing`, () => {
    const data = new Map<string, unknown>()
    const atLimit = gateCheck(data, { session: session(), nowMs: AT + ADMIN_NONCE_TTL_MS })
    expect(atLimit.result).toEqual({ ok: true })
    const data2 = new Map<string, unknown>()
    const late = gateCheck(data2, { session: session(), nowMs: AT + ADMIN_NONCE_TTL_MS + 1 })
    expect(late.result).toEqual({ ok: false, reason: 'no_session' })
    expect(late.writes.size).toBe(0)
    expect(data2.size).toBe(0)
  })

  it('refuses another token, another sub, another expiry or another issue time against the bound nonce', () => {
    const data = new Map<string, unknown>()
    apply(data, gateCheck(data, { session: session(), nowMs: AT }).writes)
    const before = snap(data)
    for (const over of [
      { tokenHash: OTHER_TOKEN_HASH }, { sub: OTHER_SUB }, { expMs: EXP_MS + 1000 }, { issuedAtMs: AT + 1 },
    ]) {
      const out = gateCheck(data, { session: session(over), nowMs: AT + 1000 })
      expect(out.result).toEqual({ ok: false, reason: 'no_session' })
      expect(out.writes.size).toBe(0)
    }
    expect(snap(data)).toBe(before)
  })

  it('refuses a token whose iat is older than the nonce issue time by more than the skew', () => {
    const okIat = session({ iatSec: Math.floor((AT - ADMIN_IAT_SKEW_MS) / 1000) })
    expect(gateCheck(new Map(), { session: okIat, nowMs: AT }).result).toEqual({ ok: true })
    const oldIat = session({ iatSec: Math.floor((AT - ADMIN_IAT_SKEW_MS - 1000) / 1000) })
    const out = gateCheck(new Map(), { session: oldIat, nowMs: AT })
    expect(out.result).toEqual({ ok: false, reason: 'no_session' })
    expect(out.writes.size).toBe(0)
  })

  it('a bound session lasts one ID token: after the nonce TTL it still passes until expMs', () => {
    const data = new Map<string, unknown>()
    apply(data, gateCheck(data, { session: session(), nowMs: AT }).writes)
    const afterTtl = AT + ADMIN_NONCE_TTL_MS + 1000
    expect(afterTtl).toBeLessThan(EXP_MS)
    expect(gateCheck(data, { session: session(), nowMs: afterTtl }).result).toEqual({ ok: true })
    const expired = gateCheck(data, { session: session(), nowMs: EXP_MS })
    expect(expired.result).toEqual({ ok: false, reason: 'no_session' })
    expect(expired.writes.size).toBe(0)
  })

  it('a damaged stored nonce record throws', () => {
    const data = new Map<string, unknown>()
    data.set(adminNonceKey(NONCE_HASH), { issuedAtMs: 'nope' })
    expect(() => gateCheck(data, { session: session(), nowMs: AT })).toThrow()
  })
})

describe('gateCheck: the first-use owner pin', () => {
  it('pins adminOwner:<email> = sub once when the KV value is {"sub":null}, and refuses a later other sub', () => {
    const data = new Map<string, unknown>()
    const pinned = session({ pinSub: true })
    const first = gateCheck(data, { session: pinned, nowMs: AT })
    expect(first.result).toEqual({ ok: true })
    expect(first.writes.get(adminOwnerKey(EMAIL))).toBe(SUB)
    apply(data, first.writes)

    // The same sub with a new nonce passes and writes nothing to the pin.
    const second = gateCheck(data, {
      session: session({ nonceHash: OTHER_NONCE_HASH, tokenHash: OTHER_TOKEN_HASH, pinSub: true }), nowMs: AT + 1000,
    })
    expect(second.result).toEqual({ ok: true })
    expect(second.writes.has(adminOwnerKey(EMAIL))).toBe(false)

    // Another sub for the same email is refused, and writes nothing (not even its own bind).
    const before = snap(data)
    const other = gateCheck(data, {
      session: session({ sub: OTHER_SUB, nonceHash: '9'.repeat(64), tokenHash: OTHER_TOKEN_HASH, pinSub: true }),
      nowMs: AT + 1000,
    })
    expect(other.result).toEqual({ ok: false, reason: 'no_session' })
    expect(other.writes.size).toBe(0)
    expect(snap(data)).toBe(before)
  })

  it('does not pin when the KV value already names the sub', () => {
    const out = gateCheck(new Map(), { session: session({ pinSub: false }), nowMs: AT })
    expect(out.result).toEqual({ ok: true })
    expect(out.writes.has(adminOwnerKey(EMAIL))).toBe(false)
  })

  it('a damaged stored owner pin throws', () => {
    const data = new Map<string, unknown>([[adminOwnerKey(EMAIL), 5]])
    expect(() => gateCheck(data, { session: session({ pinSub: true }), nowMs: AT })).toThrow()
  })
})

describe('rateCheck: the rate caps', () => {
  it("'read' counts nothing", () => {
    const data = new Map<string, unknown>()
    for (let i = 0; i < ADMIN_ACTS_PER_HOUR * 2; i += 1) {
      const out = rateCheck(data, { sub: SUB, nowMs: AT + i, use: 'read' })
      expect(out.result).toEqual({ ok: true })
      expect(out.writes.size).toBe(0)
    }
    expect(data.size).toBe(0)
  })

  it(`'act' allows ${ADMIN_ACTS_PER_HOUR} changes an hour and refuses the next with no writes`, () => {
    const data = new Map<string, unknown>()
    const hour = adminHourOf(AT)
    expect(hour).toBe('2026-12-19T10')
    for (let i = 0; i < ADMIN_ACTS_PER_HOUR; i += 1) {
      const out = rateCheck(data, { sub: SUB, nowMs: AT + i, use: 'act' })
      expect(out.result).toEqual({ ok: true })
      apply(data, out.writes)
    }
    expect(data.get(adminRateKey(SUB, hour))).toBe(ADMIN_ACTS_PER_HOUR)
    const before = snap(data)
    const refused = rateCheck(data, { sub: SUB, nowMs: AT + 100, use: 'act' })
    expect(refused.result).toEqual({ ok: false, reason: 'rate_limited' })
    expect(refused.writes.size).toBe(0)
    expect(snap(data)).toBe(before)
  })

  it('a new UTC hour starts the act count again', () => {
    const data = new Map<string, unknown>()
    for (let i = 0; i < ADMIN_ACTS_PER_HOUR; i += 1) {
      apply(data, rateCheck(data, { sub: SUB, nowMs: AT, use: 'act' }).writes)
    }
    const nextHour = AT + 60 * 60 * 1000
    expect(adminHourOf(nextHour)).toBe('2026-12-19T11')
    const out = rateCheck(data, { sub: SUB, nowMs: nextHour, use: 'act' })
    expect(out.result).toEqual({ ok: true })
    expect(out.writes.get(adminRateKey(SUB, '2026-12-19T11'))).toBe(1)
  })

  it(`'add' allows ${ADMIN_ADDS_PER_DAY} adds a day, counts an act too, and refuses the next`, () => {
    const data = new Map<string, unknown>()
    const day = adminDayOf(AT)
    expect(day).toBe('2026-12-19')
    for (let i = 0; i < ADMIN_ADDS_PER_DAY; i += 1) {
      const out = rateCheck(data, { sub: SUB, nowMs: AT + i, use: 'add' })
      expect(out.result).toEqual({ ok: true })
      apply(data, out.writes)
    }
    expect(data.get(adminAddsKey(SUB, day))).toBe(ADMIN_ADDS_PER_DAY)
    expect(data.get(adminRateKey(SUB, adminHourOf(AT)))).toBe(ADMIN_ADDS_PER_DAY)
    const before = snap(data)
    const refused = rateCheck(data, { sub: SUB, nowMs: AT + 100, use: 'add' })
    expect(refused.result).toEqual({ ok: false, reason: 'rate_limited' })
    expect(refused.writes.size).toBe(0)
    expect(snap(data)).toBe(before)
  })

  it("'add' is also refused when the hour's changes are used up", () => {
    const data = new Map<string, unknown>()
    for (let i = 0; i < ADMIN_ACTS_PER_HOUR; i += 1) {
      apply(data, rateCheck(data, { sub: SUB, nowMs: AT + i, use: 'act' }).writes)
    }
    const out = rateCheck(data, { sub: SUB, nowMs: AT + 100, use: 'add' })
    expect(out.result).toEqual({ ok: false, reason: 'rate_limited' })
    expect(out.writes.size).toBe(0)
  })

  it('rate keys are per sub', () => {
    const data = new Map<string, unknown>()
    apply(data, rateCheck(data, { sub: SUB, nowMs: AT, use: 'act' }).writes)
    expect(data.get(adminRateKey(SUB, adminHourOf(AT)))).toBe(1)
    expect(data.has(adminRateKey(OTHER_SUB, adminHourOf(AT)))).toBe(false)
  })
})

describe('findDone and the stored first answer', () => {
  const first: AdminActResponse<number> = { result: 'applied', before: 10, after: 15 }
  // Decision (admin page v1, AWR): DoneRecord carries atMs, written on every new adminDone record so the daily
  // sweep can age it; findDone returns it with the answer. Decision (fix round AF2): it also carries bodyHash.
  const done: DoneRecord = { response: first, kvStep: null, outcome: 'applied', atMs: AT, bodyHash: BODY_HASH }

  it('is null when the idempotency id was never done', () => {
    expect(findDone(new Map(), 'id-0001')).toBeNull()
  })

  it('returns the first answer, the KV step, the outcome, atMs and the body hash for the same id', () => {
    const data = new Map<string, unknown>()
    data.set(adminDoneKey('id-0001'), storedDoneRecord(done, AT))
    expect(findDone(data, 'id-0001')).toEqual(done)
    expect(findDone(data, 'id-0002')).toBeNull()
  })

  it('keeps the allow-list KV step owed by a failed first attempt', () => {
    const allow: DoneRecord = {
      response: { result: 'applied', before: false, after: true }, kvStep: 'put', outcome: 'started', atMs: AT,
      bodyHash: BODY_HASH,
    }
    const data = new Map<string, unknown>()
    data.set(adminDoneKey('id-allow'), storedDoneRecord(allow, AT))
    expect(findDone(data, 'id-allow')).toEqual(allow)
  })

  it('reads an old record without atMs or bodyHash as fresh and unknown', () => {
    const data = new Map<string, unknown>()
    data.set(adminDoneKey('id-old'), { response: first, kvStep: null, outcome: 'applied' })
    expect(findDone(data, 'id-old')).toEqual({
      response: first, kvStep: null, outcome: 'applied', atMs: DONE_AT_MS_UNKNOWN, bodyHash: DONE_BODY_HASH_UNKNOWN,
    })
  })

  it('a damaged stored answer throws', () => {
    const data = new Map<string, unknown>()
    data.set(adminDoneKey('id-bad'), {
      response: { result: 'applied', before: 'x', after: 1 }, kvStep: null, outcome: 'applied', atMs: AT,
      bodyHash: BODY_HASH,
    })
    expect(() => findDone(data, 'id-bad')).toThrow()
    const data2 = new Map<string, unknown>()
    data2.set(adminDoneKey('id-bad'), storedDoneRecord(done, AT))
    const raw = data2.get(adminDoneKey('id-bad')) as Record<string, unknown>
    data2.set(adminDoneKey('id-bad'), { ...raw, kvStep: 'maybe' })
    expect(() => findDone(data2, 'id-bad')).toThrow()
    const data3 = new Map<string, unknown>()
    data3.set(adminDoneKey('id-bad'), { ...storedDoneRecord(done, AT), bodyHash: 5 })
    expect(() => findDone(data3, 'id-bad')).toThrow()
  })
})

describe('appendAudit', () => {
  const row: Omit<AuditRow, 'id'> = {
    atMs: AT, by: EMAIL, action: 'give-bonus', outcome: 'applied',
    email: OTHER_EMAIL, service: null, kind: 'drafts', amount: 5, paused: null,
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
    const one = appendAudit(data, {
      atMs: AT, by: EMAIL, action: 'pause', outcome: 'applied',
      email: null, service: 'ik', kind: null, amount: null, paused: true,
    })
    expect(one.id).toBe('2026-12:1')
    apply(data, one.writes)
    expect(appendAudit(data, {
      atMs: AT, by: EMAIL, action: 'allow-add', outcome: 'started',
      email: OTHER_EMAIL, service: null, kind: null, amount: null, paused: null,
    }).id).toBe('2026-12:2')
  })

  it('refuses a row with the wrong fields for its action and writes nothing', () => {
    const data = new Map<string, unknown>()
    expect(() => appendAudit(data, { ...row, service: 'ik' })).toThrow(RangeError)
    expect(() => appendAudit(data, {
      atMs: AT, by: EMAIL, action: 'pause', outcome: 'applied',
      email: null, service: 'ik', kind: null, amount: null, paused: null,
    })).toThrow(RangeError)
    expect(() => appendAudit(data, {
      atMs: AT, by: EMAIL, action: 'allow-add', outcome: 'applied',
      email: OTHER_EMAIL, service: null, kind: null, amount: null, paused: null,
    })).toThrow(RangeError)
    expect(data.size).toBe(0)
  })

  it('a damaged auditSeq throws', () => {
    const data = new Map<string, unknown>([[AUDIT_SEQ, 'many']])
    expect(() => appendAudit(data, row)).toThrow()
  })
})

describe('the daily sweep (sweepAdmin)', () => {
  it('removes audit rows and done keys older than the keep window and keeps auditSeq', () => {
    const now = Date.UTC(2026, 11, 19, 10, 0, 0) // 2026-12
    expect(AUDIT_KEEP_MONTHS).toBe(12)
    const base = {
      atMs: Date.UTC(2026, 10, 1), by: EMAIL, action: 'give-bonus' as const, outcome: 'applied' as const,
      email: OTHER_EMAIL, service: null, kind: 'drafts' as const, amount: 1, paused: null,
    }
    const data = new Map<string, unknown>()
    data.set(AUDIT_SEQ, 9)
    data.set(auditKey('2025-12', 1), { id: '2025-12:1', ...base }) // 12 months back: gone
    data.set(auditKey('2026-01', 2), { id: '2026-01:2', ...base }) // 11 months back: kept
    data.set(auditKey('2026-12', 3), { id: '2026-12:3', ...base }) // this month: kept
    const done: DoneRecord = {
      response: { result: 'applied', before: 0, after: 1 }, kvStep: null, outcome: 'applied', atMs: AT,
      bodyHash: BODY_HASH,
    }
    data.set(adminDoneKey('old'), storedDoneRecord(done, Date.UTC(2025, 11, 31)))
    data.set(adminDoneKey('keep'), storedDoneRecord(done, Date.UTC(2026, 0, 1)))
    data.set(adminDoneKey('legacy-no-time'), { response: { result: 'applied', before: 0, after: 1 }, kvStep: null,
      outcome: 'applied' })
    // Expired bound nonce records are cleared; live ones are kept.
    data.set(adminNonceKey(NONCE_HASH), { issuedAtMs: AT - 2 * 3_600_000, sub: SUB, tokenHash: TOKEN_HASH, expMs: AT - 1 })
    data.set(adminNonceKey(OTHER_NONCE_HASH), { issuedAtMs: AT - 1000, sub: SUB, tokenHash: TOKEN_HASH, expMs: now + 60_000 })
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
  })

  it('sweeps adminRate: and adminAdds: keys older than a day and keeps fresher ones', () => {
    const now = Date.UTC(2026, 11, 19, 10, 0, 0)
    const data = new Map<string, unknown>()
    // The hour 2026-12-18T09 started 25 hours ago: older than a day, gone.
    data.set(adminRateKey(SUB, '2026-12-18T09'), 3)
    // The hour 2026-12-18T10 started exactly 24 hours ago: not older than a day, kept.
    data.set(adminRateKey(SUB, '2026-12-18T10'), 2)
    data.set(adminRateKey(SUB, '2026-12-19T09'), 1)
    // The day 2026-12-18 started 34 hours ago: gone; 2026-12-19 started 10 hours ago: kept.
    data.set(adminAddsKey(SUB, '2026-12-18'), 4)
    data.set(adminAddsKey(SUB, '2026-12-19'), 1)
    // A key of another shape is left alone.
    data.set('adminRate:sub:not-an-hour', 1)
    data.set('adminAdds:sub:not-a-day', 1)
    // Never a usage key.
    data.set('usage:2026-12-17:sub-1', { month: '2026-12' })
    data.set('spend:2026-12', 10)
    const writes = sweepAdmin(data, now)
    expect(writes.get(adminRateKey(SUB, '2026-12-18T09'))).toBeNull()
    expect(writes.has(adminRateKey(SUB, '2026-12-18T10'))).toBe(false)
    expect(writes.has(adminRateKey(SUB, '2026-12-19T09'))).toBe(false)
    expect(writes.get(adminAddsKey(SUB, '2026-12-18'))).toBeNull()
    expect(writes.has(adminAddsKey(SUB, '2026-12-19'))).toBe(false)
    expect(writes.has('adminRate:sub:not-an-hour')).toBe(false)
    expect(writes.has('adminAdds:sub:not-a-day')).toBe(false)
    expect(writes.has('usage:2026-12-17:sub-1')).toBe(false)
    expect(writes.has('spend:2026-12')).toBe(false)
  })

  it('leaves a damaged record alone rather than deleting it by guess', () => {
    const now = Date.UTC(2026, 11, 19, 10, 0, 0)
    const data = new Map<string, unknown>([
      [adminDoneKey('bad'), { response: null }],
      [adminNonceKey('bad'), { nonsense: true }],
    ])
    const writes = sweepAdmin(data, now)
    expect(writes.has(adminDoneKey('bad'))).toBe(false)
    expect(writes.has(adminNonceKey('bad'))).toBe(false)
  })

  it('sweeps later announce done records older than the window and keeps newer ones', () => {
    const now = Date.UTC(2026, 11, 19, 10, 0, 0)
    const announceDone = (atMs: number, before: string, after: string) => ({
      op: 'announce',
      response: { result: 'applied', before, after },
      kvStep: null, outcome: 'applied', atMs, bodyHash: BODY_HASH,
    })
    const data = new Map<string, unknown>([
      [adminDoneKey('ann-old'), announceDone(Date.UTC(2025, 11, 31), '', 'Notice one')],
      [adminDoneKey('ann-old-clear'), announceDone(Date.UTC(2025, 11, 31), 'Notice two', '')],
      [adminDoneKey('ann-keep'), announceDone(Date.UTC(2026, 0, 1), '', 'Notice three')],
      [adminDoneKey('ann-keep-clear'), announceDone(Date.UTC(2026, 0, 1), 'Notice four', '')],
    ])
    const writes = sweepAdmin(data, now)
    expect(writes.get(adminDoneKey('ann-old'))).toBeNull()
    expect(writes.get(adminDoneKey('ann-old-clear'))).toBeNull()
    expect(writes.has(adminDoneKey('ann-keep'))).toBe(false)
    expect(writes.has(adminDoneKey('ann-keep-clear'))).toBe(false)
  })

  it('sweeps later setOverride done records older than the window and keeps newer ones', () => {
    const now = Date.UTC(2026, 11, 19, 10, 0, 0)
    const overrideDone = (atMs: number, before: Record<string, number>, after: Record<string, number>) => ({
      op: 'setOverride',
      response: { result: 'applied', before, after },
      kvStep: null, outcome: 'applied', atMs, bodyHash: BODY_HASH,
    })
    const data = new Map<string, unknown>([
      [adminDoneKey('ovr-old'), overrideDone(Date.UTC(2025, 11, 31), {}, { draftsPerMonth: 10 })],
      [adminDoneKey('ovr-old-clear'), overrideDone(Date.UTC(2025, 11, 31), { draftsPerMonth: 10 }, {})],
      [adminDoneKey('ovr-keep'), overrideDone(Date.UTC(2026, 0, 1), {}, { draftsPerMonth: 10 })],
      [adminDoneKey('ovr-keep-clear'), overrideDone(Date.UTC(2026, 0, 1), { draftsPerMonth: 10 }, {})],
    ])
    const writes = sweepAdmin(data, now)
    expect(writes.get(adminDoneKey('ovr-old'))).toBeNull()
    expect(writes.get(adminDoneKey('ovr-old-clear'))).toBeNull()
    expect(writes.has(adminDoneKey('ovr-keep'))).toBe(false)
    expect(writes.has(adminDoneKey('ovr-keep-clear'))).toBe(false)
  })

  it('keeps a later-shaped done record of an unknown or malformed shape', () => {
    const now = Date.UTC(2026, 11, 19, 10, 0, 0)
    const old = Date.UTC(2025, 11, 31)
    const base = { kvStep: null, outcome: 'applied', atMs: old, bodyHash: BODY_HASH }
    const data = new Map<string, unknown>([
      // Unknown op name.
      [adminDoneKey('unknown-op'), { ...base, op: 'otherAct', response: { result: 'applied', before: 'a', after: 'b' } }],
      // Announce with a shape that is not two strings (nor a valid old boolean/amount pair).
      [adminDoneKey('ann-bad-pair'), { ...base, op: 'announce', response: { result: 'applied', before: 'a', after: 1 } }],
      // setOverride with a shape that is not two records.
      [adminDoneKey('ovr-bad-pair'), { ...base, op: 'setOverride', response: { result: 'applied', before: null, after: null } }],
      // A bad result, a bad kvStep and a bad atMs on an otherwise later record.
      [adminDoneKey('later-bad-result'), { ...base, op: 'announce', response: { result: 'other', before: 'a', after: 'b' } }],
      [adminDoneKey('later-bad-kv'), { ...base, kvStep: 'maybe', op: 'announce', response: { result: 'applied', before: 'a', after: 'b' } }],
      [adminDoneKey('later-bad-at'), { ...base, atMs: -1, op: 'announce', response: { result: 'applied', before: 'a', after: 'b' } }],
    ])
    const writes = sweepAdmin(data, now)
    for (const key of data.keys()) expect(writes.has(key)).toBe(false)
  })

  it('keeps a later done record with no stored time, treated as fresh', () => {
    const now = Date.UTC(2026, 11, 19, 10, 0, 0)
    const data = new Map<string, unknown>([
      [adminDoneKey('ann-no-time'), { op: 'announce', response: { result: 'applied', before: '', after: 'Notice' },
        kvStep: null, outcome: 'applied', bodyHash: BODY_HASH }],
      [adminDoneKey('ovr-no-time'), { op: 'setOverride', response: { result: 'applied', before: {}, after: {} },
        kvStep: null, outcome: 'applied', bodyHash: BODY_HASH }],
    ])
    const writes = sweepAdmin(data, now)
    expect(writes.has(adminDoneKey('ann-no-time'))).toBe(false)
    expect(writes.has(adminDoneKey('ovr-no-time'))).toBe(false)
  })
})

describe('the latest completed allow-list change per email (SOLC PR 46 MEDIUM)', () => {
  it('reads the latest completed change of an email, and reads null when none is stored', () => {
    const data = new Map<string, unknown>()
    expect(findLatestAllowChange(data, EMAIL)).toBeNull()
    expect(adminAllowLatestKey(EMAIL)).toBe(`adminAllowLatest:${EMAIL}`)
    data.set(adminAllowLatestKey(EMAIL), { idempotencyId: 'id-2', change: 'remove', atMs: AT, seq: 1 })
    expect(findLatestAllowChange(data, EMAIL)).toEqual({ idempotencyId: 'id-2', change: 'remove', atMs: AT, seq: 1 })
    // Another email has its own record; this one's change never answers for it.
    expect(findLatestAllowChange(data, OTHER_EMAIL)).toBeNull()
  })

  it('a damaged latest-change record throws instead of guessing', () => {
    for (const bad of [
      'not a record', { idempotencyId: '', change: 'add', atMs: AT, seq: 1 },
      { idempotencyId: 'id-1', change: 'pause', atMs: AT, seq: 1 }, { idempotencyId: 'id-1', change: 'add', atMs: -1, seq: 1 },
      { idempotencyId: 'id-1', change: 'add' },
      // SG6: a missing or invalid order number is damaged state, never read as order 0.
      { idempotencyId: 'id-1', change: 'add', atMs: AT }, { idempotencyId: 'id-1', change: 'add', atMs: AT, seq: 0 },
      { idempotencyId: 'id-1', change: 'add', atMs: AT, seq: -1 }, { idempotencyId: 'id-1', change: 'add', atMs: AT, seq: '1' },
      { idempotencyId: 'id-1', change: 'add', atMs: AT, seq: 1.5 },
    ]) {
      const data = new Map<string, unknown>([[adminAllowLatestKey(EMAIL), bad]])
      expect(() => findLatestAllowChange(data, EMAIL)).toThrow()
    }
  })
})

describe('the per-email in-flight allow-list lock (SG7, SG9)', () => {
  const TOKEN = 'lock-of-holder'
  it('names adminAllowBusy:<email>, reads the lock with its request token and reads null when none is stored', () => {
    expect(adminAllowBusyKey(EMAIL)).toBe(`adminAllowBusy:${EMAIL}`)
    const data = new Map<string, unknown>()
    expect(findAllowBusy(data, EMAIL)).toBeNull()
    data.set(adminAllowBusyKey(EMAIL), { idempotencyId: 'id-1', seq: 2, atMs: AT, token: TOKEN })
    expect(findAllowBusy(data, EMAIL)).toEqual({ idempotencyId: 'id-1', seq: 2, atMs: AT, token: TOKEN })
    expect(findAllowBusy(data, OTHER_EMAIL)).toBeNull()
  })

  it('a damaged lock record throws instead of guessing', () => {
    for (const bad of [
      'not a record', { idempotencyId: '', seq: 1, atMs: AT, token: TOKEN },
      { idempotencyId: 'id:1', seq: 1, atMs: AT, token: TOKEN },
      { idempotencyId: 'id-1', seq: 0, atMs: AT, token: TOKEN },
      { idempotencyId: 'id-1', atMs: AT, token: TOKEN },
      { idempotencyId: 'id-1', seq: 1, token: TOKEN },
      { idempotencyId: 'id-1', seq: 1, atMs: -1, token: TOKEN },
      { idempotencyId: 'id-1', seq: 1.5, atMs: AT, token: TOKEN },
      { idempotencyId: 'id-1', seq: '1', atMs: AT, token: TOKEN },
      // SG9: a lock without its per-request token (or with a malformed one) is damaged state.
      { idempotencyId: 'id-1', seq: 1, atMs: AT }, { idempotencyId: 'id-1', seq: 1, atMs: AT, token: '' },
      { idempotencyId: 'id-1', seq: 1, atMs: AT, token: 'a:b' }, { idempotencyId: 'id-1', seq: 1, atMs: AT, token: 7 },
    ]) {
      const data = new Map<string, unknown>([[adminAllowBusyKey(EMAIL), bad]])
      expect(() => findAllowBusy(data, EMAIL)).toThrow()
    }
  })
})

describe('findDone carries the allow-list order number (SG6)', () => {
  it('keeps seq on a stored allow-list done record and throws on a damaged seq', () => {
    const allow: DoneRecord & { seq?: number } = {
      response: { result: 'applied', before: false, after: true }, kvStep: 'put', outcome: 'started', atMs: AT,
      bodyHash: BODY_HASH, seq: 3,
    }
    const data = new Map<string, unknown>()
    data.set(adminDoneKey('id-seq'), storedDoneRecord(allow, AT))
    expect(findDone(data, 'id-seq')).toEqual(allow)
    for (const bad of [0, -1, 1.5, '2']) {
      const broken = new Map<string, unknown>([[adminDoneKey('id-seq'), { ...storedDoneRecord(allow, AT), seq: bad }]])
      expect(() => findDone(broken, 'id-seq')).toThrow()
    }
  })
})
