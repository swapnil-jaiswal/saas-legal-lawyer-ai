// T2 tests for ledgerAdmin.ts: the overview's note and pausedAll reads (never blocked by a damaged value), the v1
// acts that clear admin:pauseBefore and the advocate note, the new audit actions in ACTIONS / LATER_DONE_OPS, and
// the read keys (also for many advocates through the real Durable Object, whose reads go in batches of at most 100).
// The real gate, bonus, ledger, note and shared-limit modules run here.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { DictationLimits } from '@arzi/core/apiDictation'
import type { AdminOverviewResponse } from '@arzi/core/apiAdmin'
import type { AdminAct, AdminOp, AdminRead, AdminResults, AdminSessionClaim } from './signaturesAdmin'
import { PAUSE_KEY } from './ledgerBonus'
import { adminKeys, applyAdminOp } from './ledgerAdmin'
import { PAUSE_BEFORE_KEY, readPauseBefore } from './ledgerAdminPauseAll'
import { noteKey } from './ledgerAdminNote'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createAdminLedger } from './ledgerDo'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const MONTH = '2030-01'
const DAY = '2030-01-15'
const ACC = 'sub-1001'
const EMAIL = 'advocate@example.com'
const ADMIN_EMAIL = 'admin' + '@' + 'example.com'
const OTHER_EMAIL = 'new' + '@' + 'example.com'
const NOTE = 'Delhi High Court, Court 32'
const limits: Limits = {
  draftsPerMonth: 10,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 40,
  followUpsPerDocument: 10,
  followUpWarnRemaining: 2,
  modelSpendCeilingMicroUsd: 600_000,
  ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}
const dictationLimits: DictationLimits = { secondsPerDayPerAccount: 600, secondsPerDayTotal: 3600 }
const adminLimits = { month: MONTH, day: DAY, limits, dictationLimits }
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}
const advocate = { email: EMAIL, account: ACC, allowed: true, bound: true }

/** Applies an op to the map and stores its writes (null deletes), like the Durable Object does. */
function apply<O extends AdminOp>(values: Map<string, unknown>, op: O) {
  const outcome = applyAdminOp(values, op) as { result: AdminResults[O['op']]; writes: Map<string, unknown> }
  for (const [key, value] of outcome.writes) {
    if (value === null) values.delete(key)
    else values.set(key, value)
  }
  return outcome
}

/** A read as the Durable Object runs it: only the keys adminKeys names reach the op, first pass then second pass. */
function runRead(values: Map<string, unknown>, read: AdminRead): AdminResults['adminRead'] {
  const op: AdminOp = { op: 'adminRead', session, nowMs: NOW, read }
  const first = new Map<string, unknown>()
  for (const key of adminKeys(op)) if (values.has(key)) first.set(key, values.get(key))
  const seen = new Map(first)
  for (const key of adminKeys(op, first)) if (values.has(key)) seen.set(key, values.get(key))
  return apply(seen, op).result
}

function overview(values: Map<string, unknown>, read: Partial<Extract<AdminRead, { view: 'overview' }>> = {}) {
  const result = runRead(values, { view: 'overview', advocates: [advocate], ...adminLimits, ...read })
  if (!result.ok) throw new Error('overview refused: ' + result.reason)
  return result.value as AdminOverviewResponse
}

function seeded(): Map<string, unknown> {
  const values = new Map<string, unknown>()
  values.set(`usage:${MONTH}:${ACC}`, {
    month: MONTH, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 150_000, openClaims: {},
  })
  values.set(`spend:${MONTH}`, 100_000)
  values.set(`ikSpend:${MONTH}`, 150_000)
  values.set(`dictation:${DAY}:account:${ACC}`, 120)
  values.set(`dictation:${DAY}:total`, 300)
  return values
}

const auditRow = (seq: number, action: string, extra: Record<string, unknown> = {}) => ({
  id: `${MONTH}:${seq}`, atMs: NOW + seq, by: ADMIN_EMAIL, action, outcome: 'applied',
  email: null, service: null, kind: null, amount: null, paused: null, ...extra,
})

