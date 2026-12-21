import { describe, expect, it, vi } from 'vitest'
import type { GrantOp, RenewableSession, SealedGrant } from './signaturesAuth'
import type { Limits } from '@arzi/core/types'
import { UsageLedgerDO, createDoLedger } from './ledgerDo'
import {
  applyGrantOp,
  GRANT_KEY_PREFIX,
  grantKey,
  grantKeys,
  isBrowserId,
  isGrantOp,
  isRenewableSession,
  isSealedGrant,
  isSessionHash,
  SESSIONS_KEY_PREFIX,
  sessionKey,
  sweepGrants,
  type StoredSessions,
} from './grantOps'
import { GRANT_OBJECT_NAME, createGrantStore } from './grantStore'
import { DICTATION_KEY_PREFIX } from './ledgerDictation'

const A = 'sub-0001'
const B = 'sub-0002'
const SAVED_AT = '2030-01-01T00:00:00.000Z'
const GRANT_URL = 'https://grant.invalid/'
const NOW = 2_000_000_000_000

/** A valid session hash for an invented small number: 64 lower-case hex characters. */
const hashOf = (n: number): string => n.toString(16).padStart(64, '0')

const BROWSER = 'browser-0000000000000001'
const BROWSER_2 = 'browser-0000000000000002'

const sessionOf = (n: number, extra: Partial<RenewableSession> = {}): RenewableSession => ({
  hash: hashOf(n),
  drive: true,
  endsAtMs: NOW + 60_000 + n,
  browser: BROWSER,
  ...extra,
})

type SignInOp = Extract<GrantOp, { op: 'signIn' }>

const signInOp = (
  account: string,
  session: RenewableSession,
  extra: Partial<SignInOp> = {},
): GrantOp => ({ op: 'signIn', account, sealed: null, expectId: null, session, nowMs: NOW, ...extra })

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
  /** When given, each storage call is logged here by name and key (never a value). */
  calls?: string[]
  /** When given, the fake storage has the alarm methods and keeps one alarm here. */
  alarms?: { at: number | null; sets: number[]; failSet?: boolean }
  /** Attach list() to the fake storage (needed by the alarm's sweep). */
  list?: boolean
}

/**
 * Fake DurableObjectState: asynchronous storage with no input or output gates, so two ops that were not queued
 * by the object itself would interleave. Values are copied through JSON like real storage.
 */
