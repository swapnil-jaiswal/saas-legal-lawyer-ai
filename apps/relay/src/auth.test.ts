import { beforeAll, describe, expect, it } from 'vitest'
import type { Jwk, VerifyDeps } from './signatures'
import { verifyGoogleIdToken } from './auth'

const CLIENT_ID = 'client-1.apps.example'
const NOW_MS = Date.UTC(2030, 0, 15, 12, 0, 0)
const NOW_S = Math.floor(NOW_MS / 1000)

const enc = new TextEncoder()

function b64url(bytes: Uint8Array): string {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const b64urlJson = (value: unknown): string => b64url(enc.encode(JSON.stringify(value)))

let privateKey: CryptoKey
let jwk: Jwk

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

const claims = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  iss: 'https://accounts.google.com',
  aud: CLIENT_ID,
  sub: '1234',
  email: 'Advocate@Example.com',
  email_verified: true,
  iat: NOW_S - 60,
  exp: NOW_S + 3600,
  ...over,
})

async function sign(payload: Record<string, unknown>, header: Record<string, unknown> = { alg: 'RS256', kid: 'k1', typ: 'JWT' }): Promise<string> {
  const input = b64urlJson(header) + '.' + b64urlJson(payload)
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, enc.encode(input))
  return input + '.' + b64url(new Uint8Array(sig))
}

const deps = (): VerifyDeps => ({ clientId: CLIENT_ID, nowMs: () => NOW_MS, fetchJwks: async () => [jwk] })

