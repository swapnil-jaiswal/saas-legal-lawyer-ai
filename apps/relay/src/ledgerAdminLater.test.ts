// Admin page LATER items, piece AL-3: the new ops of the one ledger object, pure (applyAdminLaterOp over a Map, the
// read/apply/write loop of the Durable Object). Contract tests (AL-0), red until AL-3 builds ledgerAdminLater.ts; they
// also need AL-1 (ledgerOverride.ts) and AL-2 (admin/tally.ts). v1's ledgerAdminGate.ts is real here.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { DictationLimits } from '@arzi/core/apiDictation'
import type { AdminSessionClaim } from './signaturesAdmin'
import type { AdminLaterOp, AdminLaterResults } from './signaturesAdminLater'
import { ANNOUNCEMENT_KEY, adminLaterKeys, applyAdminLaterOp } from './ledgerAdminLater'
import { overrideKey } from './ledgerOverride'
import { errorsKey, refusalsKey } from './admin/tally'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const MONTH = '2030-01'
const DAY = '2030-01-15'
const ACC = 'sub-1001'
const EMAIL = 'advocate@example.com'
const ADMIN_EMAIL = ('admin' + '@' + 'example.com')
const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 600_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}
const dictationLimits: DictationLimits = { secondsPerDayPerAccount: 600, secondsPerDayTotal: 3600 }
const adminLimits = { month: MONTH, day: DAY, limits, dictationLimits }
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}
const advocate = { email: EMAIL, account: ACC, allowed: true, bound: true }
const ID = (n: number) => `0f0e0d0c-0b0a-4908-8706-0504030201${String(n).padStart(2, '0')}`
const emailOf = (n: number): string => 'advocate' + String(n) + '@' + 'example.com'

function store() {
  const data = new Map<string, unknown>()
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
  const auditRows = () => [...data].filter(([key]) => key.startsWith('audit:')).map(([, value]) => value)
  return { data, run, snapshot, auditRows }
}

const act = (idempotencyId: string, a: Extract<AdminLaterOp, { op: 'adminLaterAct' }>['act'], s = session) =>
  ({ op: 'adminLaterAct', session: s, nowMs: NOW, idempotencyId, bodyHash: 'h-' + idempotencyId, act: a }) as const

describe('announce', () => {
  it('sets the text with one audit row that does not copy the text; getMeAdmin then carries it with an id', () => {
    const s = store()
    expect(s.run({ op: 'getMeAdmin', account: ACC, month: MONTH, day: DAY }).announcement).toBeNull()
    const res = s.run(act(ID(1), { act: 'announce', text: 'Relay maintenance on Sunday morning.' }))
    expect(res).toMatchObject({ ok: true, value: { result: 'applied', before: '', after: 'Relay maintenance on Sunday morning.' } })
    expect(s.data.has(ANNOUNCEMENT_KEY)).toBe(true)
    const rows = s.auditRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ action: 'announce', by: ADMIN_EMAIL, email: null, amount: null })
    expect(JSON.stringify(rows)).not.toContain('maintenance')
    const me = s.run({ op: 'getMeAdmin', account: ACC, month: MONTH, day: DAY })
    expect(me.announcement).toEqual({ id: expect.stringMatching(/^[0-9a-f]{8}$/), text: 'Relay maintenance on Sunday morning.' })
    expect(me.bonus).toEqual({ drafts: 0, summaryReview: 0, ikMicroUsd: 0, dictationSeconds: 0 })
  })

  it('a repeat of the same id answers repeat and writes no second row; empty text clears', () => {
    const s = store()
    s.run(act(ID(1), { act: 'announce', text: 'Short notice.' }))
    expect(s.run(act(ID(1), { act: 'announce', text: 'Short notice.' }))).toMatchObject({ ok: true, value: { result: 'repeat' } })
    expect(s.auditRows()).toHaveLength(1)
    s.run(act(ID(2), { act: 'announce', text: '' }))
    expect(s.data.has(ANNOUNCEMENT_KEY)).toBe(false)
    expect(s.run({ op: 'getMeAdmin', account: ACC, month: MONTH, day: DAY }).announcement).toBeNull()
  })
})