describe('ledgerAdmin overview: note and pausedAll', () => {
  it('an advocate has a note only when one is stored; the stored text is trimmed as noteText does', () => {
    const values = seeded()
    const before = overview(values)
    expect(before.advocates[0]).not.toHaveProperty('note')
    expect(before.pausedAll).toBe(false)
    values.set(noteKey(EMAIL), `  ${NOTE}  `)
    expect(overview(values).advocates[0]!.note).toBe(NOTE)
    // The note key is the lowercased email, as everywhere else.
    expect(noteKey('Advocate@Example.com')).toBe(noteKey(EMAIL))
  })

  it('pausedAll is true only when admin:pauseBefore is readable AND all three services are paused', () => {
    const values = seeded()
    values.set(PAUSE_KEY, { drafting: true, ik: true, dictation: true })
    expect(overview(values).pausedAll).toBe(false) // nothing remembered: Resume as before has nothing to put back
    values.set(PAUSE_BEFORE_KEY, { drafting: false, ik: true, dictation: false })
    expect(overview(values).pausedAll).toBe(true)
    // One service resumed by hand: all three are no longer paused, so it is not "paused all" any more.
    values.set(PAUSE_KEY, { drafting: true, ik: false, dictation: true })
    expect(overview(values).pausedAll).toBe(false)
    // A readable value with every switch paused again reads true again.
    values.set(PAUSE_KEY, { drafting: true, ik: true, dictation: true })
    expect(readPauseBefore(values)).toEqual({ drafting: false, ik: true, dictation: false })
    expect(overview(values).pausedAll).toBe(true)
  })

  it('damaged admin:pauseBefore values read as absent and never block the overview', () => {
    const damaged: unknown[] = ['broken', 5, true, [], null, {}, { drafting: true },
      { drafting: true, ik: true }, { drafting: true, ik: 'yes', dictation: false }, { drafting: 1, ik: true, dictation: false }]
    for (const value of damaged) {
      const values = seeded()
      values.set(PAUSE_KEY, { drafting: true, ik: true, dictation: true })
      values.set(PAUSE_BEFORE_KEY, value)
      expect(readPauseBefore(values)).toBeNull()
      const o = overview(values)
      expect(o.pausedAll).toBe(false)
      expect(o.paused).toEqual({ drafting: true, ik: true, dictation: true })
    }
  })

  it('damaged note values read as no note and never block the overview', () => {
    const damaged: unknown[] = [42, null, { text: NOTE }, [NOTE], 'Draft order https://example.org', 'line one\nline two',
      'x'.repeat(121), '<b>bold</b>']
    for (const value of damaged) {
      const values = seeded()
      values.set(noteKey(EMAIL), value)
      const o = overview(values)
      expect(o.advocates[0]).not.toHaveProperty('note')
      expect(o.advocates[0]!.email).toBe(EMAIL)
    }
    // A note for another advocate never leaks into this row.
    const values = seeded()
    values.set(noteKey(OTHER_EMAIL), NOTE)
    expect(overview(values).advocates[0]).not.toHaveProperty('note')
  })

  it('audit rows with the new actions pause-all and set-note read back; the note text is never in a row', () => {
    const values = seeded()
    values.set(noteKey(EMAIL), NOTE)
    values.set(`audit:${MONTH}:1`, auditRow(1, 'pause-all', { paused: true }))
    values.set(`audit:${MONTH}:2`, auditRow(2, 'set-note', { email: EMAIL }))
    values.set('auditSeq', 2)
    const o = overview(values)
    expect(o.audit.map((row) => row.action)).toEqual(['set-note', 'pause-all'])
    expect(o.audit[0]).toEqual(auditRow(2, 'set-note', { email: EMAIL }))
    expect(o.audit[1]).toEqual(auditRow(1, 'pause-all', { paused: true }))
    expect(JSON.stringify(o.audit)).not.toContain(NOTE)
  })
})

