// Admin page "Pause all AI": the pauseAll act of the one ledger object, pure (applyAdminLaterOp over a Map).
// Made-up data only. The real ledgerAdminGate.ts, ledgerAdminLater.ts, ledgerAdminPauseAll.ts and ledgerAdminLimits.ts
// are tested here.
import { describe, expect, it } from 'vitest'
import type { PauseFlags } from '@arzi/core/apiAdmin'
import type { AdminSessionClaim } from './signaturesAdmin'
import type { AdminLaterOp, AdminLaterResults } from './signaturesAdminLater'
import { adminLaterKeys, applyAdminLaterOp } from './ledgerAdminLater'
import { PAUSE_KEY } from './ledgerBonus'
import { PAUSE_BEFORE_KEY, pausedAllOf, readPauseBefore } from './ledgerAdminPauseAll'
import { AUDIT_SEQ, adminDoneKey, adminRateKey, sweepAdmin } from './ledgerAdminGate'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const ADMIN_EMAIL = ('admin' + '@' + 'example.com')
const MIX: PauseFlags = { drafting: false, ik: true, dictation: false }
const ALL: PauseFlags = { drafting: true, ik: true, dictation: true }
const NONE: PauseFlags = { drafting: false, ik: false, dictation: false }
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}
const ID = (n: number) => `1f1e1d1c-1b1a-4918-8716-1514131211${String(n).padStart(2, '0')}`

function store(seed: Record<string, unknown> = {}) {
  const data = new Map<string, unknown>(Object.entries(seed))
  const run = <O extends AdminLaterOp>(op: O): AdminLaterResults[O['op']] => {
    const first = new Map<string, unknown>()
    for (const key of adminLaterKeys(op)) if (data.has(key)) first.set(key, data.get(key))
    const values = new Map(first)
    for (const key of adminLaterKeys(op, first)) if (data.has(key)) values.set(key, data.get(key))
    const applied = applyAdminLaterOp(values, op)
    for (const [key, value] of applied.writes) if (value === null) data.delete(key); else data.set(key, value)
    return applied.result
  }
  const snapshot = () => JSON.stringify([...data].sort(([x], [y]) => (x < y ? -1 : 1)))
  const auditRows = () => [...data].filter(([key]) => key.startsWith('audit:')).map(([, value]) => value) as
    Record<string, unknown>[]
  return { data, run, snapshot, auditRows }
}

const pauseAll = (idempotencyId: string, paused: boolean, bodyHash = 'h-' + idempotencyId) => ({
  op: 'adminLaterAct' as const, session, nowMs: NOW, idempotencyId, bodyHash,
  act: { act: 'pauseAll' as const, paused },
}) as const