describe('setOverride', () => {
  it('stores the override, audits it with the email, and an empty override deletes the key', () => {
    const s = store()
    const res = s.run(act(ID(3), { act: 'setOverride', advocate, override: { draftsPerMonth: 20 }, ...adminLimits }))
    expect(res).toMatchObject({ ok: true, value: { result: 'applied', before: {}, after: { draftsPerMonth: 20 } } })
    expect(s.data.get(overrideKey(ACC))).toEqual({ draftsPerMonth: 20 })
    expect(s.auditRows()[0]).toMatchObject({ action: 'set-override', email: EMAIL })
    s.run(act(ID(4), { act: 'setOverride', advocate, override: {}, ...adminLimits }))
    expect(s.data.has(overrideKey(ACC))).toBe(false)
  })

  it('keeps a stored dictation override the form hid (no dictation limits) when another field is saved', () => {
    const s = store()
    s.run(act(ID(30), { act: 'setOverride', advocate, override: { draftsPerMonth: 12, secondsPerDayPerAccount: 120 }, ...adminLimits }))
    const noDictation = { month: MONTH, day: DAY, limits, dictationLimits: null }
    s.run(act(ID(31), { act: 'setOverride', advocate, override: { draftsPerMonth: 14 }, ...noDictation }))
    expect(s.data.get(overrideKey(ACC))).toEqual({ draftsPerMonth: 14, secondsPerDayPerAccount: 120 })
    // With dictation limits present the form shows the field, so leaving it out really removes it.
    s.run(act(ID(32), { act: 'setOverride', advocate, override: { draftsPerMonth: 15 }, ...adminLimits }))
    expect(s.data.get(overrideKey(ACC))).toEqual({ draftsPerMonth: 15 })
    // A full clear ({} — the form's Clear all) still clears everything, the dormant dictation value included, on purpose.
    s.run(act(ID(33), { act: 'setOverride', advocate, override: { draftsPerMonth: 16, secondsPerDayPerAccount: 120 }, ...adminLimits }))
    s.run(act(ID(34), { act: 'setOverride', advocate, override: {}, ...noDictation }))
    expect(s.data.has(overrideKey(ACC))).toBe(false)
  })

  it('above OVERRIDE_MAX_FACTOR × base: bonus_cap_reached and nothing written', () => {
    const s = store()
    s.run({ op: 'adminLaterRead', session, nowMs: NOW, read: { view: 'errors' } }) // binds the session
    const before = s.snapshot()
    expect(s.run(act(ID(5), { act: 'setOverride', advocate, override: { draftsPerMonth: 41 }, ...adminLimits })))
      .toEqual({ ok: false, reason: 'bonus_cap_reached' })
    expect(s.snapshot()).toBe(before)
  })

  it('uses the parsed overrideMaxFactor: a factor of 6 allows 60 where the default refuses 41', () => {
    const s = store()
    const six = { ...adminLimits, limits: { ...limits, overrideMaxFactor: 6 } }
    expect(s.run(act(ID(7), { act: 'setOverride', advocate, override: { draftsPerMonth: 60 }, ...six })))
      .toMatchObject({ ok: true, value: { result: 'applied', after: { draftsPerMonth: 60 } } })
    expect(s.run(act(ID(8), { act: 'setOverride', advocate, override: { draftsPerMonth: 61 }, ...six })))
      .toEqual({ ok: false, reason: 'bonus_cap_reached' })
  })

  it('uses the parsed overrideMaxFactor: a factor of 2 refuses 21', () => {
    const s = store()
    const two = { ...adminLimits, limits: { ...limits, overrideMaxFactor: 2 } }
    expect(s.run(act(ID(9), { act: 'setOverride', advocate, override: { draftsPerMonth: 20 }, ...two })))
      .toMatchObject({ ok: true, value: { result: 'applied', after: { draftsPerMonth: 20 } } })
    expect(s.run(act(ID(10), { act: 'setOverride', advocate, override: { draftsPerMonth: 21 }, ...two })))
      .toEqual({ ok: false, reason: 'bonus_cap_reached' })
  })

  it('uses the parsed overrideAccountsMax: with 3, three accounts hold one and a fourth is refused', () => {
    const s = store()
    const three = { ...adminLimits, limits: { ...limits, overrideAccountsMax: 3 } }
    for (let i = 1; i <= 3; i++) {
      const who = { email: emailOf(i), account: `sub-30${i}`, allowed: true, bound: true }
      expect(s.run(act(ID(10 + i), { act: 'setOverride', advocate: who, override: { draftsPerMonth: 20 }, ...three })))
        .toMatchObject({ ok: true, value: { result: 'applied' } })
    }
    const fourth = { email: emailOf(4), account: 'sub-304', allowed: true, bound: true }
    expect(s.run(act(ID(14), { act: 'setOverride', advocate: fourth, override: { draftsPerMonth: 20 }, ...three })))
      .toEqual({ ok: false, reason: 'bonus_cap_reached' })
    expect(s.data.get('overrideAccounts')).toHaveLength(3)
  })

  it('lowering the count below the stored list keeps every stored override, blocks new accounts, and allows one after a clear', () => {
    const s = store()
    s.data.set('overrideAccounts', ['sub-401', 'sub-402', 'sub-403'])
    s.data.set(overrideKey('sub-401'), { draftsPerMonth: 20 })
    s.data.set(overrideKey('sub-402'), { draftsPerMonth: 20 })
    s.data.set(overrideKey('sub-403'), { draftsPerMonth: 20 })
    const two = { ...adminLimits, limits: { ...limits, overrideAccountsMax: 2 } }
    const stored = { email: 'advocate@example.com', account: 'sub-403', allowed: true, bound: true }
    // A stored account stays and may still change its override.
    expect(s.run(act(ID(20), { act: 'setOverride', advocate: stored, override: { draftsPerMonth: 30 }, ...two })))
      .toMatchObject({ ok: true, value: { result: 'applied', after: { draftsPerMonth: 30 } } })
    expect(s.data.get(overrideKey('sub-403'))).toEqual({ draftsPerMonth: 30 })
    // No new account while the list is over the lowered count.
    const fresh = { email: emailOf(5), account: 'sub-405', allowed: true, bound: true }
    expect(s.run(act(ID(21), { act: 'setOverride', advocate: fresh, override: { draftsPerMonth: 10 }, ...two })))
      .toEqual({ ok: false, reason: 'bonus_cap_reached' })
    // Clearing one drops the list to 2, still at the lowered count: a new account is still refused.
    expect(s.run(act(ID(22), { act: 'setOverride', advocate: stored, override: {}, ...two })))
      .toMatchObject({ ok: true, value: { result: 'applied' } })
    expect(s.data.get('overrideAccounts')).toEqual(['sub-401', 'sub-402'])
    expect(s.run(act(ID(23), { act: 'setOverride', advocate: fresh, override: { draftsPerMonth: 10 }, ...two })))
      .toEqual({ ok: false, reason: 'bonus_cap_reached' })
    // One clear more leaves room under the count.
    const second = { email: emailOf(2), account: 'sub-402', allowed: true, bound: true }
    expect(s.run(act(ID(24), { act: 'setOverride', advocate: second, override: {}, ...two })))
      .toMatchObject({ ok: true, value: { result: 'applied' } })
    expect(s.data.get('overrideAccounts')).toEqual(['sub-401'])
    expect(s.run(act(ID(25), { act: 'setOverride', advocate: fresh, override: { draftsPerMonth: 10 }, ...two })))
      .toMatchObject({ ok: true, value: { result: 'applied' } })
  })

  it('the refusals read carries the live settings from the parsed limits', () => {
    const s = store()
    const six = { ...adminLimits, limits: { ...limits, overrideMaxFactor: 6, overrideAccountsMax: 3 } }
    const res = s.run({ op: 'adminLaterRead', session, nowMs: NOW, read: { view: 'refusals', advocate, ...six } })
    expect(res).toMatchObject({ ok: true, value: { overrideMaxFactor: 6, overrideAccountsMax: 3 } })
  })
})