function fakeState(data: Map<string, string>, control?: Control): DurableObjectState {
  const copy = (v: unknown) => (v === undefined ? undefined : (JSON.parse(JSON.stringify(v)) as unknown))
  const log = (line: string) => control?.calls?.push(line)
  const storage: Record<string, unknown> = {
    async get(key: string | string[]) {
      log('get:' + (Array.isArray(key) ? key.join(',') : key))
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
      log('put:' + (typeof key === 'string' ? key : Object.keys(key).join(',')))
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
      const keys = Array.isArray(key) ? key : [key]
      log('delete:' + keys.join(','))
      await yieldTurn()
      let n = 0
      for (const k of keys) if (data.delete(k)) n += 1
      return Array.isArray(key) ? n : n > 0
    },
  }
  if (control?.list || control?.alarms) {
    storage.list = async (options?: { prefix?: string }) => {
      log('list:' + (options?.prefix ?? ''))
      await yieldTurn()
      const out = new Map<string, unknown>()
      for (const [k, raw] of data) {
        if (options?.prefix !== undefined && !k.startsWith(options.prefix)) continue
        out.set(k, JSON.parse(raw))
      }
      return out
    }
  }
  if (control?.alarms) {
    const alarms = control.alarms
    storage.getAlarm = async () => {
      log('getAlarm')
      await yieldTurn()
      return alarms.at
    }
    storage.setAlarm = async (at: number) => {
      log('setAlarm:' + String(at))
      await yieldTurn()
      if (alarms.failSet) throw new Error('alarm storage failed')
      alarms.at = at
      alarms.sets.push(at)
    }
    storage.deleteAlarm = async () => {
      log('deleteAlarm')
      alarms.at = null
      await yieldTurn()
    }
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
    expect(grantKeys(signInOp(A, sessionOf(1)))).toEqual(['sessions:' + A, 'grant:' + A])
    expect(grantKeys({ op: 'sessionFind', account: A, hash: hashOf(1), nowMs: NOW })).toEqual(['sessions:' + A])
    expect(grantKeys({ op: 'sessionRemove', account: A, hash: null })).toEqual(['sessions:' + A])
    expect(grantKeys({ op: 'grantGet', account: A })).toEqual(['grant:' + A])
    for (const prefix of ['grant:', 'usage:', 'spend:', 'reservation:', 'doc:', 'docReservation:', 'ikSpend:', 'ikAccounts:']) {
      expect(sessionKey(A).startsWith(prefix)).toBe(false)
    }
    expect(grantKey(A).startsWith('sessions:')).toBe(false)
  })

  it('accepts only a 64 lower-case hex hash, a boolean drive choice, a browser id and finite positive integers', () => {
    expect(isSessionHash(hashOf(1))).toBe(true)
    expect(isSessionHash('a'.repeat(64))).toBe(true)
    expect(isSessionHash('A'.repeat(64))).toBe(false)
    expect(isSessionHash('g'.repeat(64))).toBe(false)
    expect(isSessionHash('a'.repeat(63))).toBe(false)
    expect(isSessionHash('a'.repeat(65))).toBe(false)
    expect(isSessionHash(' ' + 'a'.repeat(63))).toBe(false)
    expect(isSessionHash(null)).toBe(false)
    expect(isSessionHash(7)).toBe(false)

    expect(isBrowserId('a'.repeat(22))).toBe(true)
    expect(isBrowserId('a'.repeat(64))).toBe(true)
    expect(isBrowserId('A_z-0'.repeat(4) + 'aa')).toBe(true)
    expect(isBrowserId('a'.repeat(21))).toBe(false)
    expect(isBrowserId('a'.repeat(65))).toBe(false)
    expect(isBrowserId('a'.repeat(21) + '/')).toBe(false)
    expect(isBrowserId('a'.repeat(21) + ' ')).toBe(false)
    expect(isBrowserId('')).toBe(false)
    expect(isBrowserId(null)).toBe(false)

    expect(isRenewableSession(sessionOf(1))).toBe(true)
    expect(isRenewableSession({ ...sessionOf(1), drive: false })).toBe(true)
    expect(isRenewableSession({ ...sessionOf(1), endsAtMs: 1 })).toBe(true)
    expect(isRenewableSession({ ...sessionOf(1), drive: 'yes' })).toBe(false)
    for (const bad of [0, -1, 1.5, Infinity, NaN, '100', null, undefined]) {
      expect(isRenewableSession({ ...sessionOf(1), endsAtMs: bad })).toBe(false)
    }
    expect(isRenewableSession({ hash: 'A'.repeat(64), drive: true, endsAtMs: 5, browser: BROWSER })).toBe(false)
    expect(isRenewableSession({ ...sessionOf(1), extra: 1 })).toBe(false)
    expect(isRenewableSession({ hash: hashOf(1), drive: true, browser: BROWSER })).toBe(false)
    expect(isRenewableSession({ hash: hashOf(1), drive: true, endsAtMs: 5 })).toBe(false)
    expect(isRenewableSession({ ...sessionOf(1), browser: 'short' })).toBe(false)
    expect(isRenewableSession(null)).toBe(false)
    expect(isRenewableSession([])).toBe(false)

    const good = sessionOf(1)
    expect(isGrantOp(signInOp(A, good))).toBe(true)
    expect(isGrantOp(signInOp(A, good, { nowMs: 0 }))).toBe(false)
    expect(isGrantOp(signInOp(A, good, { nowMs: 1.5 }))).toBe(false)
    expect(isGrantOp(signInOp(A, good, { nowMs: Infinity }))).toBe(false)
    expect(isGrantOp({ op: 'signIn', account: A, sealed: null, expectId: null, session: good })).toBe(false)
    expect(isGrantOp(signInOp(A, { ...good, endsAtMs: 0 }))).toBe(false)
    expect(isGrantOp(signInOp('', good))).toBe(false)
    expect(isGrantOp({ ...signInOp(A, good), extra: 1 })).toBe(true)
    expect(isGrantOp(signInOp(A, good, { sealed: sealedOf('id-1') }))).toBe(true)
    expect(isGrantOp(signInOp(A, good, { sealed: { ...sealedOf('id-1'), v: 2 } as unknown as SealedGrant }))).toBe(false)
    expect(isGrantOp(signInOp(A, good, { expectId: 'id-1' }))).toBe(true)
    expect(isGrantOp(signInOp(A, good, { expectId: '' }))).toBe(false)
    expect(isGrantOp(signInOp(A, good, { expectId: 5 as unknown as string }))).toBe(false)
    expect(isGrantOp({ op: 'sessionAdd', account: A, session: good, nowMs: NOW })).toBe(false)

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

  it('signs in, finds without writing, and removes sessions; the end exactly at nowMs is ended', () => {
    const empty = new Map<string, unknown>()
    const key = sessionKey(A)
    const one = sessionOf(1)

    expect(applyGrantOp(empty, { op: 'sessionFind', account: A, hash: one.hash, nowMs: NOW })).toEqual({
      result: null,
      writes: new Map(),
    })

    const add = applyGrantOp(empty, signInOp(A, one))
    expect(add.result).toBe(true)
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

    // A sign-in whose session has already ended drops it and keeps no grant either.
    const endedAdd = applyGrantOp(empty, signInOp(A, sessionOf(1, { endsAtMs: NOW })))
    expect(endedAdd.result).toBe(true)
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

  it('keeps the 10 newest sessions of each browser and the 20 newest of the account, dropping ended ones on every sign-in', () => {
    const key = sessionKey(A)
    const browserName = (n: number) => 'browser-' + String(n).padStart(16, '0')

    // Eleven sign-ins of one browser keep the newest ten; the oldest ends.
    let oneBrowser = new Map<string, unknown>()
    for (let n = 1; n <= 11; n += 1) {
      const { writes } = applyGrantOp(oneBrowser, signInOp(A, sessionOf(n)))
      oneBrowser = new Map([[key, writes.get(key)]])
    }
    expect(listAt(oneBrowser, A).map((one) => one.hash))
      .toEqual(Array.from({ length: 10 }, (_, i) => hashOf(i + 2)))

    // Another browser does not lose its session to this browser's sign-ins.
    const mixedBrowser = new Map<string, unknown>([[key, { v: 1, list: [
      sessionOf(1, { browser: BROWSER }), sessionOf(2, { browser: BROWSER }),
      sessionOf(3, { browser: BROWSER }), sessionOf(4, { browser: BROWSER }),
      sessionOf(5, { browser: BROWSER_2 }),
    ] }]])
    const mixedOut = applyGrantOp(mixedBrowser, signInOp(A, sessionOf(6, { browser: BROWSER })))
    expect(listAt(mixedOut.writes, A).map((one) => one.hash))
      .toEqual([hashOf(1), hashOf(2), hashOf(3), hashOf(4), hashOf(5), hashOf(6)])
    // A full browser list drops only its own oldest.
    const fullBrowser = new Map<string, unknown>([[key, { v: 1, list: [
      ...Array.from({ length: 10 }, (_, i) => sessionOf(i + 1, { browser: BROWSER })),
      sessionOf(11, { browser: BROWSER_2 }),
    ] }]])
    const fullOut = applyGrantOp(fullBrowser, signInOp(A, sessionOf(12, { browser: BROWSER })))
    expect(listAt(fullOut.writes, A).map((one) => one.hash))
      .toEqual([hashOf(2), hashOf(3), hashOf(4), hashOf(5), hashOf(6), hashOf(7), hashOf(8), hashOf(9), hashOf(10), hashOf(11), hashOf(12)])

    // 21 sign-ins of 21 browsers keep the newest 20 of the account; the oldest ends.
    let many = new Map<string, unknown>()
    for (let n = 1; n <= 21; n += 1) {
      const { writes } = applyGrantOp(many, signInOp(A, sessionOf(n, { browser: browserName(n) })))
      many = new Map([[key, writes.get(key)]])
    }
    expect(listAt(many, A)).toHaveLength(20)
    expect(listAt(many, A).map((one) => one.hash)).toEqual(Array.from({ length: 20 }, (_, i) => hashOf(i + 2)))
    expect(applyGrantOp(many, { op: 'sessionFind', account: A, hash: hashOf(1), nowMs: NOW }).result).toBeNull()
    expect(applyGrantOp(many, { op: 'sessionFind', account: A, hash: hashOf(21), nowMs: NOW }).result).toEqual(sessionOf(21, { browser: browserName(21) }))

    // A stored list with ended entries drops them on the next write: end exactly at nowMs counts as ended.
    const mixed: RenewableSession[] = [
      sessionOf(1, { endsAtMs: NOW - 1 }),
      sessionOf(2, { endsAtMs: NOW }),
      sessionOf(3, { endsAtMs: NOW + 1 }),
    ]
    const mixedValues = new Map<string, unknown>([[key, { v: 1, list: mixed }]])
    const afterWrite = applyGrantOp(mixedValues, signInOp(A, sessionOf(4)))
    expect(listAt(afterWrite.writes, A)).toEqual([sessionOf(3, { endsAtMs: NOW + 1 }), sessionOf(4)])

    // Adding the same hash again replaces it without adding a second entry.
    const replaced = applyGrantOp(
      new Map<string, unknown>([[key, { v: 1, list: [sessionOf(1), sessionOf(2)] }]]),
      signInOp(A, sessionOf(1, { drive: false, endsAtMs: NOW + 999_999 })),
    )
    expect(listAt(replaced.writes, A)).toHaveLength(2)
    expect(listAt(replaced.writes, A).filter((one) => one.hash === hashOf(1))).toEqual([
      sessionOf(1, { drive: false, endsAtMs: NOW + 999_999 }),
    ])
    // Replacing at the account border still holds at most 20.
    const fullList = Array.from({ length: 20 }, (_, i) => sessionOf(i + 1, { browser: browserName(i + 1) }))
    const full = new Map<string, unknown>([[key, { v: 1, list: fullList }]])
    const replacedFull = applyGrantOp(full, signInOp(A, sessionOf(1, { drive: false, browser: browserName(1) })))
    expect(listAt(replacedFull.writes, A)).toHaveLength(20)
  })

  it('a damaged stored value, including a session without a browser field, reads as no sessions; find writes nothing', () => {
    const key = sessionKey(A)
    const one = sessionOf(1)
    const withoutBrowser = { hash: one.hash, drive: one.drive, endsAtMs: one.endsAtMs }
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
      { v: 1, list: [withoutBrowser] },
      { v: 1, list: [{ ...one, browser: 'short' }] },
      { v: 1, list: [{ ...one, browser: 'bad browser id with spaces!!!!' }] },
      { list: [one] },
    ]
    for (const damaged of damagedValues) {
      const values = new Map<string, unknown>([[key, damaged]])
      const found = applyGrantOp(values, { op: 'sessionFind', account: A, hash: one.hash, nowMs: NOW })
      expect(found.result).toBeNull()
      expect(found.writes.size).toBe(0)
      const added = applyGrantOp(values, signInOp(A, one))
      expect(listAt(added.writes, A)).toEqual([one])
      const removed = applyGrantOp(values, { op: 'sessionRemove', account: A, hash: one.hash })
      expect(removed.writes.get(key)).toBeNull()
      const ended = applyGrantOp(values, { op: 'sessionEnd', account: A, hash: one.hash, nowMs: NOW })
      expect(ended.writes.size).toBe(0)
    }
  })

  it('refuses a bad session op in the pure step without repeating the value', () => {
    const empty = new Map<string, unknown>()
    const marker = 'fake-session-marker'
    expect(() => applyGrantOp(empty, signInOp(A, { ...sessionOf(1), hash: marker }))).toThrow(RangeError)
    expect(() => applyGrantOp(empty, { op: 'sessionFind', account: A, hash: marker, nowMs: NOW })).toThrow(RangeError)
    expect(() => applyGrantOp(empty, signInOp(A, sessionOf(1), { nowMs: 0 }))).toThrow(RangeError)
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
  it('stores sessions under sessions:<account> in the same google-grants instance, and signIn returns a boolean', async () => {
    const fake = fakeNamespace()
    const store = createGrantStore(fake.ns)
    const one = sessionOf(1)
    await store.put(A, sealedOf('id-1'))
    expect(await store.signIn(A, { sealed: null, expectId: 'id-1', session: one, nowMs: NOW })).toBe(true)
    // A second sign-in that read no grant fails against the stored one and writes nothing.
    expect(await store.signIn(A, { sealed: sealedOf('id-2'), expectId: null, session: sessionOf(2), nowMs: NOW }))
      .toBe(false)

    expect(await store.findSession(A, one.hash, NOW)).toEqual(one)
    expect(await store.findSession(B, one.hash, NOW)).toBeNull()
    expect(fake.storages.size).toBe(1)
    expect(fake.storages.has(GRANT_OBJECT_NAME)).toBe(true)
    expect(new Set(fake.names)).toEqual(new Set([GRANT_OBJECT_NAME]))
    const data = fake.storages.get(GRANT_OBJECT_NAME)
    expect(new Set(data?.keys() ?? [])).toEqual(new Set([grantKey(A), sessionKey(A)]))
    expect(JSON.parse(data?.get(sessionKey(A)) ?? 'null')).toEqual({ v: 1, list: [one] } satisfies StoredSessions)
    // The grant is untouched by a sign-in with sealed null.
    expect(await store.get(A)).toEqual(sealedOf('id-1'))

    // findSession writes nothing: a find after the end sees null and leaves the key as it was.
    const before = data?.get(sessionKey(A))
    expect(await store.findSession(A, one.hash, one.endsAtMs)).toBeNull()
    expect(data?.get(sessionKey(A))).toBe(before)
  })

  it('signIn writes grant and session in one storage write, even when the old fake has no alarms', async () => {
    const calls: string[] = []
    // The existing fakeState has no getAlarm/setAlarm/list: an old fake must not break the op.
    const data = new Map<string, string>()
    const inst = new UsageLedgerDO(fakeState(data, { calls }), {})
    const op = {
      op: 'signIn', account: A, sealed: sealedOf('id-1'), expectId: null, session: sessionOf(1), nowMs: NOW,
    }
    const res = await inst.fetch(new Request(GRANT_URL, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(op),
    }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ result: true })
    expect(data.get(grantKey(A))).toBe(JSON.stringify(sealedOf('id-1')))
    expect(JSON.parse(data.get(sessionKey(A)) ?? 'null')).toEqual({ v: 1, list: [sessionOf(1)] } satisfies StoredSessions)
    const puts = calls.filter((one) => one.startsWith('put:'))
    expect(puts).toHaveLength(1)
    expect(puts[0]?.slice('put:'.length).split(',').sort()).toEqual([grantKey(A), sessionKey(A)].sort())
    expect(calls.some((one) => one.startsWith('delete:'))).toBe(false)
  })

  it('round-trips signIn, find and remove, and removing the last session deletes the key', async () => {
    const fake = fakeNamespace()
    const store = createGrantStore(fake.ns)
    const one = sessionOf(1)
    const two = sessionOf(2, { drive: false })
    const signIn = (session = one) => store.signIn(A, { sealed: null, expectId: null, session, nowMs: NOW })
    await signIn(one)
    await signIn(two)
    expect(await store.findSession(A, one.hash, NOW)).toEqual(one)
    await store.removeSession(A, one.hash)
    expect(await store.findSession(A, one.hash, NOW)).toBeNull()
    expect(await store.findSession(A, two.hash, NOW)).toEqual(two)
    const data = fake.storages.get(GRANT_OBJECT_NAME)
    expect(JSON.parse(data?.get(sessionKey(A)) ?? 'null')).toEqual({ v: 1, list: [two] } satisfies StoredSessions)

    await store.removeSession(A, two.hash)
    expect(data?.get(sessionKey(A))).toBeUndefined()
    expect(await store.findSession(A, two.hash, NOW)).toBeNull()

    await signIn(one)
    await signIn(two)
    await store.removeSession(A, null)
    expect(data?.get(sessionKey(A))).toBeUndefined()
    expect(await store.findSession(A, one.hash, NOW)).toBeNull()
    // Removing again from nothing is fine.
    await store.removeSession(A, null)
    await store.removeSession(A, one.hash)
  })

  it('runs two session sign-ins at once one at a time, so both survive', async () => {
    const fake = fakeNamespace()
    const store = createGrantStore(fake.ns)
    const one = sessionOf(1)
    const two = sessionOf(2)
    const signIn = (account: string, session: typeof one) =>
      store.signIn(account, { sealed: null, expectId: null, session, nowMs: NOW })
    expect(await Promise.all([signIn(A, one), signIn(A, two)])).toEqual([true, true])
    expect(await store.findSession(A, one.hash, NOW)).toEqual(one)
    expect(await store.findSession(A, two.hash, NOW)).toEqual(two)
    const data = fake.storages.get(GRANT_OBJECT_NAME)
    expect(JSON.parse(data?.get(sessionKey(A)) ?? 'null')).toEqual({ v: 1, list: [one, two] } satisfies StoredSessions)

    // Two sign-ins in one order followed right away by a find without waiting see the writes.
    const three = sessionOf(3)
    const addCall = signIn(B, three)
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
    const badSignIn = (extra: Record<string, unknown>) => ({
      op: 'signIn', account: A, sealed: null, expectId: null, session: good, nowMs: NOW, ...extra,
    })
    const badOps: unknown[] = [
      badSignIn({ session: { ...good, hash: marker } }),
      badSignIn({ session: { ...good, hash: 'A'.repeat(64) } }),
      badSignIn({ session: { ...good, hash: 'a'.repeat(63) } }),
      badSignIn({ session: { ...good, hash: 'a'.repeat(65) } }),
      badSignIn({ session: { ...good, drive: marker } }),
      badSignIn({ session: { ...good, browser: marker } }),
      badSignIn({ session: { ...good, endsAtMs: 0 } }),
      badSignIn({ session: { ...good, endsAtMs: -1 } }),
      badSignIn({ session: { ...good, endsAtMs: 1.5 } }),
      badSignIn({ session: { ...good, endsAtMs: marker } }),
      badSignIn({ session: { ...good, endsAtMs: null } }),
      badSignIn({ session: { ...good, extra: marker } }),
      badSignIn({ session: marker }),
      badSignIn({ sealed: { v: 2, id: 'id-1' } }),
      badSignIn({ sealed: marker }),
      badSignIn({ expectId: 5 }),
      badSignIn({ nowMs: 0 }),
      badSignIn({ nowMs: -5 }),
      badSignIn({ nowMs: 1.5 }),
      badSignIn({ nowMs: '100' }),
      badSignIn({ account: '' }),
      { op: 'sessionAdd', account: A, session: good, nowMs: NOW },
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
      await expect(store.signIn(A, { sealed: null, expectId: null, session: sessionOf(1), nowMs: NOW })).rejects.toThrow()
      await expect(store.findSession(A, hashOf(1), NOW)).rejects.toThrow()
      await expect(store.removeSession(A, null)).rejects.toThrow()
    }
    fake.setDown(true)
    const store = createGrantStore(fake.ns)
    await expect(store.signIn(A, { sealed: null, expectId: null, session: sessionOf(1), nowMs: NOW })).rejects.toThrow()
    await expect(store.findSession(A, hashOf(1), NOW)).rejects.toThrow()
    await expect(store.removeSession(A, hashOf(1))).rejects.toThrow()
  })
})

describe('sign-out ends one session and every session of that browser', () => {
  const ACCOUNT = 'fake-account-signout'
  const NOW = 1_800_000_000_000
  const hash = (n: number): string => n.toString(16).padStart(64, '0')
  const session = (n: number, endsAtMs = NOW + 1000, browser = BROWSER) => ({ hash: hash(n), drive: true, endsAtMs, browser })
  const sealed = { v: 1 as const, id: 'fake-id', iv: 'aXY=', data: 'ZGF0YQ==', savedAt: '2026-12-15T00:00:00.000Z' }
  const held = (...list: ReturnType<typeof session>[]): Map<string, unknown> =>
    new Map<string, unknown>([[sessionKey(ACCOUNT), { v: 1, list }], [grantKey(ACCOUNT), sealed]])
  const end = (values: Map<string, unknown>, n: number) =>
    applyGrantOp(values, { op: 'sessionEnd', account: ACCOUNT, hash: hash(n), nowMs: NOW }).writes

  it('the last session takes the grant with it', () => {
    expect(end(held(session(1)), 1)).toEqual(new Map([[sessionKey(ACCOUNT), null], [grantKey(ACCOUNT), null]]))
  })
  it('another browser that is still signed in keeps the grant', () => {
    expect(end(held(session(1), session(2, NOW + 1000, BROWSER_2)), 1))
      .toEqual(new Map([[sessionKey(ACCOUNT), { v: 1, list: [session(2, NOW + 1000, BROWSER_2)] }]]))
  })
  it('sign-out ends every session of the same browser, including a reloaded one, and deletes the grant if none is left', () => {
    expect(end(held(session(1), session(2), session(3, NOW + 1000, BROWSER_2)), 2)).toEqual(new Map([[
      sessionKey(ACCOUNT), { v: 1, list: [session(3, NOW + 1000, BROWSER_2)] },
    ]]))
    expect(end(held(session(1, NOW + 2000), session(2, NOW + 1000)), 2))
      .toEqual(new Map([[sessionKey(ACCOUNT), null], [grantKey(ACCOUNT), null]]))
  })
  it('a session that has ended does not count as another device', () => {
    expect(end(held(session(1), session(2, NOW, BROWSER_2)), 1).get(grantKey(ACCOUNT))).toBeNull()
  })
  it('a key that names no live session changes nothing', () => {
    expect(end(held(session(1)), 9).size).toBe(0)
    expect(end(new Map([[grantKey(ACCOUNT), sealed]]), 9).size).toBe(0)
    // A key for a session that has already ended names no session either.
    expect(end(held(session(1, NOW), session(2, NOW + 1000, BROWSER_2)), 1).size).toBe(0)
  })
  it('reads and writes both keys of this account only, and refuses a bad op', () => {
    expect(grantKeys({ op: 'sessionEnd', account: ACCOUNT, hash: hash(1), nowMs: NOW }))
      .toEqual([sessionKey(ACCOUNT), grantKey(ACCOUNT)])
    expect(isGrantOp({ op: 'sessionEnd', account: ACCOUNT, hash: null, nowMs: NOW })).toBe(false)
    expect(isGrantOp({ op: 'sessionEnd', account: ACCOUNT, hash: hash(1) })).toBe(false)
  })
})

describe('reviewer steps for the new signIn op', () => {
  const browser = 'browser-0000000000000001'
  it('reload creates a second session of the same browser and sign-out ends both, deleting the grant', () => {
    const account = 'sub-review'
    const one = { hash: hashOf(1), drive: true, endsAtMs: NOW + 120_000, browser }
    const two = { hash: hashOf(2), drive: true, endsAtMs: NOW + 180_000, browser }
    const first = applyGrantOp(new Map(), {
      op: 'signIn', account, sealed: sealedOf('g1'), expectId: null, session: one, nowMs: NOW,
    })
    expect(first.result).toBe(true)
    const afterFirst = new Map<string, unknown>([...first.writes])
    const second = applyGrantOp(afterFirst, {
      op: 'signIn', account, sealed: sealedOf('g2'), expectId: 'g1', session: two, nowMs: NOW + 60_000,
    })
    expect(second.result).toBe(true)
    const afterSecond = new Map<string, unknown>([...afterFirst, ...second.writes])
    expect(listAt(afterSecond, account)).toHaveLength(2)
    const out = applyGrantOp(afterSecond, { op: 'sessionEnd', account, hash: two.hash, nowMs: NOW + 90_000 })
    expect(out.writes.get(sessionKey(account))).toBeNull()
    expect(out.writes.get(grantKey(account))).toBeNull()
  })
  it('an identity-only sign-in that read no grant never overwrites a Drive grant that came meanwhile', () => {
    const account = 'sub-review'
    const drive = sealedOf('drive-id')
    const identity = sealedOf('identity-id')
    const driveSession = { hash: hashOf(10), drive: true, endsAtMs: NOW + 60_000, browser }
    const identitySession = { hash: hashOf(11), drive: false, endsAtMs: NOW + 60_000, browser }
    const driveWrite = applyGrantOp(new Map(), {
      op: 'signIn', account, sealed: drive, expectId: null, session: driveSession, nowMs: NOW,
    })
    expect(driveWrite.result).toBe(true)
    const values = new Map<string, unknown>([...driveWrite.writes])
    const stale = applyGrantOp(values, {
      op: 'signIn', account, sealed: identity, expectId: null, session: identitySession, nowMs: NOW,
    })
    expect(stale.result).toBe(false)
    expect(stale.writes.size).toBe(0)
    expect(values.get(grantKey(account))).toEqual(drive)
  })
})

describe('signIn compare-and-set and the stored grant', () => {
  it('writes only while the stored grant id is the one expected; sealed null keeps the stored grant', () => {
    const key = grantKey(A)
    const first = sealedOf('id-1')
    const second = sealedOf('id-2')
    const stored = new Map<string, unknown>([[key, first]])

    // Nothing stored and expectId null matches; sealed is written with the session in one result.
    const fresh = applyGrantOp(new Map(), signInOp(A, sessionOf(1), { sealed: first }))
    expect(fresh.result).toBe(true)
    expect(fresh.writes.get(key)).toEqual(first)
    expect(listAt(fresh.writes, A)).toEqual([sessionOf(1)])

    // expectId null against a stored grant fails, writing nothing.
    const clash = applyGrantOp(stored, signInOp(A, sessionOf(2), { sealed: second }))
    expect(clash).toEqual({ result: false, writes: new Map() })
    // A different stored id fails too.
    expect(applyGrantOp(stored, signInOp(A, sessionOf(2), { sealed: second, expectId: 'id-9' }))).toEqual({
      result: false, writes: new Map(),
    })
    // The matching id writes the new grant; the stored grant is never lost without a matching read.
    const matched = applyGrantOp(stored, signInOp(A, sessionOf(2), { sealed: second, expectId: 'id-1' }))
    expect(matched.result).toBe(true)
    expect(matched.writes.get(key)).toEqual(second)
    // sealed null keeps the stored grant untouched.
    const kept = applyGrantOp(stored, signInOp(A, sessionOf(2), { expectId: 'id-1' }))
    expect(kept.result).toBe(true)
    expect(kept.writes.has(key)).toBe(false)
    expect(kept.writes.get(sessionKey(A))).toEqual({ v: 1, list: [sessionOf(2)] } satisfies StoredSessions)
    // A damaged stored grant has no id: expectId null matches it and expectId 'id-1' does not.
    const damaged = new Map<string, unknown>([[key, { ...first, v: 2 }]])
    expect(applyGrantOp(damaged, signInOp(A, sessionOf(2), { sealed: second, expectId: 'id-1' })).result).toBe(false)
    expect(applyGrantOp(damaged, signInOp(A, sessionOf(2), { sealed: second })).writes.get(key)).toEqual(second)
  })
})

describe('sweepGrants, the pure daily sweep', () => {
  const active = (n: number, browser = BROWSER) => sessionOf(n, { browser, endsAtMs: NOW + 60_000 })
  const ended = (n: number, browser = BROWSER) => sessionOf(n, { browser, endsAtMs: NOW })

  it('drops ended sessions, deletes empty session keys and deletes every grant without an active session, touching no ledger key', () => {
    const values = new Map<string, unknown>([
      // A: one active and one ended session: keeps the active list and the grant.
      ['sessions:A', { v: 1, list: [ended(1), active(2)] }],
      ['grant:A', sealedOf('g-a')],
      // B: only ended sessions: both keys go.
      ['sessions:B', { v: 1, list: [ended(3), ended(4)] }],
      ['grant:B', sealedOf('g-b')],
      // C: a grant with no sessions key at all goes.
      ['grant:C', sealedOf('g-c')],
      // D: a damaged sessions value reads as none, so its grant goes too.
      ['sessions:D', 'garbage'],
      ['grant:D', sealedOf('g-d')],
      // E: active sessions but no grant: nothing to write.
      ['sessions:E', { v: 1, list: [active(5, BROWSER_2)] }],
      // A ledger key and another unrelated key sit beside them and must never appear in the writes.
      ['usage:A', { used: 1 }],
      ['spend:2030-01', 123],
      ['reservation:r1', { at: 1 }],
    ])
    const writes = sweepGrants(values, NOW)
    expect(writes.get(sessionKey('A'))).toEqual({ v: 1, list: [active(2)] } satisfies StoredSessions)
    expect(writes.has(grantKey('A'))).toBe(false)
    expect(writes.get(sessionKey('B'))).toBeNull()
    expect(writes.get(grantKey('B'))).toBeNull()
    expect(writes.get(grantKey('C'))).toBeNull()
    expect(writes.get(sessionKey('D'))).toBeNull()
    expect(writes.get(grantKey('D'))).toBeNull()
    expect([...writes.keys()].sort()).toEqual([
      grantKey('B'), grantKey('C'), grantKey('D'), sessionKey('A'), sessionKey('B'), sessionKey('D'),
    ])
    // Only the two prefixes are ever named.
    for (const key of writes.keys()) {
      expect(key.startsWith(GRANT_KEY_PREFIX) || key.startsWith(SESSIONS_KEY_PREFIX)).toBe(true)
    }
    // Nothing ended leaves nothing to write; an active session with no grant leaves nothing either.
    expect(sweepGrants(new Map<string, unknown>([[sessionKey('E'), { v: 1, list: [active(5)] }]]), NOW).size).toBe(0)
    expect(sweepGrants(new Map<string, unknown>([[grantKey('A'), sealedOf('g-a')], [sessionKey('A'), { v: 1, list: [active(1)] }]]), NOW).size).toBe(0)
  })

  it('drops a stored session without a browser field as damaged and uses the exact end boundary', () => {
    const noBrowser = { hash: hashOf(1), drive: true, endsAtMs: NOW + 60_000 }
    const values = new Map<string, unknown>([
      [sessionKey('N'), { v: 1, list: [noBrowser] }],
      [grantKey('N'), sealedOf('g-n')],
      [sessionKey('T'), { v: 1, list: [sessionOf(2, { endsAtMs: NOW + 1 }), sessionOf(3, { endsAtMs: NOW })] }],
    ])
    const writes = sweepGrants(values, NOW)
    expect(writes.get(sessionKey('N'))).toBeNull()
    expect(writes.get(grantKey('N'))).toBeNull()
    expect(writes.get(sessionKey('T'))).toEqual({ v: 1, list: [sessionOf(2, { endsAtMs: NOW + 1 })] } satisfies StoredSessions)
  })
})

describe('UsageLedgerDO daily sweep alarm', () => {
  const DAY = 24 * 60 * 60 * 1000
  const grantRequestBody = (op: unknown) => new Request(GRANT_URL, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(op),
  })
  const keysInCalls = (calls: string[]): string[] => {
    const out: string[] = []
    for (const call of calls) {
      if (!/^(get|put|delete):/.test(call)) continue
      const rest = call.slice(call.indexOf(':') + 1)
      for (const key of rest.split(',')) out.push(key)
    }
    return out
  }

  it('sets an alarm 24 hours ahead after a successful signIn only when none is set', async () => {
    const calls: string[] = []
    const alarms = { at: null as number | null, sets: [] as number[] }
    const data = new Map<string, string>()
    const inst = new UsageLedgerDO(fakeState(data, { calls, alarms, list: true }), {})
    const first = await inst.fetch(grantRequestBody({
      op: 'signIn', account: A, sealed: sealedOf('id-1'), expectId: null, session: sessionOf(1), nowMs: NOW,
    }))
    expect(await first.json()).toEqual({ result: true })
    expect(alarms.at).toBe(NOW + DAY)
    expect(alarms.sets).toEqual([NOW + DAY])

    // A second successful signIn leaves the existing alarm alone.
    const second = await inst.fetch(grantRequestBody({
      op: 'signIn', account: A, sealed: sealedOf('id-2'), expectId: 'id-1', session: sessionOf(2), nowMs: NOW + 1000,
    }))
    expect(await second.json()).toEqual({ result: true })
    expect(alarms.sets).toEqual([NOW + DAY])

    // A signIn whose compare-and-set failed is not a successful signIn: no alarm is set.
    const alarms2 = { at: null as number | null, sets: [] as number[] }
    const data2 = new Map<string, string>()
    const other = new UsageLedgerDO(fakeState(data2, { alarms: alarms2, list: true }), {})
    const failed = await other.fetch(grantRequestBody({
      op: 'signIn', account: A, sealed: sealedOf('id-9'), expectId: 'missing', session: sessionOf(9), nowMs: NOW,
    }))
    expect(await failed.json()).toEqual({ result: false })
    expect(alarms2.at).toBeNull()
    expect(alarms2.sets).toEqual([])
  })

  it('sets the daily clean-up alarm before the sign-in is written, and writes nothing when the alarm fails', async () => {
    // If setAlarm fails, nothing is written and the sign-in fails as a storage failure.
    const calls: string[] = []
    const alarms = { at: null as number | null, sets: [] as number[], failSet: true }
    const data = new Map<string, string>()
    const inst = new UsageLedgerDO(fakeState(data, { calls, alarms, list: true }), {})
    const res = await inst.fetch(grantRequestBody({
      op: 'signIn', account: A, sealed: sealedOf('id-1'), expectId: null, session: sessionOf(1), nowMs: NOW,
    }))
    expect(res.status).toBe(500)
    expect(data.size).toBe(0)
    expect(data.get(grantKey(A))).toBeUndefined()
    expect(data.get(sessionKey(A))).toBeUndefined()
    expect(alarms.at).toBeNull()
    expect(calls.some((one) => one.startsWith('put:') || one.startsWith('delete:'))).toBe(false)

    // Through the grant store the route sees a rejected promise, which it treats as a storage failure.
    const fake = fakeNamespace(new Map([[GRANT_OBJECT_NAME, { alarms: { at: null, sets: [], failSet: true }, list: true }]]))
    await expect(createGrantStore(fake.ns).signIn(A, {
      sealed: sealedOf('id-1'), expectId: null, session: sessionOf(1), nowMs: NOW,
    })).rejects.toThrow()
    expect(fake.storages.get(GRANT_OBJECT_NAME)?.size ?? 0).toBe(0)

    // On success the alarm is set before the sign-in write.
    const order: string[] = []
    const goodAlarms = { at: null as number | null, sets: [] as number[] }
    const goodData = new Map<string, string>()
    const goodInst = new UsageLedgerDO(fakeState(goodData, { calls: order, alarms: goodAlarms, list: true }), {})
    const good = await goodInst.fetch(grantRequestBody({
      op: 'signIn', account: A, sealed: sealedOf('id-1'), expectId: null, session: sessionOf(1), nowMs: NOW,
    }))
    expect(await good.json()).toEqual({ result: true })
    const alarmAt = order.findIndex((one) => one.startsWith('setAlarm:'))
    const putAt = order.findIndex((one) => one.startsWith('put:'))
    expect(alarmAt).toBeGreaterThanOrEqual(0)
    expect(putAt).toBeGreaterThan(alarmAt)
  })

  it('the sweep writes in batches of at most 100 keys too, and has set the next alarm before it writes', async () => {
    const calls: string[] = []
    const alarms = { at: null as number | null, sets: [] as number[] }
    const data = new Map<string, string>()
    const now = Date.now()
    for (let i = 0; i < 130; i += 1) {
      const one = (n: number, endsAtMs: number) => ({ hash: String(n).padStart(64, '0'), drive: true, endsAtMs, browser: 'browser-sweep-batches-01' })
      data.set(sessionKey('sub-live-' + String(i)), JSON.stringify({ v: 1, list: [one(1, now - 1000), one(2, now + 1_000_000)] }))
      data.set(grantKey('sub-live-' + String(i)), JSON.stringify(sealedOf('g-' + String(i))))
    }
    const state = fakeState(data, { calls, alarms, list: true }) as unknown as { storage: { put: (entries: Record<string, unknown>) => Promise<void> } }
    const put = state.storage.put.bind(state.storage)
    const sizes: number[] = []
    state.storage.put = async (entries) => {
      sizes.push(Object.keys(entries).length)
      expect(alarms.sets).toHaveLength(1)
      await put(entries)
    }
    await new UsageLedgerDO(state as unknown as ReturnType<typeof fakeState>, {}).alarm()
    expect(sizes).toEqual([100, 30])
  })

  it('the sweep deletes in batches of at most 100 keys', async () => {
    const calls: string[] = []
    const alarms = { at: null as number | null, sets: [] as number[] }
    const data = new Map<string, string>()
    for (let i = 0; i < 205; i += 1) {
      data.set(grantKey('sub-gone-' + String(i)), JSON.stringify(sealedOf('g-' + String(i))))
    }
    const inst = new UsageLedgerDO(fakeState(data, { calls, alarms, list: true }), {})
    await inst.alarm()
    const deletes = calls.filter((one) => one.startsWith('delete:'))
      .map((one) => one.slice('delete:'.length).split(','))
    expect(deletes.length).toBeGreaterThanOrEqual(3)
    for (const batch of deletes) expect(batch.length).toBeLessThanOrEqual(100)
    expect(data.size).toBe(0)
  })

  // Decision (admin page v1, P3/P4; fix round AF2): the daily alarm also lists `audit:` rows and `adminDone:` records
  // (swept after 12 months) and the admin session keys `adminNonce:`, `adminRate:` and `adminAdds:` (swept with
  // Decision (admin page LATER, AL-plan): it also lists the tally keys `refusals:` and `errors:` (swept
  // with sweepTally after 14 and 30 days), while an override and the announcement are never listed or swept.
  // Decision (PLAN3 3b): it also lists `paperCost:` (a paperCost key last used over 60 days ago, nothing reserved,
  // is swept).
  // The ledger's usage keys (usage:, spend:, reservation:) are still never listed or deleted.
  it('alarm() sweeps only grant:, sessions:, dictation:, the admin keys (audit:, adminDone:, adminNonce:, adminRate:, adminAdds:), the tally keys (refusals:, errors:) and paperCost:, leaves ledger keys alone and sets the next alarm while anything is left', async () => {
    const calls: string[] = []
    const alarms = { at: null as number | null, sets: [] as number[] }
    const data = new Map<string, string>()
    const ledgerUsage = JSON.stringify({ used: 7 })
    const ledgerSpend = JSON.stringify(42)
    data.set('usage:A', ledgerUsage)
    data.set('spend:2030-01', ledgerSpend)
    data.set('reservation:r1', JSON.stringify({ held: 1 }))
    // An override and the announcement are kept until changed: the sweep never lists or deletes them.
    const overrideValue = JSON.stringify({ draftsPerMonth: 20 })
    const announcementValue = JSON.stringify({ id: 'id-1', text: 'Plain notice.' })
    data.set('override:A', overrideValue)
    data.set('admin:announcement', announcementValue)
    // A: active session plus an ended one; the ended one drops, the grant and active one stay.
    data.set(sessionKey('A'), JSON.stringify({ v: 1, list: [sessionOf(1, { endsAtMs: 1 }), sessionOf(2)] }))
    data.set(grantKey('A'), JSON.stringify(sealedOf('g-a')))
    // B: only an ended session; its grant goes too.
    data.set(sessionKey('B'), JSON.stringify({ v: 1, list: [sessionOf(3, { endsAtMs: 1 })] }))
    data.set(grantKey('B'), JSON.stringify(sealedOf('g-b')))
    // C: a grant with no sessions key goes.
    data.set(grantKey('C'), JSON.stringify(sealedOf('g-c')))
    const inst = new UsageLedgerDO(fakeState(data, { calls, alarms, list: true }), {})
    const before = Date.now()
    await inst.alarm()
    const after = Date.now()

    // The sweep touched only the grant, session, dictation, admin, tally and paperCost prefixes and never even listed
    // a ledger key (nor an override or the announcement).
    expect(calls.filter((one) => one.startsWith('list:')).sort()).toEqual([
      'list:adminAdds:', 'list:adminDone:', 'list:adminNonce:', 'list:adminRate:', 'list:audit:',
      'list:' + DICTATION_KEY_PREFIX, 'list:errors:', 'list:' + GRANT_KEY_PREFIX, 'list:moreReqDay:', 'list:paperCost:',
      'list:refusals:', 'list:' + SESSIONS_KEY_PREFIX,
    ])
    for (const key of keysInCalls(calls)) {
      expect(key.startsWith(GRANT_KEY_PREFIX) || key.startsWith(SESSIONS_KEY_PREFIX)
        || key.startsWith(DICTATION_KEY_PREFIX) || key.startsWith('audit:') || key.startsWith('adminDone:')
        || key.startsWith('adminNonce:') || key.startsWith('adminRate:') || key.startsWith('adminAdds:')
        || key.startsWith('refusals:') || key.startsWith('errors:') || key.startsWith('paperCost:')).toBe(true)
    }
    expect(calls.some((one) => one.includes('override:') || one.includes('admin:announcement'))).toBe(false)
    expect(data.get('override:A')).toBe(overrideValue)
    expect(data.get('admin:announcement')).toBe(announcementValue)
    for (const ledgerKey of ['usage:A', 'spend:2030-01', 'reservation:r1']) {
      expect(calls.some((one) => one.includes(ledgerKey))).toBe(false)
      expect(data.get(ledgerKey)).toBe(ledgerKey === 'usage:A' ? ledgerUsage : ledgerKey === 'spend:2030-01' ? ledgerSpend : JSON.stringify({ held: 1 }))
    }

    expect(JSON.parse(data.get(sessionKey('A')) ?? 'null')).toEqual({ v: 1, list: [sessionOf(2)] } satisfies StoredSessions)
    expect(data.get(grantKey('A'))).toBe(JSON.stringify(sealedOf('g-a')))
    expect(data.has(sessionKey('B'))).toBe(false)
    expect(data.has(grantKey('B'))).toBe(false)
    expect(data.has(grantKey('C'))).toBe(false)

    // Something is left (A), so the next alarm is set 24 hours ahead.
    expect(alarms.sets).toHaveLength(1)
    expect(alarms.at).toBe(alarms.sets[0])
    expect(alarms.at ?? 0).toBeGreaterThanOrEqual(before + DAY)
    expect(alarms.at ?? 0).toBeLessThanOrEqual(after + DAY)

    // Now A's session ends too: the next sweep removes everything grant-related and sets no alarm.
    data.set(sessionKey('A'), JSON.stringify({ v: 1, list: [sessionOf(2, { endsAtMs: 1 })] }))
    alarms.at = null
    const setsBefore = alarms.sets.length
    await inst.alarm()
    expect(data.has(sessionKey('A'))).toBe(false)
    expect(data.has(grantKey('A'))).toBe(false)
    expect(alarms.sets).toHaveLength(setsBefore)
    expect(alarms.at).toBeNull()
    // Still no ledger key was touched.
    expect(data.get('usage:A')).toBe(ledgerUsage)
    expect(data.get('spend:2030-01')).toBe(ledgerSpend)
  })

  // Decision (admin page LATER, AL-plan): refusals: are kept 14 days and errors: 30 days; sweepTally clears the day
  // keys that fell past those days, a kept tally key holds the daily alarm, and an override and the announcement are
  // never listed, swept or deleted.
  it('alarm() expires refusals: after 14 days and errors: after 30, keeps an override and the announcement untouched', async () => {
    const calls: string[] = []
    const alarms = { at: null as number | null, sets: [] as number[] }
    const data = new Map<string, string>()
    const now = Date.now()
    const day = (back: number): string => new Date(now - back * 86_400_000).toISOString().slice(0, 10)
    const refusal = (back: number): string => `refusals:${day(back)}:sub-0001`
    const error = (back: number): string => `errors:${day(back)}`
    data.set(refusal(14), JSON.stringify({ quota_exceeded: 2 }))
    data.set(refusal(13), JSON.stringify({ quota_exceeded: 1 }))
    data.set(error(30), JSON.stringify({ internal: 3 }))
    data.set(error(29), JSON.stringify({ internal: 1 }))
    const overrideValue = JSON.stringify({ draftsPerMonth: 20 })
    const announcementValue = JSON.stringify({ id: 'id-1', text: 'Plain notice.' })
    data.set('override:sub-0001', overrideValue)
    data.set('admin:announcement', announcementValue)
    const inst = new UsageLedgerDO(fakeState(data, { calls, alarms, list: true }), {})
    await inst.alarm()

    expect(data.has(refusal(14))).toBe(false)
    expect(data.has(error(30))).toBe(false)
    expect(data.get(refusal(13))).toBe(JSON.stringify({ quota_exceeded: 1 }))
    expect(data.get(error(29))).toBe(JSON.stringify({ internal: 1 }))
    expect(data.get('override:sub-0001')).toBe(overrideValue)
    expect(data.get('admin:announcement')).toBe(announcementValue)
    // The kept tally keys hold the next daily alarm.
    expect(alarms.sets).toHaveLength(1)

    // Only days past their keep days are left: they are swept and, nothing kept remaining, no alarm is set again.
    data.delete(refusal(13))
    data.delete(error(29))
    data.set(refusal(20), JSON.stringify({ quota_exceeded: 1 }))
    data.set(error(40), JSON.stringify({ internal: 1 }))
    alarms.at = null
    await inst.alarm()
    expect(data.has(refusal(20))).toBe(false)
    expect(data.has(error(40))).toBe(false)
    expect(alarms.sets).toHaveLength(1)
    expect(alarms.at).toBeNull()
    expect(data.get('override:sub-0001')).toBe(overrideValue)
    expect(data.get('admin:announcement')).toBe(announcementValue)
  })

  it('runs alarm() in the same one-at-a-time queue as fetch ops', async () => {
    const gate = deferred()
    let started = false
    const calls: string[] = []
    const alarms = { at: NOW + DAY as number | null, sets: [] as number[] }
    const data = new Map<string, string>()
    data.set(sessionKey('B'), JSON.stringify({ v: 1, list: [sessionOf(3, { endsAtMs: 1 })] }))
    data.set(grantKey('B'), JSON.stringify(sealedOf('g-b')))
    const control: Control = {
      blockPut: gate.promise,
      putStarted: () => { started = true },
      calls,
      alarms,
      list: true,
    }
    const inst = new UsageLedgerDO(fakeState(data, control), {})
    const signIn = inst.fetch(grantRequestBody({
      op: 'signIn', account: A, sealed: sealedOf('id-1'), expectId: null, session: sessionOf(1), nowMs: NOW,
    }))
    while (!started) await yieldTurn()
    const sweeping = inst.alarm()
    await yieldTurn()
    await yieldTurn()
    // The signIn's write is still waiting; the queued alarm has not listed or swept anything yet.
    expect(calls.some((one) => one.startsWith('list:'))).toBe(false)
    expect(data.has(grantKey('B'))).toBe(true)
    gate.resolve()
    expect((await signIn).status).toBe(200)
    await sweeping
    expect(calls.some((one) => one.startsWith('list:'))).toBe(true)
    expect(data.has(grantKey('B'))).toBe(false)
  })
})