describe('pauseAll', () => {
  it('pauses all three in one step, remembers the earlier mix, and a resume puts it back exactly', () => {
    const s = store({ [PAUSE_KEY]: MIX })
    expect(s.run(pauseAll(ID(1), true))).toEqual({
      ok: true, kvStep: null,
      value: { result: 'applied', before: MIX, after: ALL },
    })
    expect(s.data.get(PAUSE_KEY)).toEqual(ALL)
    expect(s.data.get(PAUSE_BEFORE_KEY)).toEqual(MIX)
    expect(pausedAllOf(new Map(s.data), ALL)).toBe(true)
    expect(readPauseBefore(new Map(s.data))).toEqual(MIX)
    const rows = s.auditRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      action: 'pause-all', by: ADMIN_EMAIL, paused: true, email: null, service: null, kind: null, amount: null,
      outcome: 'applied',
    })
    expect(s.data.get(adminDoneKey(ID(1)))).toMatchObject({
      op: 'pauseAll', kvStep: null, outcome: 'applied', atMs: NOW, bodyHash: 'h-' + ID(1),
      response: { result: 'applied', before: MIX, after: ALL },
    })
    // Resume as before: the earlier mix is restored exactly and the remembered key is gone.
    expect(s.run(pauseAll(ID(2), false))).toEqual({
      ok: true, kvStep: null,
      value: { result: 'applied', before: ALL, after: MIX },
    })
    expect(s.data.get(PAUSE_KEY)).toEqual(MIX)
    expect(s.data.has(PAUSE_BEFORE_KEY)).toBe(false)
    expect(pausedAllOf(new Map(s.data), MIX)).toBe(false)
    expect(s.auditRows()).toHaveLength(2)
    expect(s.auditRows()[1]).toMatchObject({ action: 'pause-all', paused: false, email: null })
  })

  it('pressed again under a new id: applied, before = after = all true, the remembered flags stay', () => {
    const s = store({ [PAUSE_KEY]: MIX })
    s.run(pauseAll(ID(1), true))
    expect(s.run(pauseAll(ID(2), true))).toEqual({
      ok: true, kvStep: null,
      value: { result: 'applied', before: ALL, after: ALL },
    })
    expect(s.data.get(PAUSE_BEFORE_KEY)).toEqual(MIX)
    expect(s.auditRows()).toHaveLength(2)
    // The first remembered mix still comes back.
    expect(s.run(pauseAll(ID(3), false))).toMatchObject({
      ok: true, value: { result: 'applied', after: MIX },
    })
    expect(s.data.get(PAUSE_KEY)).toEqual(MIX)
  })

  it('pausing with nothing paused before remembers all false and puts that back', () => {
    const s = store()
    expect(s.run(pauseAll(ID(1), true))).toEqual({
      ok: true, kvStep: null,
      value: { result: 'applied', before: NONE, after: ALL },
    })
    expect(s.data.get(PAUSE_BEFORE_KEY)).toEqual(NONE)
    expect(s.run(pauseAll(ID(2), false))).toMatchObject({ ok: true, value: { after: NONE } })
    expect(s.data.get(PAUSE_KEY)).toEqual(NONE)
  })

  it('a repeat of the same id answers the first answer and writes nothing; another body is bad_request', () => {
    const s = store({ [PAUSE_KEY]: MIX })
    s.run(pauseAll(ID(1), true))
    const after = s.snapshot()
    expect(s.data.get(adminRateKey('sub-admin', '2030-01-15T10'))).toBe(1)
    expect(s.run(pauseAll(ID(1), true))).toEqual({
      ok: true, kvStep: null,
      value: { result: 'repeat', before: MIX, after: ALL },
    })
    expect(s.snapshot()).toBe(after)
    expect(s.auditRows()).toHaveLength(1)
    // The rate was counted once.
    expect(s.data.get(adminRateKey('sub-admin', '2030-01-15T10'))).toBe(1)
    // Same id, other body: bad_request, nothing written.
    expect(s.run(pauseAll(ID(1), false, 'h-other'))).toEqual({ ok: false, reason: 'bad_request' })
    expect(s.snapshot()).toBe(after)
  })

  it('a resume repeat answers the first answer and writes nothing', () => {
    const s = store({ [PAUSE_KEY]: MIX })
    s.run(pauseAll(ID(1), true))
    s.run(pauseAll(ID(2), false))
    const after = s.snapshot()
    expect(s.run(pauseAll(ID(2), false))).toMatchObject({
      ok: true, value: { result: 'repeat', before: ALL, after: MIX },
    })
    expect(s.snapshot()).toBe(after)
    expect(s.auditRows()).toHaveLength(2)
  })

  it('nothing written on a refusal: resume with nothing remembered, or a non-boolean flag', () => {
    const empty = store()
    const before = empty.snapshot()
    expect(empty.run(pauseAll(ID(1), false))).toEqual({ ok: false, reason: 'bad_request' })
    expect(empty.snapshot()).toBe(before)
    expect(empty.data.size).toBe(0)

    // A single-pause step in between deleted the remembered flags: the manual choice wins, nothing to restore.
    const manual = store({ [PAUSE_KEY]: ALL })
    const manualBefore = manual.snapshot()
    expect(manual.run(pauseAll(ID(2), false))).toEqual({ ok: false, reason: 'bad_request' })
    expect(manual.snapshot()).toBe(manualBefore)

    const bad = store({ [PAUSE_KEY]: MIX })
    const badBefore = bad.snapshot()
    expect(bad.run(pauseAll(ID(3), 'yes' as unknown as boolean))).toEqual({ ok: false, reason: 'bad_request' })
    expect(bad.snapshot()).toBe(badBefore)
  })

  it('a damaged remembered value: resume is refused with nothing written, pause all repairs it, the reader reads none', () => {
    const damaged: unknown[] = ['gone', 42, [], {}, { drafting: true, ik: true }, { drafting: true, ik: true, dictation: 'no' }]
    for (const bad of damaged) {
      const s = store({ [PAUSE_KEY]: ALL, [PAUSE_BEFORE_KEY]: bad })
      const before = s.snapshot()
      expect(s.run(pauseAll(ID(1), false))).toEqual({ ok: false, reason: 'bad_request' })
      expect(s.snapshot()).toBe(before)
      expect(s.auditRows()).toHaveLength(0)
      expect(s.data.has(adminDoneKey(ID(1)))).toBe(false)
      // The overview's pausedAll reads false: a damaged value never makes it true and never blocks the page.
      expect(readPauseBefore(new Map([[PAUSE_BEFORE_KEY, bad]]))).toBeNull()
      expect(pausedAllOf(new Map([[PAUSE_BEFORE_KEY, bad]]), ALL)).toBe(false)
    }
    // Pausing all again with a damaged remembered value is applied and writes the current mix over the damage.
    const s = store({ [PAUSE_KEY]: MIX, [PAUSE_BEFORE_KEY]: { drafting: true } })
    expect(s.run(pauseAll(ID(2), true))).toMatchObject({ ok: true, value: { result: 'applied', after: ALL } })
    expect(s.data.get(PAUSE_BEFORE_KEY)).toEqual(MIX)
    expect(s.run(pauseAll(ID(3), false))).toMatchObject({ ok: true, value: { after: MIX } })
  })

  it('flags left over from an earlier pause, while a service runs, are replaced and never put back', () => {
    const s = store({ [PAUSE_KEY]: MIX, [PAUSE_BEFORE_KEY]: NONE })
    expect(s.run(pauseAll(ID(4), false))).toEqual({ ok: false, reason: 'bad_request' })
    expect(s.run(pauseAll(ID(5), true))).toMatchObject({ ok: true })
    expect(s.data.get(PAUSE_BEFORE_KEY)).toEqual(MIX)
  })

  it('pausedAll is true only when the remembered flags are readable and all three are paused', () => {
    expect(pausedAllOf(new Map(), ALL)).toBe(false)
    expect(pausedAllOf(new Map([[PAUSE_BEFORE_KEY, MIX]]), ALL)).toBe(true)
    expect(pausedAllOf(new Map([[PAUSE_BEFORE_KEY, ALL]]), MIX)).toBe(false)
    expect(pausedAllOf(new Map([[PAUSE_BEFORE_KEY, MIX]]), { drafting: true, ik: true, dictation: false })).toBe(false)
  })

  it('one atomic write set: the pause, the remembered flags, the audit row and the done record go out together', () => {
    const values = new Map<string, unknown>([[PAUSE_KEY, MIX]])
    const applied = applyAdminLaterOp(values, pauseAll(ID(1), true))
    expect(applied.result.ok).toBe(true)
    const writes = applied.writes
    expect(writes.get(PAUSE_KEY)).toEqual(ALL)
    expect(writes.get(PAUSE_BEFORE_KEY)).toEqual(MIX)
    expect(writes.has(adminDoneKey(ID(1)))).toBe(true)
    expect(writes.get(AUDIT_SEQ)).toBe(1)
    expect([...writes.keys()].filter((key) => key.startsWith('audit:'))).toEqual(['audit:2030-01:1'])
    expect(writes.get('audit:2030-01:1')).toMatchObject({ action: 'pause-all', paused: true, email: null })
    // Nothing is written to the values map itself: the DO stores the writes map in one transaction.
    expect(values.get(PAUSE_KEY)).toEqual(MIX)
    expect(values.has(PAUSE_BEFORE_KEY)).toBe(false)

    // Resume: the restore and the delete are in one writes map too.
    const resumeValues = new Map<string, unknown>([[PAUSE_KEY, ALL], [PAUSE_BEFORE_KEY, MIX]])
    const resumed = applyAdminLaterOp(resumeValues, pauseAll(ID(2), false))
    expect(resumed.result.ok).toBe(true)
    expect(resumed.writes.get(PAUSE_KEY)).toEqual(MIX)
    expect(resumed.writes.has(PAUSE_BEFORE_KEY)).toBe(true)
    expect(resumed.writes.get(PAUSE_BEFORE_KEY)).toBeNull()
    expect([...resumed.writes.keys()].filter((key) => key.startsWith('audit:'))).toEqual(['audit:2030-01:1'])
  })

  it('a v1 done record under the same id is bad_request and nothing is written', () => {
    const s = store({
      [PAUSE_KEY]: MIX,
      [adminDoneKey(ID(9))]: {
        response: { result: 'applied', before: false, after: true }, kvStep: null, outcome: 'applied', atMs: NOW,
        bodyHash: 'h',
      },
    })
    const before = s.snapshot()
    expect(s.run(pauseAll(ID(9), true))).toEqual({ ok: false, reason: 'bad_request' })
    expect(s.snapshot()).toBe(before)
  })

  it('a done record of another later act under the same id is bad_request too', () => {
    const s = store({
      [PAUSE_KEY]: MIX,
      [adminDoneKey(ID(10))]: {
        op: 'setOverride', response: { result: 'applied', before: {}, after: { draftsPerMonth: 5 } },
        kvStep: null, outcome: 'applied', atMs: NOW, bodyHash: 'h',
      },
    })
    const before = s.snapshot()
    expect(s.run(pauseAll(ID(10), true))).toEqual({ ok: false, reason: 'bad_request' })
    expect(s.snapshot()).toBe(before)
  })

  it('the act reads admin:pause and admin:pauseBefore', () => {
    const keys = adminLaterKeys(pauseAll(ID(1), true))
    expect(keys).toEqual(expect.arrayContaining([PAUSE_KEY, PAUSE_BEFORE_KEY]))
  })

  it('the daily sweep recognises a pauseAll done record', () => {
    const record = {
      op: 'pauseAll', response: { result: 'applied', before: MIX, after: ALL }, kvStep: null, outcome: 'applied',
      atMs: NOW, bodyHash: 'h',
    }
    const key = adminDoneKey(ID(1))
    const old = new Map<string, unknown>([[key, record]])
    expect(sweepAdmin(old, Date.UTC(2031, 0, 15)).get(key)).toBeNull()
    const fresh = new Map<string, unknown>([[key, record]])
    expect(sweepAdmin(fresh, Date.UTC(2030, 10, 15)).has(key)).toBe(false)
  })
})
