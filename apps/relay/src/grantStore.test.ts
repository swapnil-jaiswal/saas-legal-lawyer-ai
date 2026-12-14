import { describe, expect, it, vi } from 'vitest'
import type { GrantOp, SealedGrant } from './signaturesAuth'
import type { Limits } from '@arzi/core/types'
import { UsageLedgerDO, createDoLedger } from './ledgerDo'
import { applyGrantOp, grantKey, grantKeys, isGrantOp, isSealedGrant } from './grantOps'
import { GRANT_OBJECT_NAME, createGrantStore } from './grantStore'

const A = 'sub-0001'
const B = 'sub-0002'
const SAVED_AT = '2030-01-01T00:00:00.000Z'
const GRANT_URL = 'https://grant.invalid/'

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
