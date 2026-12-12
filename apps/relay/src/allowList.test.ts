import { beforeEach, describe, expect, it } from 'vitest'
import type { AllowList } from './signatures'
import { createKvAllowList } from './allowList'

const OTHER = 'other' + '@' + 'example.org'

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
    data.set('allow:advocate@example.com', '1')
    expect(await allowList.isAllowed('Advocate@Example.com')).toBe(true)
    expect(await allowList.isAllowed('advocate@example.com')).toBe(true)
  })

  it('not allowed', async () => {
    data.set('allow:advocate@example.com', '1')
    expect(await allowList.isAllowed(OTHER)).toBe(false)
  })

  it('empty list allows nobody', async () => {
    expect(await allowList.isAllowed('advocate@example.com')).toBe(false)
  })

  it('reads only, never writes', async () => {
    data.set('allow:advocate@example.com', '1')
    await allowList.isAllowed('advocate@example.com')
    await allowList.isAllowed(OTHER)
    expect(writes).toEqual([])
  })

  it('only isAllowed: no usage or spend in KV', () => {
    for (const name of ['getUsage', 'recordDraft', 'releaseDraft', 'recordSummaryReview', 'addIkSpend', 'claim']) {
      expect(name in allowList).toBe(false)
    }
  })
})
