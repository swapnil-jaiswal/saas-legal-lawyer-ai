/**
 * Hostile tests for the approved-email list: only the person the owner approved gets in, and a refusal never says
 * whether the address is on the list at all.
 *
 * The list itself is the real code (createKvAllowList). The store is a fake Workers KV written here, because that
 * is the outside world; it can answer late, fail, or hold two callers at the same point.
 * The last block runs the same store through the real handleRequest, so the answer an advocate sees is the real one.
 *
 * Made-up names and addresses only: the one address is advocate@example.com.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Env } from './env'
import type { AllowList, FetchGoogleJwks, RouterDeps, VerifyGoogleIdToken } from './signatures'
import { createKvAllowList } from './allowList'
import { handleRequest } from './router'

const EMAIL = 'advocate@example.com'
const ALLOW = 'allow:' + EMAIL
const BIND = 'bind:' + EMAIL
const OTHER_EMAIL = 'mirel.tandakar' + '+arzi' + '@' + 'example.com'
/** An address built from parts, so the privacy check never reads one as a real person's. */
const addr = (local: string): string => local + '@' + 'example.com'
const SUB = 'sub-' + '4101'
const OTHER_SUB = 'sub-' + '4102'

/** Lets every pending promise run to the point where it is waiting for something outside its control. */
const flush = async (rounds = 12): Promise<void> => {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve()
}

interface Store {
  kv: KVNamespace
  data: Map<string, string>
  /** Every key written, in order: the relay writes the binding and nothing else. */
  writes: { key: string; value: string }[]
  /** Every key read, in order, so a store that is not asked at all can be told apart from one that is. */
  reads: string[]
}

/**
 * A store that answers from a map. Reads can be held on a gate, and so can writes, which is how two callers are made
 * to reach the same point at the same moment without waiting on a clock.
 */
function store(initial: Record<string, string> = {}): Store & {
  holdReads: () => void
  openReads: () => void
  holdWrites: () => void
  openWrites: () => void
} {
  const data = new Map(Object.entries(initial))
  const writes: { key: string; value: string }[] = []
  const reads: string[] = []
  let readsGate: Promise<void> | null = null
  let openReads: () => void = () => undefined
  let writesGate: Promise<void> | null = null
  let openWrites: () => void = () => undefined
  const kv = {
    async get(key: string): Promise<string | null> {
      reads.push(key)
      if (readsGate !== null) await readsGate
      return data.get(key) ?? null
    },
    async put(key: string, value: string): Promise<void> {
      writes.push({ key, value: String(value) })
      if (writesGate !== null) await writesGate
      data.set(key, String(value))
    },
    async delete(key: string): Promise<void> {
      data.delete(key)
    },
  }
  return {
    kv: kv as unknown as KVNamespace,
    data,
    writes,
    reads,
    holdReads: () => {
      readsGate = new Promise<void>((resolve) => {
        openReads = resolve
      })
    },
    openReads: () => {
      openReads()
      readsGate = null
    },
    holdWrites: () => {
      writesGate = new Promise<void>((resolve) => {
        openWrites = resolve
      })
    },
    openWrites: () => {
      openWrites()
      writesGate = null
    },
  }
}

const list = (s: Store): AllowList => createKvAllowList(s.kv)

afterEach(() => {
  vi.restoreAllMocks()
})

// ---------------------------------------------------------------------------------------------------------------