describe('reads and the tally', () => {
  it('noteOutcome counts; refusals and errors read them back for a bound session', () => {
    const s = store()
    s.run({ op: 'noteOutcome', event: { day: DAY, code: 'quota_exceeded', account: ACC } })
    s.run({ op: 'noteOutcome', event: { day: DAY, code: 'internal', account: null } })
    expect(s.data.get(refusalsKey(DAY, ACC))).toEqual({ quota_exceeded: 1 })
    expect(s.data.get(errorsKey(DAY))).toEqual({ quota_exceeded: 1, internal: 1 })
    expect(s.run({ op: 'adminLaterRead', session, nowMs: NOW, read: { view: 'refusals', advocate, ...adminLimits } }))
      .toEqual({ ok: true, value: { email: EMAIL, days: [{ day: DAY, counts: { quota_exceeded: 1 } }], override: {},
        base: { draftsPerMonth: 10, summaryReviewPerMonth: 15, ikSpendCapMicroUsdPerAccount: 2_000_000,
          secondsPerDayPerAccount: 600 }, overrideMaxFactor: 4, overrideAccountsMax: 25, referencePapers: false } })
    expect(s.run({ op: 'adminLaterRead', session, nowMs: NOW, read: { view: 'errors' } }))
      .toEqual({ ok: true, value: { days: [{ day: DAY, counts: { quota_exceeded: 1, internal: 1 } }], announcement: null } })
  })

  it('a session bound to another token is no_session and nothing is written', () => {
    const s = store()
    s.run({ op: 'adminLaterRead', session, nowMs: NOW, read: { view: 'errors' } })
    const before = s.snapshot()
    const other = { ...session, tokenHash: 'token-2' }
    expect(s.run({ op: 'adminLaterRead', session: other, nowMs: NOW, read: { view: 'errors' } }))
      .toEqual({ ok: false, reason: 'no_session' })
    expect(s.run(act(ID(6), { act: 'announce', text: 'Hello.' }, other))).toEqual({ ok: false, reason: 'no_session' })
    expect(s.snapshot()).toBe(before)
  })

  it('getMeAdmin reads the override key in the same call and returns the stored override (AF-3, Opus M1 / DeepSeek MEDIUM 1)', () => {
    const s = store()
    s.data.set(overrideKey(ACC), { draftsPerMonth: 40 })
    const me = s.run({ op: 'getMeAdmin', account: ACC, month: MONTH, day: DAY })
    expect(me).toEqual({
      bonus: { drafts: 0, summaryReview: 0, ikMicroUsd: 0, dictationSeconds: 0 },
      announcement: null,
      override: { draftsPerMonth: 40 },
      shared: {},
    })
    expect(adminLaterKeys({ op: 'getMeAdmin', account: ACC, month: MONTH, day: DAY })).toContain(overrideKey(ACC))
  })

  it('no answer carries a matter id, a document id or a grant', () => {
    const s = store()
    s.data.set('doc:2030-01:' + ACC + ':11111111-2222-4333-8444-555555555555', { units: 1 })
    s.run({ op: 'noteOutcome', event: { day: DAY, code: 'document_used_up', account: ACC } })
    const text = JSON.stringify(s.run({ op: 'adminLaterRead', session, nowMs: NOW, read: { view: 'refusals', advocate, ...adminLimits } }))
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/)
  })
})