describe('verifyGoogleIdToken', () => {
  it('valid', async () => {
    // Decision (admin page v1, P5): the verified identity carries the token's iat in seconds (and its nonce when it
    // has one) for the admin gate; the claims here have iat NOW_S - 60 and no nonce.
    expect(await verifyGoogleIdToken(await sign(claims()), deps()))
      .toEqual({ ok: true, identity: { email: 'advocate@example.com', sub: '1234', iatSec: NOW_S - 60 } })
  })

  it('passes the nonce and the iat on for the admin gate', async () => {
    // Decision (admin page v1, P5): the admin gate needs both claims, so the verifier hands them over when present.
    expect(await verifyGoogleIdToken(await sign(claims({ nonce: 'nonce-1' })), deps()))
      .toEqual({ ok: true, identity: { email: 'advocate@example.com', sub: '1234', nonce: 'nonce-1', iatSec: NOW_S - 60 } })
  })

  it('leaves out a nonce or an iat that is missing or not the right type', async () => {
    const noNonce = await verifyGoogleIdToken(await sign(claims({ iat: 'soon' })), deps())
    expect(noNonce).toEqual({ ok: true, identity: { email: 'advocate@example.com', sub: '1234' } })
    const badNonce = await verifyGoogleIdToken(await sign(claims({ nonce: 7 })), deps())
    expect(badNonce).toEqual({ ok: true, identity: { email: 'advocate@example.com', sub: '1234', iatSec: NOW_S - 60 } })
  })

  it('missing', async () => {
    expect(await verifyGoogleIdToken(null, deps())).toEqual({ ok: false, reason: 'missing' })
  })

  it('malformed', async () => {
    expect(await verifyGoogleIdToken('abc', deps())).toEqual({ ok: false, reason: 'malformed' })
  })

  it('bad signature', async () => {
    const [h, , s] = (await sign(claims())).split('.')
    const tampered = h + '.' + b64urlJson(claims({ sub: '9999' })) + '.' + s
    expect(await verifyGoogleIdToken(tampered, deps())).toEqual({ ok: false, reason: 'bad_signature' })
  })

  it('unknown kid', async () => {
    const token = await sign(claims(), { alg: 'RS256', kid: 'k9', typ: 'JWT' })
    expect(await verifyGoogleIdToken(token, deps())).toEqual({ ok: false, reason: 'unknown_kid' })
  })

  it('expired', async () => {
    expect(await verifyGoogleIdToken(await sign(claims({ exp: NOW_S - 1 })), deps())).toEqual({ ok: false, reason: 'expired' })
  })

  it('refused in the very second it expires', async () => {
    expect(await verifyGoogleIdToken(await sign(claims({ exp: NOW_S })), deps())).toEqual({ ok: false, reason: 'expired' })
  })

  it('wrong audience', async () => {
    expect(await verifyGoogleIdToken(await sign(claims({ aud: 'other' })), deps())).toEqual({ ok: false, reason: 'wrong_audience' })
  })

  it('wrong issuer', async () => {
    expect(await verifyGoogleIdToken(await sign(claims({ iss: 'https://evil.example' })), deps()))
      .toEqual({ ok: false, reason: 'wrong_issuer' })
  })

  it('accounts.google.com issuer', async () => {
    const result = await verifyGoogleIdToken(await sign(claims({ iss: 'accounts.google.com' })), deps())
    expect(result.ok).toBe(true)
  })

  it('email unverified', async () => {
    expect(await verifyGoogleIdToken(await sign(claims({ email_verified: false })), deps()))
      .toEqual({ ok: false, reason: 'email_unverified' })
  })

  it('keys unavailable', async () => {
    const failing: VerifyDeps = { ...deps(), fetchJwks: async () => { throw new Error('network down') } }
    expect(await verifyGoogleIdToken(await sign(claims()), failing)).toEqual({ ok: false, reason: 'keys_unavailable' })
  })

  it('a malformed matching key is keys_unavailable, not bad_signature', async () => {
    const short: Jwk = { kty: 'RSA', kid: 'k1', n: 'AAAA', e: 'AQAB', alg: 'RS256', use: 'sig' }
    const broken: VerifyDeps = { ...deps(), fetchJwks: async () => [short] }
    expect(await verifyGoogleIdToken(await sign(claims()), broken)).toEqual({ ok: false, reason: 'keys_unavailable' })
  })

  it('an unknown key id asks for a fresh key set at once', async () => {
    const calls: boolean[] = []
    const rotated: VerifyDeps = {
      ...deps(),
      fetchJwks: async (refresh?: boolean) => {
        calls.push(refresh === true)
        return refresh === true ? [{ ...jwk, kid: 'k9' }] : [jwk]
      },
    }
    const token = await sign(claims(), { alg: 'RS256', kid: 'k9', typ: 'JWT' })
    expect(await verifyGoogleIdToken(token, rotated)).toMatchObject({ ok: true })
    expect(calls).toEqual([false, true])
  })

  it('a key set that cannot be fetched again is an outage, never an unknown key id', async () => {
    const calls: boolean[] = []
    const failing: VerifyDeps = {
      ...deps(),
      fetchJwks: async (refresh?: boolean) => {
        calls.push(refresh === true)
        if (refresh === true) throw new Error('network down')
        return [jwk]
      },
    }
    const token = await sign(claims(), { alg: 'RS256', kid: 'k9', typ: 'JWT' })
    expect(await verifyGoogleIdToken(token, failing)).toEqual({ ok: false, reason: 'keys_unavailable' })
    expect(calls).toEqual([false, true])
  })

  it('a key id that could not be looked for again is an outage', async () => {
    // The source answered the refresh from the keys it already held: no new set arrived, so nothing is known.
    const held: Jwk[] = [jwk]
    const calls: boolean[] = []
    const throttled: VerifyDeps = {
      ...deps(),
      fetchJwks: async (refresh?: boolean) => {
        calls.push(refresh === true)
        return held
      },
    }
    const token = await sign(claims(), { alg: 'RS256', kid: 'k9', typ: 'JWT' })
    expect(await verifyGoogleIdToken(token, throttled)).toEqual({ ok: false, reason: 'keys_unavailable' })
    expect(calls).toEqual([false, true])
  })

  it('a fresh set without the key id leaves it unknown', async () => {
    // A new set that really was fetched and does not hold the key id: the token names a key Google has not published.
    const calls: boolean[] = []
    const rotated: VerifyDeps = {
      ...deps(),
      fetchJwks: async (refresh?: boolean) => {
        calls.push(refresh === true)
        return refresh === true ? [{ ...jwk, kid: 'k2' }] : [{ ...jwk, kid: 'k1' }]
      },
    }
    const token = await sign(claims(), { alg: 'RS256', kid: 'k9', typ: 'JWT' })
    expect(await verifyGoogleIdToken(token, rotated)).toEqual({ ok: false, reason: 'unknown_kid' })
    expect(calls).toEqual([false, true])
  })

  it('a zero or an even exponent is unusable, not a bad signature', async () => {
    for (const e of ['AA', 'Ag', '']) {
      const token = await sign(claims())
      const broken: VerifyDeps = { ...deps(), fetchJwks: async () => [{ ...jwk, e }] }
      expect(await verifyGoogleIdToken(token, broken)).toEqual({ ok: false, reason: 'keys_unavailable' })
    }
  })

  it('an unusable key under another key id does not refuse the usable one', async () => {
    const other: Jwk = { kty: 'RSA', kid: 'k0', n: 'AAAA', e: 'AQAB', alg: 'RS256', use: 'sig' }
    const mixed: VerifyDeps = { ...deps(), fetchJwks: async () => [other, jwk] }
    expect(await verifyGoogleIdToken(await sign(claims()), mixed)).toMatchObject({ ok: true })
  })

  it('alg none', async () => {
    const token = b64urlJson({ alg: 'none', kid: 'k1', typ: 'JWT' }) + '.' + b64urlJson(claims()) + '.'
    expect(await verifyGoogleIdToken(token, deps())).toEqual({ ok: false, reason: 'malformed' })
  })
})