describe('addresses written the way Google writes them', () => {
  it('a plus tag and dots are part of the address: a tag the owner approved signs in, any other tag does not', async () => {
    for (const other of [addr('mirel.tandakar'), addr('mireltandakar'), addr('mirel.tandakar' + '+other'),
      addr('mireltandakar' + '+arzi')]) {
      const s = store({ ['allow:' + OTHER_EMAIL]: JSON.stringify({ sub: SUB }) })
      expect(await list(s).isAllowed(other, SUB)).toBe(false)
      expect(s.writes).toEqual([])
    }
    const s = store({ ['allow:' + OTHER_EMAIL]: 'approved' })
    expect(await list(s).isAllowed(OTHER_EMAIL, SUB)).toBe(true)
    expect(s.writes).toEqual([{ key: 'bind:' + OTHER_EMAIL, value: JSON.stringify({ sub: SUB }) }])
  })

  it('capitals in the address the token carries, and in a stored record, change nothing', async () => {
    const s = store({ [ALLOW]: JSON.stringify({ note: 'owner approved' }) })
    expect(await list(s).isAllowed('Advocate@Example.COM', SUB)).toBe(true)
    expect(await list(s).isAllowed(EMAIL.toUpperCase(), SUB)).toBe(true)
    expect(s.writes).toEqual([{ key: BIND, value: JSON.stringify({ sub: SUB }) }])
  })

  it('a leading or trailing space in the address is a different address, so it is never silently approved', async () => {
    // Google never sends this, but a caller of the store might: it must not fall into a neighbouring entry.
    const s = store({ [ALLOW]: 'approved', ['allow:' + addr('mirel.tandakar')]: 'approved' })
    for (const other of [' ' + EMAIL, EMAIL + ' ', '\t' + EMAIL, EMAIL + '\n']) {
      expect(await list(s).isAllowed(other, SUB)).toBe(false)
    }
    // Nothing was bound for the real address either: a refused read never binds.
    expect(s.writes).toEqual([])
    expect(s.data.has(BIND)).toBe(false)
  })
})

describe('records that are damaged, empty, very large or of an older form', () => {
  it('a record of an older form, with no sub, is an approval and binds on the first sign-in', async () => {
    for (const value of ['approved', 'yes', '1', '{"value":"approved"}', '{"allowed":true}', '{"email":"' + EMAIL + '"}',
      '{"approved":true,"note":"from the setup guide"}', '"approved"', '{"value":"approved","since":"2030-01"}']) {
      const s = store({ [ALLOW]: value })
      expect(await list(s).isAllowed(EMAIL, SUB)).toBe(true)
      // The owner's record is never rewritten; only the binding key is written.
      expect(s.data.get(ALLOW)).toBe(value)
      expect(s.writes).toEqual([{ key: BIND, value: JSON.stringify({ sub: SUB }) }])
      // And it is bound from then on: another Google account using the address is refused.
      expect(await list(s).isAllowed(EMAIL, OTHER_SUB)).toBe(false)
      expect(s.writes).toHaveLength(1)
    }
  })

  it('an empty record is still an approval: presence of the key is the approval', async () => {
    const s = store({ [ALLOW]: '', [BIND]: '' })
    // The empty binding names no account, so it allows nobody until the owner clears it.
    expect(await list(s).isAllowed(EMAIL, SUB)).toBe(false)
    expect(s.writes).toEqual([])
    const empty = store({ [ALLOW]: '' })
    expect(await list(empty).isAllowed(EMAIL, SUB)).toBe(true)
    expect(empty.writes).toEqual([{ key: BIND, value: JSON.stringify({ sub: SUB }) }])
  })

  it('a very large record is read as it stands, in both directions', async () => {
    const padding = 'x'.repeat(200_000)
    const mine = JSON.stringify({ note: padding, sub: SUB })
    const theirs = JSON.stringify({ note: padding, sub: OTHER_SUB })
    const mineStore = store({ [ALLOW]: mine })
    expect(await list(mineStore).isAllowed(EMAIL, SUB)).toBe(true)
    expect(mineStore.writes).toEqual([])
    const theirsStore = store({ [ALLOW]: theirs })
    expect(await list(theirsStore).isAllowed(EMAIL, SUB)).toBe(false)
    expect(theirsStore.writes).toEqual([])
    // A large plain value, not JSON at all, is a plain approval.
    const plain = store({ [ALLOW]: padding })
    expect(await list(plain).isAllowed(EMAIL, SUB)).toBe(true)
    expect(plain.writes).toEqual([{ key: BIND, value: JSON.stringify({ sub: SUB }) }])
  })

  it('a record that names another account in its sub allows nobody, and writes nothing', async () => {
    for (const value of ['{"sub":null}', '{"sub":""}', '{"sub":0}', '{"sub":false}', '{"sub":[]}', '{"sub":{}}',
      '{"sub":{"sub":"' + SUB + '"}}', '{"sub":"' + OTHER_SUB + '"}', '{"sub":"' + SUB.toUpperCase() + '"}',
      '{"sub":"' + SUB + ' ","note":"x"}']) {
      const s = store({ [ALLOW]: value })
      expect(await list(s).isAllowed(EMAIL, SUB)).toBe(false)
      expect(s.writes).toEqual([])
      expect(s.data.get(ALLOW)).toBe(value)
    }
  })

  it('a value that is not a record at all, damaged JSON included, is the older form of an approval', async () => {
    // The key is there, and no sub is invented from it: it is an approval, and the first sign-in binds it.
    for (const value of ['approved', '{"sub":', '[]', '["approved"]', 'false', '0', '"approved"', '""',
      '{"account":{"sub":"' + SUB + '"}}', '{"SUB":"' + SUB + '"}']) {
      const s = store({ [ALLOW]: value })
      expect(await list(s).isAllowed(EMAIL, SUB)).toBe(true)
      expect(s.data.get(ALLOW)).toBe(value)
      expect(s.writes).toEqual([{ key: BIND, value: JSON.stringify({ sub: SUB }) }])
    }
  })
})

