import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AllowList } from './signatures'
import { createKvAllowList } from './allowList'

const EMAIL = 'advocate@example.com'
const KEY = `allow:${EMAIL}`
const BIND = 'bind:advocate@example.com'
const OTHER = 'other' + '@' + 'example.org'
const SUB = 'sub-1'
const OTHER_SUB = 'sub-2'

/** In-memory stand-in for a Workers KV namespace: get (text or json), put, delete, list. */
function memoryKv(): { kv: KVNamespace; data: Map<string, string>; writes: string[] } {
  const data = new Map<string, string>()
  const writes: string[] = []
  const fake = {
    async get(key: string, opts?: unknown) {
      const raw = data.get(key)
      if (raw === undefined) return null
      const type = typeof opts === 'string' ? opts : (opts as { type?: string } | undefined)?.type
      return type === 'json' ? JSON.parse(raw) : raw
    },
    async put(key: string, value: string) {
      writes.push(key)
      data.set(key, String(value))
    },
    async delete(key: string) {
      writes.push(key)
      data.delete(key)
    },
    async list() {
      return { keys: [...data.keys()].map((name) => ({ name })), list_complete: true, cacheStatus: null }
    },
  }
  return { kv: fake as unknown as KVNamespace, data, writes }
}

let data: Map<string, string>
let writes: string[]
let allowList: AllowList

beforeEach(() => {
  const mem = memoryKv()
  data = mem.data
  writes = mem.writes
  allowList = createKvAllowList(mem.kv)
})

