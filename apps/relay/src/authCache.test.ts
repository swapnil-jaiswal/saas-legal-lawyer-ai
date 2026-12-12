import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Jwk } from './signatures'

const NOW_MS = Date.UTC(2030, 0, 15, 12, 0, 0)
const MINUTE = 60_000
const HOUR = 60 * MINUTE

let jwk: Jwk

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair
  const pub = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as { n: string; e: string }
  jwk = { kty: 'RSA', kid: 'k1', n: pub.n, e: pub.e, alg: 'RS256', use: 'sig' }
})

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
const b64urlJson = (value: unknown): string =>
  btoa(String.fromCharCode(...encoder.encode(JSON.stringify(value)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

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

  it('a caller that arrives while a fetch is running shares that fetch', async () => {
    const counter = stubCerts(() => certs('public, max-age=3600'))
    const fetchJwks = await freshSource()
    const [first, second] = await Promise.all([fetchJwks(), fetchJwks()])
    expect(second).toEqual(first)
    expect(counter.calls).toBe(1)
  })
})
