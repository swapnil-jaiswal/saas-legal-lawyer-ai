// Admin page LATER items, piece AL-3: the four new ops through the real Durable Object (UsageLedgerDO) and
// createAdminLaterLedger: one act, one noteOutcome and the alarm sweep over the tally keys. The fakeState harness is
// copied from ledgerDoAdmin.test.ts.
import { describe, expect, it, vi } from 'vitest'
import { ERROR_KEEP_DAYS, REFUSAL_KEEP_DAYS } from '@arzi/core/apiAdminLater'
import type { AdminSessionClaim } from './signaturesAdmin'
import { LEDGER_OBJECT_NAME, UsageLedgerDO } from './ledgerDo'
import { ANNOUNCEMENT_KEY, createAdminLaterLedger } from './ledgerAdminLater'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const MONTH = '2030-01'
const DAY = '2030-01-15'
const ACC = 'sub-1001'
const ADMIN_EMAIL = ('admin' + '@' + 'example.com')
const DAY_MS = 24 * 60 * 60 * 1000
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}

interface AlarmBox { at: number | null; sets: number[] }

/** Fake DurableObjectState: async storage with list, alarms and a transaction that restores on a failed write. */
function fakeState(data: Map<string, string>, options: { failPut?: boolean; alarms?: AlarmBox } = {}): DurableObjectState {
  const raw = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown
  const storage: Record<string, unknown> = {
    async get(key: string | string[]) {
      if (Array.isArray(key)) {
        const out = new Map<string, unknown>()
        for (const k of key) if (data.has(k)) out.set(k, JSON.parse(data.get(k) as string))
        return out
      }
      return data.has(key) ? JSON.parse(data.get(key) as string) : undefined
    },
    async put(key: string | Record<string, unknown>, value?: unknown) {
      if (options.failPut) throw new Error('storage write failed')
      if (typeof key === 'string') data.set(key, JSON.stringify(raw(value)))
      else for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(raw(v)))
    },
    async delete(key: string | string[]) {
      for (const k of Array.isArray(key) ? key : [key]) data.delete(k)
    },
    async list(opts: { prefix: string }) {
      const out = new Map<string, unknown>()
      for (const [k, v] of data) if (k.startsWith(opts.prefix)) out.set(k, JSON.parse(v))
      return out
    },
    async transaction<T>(fn: (txn: unknown) => Promise<T>): Promise<T> {
      const snapshot = new Map(data)
      const txn = {
        put: (entries: Record<string, unknown>) => {
          if (options.failPut) throw new Error('storage write failed')
          for (const [k, v] of Object.entries(entries)) data.set(k, JSON.stringify(raw(v)))
        },
        delete: (keys: string | string[]) => {
          if (options.failPut) throw new Error('storage write failed')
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
  if (options.alarms !== undefined) {
    const alarms = options.alarms
    storage.getAlarm = async () => alarms.at
    storage.setAlarm = async (at: number) => {
      alarms.at = at
      alarms.sets.push(at)
    }
  }
  return {
    id: { toString: () => 'fake-id', name: LEDGER_OBJECT_NAME },
    storage,
    waitUntil: () => undefined,
    blockConcurrencyWhile: async <T>(fn: () => Promise<T>) => fn(),
  } as unknown as DurableObjectState
}

function fakeNamespace() {
  const storages = new Map<string, Map<string, string>>()
  const instances = new Map<string, UsageLedgerDO>()
  let failPut = false
  const alarms: AlarmBox = { at: null, sets: [] }
  const dataFor = (name: string) => {
    let data = storages.get(name)
    if (!data) storages.set(name, (data = new Map()))
    return data
  }
  const instance = (name: string) => {
    let inst = instances.get(name)
    if (!inst) {
      inst = new UsageLedgerDO(fakeState(dataFor(name), {
        get failPut() { return failPut },
        alarms,
      }), {})
      instances.set(name, inst)
    }
    return inst
  }
  const ns = {
    idFromName(name: string) { return { name, toString: () => 'id-' + name } },
    get(id: { name: string }) {
      return {
        id,
        async fetch(input: RequestInfo | URL, init?: RequestInit) {
          const req = input instanceof Request ? input : new Request(input, init)
          return instance(id.name).fetch(req)
        },
      }
    },
  }
  return {
    ns: ns as unknown as DurableObjectNamespace,
    dataFor,
    alarms,
    setFailPut: (value: boolean) => { failPut = value },
  }
}

describe('createAdminLaterLedger and the later ops in UsageLedgerDO', () => {
  it('one announce act: audit row 1, a repeat, getMeAdmin and the alarm; a fresh ledger arms nothing for getMeAdmin', async () => {
    const fake = fakeNamespace()
    const later = createAdminLaterLedger(fake.ns)
    const me0 = await later.getMeAdmin(ACC, MONTH, DAY)
    expect(me0).toEqual({
      bonus: { drafts: 0, summaryReview: 0, ikMicroUsd: 0, dictationSeconds: 0 }, announcement: null, override: {}, shared: {},
    })
    expect(fake.alarms.at).toBeNull()
    const text = 'Relay maintenance on Sunday morning.'
    const act = { act: 'announce' as const, text }
    const first = await later.act(session, NOW, 'id-ann-1', act, 'hash-ann-1')
    expect(first).toMatchObject({ ok: true, value: { result: 'applied', before: '', after: text }, kvStep: null })
    const data = fake.dataFor(LEDGER_OBJECT_NAME)
    const rowRaw = data.get(`audit:${MONTH}:1`) as string
    expect(JSON.parse(rowRaw)).toMatchObject({ action: 'announce', by: ADMIN_EMAIL, email: null, amount: null })
    expect(rowRaw).not.toContain('maintenance')
    expect(JSON.parse(data.get('auditSeq') as string)).toBe(1)
    const stored = JSON.parse(data.get(ANNOUNCEMENT_KEY) as string) as { id: string; text: string }
    expect(stored.text).toBe(text)
    expect(stored.id).toMatch(/^[0-9a-f]{8}$/)
    expect(await later.getMeAdmin(ACC, MONTH, DAY)).toEqual({
      bonus: { drafts: 0, summaryReview: 0, ikMicroUsd: 0, dictationSeconds: 0 }, announcement: stored, override: {}, shared: {},
    })
    // The repeat answers the first answer and writes no second audit row; another body hash is bad_request.
    expect(await later.act(session, NOW, 'id-ann-1', act, 'hash-ann-1'))
      .toMatchObject({ ok: true, value: { result: 'repeat', before: '', after: text } })
    expect(JSON.parse(data.get('auditSeq') as string)).toBe(1)
    expect(await later.act(session, NOW, 'id-ann-1', { act: 'announce', text: 'Other.' }, 'hash-other'))
      .toEqual({ ok: false, reason: 'bad_request' })
    // One write on a fresh ledger armed the alarm once, and the session read does not arm another.
    expect(fake.alarms.sets).toEqual([NOW + DAY_MS])
    expect(await later.read(session, NOW, { view: 'errors' }))
      .toEqual({ ok: true, value: { days: [], announcement: { text: 'Relay maintenance on Sunday morning.' } } })
    expect(fake.alarms.sets).toEqual([NOW + DAY_MS])
    // A refusal (no_session) writes nothing.
    const snapshot = new Map(data)
    expect(await later.read({ ...session, tokenHash: 'token-2' }, NOW, { view: 'errors' }))
      .toEqual({ ok: false, reason: 'no_session' })
    expect(data).toEqual(snapshot)
  })

  it('one noteOutcome stores the day aggregate and the refusal of a known account and arms the daily alarm; 15 days on the sweep clears the refusals key, 31 the errors key (AF-3, Opus M4 / DeepSeek MEDIUM 2)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(NOW)
      const fake = fakeNamespace()
      const later = createAdminLaterLedger(fake.ns)
      await later.noteOutcome({ day: DAY, code: 'quota_exceeded', account: ACC })
      await later.noteOutcome({ day: DAY, code: 'internal', account: null })
      await later.noteOutcome({ day: DAY, code: 'quota_exceeded', account: null })
      const data = fake.dataFor(LEDGER_OBJECT_NAME)
      expect(JSON.parse(data.get(`errors:${DAY}`) as string)).toEqual({ quota_exceeded: 2, internal: 1 })
      expect(JSON.parse(data.get(`refusals:${DAY}:${ACC}`) as string)).toEqual({ quota_exceeded: 1 })
      expect(data.has(`refusals:${DAY}:null`)).toBe(false)
      // The key noteOutcome created armed the alarm once; the next two wrote existing keys and asked for no alarm.
      expect(fake.alarms.sets).toEqual([NOW + DAY_MS])
      // 15 days: the refusal key is past its 14-day keep and the sweep clears it; the errors key (30 days) stays.
      vi.setSystemTime(NOW + 15 * DAY_MS)
      await new UsageLedgerDO(fakeState(data, { alarms: fake.alarms }), {}).alarm()
      expect(data.has(`refusals:${DAY}:${ACC}`)).toBe(false)
      expect(data.has(`errors:${DAY}`)).toBe(true)
      // 31 days: the errors key is past its 30-day keep too, and nothing is left to keep the alarm going.
      vi.setSystemTime(NOW + 31 * DAY_MS)
      const stale = new UsageLedgerDO(fakeState(data, { alarms: fake.alarms }), {})
      await stale.alarm()
      expect(data.has(`errors:${DAY}`)).toBe(false)
      expect(fake.alarms.at).toBeLessThan(NOW + 31 * DAY_MS)
    } finally {
      vi.useRealTimers()
    }
  })

  it('a later op that pins the admin owner answers pinnedNow true once; the next call carries none (AF-3, DeepSeek LOW 1)', async () => {
    const fake = fakeNamespace()
    const later = createAdminLaterLedger(fake.ns)
    const pinned: AdminSessionClaim = { ...session, pinSub: true }
    const first = await later.read(pinned, NOW, { view: 'errors' })
    expect(first).toMatchObject({ ok: true, pinnedNow: true })
    const data = fake.dataFor(LEDGER_OBJECT_NAME)
    expect(JSON.parse(data.get(`adminOwner:${ADMIN_EMAIL}`) as string)).toBe('sub-admin')
    const again = await later.read(pinned, NOW + 1000, { view: 'errors' })
    expect(again).toMatchObject({ ok: true })
    expect('pinnedNow' in again).toBe(false)
    // An act that pins the owner carries the flag too, once.
    const pinnedAct: AdminSessionClaim = {
      ...session, email: 'admin2' + '@' + 'example.com', nonceHash: 'hash-2', tokenHash: 'token-2', pinSub: true,
    }
    const acted = await later.act(pinnedAct, NOW, 'id-ann-pin', { act: 'announce', text: 'Short notice.' }, 'hash-pin')
    expect(acted).toMatchObject({ ok: true, pinnedNow: true })
    const actedAgain = await later.act(pinnedAct, NOW + 1000, 'id-ann-pin2', { act: 'announce', text: 'Another.' }, 'hash-pin2')
    expect(actedAgain).toMatchObject({ ok: true })
    expect('pinnedNow' in actedAgain).toBe(false)
  })

  it('the alarm sweeps refusals: and errors: past their keep days, keeps fresh ones, and stays armed only while one is left', async () => {
    const nowMs = Date.now()
    const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10)
    const freshDay = dayOf(nowMs)
    const oldRefusalDay = dayOf(nowMs - (REFUSAL_KEEP_DAYS + 2) * DAY_MS)
    const oldErrorDay = dayOf(nowMs - (ERROR_KEEP_DAYS + 2) * DAY_MS)
    const data = new Map<string, string>()
    data.set(`refusals:${oldRefusalDay}:${ACC}`, JSON.stringify({ quota_exceeded: 1 }))
    data.set(`refusals:${freshDay}:${ACC}`, JSON.stringify({ quota_exceeded: 2 }))
    data.set(`errors:${oldErrorDay}`, JSON.stringify({ internal: 1 }))
    data.set(`errors:${freshDay}`, JSON.stringify({ internal: 2 }))
    data.set(`bonus:${freshDay.slice(0, 7)}:${ACC}`, JSON.stringify({ drafts: 1, summaryReview: 0, ikMicroUsd: 0 }))
    const box: AlarmBox = { at: null, sets: [] }
    await new UsageLedgerDO(fakeState(data, { alarms: box }), {}).alarm()
    expect(data.has(`refusals:${oldRefusalDay}:${ACC}`)).toBe(false)
    expect(data.has(`errors:${oldErrorDay}`)).toBe(false)
    expect(data.has(`refusals:${freshDay}:${ACC}`)).toBe(true)
    expect(data.has(`errors:${freshDay}`)).toBe(true)
    // Never a usage key: the bonus key is not a tally key and stays.
    expect(data.has(`bonus:${freshDay.slice(0, 7)}:${ACC}`)).toBe(true)
    // A fresh tally key is left, so the daily alarm is set again.
    expect(box.sets).toHaveLength(1)
    expect(box.at).toBeGreaterThanOrEqual(nowMs + DAY_MS)
    // Only stale tally keys: all deleted, and nothing left to keep the alarm going.
    const stale = new Map<string, string>()
    stale.set(`refusals:${oldRefusalDay}:${ACC}`, JSON.stringify({ quota_exceeded: 1 }))
    stale.set(`errors:${oldErrorDay}`, JSON.stringify({ internal: 1 }))
    const box2: AlarmBox = { at: null, sets: [] }
    await new UsageLedgerDO(fakeState(stale, { alarms: box2 }), {}).alarm()
    expect(stale.has(`refusals:${oldRefusalDay}:${ACC}`)).toBe(false)
    expect(stale.has(`errors:${oldErrorDay}`)).toBe(false)
    expect(box2.sets).toEqual([])
  })
})