describe('ledgerAdmin: the v1 acts that clear a remembered value and a note', () => {
  it('a single pause switch deletes admin:pauseBefore in its own step', () => {
    const values = seeded()
    const before = { drafting: false, ik: true, dictation: false }
    values.set(PAUSE_KEY, { drafting: true, ik: true, dictation: true })
    values.set(PAUSE_BEFORE_KEY, before)
    const outcome = apply(values, {
      op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-p1', bodyHash: 'hash-p1',
      act: { act: 'pause', service: 'ik', paused: false },
    })
    expect(outcome.result).toMatchObject({ ok: true })
    expect(outcome.writes.get(PAUSE_BEFORE_KEY)).toBeNull()
    expect(values.has(PAUSE_BEFORE_KEY)).toBe(false)
    expect(values.get(PAUSE_KEY)).toEqual({ drafting: true, ik: false, dictation: true })
    expect(overview(values).pausedAll).toBe(false)
  })

  it('a remove that ends kv_failed keeps the note; a remove that ends ok deletes it with its audit row', () => {
    const values = seeded()
    values.set(noteKey(EMAIL), NOTE)
    const startAct: AdminAct = { act: 'allowStart', change: 'remove', email: EMAIL, account: ACC }
    const start = apply(values, {
      op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-rm1', bodyHash: 'hash-rm1', act: startAct,
    })
    const token1 = (start.result as unknown as { ok: true; lockToken: string }).lockToken
    const failed = apply(values, {
      op: 'adminAct', session, nowMs: NOW + 1000, idempotencyId: 'id-rm1', bodyHash: 'hash-rm1',
      act: { act: 'allowFinish', change: 'remove', email: EMAIL, outcome: 'kv_failed', token: token1 },
    })
    expect(failed.result).toMatchObject({ ok: true, kvStep: 'delete' })
    expect(failed.writes.has(noteKey(EMAIL))).toBe(false)
    expect(values.get(noteKey(EMAIL))).toBe(NOTE)
    expect(overview(values).advocates[0]!.note).toBe(NOTE)

    const start2 = apply(values, {
      op: 'adminAct', session, nowMs: NOW + 2000, idempotencyId: 'id-rm2', bodyHash: 'hash-rm2', act: startAct,
    })
    const token2 = (start2.result as unknown as { ok: true; lockToken: string }).lockToken
    const ok = apply(values, {
      op: 'adminAct', session, nowMs: NOW + 3000, idempotencyId: 'id-rm2', bodyHash: 'hash-rm2',
      act: { act: 'allowFinish', change: 'remove', email: EMAIL, outcome: 'ok', token: token2 },
    })
    expect(ok.result).toMatchObject({ ok: true, kvStep: null })
    // The note delete is in the same writes map as the ok audit row (rows 1..4: started, kv_failed, started, ok).
    expect(ok.writes.get(noteKey(EMAIL))).toBeNull()
    expect(ok.writes.get(`audit:${MONTH}:4`)).toMatchObject({ action: 'allow-remove', outcome: 'ok', email: EMAIL })
    expect(values.has(noteKey(EMAIL))).toBe(false)
    expect(overview(values).advocates[0]).not.toHaveProperty('note')
  })

  it('the overview reads admin:pauseBefore and one note key per advocate (an account is not needed)', () => {
    const outside = { email: OTHER_EMAIL, account: null, allowed: true, bound: false }
    const op: AdminOp = {
      op: 'adminRead', session, nowMs: NOW, read: { view: 'overview', advocates: [advocate, outside], ...adminLimits },
    }
    const keys = adminKeys(op)
    expect(keys).toContain(PAUSE_BEFORE_KEY)
    expect(keys).toContain(noteKey(EMAIL))
    expect(keys).toContain(noteKey(OTHER_EMAIL))
    // The preview does not answer pausedAll or notes: it reads neither.
    const preview: AdminOp = {
      op: 'adminRead', session, nowMs: NOW,
      read: { view: 'preview', advocate, kind: 'drafts', amount: 4, ...adminLimits },
    }
    expect(adminKeys(preview)).not.toContain(PAUSE_BEFORE_KEY)
    // An allow-remove finish reads the note key it may delete; an add never does.
    const finish: AdminOp = {
      op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-rm', bodyHash: 'hash-rm',
      act: { act: 'allowFinish', change: 'remove', email: EMAIL, outcome: 'ok' },
    }
    expect(adminKeys(finish)).toContain(noteKey(EMAIL))
    const add: AdminOp = {
      op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-add', bodyHash: 'hash-add',
      act: { act: 'allowFinish', change: 'add', email: EMAIL, outcome: 'ok' },
    }
    expect(adminKeys(add)).not.toContain(noteKey(EMAIL))
  })

  it('the set-note and pause-all done records are never replayed as a v1 repeat', () => {
    for (const op of ['setNote', 'pauseAll']) {
      const values = seeded()
      values.set('adminDone:id-later', {
        op, response: { result: 'applied', before: { text: '' }, after: { text: NOTE } },
        kvStep: null, outcome: 'applied', atMs: NOW, bodyHash: 'hash-later',
      })
      const outcome = apply(values, {
        op: 'adminAct', session, nowMs: NOW, idempotencyId: 'id-later', bodyHash: 'hash-later',
        act: { act: 'pause', service: 'ik', paused: true },
      })
      expect(outcome.result).toEqual({ ok: false, reason: 'bad_request' })
      expect(outcome.writes.size).toBe(0)
    }
  })
})

