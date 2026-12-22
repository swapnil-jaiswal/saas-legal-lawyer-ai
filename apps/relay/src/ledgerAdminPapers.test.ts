// S-1 LEDGER STEP. Every it.fails case waits for its piece, which takes each `.fails` away
// (docs/REFERENCE_PAPERS.md, part S).
import { describe, expect, it } from 'vitest'
import type { AdminLaterAct, AdminLaterOp } from './signaturesAdminLater'
import { ALLOW_BUSY_MS, adminAllowBusyKey, adminAllowLatestKey, adminDoneKey } from './ledgerAdminGate'
import { applySetPapers, papersActKeys, papersOnKey, readPapersOn } from './ledgerAdminPapers'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const ACC = 'sub-1001'
const EMAIL = 'advocate@example.com'
const ADMIN = 'admin' + '@' + 'example.com'
const ON = { v: 1, on: true }
type Act = Extract<AdminLaterAct, { act: 'setPapers' }>
const actOf = (on: boolean): Act => ({ act: 'setPapers', email: EMAIL, account: ACC, on })
const set = (on: boolean, seed: Record<string, unknown> = {}) => {
  const act = actOf(on)
  const op: Extract<AdminLaterOp, { op: 'adminLaterAct' }> = {
    op: 'adminLaterAct', nowMs: NOW, idempotencyId: 'id-1', bodyHash: 'h-1', act,
    session: { email: ADMIN, sub: 'sub-admin', nonceHash: 'n-1', tokenHash: 't-1', iatSec: NOW / 1000,
      expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false },
  }
  return applySetPapers(new Map(Object.entries(seed)), act, op, new Map())
}
const lock = (atMs: number) => ({ [adminAllowBusyKey(EMAIL)]: { idempotencyId: 'id-0', seq: 1, atMs, token: 'tok' } })
const latest = (change: 'add' | 'remove') =>
  ({ [adminAllowLatestKey(EMAIL)]: { idempotencyId: 'id-0', change, atMs: NOW - 1, seq: 1 } })

describe('readPapersOn', () => {
  it.fails('is on only for the exact stored value, and a damaged one is off without a throw', () => {
    const read = (raw?: unknown) => readPapersOn(new Map(raw === undefined ? [] : [[papersOnKey(ACC), raw]]), ACC)
    expect(read(ON)).toBe(true)
    for (const raw of [undefined, null, true, 'on', 1, [], {}, { on: true }, { v: 1 }, { v: 1, on: 'true' }, { v: 2, on: true }]) {
      expect(read(raw)).toBe(false)
    }
    expect(readPapersOn(new Map([[papersOnKey('sub-other'), ON]]), ACC)).toBe(false)
  })
})

describe('applySetPapers', () => {
  it.fails('turns on: the value, one audit row with the email and the done record', () => {
    const { result, writes } = set(true)
    expect(result).toEqual({ ok: true, kvStep: null, value: { result: 'applied', before: { on: false }, after: { on: true } } })
    expect(writes.get(papersOnKey(ACC))).toEqual(ON)
    expect(writes.get('audit:2030-01:1')).toEqual({ id: '2030-01:1', atMs: NOW, by: ADMIN, action: 'papers-on',
      outcome: 'applied', email: EMAIL, service: null, kind: null, amount: null, paused: null })
    expect(writes.get(adminDoneKey('id-1'))).toEqual({ op: 'setPapers', kvStep: null, outcome: 'applied', atMs: NOW,
      bodyHash: 'h-1', response: { result: 'applied', before: { on: false }, after: { on: true } } })
  })

  it.fails('turns off by deleting the key', () => {
    const { result, writes } = set(false, { [papersOnKey(ACC)]: ON })
    expect(result).toMatchObject({ ok: true, value: { before: { on: true }, after: { on: false } } })
    expect(writes.get(papersOnKey(ACC))).toBeNull()
    expect(writes.get('audit:2030-01:1')).toMatchObject({ action: 'papers-off', email: EMAIL })
  })

  it.fails('is not turned on while the address is being removed or after it was removed', () => {
    for (const seed of [lock(NOW - 1), latest('remove')]) {
      const { result, writes } = set(true, seed)
      expect(result).toEqual({ ok: false, reason: 'bad_request' })
      expect(writes.size).toBe(0)
      expect(set(false, seed).result).toMatchObject({ ok: true })
    }
    for (const seed of [lock(NOW - ALLOW_BUSY_MS), latest('add')]) expect(set(true, seed).result).toMatchObject({ ok: true })
  })

  it.fails('names the keys it reads', () => {
    expect([...papersActKeys(actOf(true))].sort())
      .toEqual([papersOnKey(ACC), adminAllowBusyKey(EMAIL), adminAllowLatestKey(EMAIL)].sort())
  })
})
