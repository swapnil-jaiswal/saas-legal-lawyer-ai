import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Jwk } from './signatures'

const NOW_MS = Date.UTC(2030, 0, 15, 12, 0, 0)
const NOW_S = Math.floor(NOW_MS / 1000)
const CLIENT_ID = 'client-1.apps.example'
const MINUTE = 60_000
const HOUR = 60 * MINUTE

let jwk: Jwk
let privateKey: CryptoKey

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair
  privateKey = pair.privateKey
  const pub = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as { n: string; e: string }
  jwk = { kty: 'RSA', kid: 'k1', n: pub.n, e: pub.e, alg: 'RS256', use: 'sig' }
})

/** A token naming one key id, signed by the key the published set holds under it. */
async function sign(kid: string): Promise<string> {
  const header = b64urlJson({ alg: 'RS256', kid, typ: 'JWT' })
  const payload = b64urlJson({
    iss: 'https://accounts.google.com',
    aud: CLIENT_ID,
    sub: '1234',
    email: 'Advocate@Example.com',
    email_verified: true,
    iat: NOW_S - 60,
    exp: NOW_S + 3600,
  })
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, encoder.encode(header + '.' + payload))
  return `${header}.${payload}.${b64url(new Uint8Array(signature))}`
}

const certs = (cacheControl = 'public, max-age=3600', keys: Jwk[] = [jwk]): Response =>
  new Response(JSON.stringify({ keys: keys.map((k) => ({ ...k })) }), { status: 200, headers: { 'cache-control': cacheControl } })

/** Stubs global fetch, counts the calls, and lets the test answer each one. */
function stubCerts(answer: (call: number) => Response): { calls: number } {
  const counter = { calls: 0 }
  vi.stubGlobal('fetch', async () => {
    counter.calls += 1
    return answer(counter.calls)
  })
  return counter
}

/** A fresh module, so the key cache starts empty. */
async function freshSource(): Promise<(refresh?: boolean) => Promise<Jwk[]>> {
  vi.resetModules()
  const module = await import('./auth')
  return module.fetchGoogleJwks
}

