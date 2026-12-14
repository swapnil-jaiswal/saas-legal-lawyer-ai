import { describe, expect, it, vi } from 'vitest'
import type { GrantOp, RenewableSession, SealedGrant } from './signaturesAuth'
import type { Limits } from '@arzi/core/types'
import { UsageLedgerDO, createDoLedger } from './ledgerDo'
import {
  applyGrantOp,
  grantKey,
  grantKeys,
  isGrantOp,
  isRenewableSession,
  isSealedGrant,
  isSessionHash,
  sessionKey,
  type StoredSessions,
} from './grantOps'
import { GRANT_OBJECT_NAME, createGrantStore } from './grantStore'

const A = 'sub-0001'
const B = 'sub-0002'
const SAVED_AT = '2030-01-01T00:00:00.000Z'
const GRANT_URL = 'https://grant.invalid/'
const NOW = 2_000_000_000_000

/** A valid session hash for an invented small number: 64 lower-case hex characters. */
const hashOf = (n: number): string => n.toString(16).padStart(64, '0')

const sessionOf = (n: number, extra: Partial<RenewableSession> = {}): RenewableSession => ({
  hash: hashOf(n),
  drive: true,
  endsAtMs: NOW + 60_000 + n,
  ...extra,
})

/** The stored session list, or an empty list when the key is deleted or absent. */
const listAt = (values: Map<string, unknown>, account: string): RenewableSession[] => {
  const stored = values.get(sessionKey(account)) as StoredSessions | undefined
  return stored?.list ?? []
}

const sealedOf = (id: string, extra: Partial<SealedGrant> = {}): SealedGrant => ({
  v: 1,
  id,
  iv: 'fake-iv-1',
  data: 'fake-data-1',
  savedAt: SAVED_AT,
  ...extra,
})

/** Lets other pending work run without any real timer. */
const yieldTurn = async (): Promise<void> => {
  await Promise.resolve()
  await Promise.resolve()
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

interface Control {
  blockPut?: Promise<void>
  putStarted?: () => void
}

/**
 * Fake DurableObjectState: asynchronous storage with no input or output gates, so two ops that were not queued
 * by the object itself would interleave. Values are copied through JSON like real storage.
 */
function fakeState(data: Map<string, string>, control?: Control): DurableObjectState {
  const copy = (v: unknown) => (v === undefined ? undefined : (JSON.parse(JSON.stringify(v)) as unknown))
  const storage = {
    async get(key: string | string[]) {
      await yieldTurn()
      if (Array.isArray(key)) {
        const out = new Map<string, unknown>()
        for (const k of key) {
          const raw = data.get(k)
          if (raw !== undefined) out.set(k, JSON.parse(raw))
        }
        return out
      }
      const raw = data.get(key)
      return raw === undefined ? undefined : JSON.parse(raw)
    },
    async put(key: string | Record<string, unknown>, value?: unknown) {
      if (typeof key === 'string') data.set(key, JSON.stringify(copy(value)))
      else for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(copy(v)))
      if (control?.blockPut) {
        const gate = control.blockPut
        control.putStarted?.()
        await gate
      }
      await yieldTurn()
    },
    async delete(key: string | string[]) {
      await yieldTurn()
      const keys = Array.isArray(key) ? key : [key]
      let n = 0
      for (const k of keys) if (data.delete(k)) n += 1
      return Array.isArray(key) ? n : n > 0
    },
  }
  const state = {
    id: { toString: () => 'fake-id', name: GRANT_OBJECT_NAME },
    storage,
    waitUntil: () => undefined,
    blockConcurrencyWhile: async <T>(fn: () => Promise<T>) => fn(),
  }
  return state as unknown as DurableObjectState
}

/** Fake namespace: one storage per name, one live instance per name; restart() drops the instances. */
function fakeNamespace(controls?: Map<string, Control>) {
  const storages = new Map<string, Map<string, string>>()
  const instances = new Map<string, UsageLedgerDO>()
  const names: string[] = []
  let down = false
  const instance = (name: string) => {
    let inst = instances.get(name)
    if (!inst) {
      let data = storages.get(name)
      if (!data) storages.set(name, (data = new Map()))
      inst = new UsageLedgerDO(fakeState(data, controls?.get(name)), {})
      instances.set(name, inst)
    }
    return inst
  }
  const ns = {
    idFromName(name: string) {
      names.push(name)
      return { name, toString: () => 'id-' + name, equals: (o: { name?: string }) => o.name === name }
    },
    get(id: { name: string }) {
      return {
        id,
        async fetch(input: RequestInfo | URL, init?: RequestInit) {
          if (down) throw new Error('durable object unreachable')
          const req = input instanceof Request ? input : new Request(input, init)
          return instance(id.name).fetch(req)
        },
      }
    },
  }
  return {
    ns: ns as unknown as DurableObjectNamespace,
    names,
    storages,
    restart: () => instances.clear(),
    setDown: (v: boolean) => {
      down = v
    },
  }
}