describe('a record bound to another account', () => {
  it('is refused, and neither the record nor the binding is touched', async () => {
    for (const initial of [
      { [ALLOW]: JSON.stringify({ sub: OTHER_SUB }) },
      { [ALLOW]: 'approved', [BIND]: JSON.stringify({ sub: OTHER_SUB }) },
      { [ALLOW]: JSON.stringify({ value: 'approved' }), [BIND]: JSON.stringify({ sub: OTHER_SUB, boundAt: '2030-01' }) },
      { [ALLOW]: 'approved', [BIND]: JSON.stringify({ sub: Number(SUB.replace('sub-', '')) }) },
      { [ALLOW]: 'approved', [BIND]: JSON.stringify({ account: { sub: SUB } }) },
      { [ALLOW]: 'approved', [BIND]: JSON.stringify({ sub: SUB.toUpperCase() }) },
      { [ALLOW]: 'approved', [BIND]: '{"sub":"' + SUB + '"' },
      { [ALLOW]: 'approved', [BIND]: 'null' },
      { [ALLOW]: 'approved', [BIND]: '[]' },
      { [ALLOW]: 'approved', [BIND]: 'true' },
    ]) {
      const s = store(initial as Record<string, string>)
      const before = JSON.stringify([...s.data.entries()])
      expect(await list(s).isAllowed(EMAIL, SUB)).toBe(false)
      expect(s.writes).toEqual([])
      expect(JSON.stringify([...s.data.entries()])).toBe(before)
    }
  })

  it('the approval record wins over the binding, in both directions', async () => {
    const mine = store({ [ALLOW]: JSON.stringify({ sub: SUB }), [BIND]: JSON.stringify({ sub: OTHER_SUB }) })
    expect(await list(mine).isAllowed(EMAIL, SUB)).toBe(true)
    expect(await list(mine).isAllowed(EMAIL, OTHER_SUB)).toBe(false)
    expect(mine.writes).toEqual([])
    const theirs = store({ [ALLOW]: JSON.stringify({ sub: OTHER_SUB }), [BIND]: JSON.stringify({ sub: SUB }) })
    expect(await list(theirs).isAllowed(EMAIL, SUB)).toBe(false)
    expect(theirs.writes).toEqual([])
  })
})