// ---- the read keys through the real Durable Object, for many advocates --------------------------------------------

interface FakeStorage { data: Map<string, string>; batches: number[] }

function fakeState(store: FakeStorage): DurableObjectState {
  const raw = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown
  const { data, batches } = store
  const storage: Record<string, unknown> = {
    async get(key: string | string[]) {
      if (Array.isArray(key)) {
        batches.push(key.length)
        const out = new Map<string, unknown>()
        for (const k of key) if (data.has(k)) out.set(k, JSON.parse(data.get(k) as string))
        return out
      }
      return data.has(key) ? JSON.parse(data.get(key) as string) : undefined
    },
    async put(key: string | Record<string, unknown>, value?: unknown) {
      if (typeof key === 'string') data.set(key, JSON.stringify(raw(value)))
      else for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(raw(v)))
    },
    async delete(key: string | string[]) {
      for (const k of Array.isArray(key) ? key : [key]) data.delete(k)
    },
    async transaction<T>(fn: (txn: unknown) => Promise<T>): Promise<T> {
      const snapshot = new Map(data)
      const txn = {
        put: (entries: Record<string, unknown>) => {
          for (const [k, v] of Object.entries(entries)) data.set(k, JSON.stringify(raw(v)))
        },
        delete: (keys: string | string[]) => {
          for (const k of Array.isArray(keys) ? keys : [keys]) data.delete(k)
        },
      }
      try {
        return await fn(txn)
      } catch (error) {
        data.clear()
        for (const [k, v] of snapshot) data.set(k, v)
        throw error
      }
    },
  }
  return {
    id: { toString: () => 'fake-id', name: LEDGER_OBJECT_NAME },
    storage,
    waitUntil: () => undefined,
    blockConcurrencyWhile: async <T>(fn: () => Promise<T>) => fn(),
  } as unknown as DurableObjectState
}

function fakeNamespace() {
  const store: FakeStorage = { data: new Map(), batches: [] }
  let instance: UsageLedgerDO | null = null
  const ns = {
    idFromName(name: string) { return { name, toString: () => 'id-' + name } },
    get(id: { name: string }) {
      return {
        id,
        async fetch(input: RequestInfo | URL, init?: RequestInit) {
          if (instance === null) instance = new UsageLedgerDO(fakeState(store), {})
          const req = input instanceof Request ? input : new Request(input, init)
          return instance.fetch(req)
        },
      }
    },
  }
  return { ns: ns as unknown as DurableObjectNamespace, store }
}

describe('ledgerAdmin overview through the real DO: many advocates fit the storage batching', () => {
  it('half a hundred advocates with notes are read in batches of at most 100 keys, every note arrives', async () => {
    const fake = fakeNamespace()
    const data = fake.store.data
    const count = 40
    const rows = []
    for (let i = 1; i <= count; i += 1) {
      const email = `advocate${i}@example.com`
      const account = `sub-${i}`
      data.set(noteKey(email), JSON.stringify(`Court ${i}`))
      rows.push({ email, account, allowed: true, bound: true })
    }
    data.set('auditSeq', JSON.stringify(1))
    data.set(`audit:${MONTH}:1`, JSON.stringify(auditRow(1, 'pause', { service: 'ik', paused: true })))
    const admin = createAdminLedger(fake.ns)
    const result = await admin.read(session, NOW, { view: 'overview', advocates: rows, ...adminLimits })
    if (!result.ok) throw new Error('overview refused: ' + result.reason)
    const o = result.value as AdminOverviewResponse
    expect(o.advocates).toHaveLength(count)
    for (let i = 1; i <= count; i += 1) {
      expect(o.advocates[i - 1]!.note).toBe(`Court ${i}`)
      expect(o.advocates[i - 1]!.email).toBe(`advocate${i}@example.com`)
    }
    // Every storage.get call stayed inside the DO's batch of 100 keys, and the reads needed several batches:
    // one note key plus the five per-account keys per advocate, the totals and the audit row keys.
    expect(fake.store.batches.length).toBeGreaterThanOrEqual(2)
    expect(Math.max(...fake.store.batches)).toBeLessThanOrEqual(100)
    expect(fake.store.batches.reduce((sum, n) => sum + n, 0)).toBeGreaterThanOrEqual(count * 6)
  })
})