describe('createKvAllowList', () => {
  it('allowed, compared lowercased', async () => {
    data.set(KEY, JSON.stringify({ sub: SUB }))
    expect(await allowList.isAllowed('Advocate@Example.com', SUB)).toBe(true)
    expect(await allowList.isAllowed(EMAIL, SUB)).toBe(true)
  })

  it('not allowed', async () => {
    data.set(KEY, JSON.stringify({ sub: SUB }))
    expect(await allowList.isAllowed(OTHER, SUB)).toBe(false)
  })

  it('empty list allows nobody', async () => {
    expect(await allowList.isAllowed(EMAIL, SUB)).toBe(false)
  })

  it('a bound record is read only: nothing is written', async () => {
    data.set(KEY, JSON.stringify({ value: 'approved', sub: SUB }))
    await allowList.isAllowed(EMAIL, SUB)
    await allowList.isAllowed(EMAIL, OTHER_SUB)
    await allowList.isAllowed(OTHER, SUB)
    expect(writes).toEqual([])
  })

  it('only isAllowed: no usage or spend in KV', () => {
    for (const name of ['getUsage', 'recordDraft', 'releaseDraft', 'recordSummaryReview', 'addIkSpend', 'claim']) {
      expect(name in allowList).toBe(false)
    }
  })

  it('an approval bound to another Google account is not allowed, and nothing changes', async () => {
    const bound = JSON.stringify({ value: 'approved', sub: SUB })
    data.set(KEY, bound)
    expect(await allowList.isAllowed(EMAIL, OTHER_SUB)).toBe(false)
    expect(writes).toEqual([])
    expect(data.get(KEY)).toBe(bound)
    expect(JSON.parse(data.get(KEY) ?? '{}')).toEqual({ value: 'approved', sub: SUB })
  })

  it('a sub that is not a string never matches', async () => {
    data.set(KEY, JSON.stringify({ sub: 1234 }))
    expect(await allowList.isAllowed(EMAIL, '1234')).toBe(false)
    expect(writes).toEqual([])
  })

  it('the first sign-in binds a plain approval and leaves the approval as it is', async () => {
    data.set(KEY, 'approved')
    expect(await allowList.isAllowed(EMAIL, SUB)).toBe(true)
    // The approval is the owner's record and is never written by the relay; the binding has its own key.
    expect(data.get(KEY)).toBe('approved')
    expect(JSON.parse(data.get(BIND) ?? '{}')).toEqual({ sub: SUB })
    expect(writes).toEqual([BIND])
    // The write bound the approval: another Google account using the address is refused, and nothing changes.
    expect(await allowList.isAllowed(EMAIL, OTHER_SUB)).toBe(false)
    expect(writes).toEqual([BIND])
  })

  it('the first sign-in keeps every other field of a JSON record', async () => {
    const approved = JSON.stringify({ note: 'owner approved', since: '2030-01' })
    data.set(KEY, approved)
    expect(await allowList.isAllowed(EMAIL, SUB)).toBe(true)
    expect(data.get(KEY)).toBe(approved)
    expect(JSON.parse(data.get(BIND) ?? '{}')).toEqual({ sub: SUB })
    expect(await allowList.isAllowed(EMAIL, OTHER_SUB)).toBe(false)
  })

  it('a JSON value that is not an object is a plain record', async () => {
    data.set(KEY, '"approved"')
    expect(await allowList.isAllowed(EMAIL, SUB)).toBe(true)
    expect(data.get(KEY)).toBe('"approved"')
    expect(JSON.parse(data.get(BIND) ?? '{}')).toEqual({ sub: SUB })
  })

  it('a deleted approval stays deleted: the relay never writes an allow entry', async () => {
    data.set(KEY, 'approved')
    expect(await allowList.isAllowed(EMAIL, SUB)).toBe(true)
    writes.length = 0
    // The owner removes the approval and leaves the binding where it is.
    data.delete(KEY)
    expect(await allowList.isAllowed(EMAIL, SUB)).toBe(false)
    expect(data.has(KEY)).toBe(false)
    // Nothing at all was written, so the approval cannot come back from a later sign-in.
    expect(writes).toEqual([])
    expect(await allowList.isAllowed(EMAIL, SUB)).toBe(false)
  })

  it('a stale KV read never brings a deleted approval back', async () => {
    const mem = memoryKv()
    mem.data.set(KEY, 'approved')
    const list = createKvAllowList(mem.kv)
    expect(await list.isAllowed(EMAIL, SUB)).toBe(true)
    // The owner removes the approval and the binding, and the next read still answers from a cache.
    const fake = mem.kv as unknown as { get(key: string): Promise<string | null> }
    const liveGet = fake.get.bind(fake)
    mem.data.delete(KEY)
    mem.data.delete(BIND)
    mem.writes.length = 0
    fake.get = async (key: string) => (key === KEY ? 'approved' : liveGet(key))
    expect(await list.isAllowed(EMAIL, OTHER_SUB)).toBe(true)
    // The relay wrote the binding and never the approval, so the deletion stands once the cache clears.
    expect(mem.writes).not.toContain(KEY)
    expect(mem.data.has(KEY)).toBe(false)
    fake.get = liveGet
    expect(await list.isAllowed(EMAIL, OTHER_SUB)).toBe(false)
  })

  it('an address handed to another account needs a new approval', async () => {
    data.set(KEY, 'approved')
    expect(await allowList.isAllowed(EMAIL, SUB)).toBe(true)
    // The owner removes the approval and the binding, as the setup guide says when an address moves.
    data.delete(KEY)
    data.delete(BIND)
    writes.length = 0
    expect(await allowList.isAllowed(EMAIL, OTHER_SUB)).toBe(false)
    expect(writes).toEqual([])
    // Once the owner approves the address again, the next sign-in binds it to the new account.
    data.set(KEY, 'approved')
    expect(await allowList.isAllowed(EMAIL, OTHER_SUB)).toBe(true)
    expect(JSON.parse(data.get(BIND) ?? '{}')).toEqual({ sub: OTHER_SUB })
    expect(await allowList.isAllowed(EMAIL, SUB)).toBe(false)
  })

  it('a sub inside the approval still counts and wins over the binding', async () => {
    data.set(KEY, JSON.stringify({ value: 'approved', sub: SUB }))
    data.set(BIND, JSON.stringify({ sub: OTHER_SUB }))
    expect(await allowList.isAllowed(EMAIL, SUB)).toBe(true)
    expect(await allowList.isAllowed(EMAIL, OTHER_SUB)).toBe(false)
    expect(writes).toEqual([])
  })

  it('a binding that is not readable refuses everybody until the owner clears it', async () => {
    data.set(KEY, 'approved')
    data.set(BIND, 'not json {')
    expect(await allowList.isAllowed(EMAIL, SUB)).toBe(false)
    expect(writes).toEqual([])
  })

  it('a failed bind is thrown, never answered as allowed', async () => {
    const mem = memoryKv()
    mem.data.set(KEY, 'approved')
    mem.kv.put = async () => {
      throw new Error('kv write failed')
    }
    const failing = createKvAllowList(mem.kv)
    await expect(failing.isAllowed(EMAIL, SUB)).rejects.toThrow('kv write failed')
  })

  it('an unreachable KV is thrown, never answered as not approved', async () => {
    const mem = memoryKv()
    mem.kv.get = async () => {
      throw new Error('kv unreachable')
    }
    const failing = createKvAllowList(mem.kv)
    await expect(failing.isAllowed(EMAIL, SUB)).rejects.toThrow('kv unreachable')
  })

  it('never logs an email or a sub', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    )
    data.set(KEY, 'approved')
    await allowList.isAllowed(EMAIL, SUB)
    await allowList.isAllowed(EMAIL, OTHER_SUB)
    await allowList.isAllowed(OTHER, SUB)
    for (const spy of spies) {
      expect(spy).toHaveBeenCalledTimes(0)
      spy.mockRestore()
    }
  })
})