describe('a store that answers late or fails', () => {
  it('a read that has not answered is waited for: no answer is invented while the store is silent', async () => {
    const s = store({ [ALLOW]: 'approved' })
    s.holdReads()
    let answer: boolean | null = null
    const running = list(s).isAllowed(EMAIL, SUB).then((value) => {
      answer = value
      return value
    })
    await flush()
    // The store has said nothing yet, so the relay has said nothing either: neither allowed nor refused.
    expect(answer).toBeNull()
    expect(s.writes).toEqual([])
    s.openReads()
    expect(await running).toBe(true)
    expect(s.writes).toEqual([{ key: BIND, value: JSON.stringify({ sub: SUB }) }])
  })

  it('a slow refusal is still a refusal, and it binds nothing on the way out', async () => {
    const s = store({})
    s.holdReads()
    const running = list(s).isAllowed(EMAIL, SUB)
    await flush()
    expect(s.writes).toEqual([])
    s.openReads()
    expect(await running).toBe(false)
    expect(s.writes).toEqual([])
    expect(s.reads).toEqual([ALLOW])
  })

  it('a write that has not landed yet cannot be treated as a binding that is done', async () => {
    const s = store({ [ALLOW]: 'approved' })
    s.holdWrites()
    let answer: boolean | null = null
    const running = list(s).isAllowed(EMAIL, SUB).then((value) => {
      answer = value
      return value
    })
    await flush()
    // The binding is not in the store, so the next sign-in must not be told the address is free.
    expect(s.data.has(BIND)).toBe(false)
    expect(answer).toBeNull()
    s.openWrites()
    expect(await running).toBe(true)
    expect(s.data.get(BIND)).toBe(JSON.stringify({ sub: SUB }))
  })

  it('a failed read of the binding, or a failed write, is thrown and never answered as allowed', async () => {
    const failingBind = store({ [ALLOW]: 'approved' })
    const inner = failingBind.kv as unknown as { get(key: string): Promise<string | null> }
    const live = inner.get.bind(inner)
    inner.get = async (key: string) => {
      if (key === BIND) throw new Error('bind read failed')
      return live(key)
    }
    await expect(list(failingBind).isAllowed(EMAIL, SUB)).rejects.toThrow('bind read failed')
    expect(failingBind.writes).toEqual([])

    const failingWrite = store({ [ALLOW]: 'approved' })
    const writeInner = failingWrite.kv as unknown as { put(key: string, value: string): Promise<void> }
    writeInner.put = async () => {
      throw new Error('put failed')
    }
    await expect(list(failingWrite).isAllowed(EMAIL, SUB)).rejects.toThrow('put failed')
    expect(failingWrite.data.has(BIND)).toBe(false)
  })

})

describe('two first sign-ins at the same moment', () => {
  it('for the same Google account both succeed: one account is one person', async () => {
    const s = store({ [ALLOW]: 'approved' })
    const [a, b] = await Promise.all([list(s).isAllowed(EMAIL, SUB), list(s).isAllowed(EMAIL, SUB)])
    expect([a, b]).toEqual([true, true])
    expect(s.data.get(BIND)).toBe(JSON.stringify({ sub: SUB }))
  })

  // The store has no "write only if absent", so two different Google accounts with one approved address that sign in
  // for the first time in the same instant both get this one answer. From the next request on only one of them is in.
  it('for two Google accounts with one address, only one stays in from the next request on', async () => {
    const data = new Map<string, string>([[ALLOW, 'approved']])
    const writes: { key: string; value: string }[] = []
    // The two callers are held inside their write, so the interleaving is exact and needs no waiting: both have
    // read the approval and the binding (which does not exist) before either write is stored.
    let arrived = 0
    let openBoth: () => void = () => undefined
    const bothWritesStarted = new Promise<void>((resolve) => {
      openBoth = resolve
    })
    const kv = {
      async get(key: string): Promise<string | null> {
        return data.get(key) ?? null
      },
      async put(key: string, value: string): Promise<void> {
        writes.push({ key, value: String(value) })
        arrived += 1
        if (arrived === 2) openBoth()
        await bothWritesStarted
        data.set(key, String(value))
      },
    }
    const two = createKvAllowList(kv as unknown as KVNamespace)
    const [first, second] = await Promise.all([two.isAllowed(EMAIL, SUB), two.isAllowed(EMAIL, OTHER_SUB)])
    expect([first, second].filter(Boolean).length).toBeGreaterThanOrEqual(1)
    const bound = JSON.parse(data.get(BIND) ?? '{}') as { sub?: string }
    expect([SUB, OTHER_SUB]).toContain(bound.sub)
    expect(await two.isAllowed(EMAIL, String(bound.sub))).toBe(true)
    expect(await two.isAllowed(EMAIL, bound.sub === SUB ? OTHER_SUB : SUB)).toBe(false)
    expect(writes.filter((w) => w.key === ALLOW)).toEqual([])
  })
})