const encoder = new TextEncoder()
const b64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const b64urlJson = (value: unknown): string => b64url(encoder.encode(JSON.stringify(value)))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW_MS)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('fetchGoogleJwks', () => {
  it('keeps the keys for the max-age of the answer', async () => {
    const counter = stubCerts(() => certs('public, max-age=3600'))
    const fetchJwks = await freshSource()
    const first = await fetchJwks()
    vi.setSystemTime(NOW_MS + HOUR - 1000)
    expect(await fetchJwks()).toEqual(first)
    expect(counter.calls).toBe(1)
  })

  it('fetches again once the max-age has passed', async () => {
    const counter = stubCerts(() => certs('public, max-age=3600'))
    const fetchJwks = await freshSource()
    await fetchJwks()
    vi.setSystemTime(NOW_MS + HOUR)
    await fetchJwks()
    expect(counter.calls).toBe(2)
  })

  it('keeps the keys no longer than six hours', async () => {
    const counter = stubCerts(() => certs('public, max-age=86400'))
    const fetchJwks = await freshSource()
    await fetchJwks()
    vi.setSystemTime(NOW_MS + 6 * HOUR - 1000)
    await fetchJwks()
    expect(counter.calls).toBe(1)
    vi.setSystemTime(NOW_MS + 6 * HOUR)
    await fetchJwks()
    expect(counter.calls).toBe(2)
  })

  it('keeps the keys at least five minutes', async () => {
    const counter = stubCerts(() => certs('public, max-age=1'))
    const fetchJwks = await freshSource()
    await fetchJwks()
    vi.setSystemTime(NOW_MS + 5 * MINUTE - 1000)
    await fetchJwks()
    expect(counter.calls).toBe(1)
    vi.setSystemTime(NOW_MS + 5 * MINUTE)
    await fetchJwks()
    expect(counter.calls).toBe(2)
  })

  it('keeps the keys five minutes when the answer gives no max-age', async () => {
    const counter = stubCerts(() => certs('no-cache'))
    const fetchJwks = await freshSource()
    await fetchJwks()
    vi.setSystemTime(NOW_MS + 5 * MINUTE - 1000)
    await fetchJwks()
    expect(counter.calls).toBe(1)
    vi.setSystemTime(NOW_MS + 5 * MINUTE)
    await fetchJwks()
    expect(counter.calls).toBe(2)
  })

  it('an unknown key id asks for a new set at once, but never twice within a minute', async () => {
    const counter = stubCerts(() => certs('public, max-age=3600'))
    const fetchJwks = await freshSource()
    await fetchJwks()
    // Straight after that fetch the keys in hand are current, so the same set is not asked for again.
    await fetchJwks(true)
    expect(counter.calls).toBe(1)
    // A key id that is unknown two minutes later is asked for straight away.
    vi.setSystemTime(NOW_MS + 2 * MINUTE)
    await fetchJwks(true)
    expect(counter.calls).toBe(2)
    await fetchJwks(true)
    expect(counter.calls).toBe(2)
    vi.setSystemTime(NOW_MS + 3 * MINUTE)
    await fetchJwks(true)
    expect(counter.calls).toBe(3)
  })

  it('a failed refresh uses the keys still valid', async () => {
    stubCerts((call) => {
      if (call === 1) return certs('public, max-age=3600')
      throw new Error('network down')
    })
    const fetchJwks = await freshSource()
    const keys = await fetchJwks()
    vi.setSystemTime(NOW_MS + 2 * MINUTE)
    expect(await fetchJwks(true)).toEqual(keys)
  })

  it('a failed fetch with no keys in hand rejects', async () => {
    stubCerts(() => {
      throw new Error('network down')
    })
    const fetchJwks = await freshSource()
    await expect(fetchJwks()).rejects.toThrow()
  })

  it('a malformed key in the set is dropped and the others still work', async () => {
    stubCerts(() =>
      certs('public, max-age=3600', [
        { kty: 'RSA', kid: 'k0', n: 'AAAA', e: 'AQAB', alg: 'RS256', use: 'sig' },
        { kty: 'RSA', kid: 'k2', n: jwk.n, e: 'Ag', alg: 'RS256', use: 'sig' },
        jwk,
      ]),
    )
    const fetchJwks = await freshSource()
    const keys = await fetchJwks()
    expect(keys.map((key) => key.kid)).toEqual(['k1'])
  })

  it('the key id that is unusable answers as an outage, not as an unknown key', async () => {
    stubCerts(() =>
      certs('public, max-age=3600', [
        { kty: 'RSA', kid: 'k2', n: jwk.n, e: 'Ag', alg: 'RS256', use: 'sig' },
        jwk,
      ]),
    )
    const module = await (async () => {
      vi.resetModules()
      return import('./auth')
    })()
    const fetchJwks = module.fetchGoogleJwks
    const token = b64urlJson({ alg: 'RS256', kid: 'k2', typ: 'JWT' }) + '.' + b64urlJson({ sub: '1234' }) + '.c2ln'
    const result = await module.verifyGoogleIdToken(token, {
      clientId: 'client-1.apps.example',
      nowMs: () => NOW_MS,
      fetchJwks,
    })
    expect(result).toEqual({ ok: false, reason: 'keys_unavailable' })
  })

  it('a fetch that never ends holds up only the request that started it', async () => {
    // A cancelled request leaves its fetch unfinished for good. Every later sign-in must still get the keys.
    const calls = { count: 0 }
    vi.stubGlobal('fetch', () => {
      calls.count += 1
      return calls.count === 1 ? new Promise<Response>(() => undefined) : Promise.resolve(certs())
    })
    const fetchJwks = await freshSource()
    void fetchJwks()
    expect((await fetchJwks()).map((key) => key.kid)).toEqual(['k1'])
    vi.setSystemTime(NOW_MS + 2 * HOUR)
    expect((await fetchJwks()).map((key) => key.kid)).toEqual(['k1'])
    expect(calls.count).toBe(3)
  })

  it('a refresh that never ends does not stop the next refresh', async () => {
    const rotated: Jwk = { ...jwk, kid: 'k2' }
    const calls = { count: 0 }
    vi.stubGlobal('fetch', () => {
      calls.count += 1
      if (calls.count === 2) return new Promise<Response>(() => undefined)
      return Promise.resolve(calls.count === 1 ? certs() : certs('public, max-age=3600', [rotated]))
    })
    const fetchJwks = await freshSource()
    await fetchJwks()
    vi.setSystemTime(NOW_MS + 2 * MINUTE)
    void fetchJwks(true)
    expect((await fetchJwks(true)).map((key) => key.kid)).toEqual(['k2'])
  })

  it('with no keys in hand a failure is tried again after five seconds, not sooner', async () => {
    const counter = stubCerts((call) => {
      if (call === 1) throw new Error('network down')
      return certs()
    })
    const fetchJwks = await freshSource()
    await expect(fetchJwks()).rejects.toThrow()
    vi.setSystemTime(NOW_MS + 4_999)
    await expect(fetchJwks()).rejects.toThrow('google_jwks_throttled')
    expect(counter.calls).toBe(1)
    vi.setSystemTime(NOW_MS + 5_000)
    expect((await fetchJwks()).map((key) => key.kid)).toEqual(['k1'])
    expect(counter.calls).toBe(2)
  })

  it('a failed fetch uses the keys another request brought in meanwhile', async () => {
    let failFirst: (error: Error) => void = () => undefined
    const calls = { count: 0 }
    vi.stubGlobal('fetch', () => {
      calls.count += 1
      return calls.count === 1
        ? new Promise<Response>((_resolve, reject) => { failFirst = reject })
        : Promise.resolve(certs())
    })
    const fetchJwks = await freshSource()
    const first = fetchJwks()
    const second = await fetchJwks()
    failFirst(new Error('network down'))
    expect(await first).toBe(second)
  })

  it('a failure counts from its end: a fetch that hangs for eight seconds is not tried again at once', async () => {
    const counter = stubCerts((call) => {
      if (call > 1) return certs()
      vi.setSystemTime(NOW_MS + 8_000)
      throw new Error('timed out')
    })
    const fetchJwks = await freshSource()
    await expect(fetchJwks()).rejects.toThrow('timed out')
    vi.setSystemTime(NOW_MS + 12_999)
    await expect(fetchJwks()).rejects.toThrow('google_jwks_throttled')
    expect(counter.calls).toBe(1)
    vi.setSystemTime(NOW_MS + 13_000)
    expect(await fetchJwks()).toHaveLength(1)
  })

  it('a rotated key id is looked for again five seconds after a failed refresh, not a minute', async () => {
    const rotated: Jwk = { ...jwk, kid: 'k2' }
    const counter = stubCerts((call) => {
      if (call === 2) throw new Error('network down')
      return call === 1 ? certs() : certs('public, max-age=3600', [rotated])
    })
    const fetchJwks = await freshSource()
    const held = await fetchJwks()
    vi.setSystemTime(NOW_MS + 2 * MINUTE)
    expect(await fetchJwks(true)).toBe(held)
    vi.setSystemTime(NOW_MS + 2 * MINUTE + 4_999)
    expect(await fetchJwks(true)).toBe(held)
    expect(counter.calls).toBe(2)
    vi.setSystemTime(NOW_MS + 2 * MINUTE + 5_000)
    expect((await fetchJwks(true)).map((key) => key.kid)).toEqual(['k2'])
  })

  it('a failed refresh does not hand out keys that ran out while it was running', async () => {
    stubCerts((call) => {
      if (call === 1) return certs('public, max-age=3600')
      vi.setSystemTime(NOW_MS + HOUR + 1000)
      throw new Error('network down')
    })
    const fetchJwks = await freshSource()
    await fetchJwks()
    vi.setSystemTime(NOW_MS + HOUR - 1000)
    await expect(fetchJwks(true)).rejects.toThrow('network down')
  })

  it('a burst starts three fetches at most, and everyone gets the keys', async () => {
    const calls = { count: 0 }
    vi.stubGlobal('fetch', async () => {
      calls.count += 1
      await new Promise((resolve) => setTimeout(resolve, 20))
      return certs()
    })
    const fetchJwks = await freshSource()
    const answers = await Promise.all(Array.from({ length: 50 }, () => fetchJwks()))
    expect(calls.count).toBe(3)
    expect(answers.every((keys) => keys[0]?.kid === 'k1')).toBe(true)
  })

  it('a burst that fails is refused, and does not start more fetches', async () => {
    const calls = { count: 0 }
    vi.stubGlobal('fetch', async () => {
      calls.count += 1
      await new Promise((resolve) => setTimeout(resolve, 20))
      throw new Error('network down')
    })
    const fetchJwks = await freshSource()
    const answers = await Promise.allSettled(Array.from({ length: 50 }, () => fetchJwks()))
    expect(calls.count).toBe(3)
    expect(answers.every((answer) => answer.status === 'rejected')).toBe(true)
  })

  it('fetches that never end stop counting after the time limit', async () => {
    const calls = { count: 0 }
    vi.stubGlobal('fetch', () => {
      calls.count += 1
      return calls.count <= 3 ? new Promise<Response>(() => undefined) : Promise.resolve(certs())
    })
    const fetchJwks = await freshSource()
    for (let i = 0; i < 3; i += 1) void fetchJwks()
    await expect(fetchJwks()).rejects.toThrow('google_jwks_throttled')
    expect(calls.count).toBe(3)
    vi.setSystemTime(NOW_MS + 8_000)
    expect((await fetchJwks()).map((key) => key.kid)).toEqual(['k1'])
  })

  it('an older answer that arrives late does not replace a newer one', async () => {
    const rotated: Jwk = { ...jwk, kid: 'k2' }
    let answerFirst: (response: Response) => void = () => undefined
    const calls = { count: 0 }
    vi.stubGlobal('fetch', () => {
      calls.count += 1
      return calls.count === 1
        ? new Promise<Response>((resolve) => { answerFirst = resolve })
        : Promise.resolve(certs('public, max-age=3600', [rotated]))
    })
    const fetchJwks = await freshSource()
    const first = fetchJwks()
    const second = await fetchJwks()
    answerFirst(certs())
    expect(await first).toBe(second)
    expect((await fetchJwks()).map((key) => key.kid)).toEqual(['k2'])
  })

  it('the fetch ends after eight seconds, also while the body is still arriving', async () => {
    const limit = new AbortController()
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal)
    try {
      vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
        const body = new ReadableStream({
          start(controller) {
            init?.signal?.addEventListener('abort', () => controller.error(new Error('aborted')))
          },
        })
        setTimeout(() => limit.abort(), 5)
        return new Response(body, { status: 200 })
      })
      const fetchJwks = await freshSource()
      await expect(fetchJwks()).rejects.toThrow('google_jwks_invalid')
      expect(timeout).toHaveBeenCalledWith(8_000)
      await expect(fetchJwks()).rejects.toThrow('google_jwks_throttled')
    } finally {
      timeout.mockRestore()
    }
  })

  it('two callers with a just-rotated key id both get the new set, with keys already in hand', async () => {
    // Google has just published a new key id, so both callers hold the same valid token for it. The set in
    // hand is still inside its max-age, which must not be handed back to a caller that needs the new set.
    const rotated: Jwk = { ...jwk, kid: 'k2' }
    const calls = { count: 0 }
    vi.stubGlobal('fetch', async () => {
      calls.count += 1
      if (calls.count === 1) return certs('public, max-age=3600')
      // Slow enough that the second caller reaches its refresh while this one is still running.
      await new Promise((resolve) => setTimeout(resolve, 20))
      return certs('public, max-age=3600', [rotated])
    })
    const module = await (async () => {
      vi.resetModules()
      return import('./auth')
    })()
    // Warmed cache: the set holding k1, and its max-age has a while to run.
    await module.fetchGoogleJwks()
    // Past the minute since the last attempt, so a refresh may ask Google again.
    vi.setSystemTime(NOW_MS + 2 * MINUTE)
    const token = await sign('k2')
    const deps = { clientId: CLIENT_ID, nowMs: () => NOW_MS, fetchJwks: module.fetchGoogleJwks }
    const [first, second] = await Promise.all([
      module.verifyGoogleIdToken(token, deps),
      module.verifyGoogleIdToken(token, deps),
    ])
    // Decision (admin page v1, P5): the verified identity now carries the token's iatSec beside email and sub,
    // because the admin gate needs the token's iat for the nonce's iat check.
    expect(first).toEqual({ ok: true, identity: { email: 'advocate@example.com', sub: '1234', iatSec: NOW_S - 60 } })
    expect(second).toEqual(first)
    // The warm fetch, and one refresh for each caller: a running fetch is never awaited by another request.
    expect(calls.count).toBe(3)
  })
})