function sendOp(fake: ReturnType<typeof fakeNamespace>, name: string, body: unknown): Promise<Response> {
  return fake.ns.get(fake.ns.idFromName(name)).fetch(GRANT_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

describe('grantOps, the pure storage step', () => {
  it('uses its own key prefix, never a ledger key', () => {
    expect(grantKey(A)).toBe('grant:' + A)
    expect(grantKey('sub-x')).toBe('grant:sub-x')
    const op: GrantOp = { op: 'grantGet', account: A }
    expect(grantKeys(op)).toEqual(['grant:' + A])
    for (const prefix of ['usage:', 'spend:', 'reservation:', 'doc:', 'docReservation:', 'ikSpend:', 'ikAccounts:']) {
      expect(grantKey(A).startsWith(prefix)).toBe(false)
    }
  })

  it('accepts only well-formed grant ops and SealedGrant v1 values', () => {
    const good = sealedOf('id-1')
    expect(isSealedGrant(good)).toBe(true)
    expect(isGrantOp({ op: 'grantGet', account: A })).toBe(true)
    expect(isGrantOp({ op: 'grantPut', account: A, sealed: good })).toBe(true)
    expect(isGrantOp({ op: 'grantDelete', account: A, id: null })).toBe(true)
    expect(isGrantOp({ op: 'grantDelete', account: A, id: 'id-1' })).toBe(true)

    expect(isGrantOp({ op: 'grantPut', account: A, sealed: { ...good, v: 2 } })).toBe(false)
    expect(isGrantOp({ op: 'grantPut', account: A, sealed: { ...good, id: '' } })).toBe(false)
    expect(isGrantOp({ op: 'grantPut', account: A, sealed: { ...good, extra: 1 } })).toBe(false)
    expect(isGrantOp({ op: 'grantPut', account: '', sealed: good })).toBe(false)
    expect(isGrantOp({ op: 'grantPut', account: 'a'.repeat(256), sealed: good })).toBe(false)
    expect(isGrantOp({ op: 'grantPut', account: 'a'.repeat(255), sealed: good })).toBe(true)
    expect(isGrantOp({ op: 'grantDelete', account: A, id: '' })).toBe(false)
    expect(isGrantOp({ op: 'grantDelete', account: A })).toBe(false)
    expect(isGrantOp({ op: 'grantGet', account: 5 })).toBe(false)
    expect(isGrantOp({ op: 'getUsage', account: A })).toBe(false)
    expect(isGrantOp(null)).toBe(false)
  })

  it('get, put and delete follow the stored value, and a damaged stored value reads as nothing', () => {
    const key = grantKey(A)
    const first = sealedOf('id-1')
    const second = sealedOf('id-2', { data: 'fake-data-2' })
    const empty = new Map<string, unknown>()

    expect(applyGrantOp(empty, { op: 'grantGet', account: A })).toEqual({ result: null, writes: new Map() })

    const put = applyGrantOp(empty, { op: 'grantPut', account: A, sealed: first })
    expect(put.result).toBeNull()
    expect(put.writes.get(key)).toEqual(first)

    const values = new Map<string, unknown>([[key, first]])
    expect(applyGrantOp(values, { op: 'grantGet', account: A }).result).toEqual(first)

    // A delete naming another grant's id changes nothing, so a newer grant is never lost.
    expect(applyGrantOp(values, { op: 'grantDelete', account: A, id: 'other' }).writes.size).toBe(0)
    // The matching id deletes.
    expect(applyGrantOp(values, { op: 'grantDelete', account: A, id: 'id-1' }).writes.get(key)).toBeNull()
    // A null id deletes whatever is there.
    expect(applyGrantOp(values, { op: 'grantDelete', account: A, id: null }).writes.get(key)).toBeNull()

    // A damaged value is nothing stored, and only a null-id delete clears it.
    for (const damaged of ['garbage', { ...second, v: 2 }, { ...second, id: '' }, []]) {
      const bad = new Map<string, unknown>([[key, damaged]])
      expect(applyGrantOp(bad, { op: 'grantGet', account: A }).result).toBeNull()
      expect(applyGrantOp(bad, { op: 'grantDelete', account: A, id: 'id-2' }).writes.size).toBe(0)
      expect(applyGrantOp(bad, { op: 'grantDelete', account: A, id: null }).writes.get(key)).toBeNull()
    }
    // Another account never reads this account's key.
    expect(applyGrantOp(values, { op: 'grantGet', account: B }).result).toBeNull()
    // A bad put is refused by the pure step too, without repeating the value.
    expect(() => applyGrantOp(empty, { op: 'grantPut', account: A, sealed: { ...second, iv: '' } })).toThrow(RangeError)
  })
})

describe('UsageLedgerDO grant ops through createGrantStore', () => {
  it('stores, replaces, reads and removes a grant in its own instance under grant:<account>', async () => {
    const fake = fakeNamespace()
    const store = createGrantStore(fake.ns)
    expect(await store.get(A)).toBeNull()

    const first = sealedOf('id-1')
    const second = sealedOf('id-2', { data: 'fake-data-2' })
    await store.put(A, first)
    expect(await store.get(A)).toEqual(first)
    expect(await store.get(B)).toBeNull()

    await store.put(A, second)
    expect(await store.get(A)).toEqual(second)
    // Removing with the old id leaves the newer grant alone.
    await store.remove(A, 'id-1')
    expect(await store.get(A)).toEqual(second)
    // Removing with the current id deletes it.
    await store.remove(A, 'id-2')
    expect(await store.get(A)).toBeNull()

    await store.put(A, first)
    await store.remove(A, null)
    expect(await store.get(A)).toBeNull()
    // Removing something that is not there is fine.
    await store.remove(A, null)
    await store.remove(A, 'missing')

    expect(fake.storages.size).toBe(1)
    expect(fake.storages.has(GRANT_OBJECT_NAME)).toBe(true)
    expect(new Set(fake.names)).toEqual(new Set([GRANT_OBJECT_NAME]))
    const data = fake.storages.get(GRANT_OBJECT_NAME)
    expect(data).toBeDefined()
    for (const key of data?.keys() ?? []) expect(key).toBe(grantKey(A))
    expect(data?.get(grantKey(A))).toBeUndefined()
  })

  it('a damaged stored value is nothing stored, and a null-id remove clears it', async () => {
    const fake = fakeNamespace()
    const store = createGrantStore(fake.ns)
    await store.get(A)
    const data = fake.storages.get(GRANT_OBJECT_NAME)
    if (data === undefined) throw new Error('no storage')
    data.set(grantKey(A), JSON.stringify({ v: 1, id: 'id-1', iv: 'x' }))
    expect(await store.get(A)).toBeNull()
    await store.remove(A, 'id-1')
    expect(data.get(grantKey(A))).toBeDefined()
    await store.remove(A, null)
    expect(data.get(grantKey(A))).toBeUndefined()
  })

  it('refuses a bad grantPut with 400 before storage is read, and never echoes the value', async () => {
    const fake = fakeNamespace()
    const store = createGrantStore(fake.ns)
    const good = sealedOf('id-1')
    const marker = 'fake-refresh-marker'
    const badOps: unknown[] = [
      { op: 'grantPut', account: A, sealed: { ...good, v: 2, id: marker } },
      { op: 'grantPut', account: A, sealed: { ...good, v: '1' } },
      { op: 'grantPut', account: A, sealed: { ...good, id: '' } },
      { op: 'grantPut', account: A, sealed: { ...good, data: marker, savedAt: '' } },
      { op: 'grantPut', account: A, sealed: { ...good, iv: '' } },
      { op: 'grantPut', account: A, sealed: { ...good, data: '' } },
      { op: 'grantPut', account: A, sealed: { ...good, savedAt: '' } },
      { op: 'grantPut', account: A, sealed: { ...good, extra: marker } },
      { op: 'grantPut', account: A, sealed: { v: 1, id: 'id-1', iv: 'iv', data: 'data' } },
      { op: 'grantPut', account: A, sealed: null },
      { op: 'grantPut', account: A, sealed: marker },
      { op: 'grantPut', account: A, sealed: [good] },
      { op: 'grantPut', account: '', sealed: { ...good, id: marker } },
      { op: 'grantPut', account: 'a'.repeat(256) + marker, sealed: good },
      { op: 'grantPut', account: 5, sealed: good },
      { op: 'grantPut', account: A, sealed: { ...good, iv: '', extra: marker } },
    ]
    for (const bad of badOps) {
      const res = await sendOp(fake, GRANT_OBJECT_NAME, bad)
      expect(res.status).toBe(400)
      const text = await res.text()
      expect(text).not.toContain(marker)
    }
    expect(await store.get(A)).toBeNull()
    expect(fake.storages.get(GRANT_OBJECT_NAME)?.size ?? 0).toBe(0)
  })

  it('refuses a bad account or id on get and delete, a bad method and bad JSON', async () => {
    const fake = fakeNamespace()
    for (const bad of [
      { op: 'grantGet', account: '' },
      { op: 'grantGet', account: 'a'.repeat(256) },
      { op: 'grantGet', account: 7 },
      { op: 'grantDelete', account: '', id: null },
      { op: 'grantDelete', account: A, id: '' },
      { op: 'grantDelete', account: A, id: 2 },
      { op: 'grantDelete', account: A },
      { op: 'grantUnknown', account: A },
    ]) {
      expect((await sendOp(fake, GRANT_OBJECT_NAME, bad)).status).toBe(400)
    }
    expect((await sendOp(fake, GRANT_OBJECT_NAME, '{not json')).status).toBe(400)
    const getRes = await fake.ns.get(fake.ns.idFromName(GRANT_OBJECT_NAME)).fetch(GRANT_URL, { method: 'GET' })
    expect(getRes.status).toBe(405)
    const longAccount = 'a'.repeat(255)
    const store = createGrantStore(fake.ns)
    await store.put(longAccount, sealedOf('id-1'))
    expect(await store.get(longAccount)).toEqual(sealedOf('id-1'))
  })

  it('rejects when the answer is not 200, and when the object cannot be reached', async () => {
    const fake = fakeNamespace()
    for (const status of [400, 500, 201, 204]) {
      const ns = {
        idFromName: fake.ns.idFromName.bind(fake.ns),
        get: () => ({ fetch: vi.fn(async () => new Response('{}', { status })) }),
      } as unknown as DurableObjectNamespace
      const store = createGrantStore(ns)
      await expect(store.get(A)).rejects.toThrow()
      await expect(store.put(A, sealedOf('id-1'))).rejects.toThrow()
      await expect(store.remove(A, null)).rejects.toThrow()
    }
    fake.setDown(true)
    const store = createGrantStore(fake.ns)
    await expect(store.get(A)).rejects.toThrow()
    await expect(store.put(A, sealedOf('id-1'))).rejects.toThrow()
  })

  it('runs two calls at once one at a time in the same queue', async () => {
    const fake = fakeNamespace()
    const store = createGrantStore(fake.ns)
    const sealed = Array.from({ length: 20 }, (_, i) => sealedOf('id-' + String(i), { data: 'fake-data-' + String(i) }))
    const results = await Promise.all(sealed.map((one) => store.put(A, one)))
    expect(results).toHaveLength(20)
    const stored = await store.get(A)
    expect(sealed).toContainEqual(stored)
    expect(fake.storages.get(GRANT_OBJECT_NAME)?.size).toBe(1)

    // A get sent right after a put without waiting for it sees the put's value.
    const third = sealedOf('id-after')
    const putCall = store.put(B, third)
    const getCall = store.get(B)
    await putCall
    expect(await getCall).toEqual(third)
    await store.remove(B, null)
  })

  it('a late storage answer holds the next call until it is done', async () => {
    const gate = deferred()
    let started = false
    const controls = new Map<string, Control>([[GRANT_OBJECT_NAME, {
      blockPut: gate.promise,
      putStarted: () => { started = true },
    }]])
    const fake = fakeNamespace(controls)
    const store = createGrantStore(fake.ns)
    const first = sealedOf('id-slow')

    let putDone = false
    let getDone = false
    let got: SealedGrant | null = null
    const putCall = store.put(A, first).then(() => { putDone = true })
    const getCall = store.get(A).then((value) => { got = value; getDone = true })
    while (!started) await yieldTurn()
    await yieldTurn()
    await yieldTurn()
    // The put is still waiting on storage, so the queued get has not answered either.
    expect(putDone).toBe(false)
    expect(getDone).toBe(false)
    gate.resolve()
    await putCall
    await getCall
    expect(getDone).toBe(true)
    expect(got).toEqual(first)
  })

  it('never shares storage or keys with the money ledger', async () => {
    const fake = fakeNamespace()
    const grants = createGrantStore(fake.ns)
    const ledger = createDoLedger(fake.ns)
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
    await ledger.claim(A, '2030-01', {
      kind: 'draft',
      matterId: '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f',
      maxCostMicroUsd: 100_000,
    }, limits)
    const one = sealedOf('id-1')
    await grants.put(A, one)
    expect(await grants.get(A)).toEqual(one)
    expect(await ledger.totalSpend('2030-01')).toBe(100_000)

    const grantKeysInLedger = [...(fake.storages.get('usage-ledger')?.keys() ?? [])]
    expect(grantKeysInLedger.every((key) => !key.startsWith('grant:'))).toBe(true)
    const ledgerKeysInGrants = [...(fake.storages.get(GRANT_OBJECT_NAME)?.keys() ?? [])]
    expect(ledgerKeysInGrants).toEqual([grantKey(A)])
    expect(fake.storages.size).toBe(2)
    expect(new Set(fake.names)).toEqual(new Set(['usage-ledger', GRANT_OBJECT_NAME]))
  })
})

describe('grantOps sessions, the pure storage step', () => {
  it('puts sessions under sessions:<account>, separate from every other prefix', () => {
    expect(sessionKey(A)).toBe('sessions:' + A)
    expect(sessionKey('sub-x')).toBe('sessions:sub-x')
    expect(grantKeys({ op: 'sessionAdd', account: A, session: sessionOf(1), nowMs: NOW })).toEqual(['sessions:' + A])
    expect(grantKeys({ op: 'sessionFind', account: A, hash: hashOf(1), nowMs: NOW })).toEqual(['sessions:' + A])
    expect(grantKeys({ op: 'sessionRemove', account: A, hash: null })).toEqual(['sessions:' + A])
    expect(grantKeys({ op: 'grantGet', account: A })).toEqual(['grant:' + A])
    for (const prefix of ['grant:', 'usage:', 'spend:', 'reservation:', 'doc:', 'docReservation:', 'ikSpend:', 'ikAccounts:']) {
      expect(sessionKey(A).startsWith(prefix)).toBe(false)
    }
    expect(grantKey(A).startsWith('sessions:')).toBe(false)
  })

  it('accepts only a 64 lower-case hex hash, a boolean drive choice and finite positive integers', () => {
    expect(isSessionHash(hashOf(1))).toBe(true)
    expect(isSessionHash('a'.repeat(64))).toBe(true)
    expect(isSessionHash('A'.repeat(64))).toBe(false)
    expect(isSessionHash('g'.repeat(64))).toBe(false)
    expect(isSessionHash('a'.repeat(63))).toBe(false)
    expect(isSessionHash('a'.repeat(65))).toBe(false)
    expect(isSessionHash(' ' + 'a'.repeat(63))).toBe(false)
    expect(isSessionHash(null)).toBe(false)
    expect(isSessionHash(7)).toBe(false)

    expect(isRenewableSession(sessionOf(1))).toBe(true)
    expect(isRenewableSession({ ...sessionOf(1), drive: false })).toBe(true)
    expect(isRenewableSession({ ...sessionOf(1), endsAtMs: 1 })).toBe(true)
    expect(isRenewableSession({ ...sessionOf(1), drive: 'yes' })).toBe(false)
    for (const bad of [0, -1, 1.5, Infinity, NaN, '100', null, undefined]) {
      expect(isRenewableSession({ ...sessionOf(1), endsAtMs: bad })).toBe(false)
    }
    expect(isRenewableSession({ hash: 'A'.repeat(64), drive: true, endsAtMs: 5 })).toBe(false)
    expect(isRenewableSession({ ...sessionOf(1), extra: 1 })).toBe(false)
    expect(isRenewableSession({ hash: hashOf(1), drive: true })).toBe(false)
    expect(isRenewableSession(null)).toBe(false)
    expect(isRenewableSession([])).toBe(false)

    const good = sessionOf(1)
    expect(isGrantOp({ op: 'sessionAdd', account: A, session: good, nowMs: NOW })).toBe(true)
    expect(isGrantOp({ op: 'sessionAdd', account: A, session: good, nowMs: 0 })).toBe(false)
    expect(isGrantOp({ op: 'sessionAdd', account: A, session: good, nowMs: 1.5 })).toBe(false)
    expect(isGrantOp({ op: 'sessionAdd', account: A, session: good, nowMs: Infinity })).toBe(false)
    expect(isGrantOp({ op: 'sessionAdd', account: A, session: good })).toBe(false)
    expect(isGrantOp({ op: 'sessionAdd', account: A, session: { ...good, endsAtMs: 0 }, nowMs: NOW })).toBe(false)
    expect(isGrantOp({ op: 'sessionAdd', account: '', session: good, nowMs: NOW })).toBe(false)
    expect(isGrantOp({ op: 'sessionAdd', account: A, session: good, nowMs: 1, extra: 1 })).toBe(true)

    expect(isGrantOp({ op: 'sessionFind', account: A, hash: hashOf(1), nowMs: NOW })).toBe(true)
    expect(isGrantOp({ op: 'sessionFind', account: A, hash: 'A'.repeat(64), nowMs: NOW })).toBe(false)
    expect(isGrantOp({ op: 'sessionFind', account: A, hash: hashOf(1), nowMs: 0 })).toBe(false)
    expect(isGrantOp({ op: 'sessionFind', account: A, hash: null, nowMs: NOW })).toBe(false)
    expect(isGrantOp({ op: 'sessionFind', account: A, nowMs: NOW })).toBe(false)

    expect(isGrantOp({ op: 'sessionRemove', account: A, hash: hashOf(1) })).toBe(true)
    expect(isGrantOp({ op: 'sessionRemove', account: A, hash: null })).toBe(true)
    expect(isGrantOp({ op: 'sessionRemove', account: A, hash: 'a'.repeat(63) })).toBe(false)
    expect(isGrantOp({ op: 'sessionRemove', account: A })).toBe(false)
    expect(isGrantOp({ op: 'sessionRemove', account: A, hash: 'A'.repeat(64) })).toBe(false)
    expect(isGrantOp({ op: 'sessionUnknown', account: A })).toBe(false)
  })

  it('adds, finds without writing, and removes sessions; the end exactly at nowMs is ended', () => {
    const empty = new Map<string, unknown>()
    const key = sessionKey(A)
    const one = sessionOf(1)

    expect(applyGrantOp(empty, { op: 'sessionFind', account: A, hash: one.hash, nowMs: NOW })).toEqual({
      result: null,
      writes: new Map(),
    })

    const add = applyGrantOp(empty, { op: 'sessionAdd', account: A, session: one, nowMs: NOW })
    expect(add.result).toBeNull()
    expect(add.writes.get(key)).toEqual({ v: 1, list: [one] } satisfies StoredSessions)

    const values = new Map<string, unknown>([[key, { v: 1, list: [one] }]])
    const found = applyGrantOp(values, { op: 'sessionFind', account: A, hash: one.hash, nowMs: one.endsAtMs - 1 })
    expect(found.result).toEqual(one)
    expect(found.writes.size).toBe(0)
    // The end exactly at nowMs is ended, and one millisecond before it is not.
    expect(applyGrantOp(values, { op: 'sessionFind', account: A, hash: one.hash, nowMs: one.endsAtMs }).result).toBeNull()
    expect(applyGrantOp(values, { op: 'sessionFind', account: A, hash: one.hash, nowMs: one.endsAtMs + 1 }).result).toBeNull()
    expect(applyGrantOp(values, { op: 'sessionFind', account: A, hash: hashOf(2), nowMs: NOW }).result).toBeNull()
    expect(applyGrantOp(values, { op: 'sessionFind', account: B, hash: one.hash, nowMs: NOW }).result).toBeNull()

    // Adding a session that has already ended drops it.
    const endedAdd = applyGrantOp(empty, {
      op: 'sessionAdd', account: A, session: sessionOf(1, { endsAtMs: NOW }), nowMs: NOW,
    })
    expect(listAt(endedAdd.writes, A)).toEqual([])

    // Removing one of two leaves the other; removing the last deletes the key; a null hash removes all.
    const two = new Map<string, unknown>([[key, { v: 1, list: [sessionOf(1), sessionOf(2)] }]])
    const removeOne = applyGrantOp(two, { op: 'sessionRemove', account: A, hash: hashOf(1) })
    expect(listAt(removeOne.writes, A)).toEqual([sessionOf(2)])
    const removeUnknown = applyGrantOp(two, { op: 'sessionRemove', account: A, hash: hashOf(9) })
    expect(removeUnknown.writes.size).toBe(0)
    const removeLast = applyGrantOp(
      new Map<string, unknown>([[key, { v: 1, list: [sessionOf(2)] }]]),
      { op: 'sessionRemove', account: A, hash: hashOf(2) },
    )
    expect(removeLast.writes.get(key)).toBeNull()
    expect(applyGrantOp(two, { op: 'sessionRemove', account: A, hash: null }).writes.get(key)).toBeNull()
  })

  it('keeps the 10 newest at the 10/11 border and drops ended ones on every write', () => {
    const key = sessionKey(A)
    let values = new Map<string, unknown>()
    for (let n = 1; n <= 10; n += 1) {
      const { writes } = applyGrantOp(values, { op: 'sessionAdd', account: A, session: sessionOf(n), nowMs: NOW })
      values = new Map([[key, writes.get(key)]])
    }
    expect(listAt(values, A).map((one) => one.hash)).toEqual(Array.from({ length: 10 }, (_, i) => hashOf(i + 1)))

    // The 11th ends oldest dropped, keeping the newest 10.
    const eleventh = applyGrantOp(values, { op: 'sessionAdd', account: A, session: sessionOf(11), nowMs: NOW })
    const afterEleven = new Map([[key, eleventh.writes.get(key)]])
    expect(listAt(afterEleven, A)).toHaveLength(10)
    expect(listAt(afterEleven, A).map((one) => one.hash)).toEqual(Array.from({ length: 10 }, (_, i) => hashOf(i + 2)))
    expect(applyGrantOp(afterEleven, { op: 'sessionFind', account: A, hash: hashOf(1), nowMs: NOW }).result).toBeNull()
    expect(applyGrantOp(afterEleven, { op: 'sessionFind', account: A, hash: hashOf(11), nowMs: NOW }).result).toEqual(sessionOf(11))

    // A stored list with ended entries drops them on the next write: end exactly at nowMs counts as ended.
    const mixed: RenewableSession[] = [
      sessionOf(1, { endsAtMs: NOW - 1 }),
      sessionOf(2, { endsAtMs: NOW }),
      sessionOf(3, { endsAtMs: NOW + 1 }),
    ]
    const mixedValues = new Map<string, unknown>([[key, { v: 1, list: mixed }]])
    const afterWrite = applyGrantOp(mixedValues, { op: 'sessionAdd', account: A, session: sessionOf(4), nowMs: NOW })
    expect(listAt(afterWrite.writes, A)).toEqual([sessionOf(3, { endsAtMs: NOW + 1 }), sessionOf(4)])

    // Adding the same hash again replaces it without adding a second entry.
    const replaced = applyGrantOp(
      new Map<string, unknown>([[key, { v: 1, list: [sessionOf(1), sessionOf(2)] }]]),
      { op: 'sessionAdd', account: A, session: sessionOf(1, { drive: false, endsAtMs: NOW + 999_999 }), nowMs: NOW },
    )
    expect(listAt(replaced.writes, A)).toHaveLength(2)
    expect(listAt(replaced.writes, A).filter((one) => one.hash === hashOf(1))).toEqual([
      sessionOf(1, { drive: false, endsAtMs: NOW + 999_999 }),
    ])
    // Replacing at the border still holds at most 10.
    const full = new Map<string, unknown>([[key, { v: 1, list: Array.from({ length: 10 }, (_, i) => sessionOf(i + 1)) }]])
    const replacedFull = applyGrantOp(full, {
      op: 'sessionAdd', account: A, session: sessionOf(1, { drive: false }), nowMs: NOW,
    })
    expect(listAt(replacedFull.writes, A)).toHaveLength(10)
  })

  it('a damaged stored value reads as no sessions, and find still writes nothing', () => {
    const key = sessionKey(A)
    const one = sessionOf(1)
    const damagedValues: unknown[] = [
      'garbage',
      null,
      [],
      { v: 2, list: [one] },
      { v: 1, list: 'not a list' },
      { v: 1, list: [one], extra: true },
      { v: 1, list: [{ ...one, hash: 'A'.repeat(64) }] },
      { v: 1, list: [{ ...one, endsAtMs: 0 }] },
      { v: 1, list: [{ ...one, extra: 1 }] },
      { list: [one] },
    ]
    for (const damaged of damagedValues) {
      const values = new Map<string, unknown>([[key, damaged]])
      const found = applyGrantOp(values, { op: 'sessionFind', account: A, hash: one.hash, nowMs: NOW })
      expect(found.result).toBeNull()
      expect(found.writes.size).toBe(0)
      const added = applyGrantOp(values, { op: 'sessionAdd', account: A, session: one, nowMs: NOW })
      expect(listAt(added.writes, A)).toEqual([one])
      const removed = applyGrantOp(values, { op: 'sessionRemove', account: A, hash: one.hash })
      expect(removed.writes.get(key)).toBeNull()
    }
  })

  it('refuses a bad session op in the pure step without repeating the value', () => {
    const empty = new Map<string, unknown>()
    const marker = 'fake-session-marker'
    expect(() => applyGrantOp(empty, { op: 'sessionAdd', account: A, session: { ...sessionOf(1), hash: marker }, nowMs: NOW }))
      .toThrow(RangeError)
    expect(() => applyGrantOp(empty, { op: 'sessionFind', account: A, hash: marker, nowMs: NOW })).toThrow(RangeError)
    expect(() => applyGrantOp(empty, { op: 'sessionAdd', account: A, session: sessionOf(1), nowMs: 0 })).toThrow(RangeError)
    try {
      applyGrantOp(empty, { op: 'sessionFind', account: A, hash: marker, nowMs: NOW })
    } catch (error) {
      expect(String(error)).not.toContain(marker)
    }
  })
})

describe('grantPut with ifId', () => {
  it('writes on a matching id and not on a different id or nothing stored', () => {
    const key = grantKey(A)
    const first = sealedOf('id-1')
    const second = sealedOf('id-2', { data: 'fake-data-2' })
    const empty = new Map<string, unknown>()
    const stored = new Map<string, unknown>([[key, first]])

    // Nothing stored: no write, even with an ifId.
    expect(applyGrantOp(empty, { op: 'grantPut', account: A, sealed: second, ifId: 'id-1' })).toEqual({
      result: null,
      writes: new Map(),
    })
    // Stored grant has another id: no write.
    expect(applyGrantOp(stored, { op: 'grantPut', account: A, sealed: second, ifId: 'id-9' }).writes.size).toBe(0)
    expect(applyGrantOp(stored, { op: 'grantPut', account: A, sealed: second, ifId: 'id-9' }).result).toBeNull()
    // A damaged stored grant has no id to match: no write.
    expect(applyGrantOp(new Map([[key, { ...first, v: 2 }]]), { op: 'grantPut', account: A, sealed: second, ifId: 'id-1' }).writes.size).toBe(0)
    // Matching id: writes.
    const matched = applyGrantOp(stored, { op: 'grantPut', account: A, sealed: second, ifId: 'id-1' })
    expect(matched.writes.get(key)).toEqual(second)
    // No ifId: writes whatever is there.
    expect(applyGrantOp(stored, { op: 'grantPut', account: A, sealed: second }).writes.get(key)).toEqual(second)
    // Another account's grant is not the stored one.
    expect(applyGrantOp(stored, { op: 'grantPut', account: B, sealed: second, ifId: 'id-1' }).writes.size).toBe(0)

    for (const badIfId of ['', 5, null, {}]) {
      expect(isGrantOp({ op: 'grantPut', account: A, sealed: second, ifId: badIfId })).toBe(false)
    }
    expect(isGrantOp({ op: 'grantPut', account: A, sealed: second, ifId: 'id-1' })).toBe(true)
    expect(isGrantOp({ op: 'grantPut', account: A, sealed: second })).toBe(true)
  })
})

describe('UsageLedgerDO sessions through createGrantStore', () => {
  it('stores sessions under sessions:<account> in the same google-grants instance', async () => {
    const fake = fakeNamespace()
    const store = createGrantStore(fake.ns)
    const one = sessionOf(1)
    await store.put(A, sealedOf('id-1'))
    await store.addSession(A, one, NOW)

    expect(await store.findSession(A, one.hash, NOW)).toEqual(one)
    expect(await store.findSession(B, one.hash, NOW)).toBeNull()
    expect(fake.storages.size).toBe(1)
    expect(fake.storages.has(GRANT_OBJECT_NAME)).toBe(true)
    expect(new Set(fake.names)).toEqual(new Set([GRANT_OBJECT_NAME]))
    const data = fake.storages.get(GRANT_OBJECT_NAME)
    expect(new Set(data?.keys() ?? [])).toEqual(new Set([grantKey(A), sessionKey(A)]))
    expect(JSON.parse(data?.get(sessionKey(A)) ?? 'null')).toEqual({ v: 1, list: [one] } satisfies StoredSessions)
    // The grant is untouched by the session.
    expect(await store.get(A)).toEqual(sealedOf('id-1'))

    // findSession writes nothing: a find after the end sees null and leaves the key as it was.
    const before = data?.get(sessionKey(A))
    expect(await store.findSession(A, one.hash, one.endsAtMs)).toBeNull()
    expect(data?.get(sessionKey(A))).toBe(before)
  })

  it('round-trips add, find and remove, and removing the last session deletes the key', async () => {
    const fake = fakeNamespace()
    const store = createGrantStore(fake.ns)
    const one = sessionOf(1)
    const two = sessionOf(2, { drive: false })
    await store.addSession(A, one, NOW)
    await store.addSession(A, two, NOW)
    expect(await store.findSession(A, one.hash, NOW)).toEqual(one)
    await store.removeSession(A, one.hash)
    expect(await store.findSession(A, one.hash, NOW)).toBeNull()
    expect(await store.findSession(A, two.hash, NOW)).toEqual(two)
    const data = fake.storages.get(GRANT_OBJECT_NAME)
    expect(JSON.parse(data?.get(sessionKey(A)) ?? 'null')).toEqual({ v: 1, list: [two] } satisfies StoredSessions)

    await store.removeSession(A, two.hash)
    expect(data?.get(sessionKey(A))).toBeUndefined()
    expect(await store.findSession(A, two.hash, NOW)).toBeNull()

    await store.addSession(A, one, NOW)
    await store.addSession(A, two, NOW)
    await store.removeSession(A, null)
    expect(data?.get(sessionKey(A))).toBeUndefined()
    expect(await store.findSession(A, one.hash, NOW)).toBeNull()
    // Removing again from nothing is fine.
    await store.removeSession(A, null)
    await store.removeSession(A, one.hash)
  })

  it('runs two session adds at once one at a time, so both survive', async () => {
    const fake = fakeNamespace()
    const store = createGrantStore(fake.ns)
    const one = sessionOf(1)
    const two = sessionOf(2)
    await Promise.all([store.addSession(A, one, NOW), store.addSession(A, two, NOW)])
    expect(await store.findSession(A, one.hash, NOW)).toEqual(one)
    expect(await store.findSession(A, two.hash, NOW)).toEqual(two)
    const data = fake.storages.get(GRANT_OBJECT_NAME)
    expect(JSON.parse(data?.get(sessionKey(A)) ?? 'null')).toEqual({ v: 1, list: [one, two] } satisfies StoredSessions)

    // Two adds in one order followed right away by a find without waiting see the writes.
    const three = sessionOf(3)
    const addCall = store.addSession(B, three, NOW)
    const findCall = store.findSession(B, three.hash, NOW)
    await addCall
    expect(await findCall).toEqual(three)

    // Store put with ifId follows the same rule through the object.
    await store.put(A, sealedOf('id-1'))
    await store.put(A, sealedOf('id-2'), 'wrong')
    expect(await store.get(A)).toEqual(sealedOf('id-1'))
    await store.put(A, sealedOf('id-2'), 'id-1')
    expect(await store.get(A)).toEqual(sealedOf('id-2'))
    await store.put(B, sealedOf('id-3'), 'id-1')
    expect(await store.get(B)).toBeNull()
  })

  it('refuses bad session ops with 400 before storage is read, and never echoes a value', async () => {
    const fake = fakeNamespace()
    const store = createGrantStore(fake.ns)
    const good = sessionOf(1)
    const marker = 'fake-session-marker'
    const badOps: unknown[] = [
      { op: 'sessionAdd', account: A, session: { ...good, hash: marker }, nowMs: NOW },
      { op: 'sessionAdd', account: A, session: { ...good, hash: 'A'.repeat(64) }, nowMs: NOW },
      { op: 'sessionAdd', account: A, session: { ...good, hash: 'a'.repeat(63) }, nowMs: NOW },
      { op: 'sessionAdd', account: A, session: { ...good, hash: 'a'.repeat(65) }, nowMs: NOW },
      { op: 'sessionAdd', account: A, session: { ...good, drive: marker }, nowMs: NOW },
      { op: 'sessionAdd', account: A, session: { ...good, endsAtMs: 0 }, nowMs: NOW },
      { op: 'sessionAdd', account: A, session: { ...good, endsAtMs: -1 }, nowMs: NOW },
      { op: 'sessionAdd', account: A, session: { ...good, endsAtMs: 1.5 }, nowMs: NOW },
      { op: 'sessionAdd', account: A, session: { ...good, endsAtMs: marker }, nowMs: NOW },
      { op: 'sessionAdd', account: A, session: { ...good, endsAtMs: null }, nowMs: NOW },
      { op: 'sessionAdd', account: A, session: { ...good, extra: marker }, nowMs: NOW },
      { op: 'sessionAdd', account: A, session: marker, nowMs: NOW },
      { op: 'sessionAdd', account: A, session: good, nowMs: 0 },
      { op: 'sessionAdd', account: A, session: good, nowMs: -5 },
      { op: 'sessionAdd', account: A, session: good, nowMs: 1.5 },
      { op: 'sessionAdd', account: A, session: good, nowMs: '100' },
      { op: 'sessionAdd', account: A, session: good },
      { op: 'sessionAdd', account: '', session: good, nowMs: NOW },
      { op: 'sessionFind', account: A, hash: marker, nowMs: NOW },
      { op: 'sessionFind', account: A, hash: 'A'.repeat(64), nowMs: NOW },
      { op: 'sessionFind', account: A, hash: null, nowMs: NOW },
      { op: 'sessionFind', account: A, hash: good.hash, nowMs: 0 },
      { op: 'sessionFind', account: A, hash: good.hash, nowMs: 1.5 },
      { op: 'sessionFind', account: A, hash: good.hash, nowMs: Infinity },
      { op: 'sessionFind', account: A, hash: good.hash, nowMs: marker },
      { op: 'sessionFind', account: '', hash: good.hash, nowMs: NOW },
      { op: 'sessionRemove', account: A, hash: marker },
      { op: 'sessionRemove', account: A, hash: 'A'.repeat(64) },
      { op: 'sessionRemove', account: A, hash: 'a'.repeat(63) },
      { op: 'sessionRemove', account: A },
      { op: 'sessionRemove', account: '', hash: null },
    ]
    for (const bad of badOps) {
      const res = await sendOp(fake, GRANT_OBJECT_NAME, bad)
      expect(res.status).toBe(400)
      const text = await res.text()
      expect(text).not.toContain(marker)
    }
    expect(await store.findSession(A, good.hash, NOW)).toBeNull()
    expect(fake.storages.get(GRANT_OBJECT_NAME)?.size ?? 0).toBe(0)
  })

  it('rejects session calls when the answer is not 200 or the object cannot be reached', async () => {
    const fake = fakeNamespace()
    for (const status of [400, 500, 201, 204]) {
      const ns = {
        idFromName: fake.ns.idFromName.bind(fake.ns),
        get: () => ({ fetch: vi.fn(async () => new Response('{}', { status })) }),
      } as unknown as DurableObjectNamespace
      const store = createGrantStore(ns)
      await expect(store.addSession(A, sessionOf(1), NOW)).rejects.toThrow()
      await expect(store.findSession(A, hashOf(1), NOW)).rejects.toThrow()
      await expect(store.removeSession(A, null)).rejects.toThrow()
    }
    fake.setDown(true)
    const store = createGrantStore(fake.ns)
    await expect(store.addSession(A, sessionOf(1), NOW)).rejects.toThrow()
    await expect(store.findSession(A, hashOf(1), NOW)).rejects.toThrow()
    await expect(store.removeSession(A, hashOf(1))).rejects.toThrow()
  })
})

describe('sign-out ends one session and, with the last one, the stored grant', () => {
  const ACCOUNT = 'fake-account-signout'
  const NOW = 1_800_000_000_000
  const hash = (n: number): string => n.toString(16).padStart(64, '0')
  const session = (n: number, endsAtMs = NOW + 1000) => ({ hash: hash(n), drive: true, endsAtMs })
  const sealed = { v: 1 as const, id: 'fake-id', iv: 'aXY=', data: 'ZGF0YQ==', savedAt: '2026-12-15T00:00:00.000Z' }
  const held = (...list: ReturnType<typeof session>[]): Map<string, unknown> =>
    new Map<string, unknown>([[sessionKey(ACCOUNT), { v: 1, list }], [grantKey(ACCOUNT), sealed]])
  const end = (values: Map<string, unknown>, n: number) =>
    applyGrantOp(values, { op: 'sessionEnd', account: ACCOUNT, hash: hash(n), nowMs: NOW }).writes

  it('the last session takes the grant with it', () => {
    expect(end(held(session(1)), 1)).toEqual(new Map([[sessionKey(ACCOUNT), null], [grantKey(ACCOUNT), null]]))
  })
  it('another device that is still signed in keeps the grant', () => {
    expect(end(held(session(1), session(2)), 1)).toEqual(new Map([[sessionKey(ACCOUNT), { v: 1, list: [session(2)] }]]))
  })
  it('a session that has ended does not count as another device', () => {
    expect(end(held(session(1), session(2, NOW)), 1).get(grantKey(ACCOUNT))).toBeNull()
  })
  it('a key that names no session changes nothing', () => {
    expect(end(held(session(1)), 9).size).toBe(0)
    expect(end(new Map([[grantKey(ACCOUNT), sealed]]), 9).size).toBe(0)
  })
  it('reads and writes both keys of this account only, and refuses a bad op', () => {
    expect(grantKeys({ op: 'sessionEnd', account: ACCOUNT, hash: hash(1), nowMs: NOW }))
      .toEqual([sessionKey(ACCOUNT), grantKey(ACCOUNT)])
    expect(isGrantOp({ op: 'sessionEnd', account: ACCOUNT, hash: null, nowMs: NOW })).toBe(false)
    expect(isGrantOp({ op: 'sessionEnd', account: ACCOUNT, hash: hash(1) })).toBe(false)
  })
})