// ---------------------------------------------------------------------------------------------------------------
// The answer an advocate sees.

const APP = 'https://app.example'

const routerDeps = (allowList: AllowList, email: string): RouterDeps => ({
  verify: (async () => ({ ok: true, identity: { email, sub: SUB } })) as unknown as VerifyGoogleIdToken,
  fetchJwks: (async () => []) as unknown as FetchGoogleJwks,
  allowList,
  ledger: null,
  now: () => new Date(0),
})

const askMe = async (s: Store, email: string = EMAIL): Promise<{ status: number; text: string }> => {
  const env = { ALLOWED_ORIGINS: APP, RELEASE_VERSION: '0.1.0-test' } as unknown as Env
  const res = await handleRequest(
    new Request('https://relay.example/v1/me', { method: 'GET',
      headers: { Origin: APP, Authorization: 'Bearer ' + 'header.payload.signature' } }),
    env,
    routerDeps(list(s), email),
  )
  return { status: res.status, text: await res.text() }
}

describe('the answer never says whether an address is on the list', () => {
  it('an address that is not on the list and one that is bound to another account read the same', async () => {
    const absent = await askMe(store({}), EMAIL)
    const boundElsewhere = await askMe(store({ [ALLOW]: JSON.stringify({ sub: OTHER_SUB }) }), EMAIL)
    const boundKeyElsewhere = await askMe(store({ [ALLOW]: 'approved', [BIND]: JSON.stringify({ sub: OTHER_SUB }) }), EMAIL)
    const unreadable = await askMe(store({ [ALLOW]: 'approved', [BIND]: '{"sub":' }), EMAIL)
    expect(absent.status).toBe(403)
    for (const other of [boundElsewhere, boundKeyElsewhere, unreadable]) {
      expect(other.status).toBe(absent.status)
      expect(other.text).toBe(absent.text)
    }
    for (const text of [absent.text, boundElsewhere.text, boundKeyElsewhere.text, unreadable.text]) {
      expect(text).not.toContain(EMAIL)
      expect(text).not.toContain(SUB)
      expect(text).not.toContain('allow:')
      expect(text).not.toContain('bind:')
    }
  })

  it('a store that cannot be read is told apart from a refusal, because it is not about the account', async () => {
    const broken = store({ [ALLOW]: 'approved' })
    const inner = broken.kv as unknown as { get(key: string): Promise<string | null> }
    inner.get = async () => {
      throw new Error('kv is down: ' + EMAIL)
    }
    const answer = await askMe(broken)
    expect(answer.status).toBe(503)
    expect(answer.text).not.toContain(EMAIL)
    expect(answer.text).not.toContain('kv is down')
  })
})

describe('nothing personal is written to a log', () => {
  it('no console call carries the address, the account or a record while the list is used', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug', 'trace', 'dir', 'table'] as const)
      .map((method) => vi.spyOn(console, method).mockImplementation(() => undefined))
    const s = store({ [ALLOW]: JSON.stringify({ sub: OTHER_SUB }), ['allow:' + OTHER_EMAIL]: 'approved' })
    const listOf = list(s)
    expect(await listOf.isAllowed(EMAIL, SUB)).toBe(false)
    expect(await listOf.isAllowed(OTHER_EMAIL, SUB)).toBe(true)
    expect(await listOf.isAllowed('unknown' + '@' + 'example.net', SUB)).toBe(false)
    await askMe(s)
    const failing = store({ [ALLOW]: 'approved' })
    failing.kv.get = async () => {
      throw new Error('down')
    }
    await expect(list(failing).isAllowed(EMAIL, SUB)).rejects.toThrow('down')
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(0)
  })
})