describe('done records of the two families never answer each other (AF-3, Opus L3 / DeepSeek LOW 2)', () => {
  it('a v1 done record replayed on a later act is bad_request and writes nothing, never 503', () => {
    const s = store()
    s.run({ op: 'adminLaterRead', session, nowMs: NOW, read: { view: 'errors' } }) // binds the session
    s.data.set(`adminDone:${ID(7)}`, {
      response: { result: 'applied', before: 10, after: 12 }, kvStep: null, outcome: 'applied', atMs: NOW,
      bodyHash: 'h-v1',
    })
    const before = s.snapshot()
    expect(s.run(act(ID(7), { act: 'announce', text: 'Notice.' }))).toEqual({ ok: false, reason: 'bad_request' })
    expect(s.run(act(ID(7), { act: 'setOverride', advocate, override: { draftsPerMonth: 20 }, ...adminLimits })))
      .toEqual({ ok: false, reason: 'bad_request' })
    expect(s.snapshot()).toBe(before)
  })

  it('a later record is stored with its act name and answers only that act; the other later act is bad_request', () => {
    const s = store()
    s.run(act(ID(8), { act: 'announce', text: 'Notice.' }))
    expect(s.data.get(`adminDone:${ID(8)}`)).toMatchObject({ op: 'announce' })
    const before = s.snapshot()
    expect(s.run(act(ID(8), { act: 'setOverride', advocate, override: { draftsPerMonth: 20 }, ...adminLimits })))
      .toEqual({ ok: false, reason: 'bad_request' })
    expect(s.snapshot()).toBe(before)
    // The same act still repeats its first answer.
    expect(s.run(act(ID(8), { act: 'announce', text: 'Notice.' }))).toMatchObject({ ok: true, value: { result: 'repeat' } })
  })
})

describe('moreRequests read: a damaged record is named unreadable so the admin can close it', () => {
  const E2 = emailOf(2)
  const E3 = emailOf(3)
  const E4 = emailOf(4)
  const refs = [
    advocate,
    { email: E2, account: 'sub-2002', allowed: true, bound: true },
    { email: E3, account: 'sub-3003', allowed: true, bound: true },
    { email: E4, account: 'sub-4004', allowed: true, bound: true },
  ]
  const readMore = (s: ReturnType<typeof store>) =>
    s.run({ op: 'adminLaterRead', session, nowMs: NOW, read: { view: 'moreRequests', advocates: refs } })
  const healthy = { v: 1, askedMs: NOW - 60_000, limit: 'day_dollars', note: 'Need more, please.', state: 'open' }
  const damaged = { v: 1, askedMs: NOW, limit: null, note: 'x', state: 'open', extra: 1 }

  it('names the damaged record email beside the readable open rows; done and missing are neither', () => {
    const s = store()
    s.data.set(`moreReq:${ACC}`, healthy)
    s.data.set('moreReq:sub-2002', damaged)
    s.data.set('moreReq:sub-3003', { ...healthy, state: 'done' })
    expect(readMore(s)).toEqual({
      ok: true,
      value: {
        rows: [{ email: EMAIL, askedMs: NOW - 60_000, limit: 'day_dollars', note: 'Need more, please.' }],
        unreadable: [E2],
      },
    })
  })

  it('every damaged shape is named (not a record, bad time, bad state), sorted; none -> no unreadable key', () => {
    const s = store()
    s.data.set(`moreReq:${ACC}`, 'garbage')
    s.data.set('moreReq:sub-2002', { v: 1, askedMs: -1, limit: null, note: '', state: 'open' })
    s.data.set('moreReq:sub-3003', { v: 1, askedMs: NOW, limit: null, note: '', state: 'weird' })
    expect(readMore(s)).toEqual({ ok: true, value: { rows: [], unreadable: [E2, E3, EMAIL] } })
    const clean = store()
    clean.data.set(`moreReq:${ACC}`, healthy)
    const answer = readMore(clean) as unknown as { ok: true; value: Record<string, unknown> }
    expect(answer.ok).toBe(true)
    expect('unreadable' in answer.value).toBe(false)
    expect(answer.value.rows).toHaveLength(1)
  })

  it('close-request deletes the damaged key that unreadable named, and the list is clean after', () => {
    const s = store()
    s.data.set('moreReq:sub-2002', damaged)
    const answer = readMore(s) as unknown as { ok: true; value: { unreadable?: string[] } }
    expect(answer.value.unreadable).toEqual([E2])
    const closed = s.run(act(ID(901), { act: 'closeRequest', email: E2, account: 'sub-2002' }))
    expect(closed).toMatchObject({ ok: true, value: { result: 'applied', before: null, after: null } })
    expect(s.data.has('moreReq:sub-2002')).toBe(false)
    expect(readMore(s)).toEqual({ ok: true, value: { rows: [] } })
  })
})
