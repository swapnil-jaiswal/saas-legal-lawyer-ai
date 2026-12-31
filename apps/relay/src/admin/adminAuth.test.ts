// Admin page v1, piece P5 and fixes AF1, AF4: the gate of every /v1/admin/* path (admin/adminAuth.ts). Every
// failure is 404 not_found. Admin is off unless ADMIN_GOOGLE_CLIENT_ID and ADMIN_NONCE_SECRET are both set; the
// admin: key is the check after a token verifies and costs no KV call on /nonce. The nonce is stateless and verified
// with its HMAC (age is the DO's first-bind rule).
import { describe, expect, it, vi } from 'vitest'
import type { Env } from '../env'
import type { AdminAuthDeps, AdminGate, AdminOperation } from '../signaturesAdmin'
import type { VerifiedIdentity, VerifyGoogleIdToken } from '../signatures'
import { checkAdmin } from './adminAuth'
import { issueAdminNonce } from './adminNonce'

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const CLIENT_ID = 'admin-client-1.apps.example'
const ADMIN_EMAIL = ('admin' + '@' + 'example.com')
const ADMIN_SUB = 'admin-sub-1'
const NOW_MS = Date.UTC(2030, 0, 15, 12, 0, 0)
const NOW_S = NOW_MS / 1000
const ISSUED_MS = NOW_MS - 60_000
const IAT_S = NOW_S - 30
const NONCE_KEY = 'fake-secret-1'
const OTHER_KEY = 'fake-secret-2'
const KEYS_DOWN = 'keys-down'

const limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}

const envWith = (over: Partial<Env> = {}): Env => ({
  ARZI_KV: {} as KVNamespace,
  USAGE_LEDGER: {} as DurableObjectNamespace,
  GOOGLE_CLIENT_ID: 'client-1.apps.example',
  ADMIN_GOOGLE_CLIENT_ID: CLIENT_ID,
  ADMIN_NONCE_SECRET: 'fake-secret-1',
  ALLOWED_ORIGINS: ORIGIN,
  LIMITS_JSON: JSON.stringify(limits),
  RELEASE_VERSION: '0.1.0-test',
  ...over,
})

const enc = new TextEncoder()

function b64url(bytes: Uint8Array): string {
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const b64urlJson = (value: unknown): string => b64url(enc.encode(JSON.stringify(value)))

function decodeJson(segment: string): Record<string, unknown> {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
  const binary = atob(padded)
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
  return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>
}

/** A token whose payload carries these claims; the fake verifier below reads them as the real one would. */
const tokenFor = (claims: Record<string, unknown> = {}): string =>
  b64urlJson({ alg: 'RS256', kid: 'k1' }) + '.' +
  b64urlJson({ sub: ADMIN_SUB, email: ADMIN_EMAIL, exp: NOW_S + 3600, ...claims }) + '.sig'

/** Behaves like verifyGoogleIdToken once the signature held: the audience is checked, nonce and iat pass on. */
const verify: VerifyGoogleIdToken = async (token, deps) => {
  if (token === null) return { ok: false, reason: 'missing' }
  if (token === KEYS_DOWN) return { ok: false, reason: 'keys_unavailable' }
  const parts = token.split('.')
  if (parts.length !== 3) return { ok: false, reason: 'malformed' }
  const claims = decodeJson(parts[1] as string)
  if (claims.aud !== undefined && claims.aud !== deps.clientId) return { ok: false, reason: 'wrong_audience' }
  const identity: VerifiedIdentity = { email: String(claims.email).toLowerCase(), sub: String(claims.sub) }
  if (typeof claims.nonce === 'string') identity.nonce = claims.nonce
  if (typeof claims.iat === 'number') identity.iatSec = claims.iat
  return { ok: true, identity }
}

const sha256Hex = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** In-memory KV: get, put, delete, list with prefix and limit, with a switch to make every read throw. */
function memoryKv(data: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(data))
  let broken = false
  let getBroken = false
  const calls: string[] = []
  const fake = {
    async get(key: string) {
      calls.push('get')
      if (broken || getBroken) throw new Error('kv down')
      return store.get(key) ?? null
    },
    async put(key: string, value: string) { calls.push('put'); store.set(key, value) },
    async delete(key: string) { calls.push('delete'); store.delete(key) },
    async list(options?: { prefix?: string; limit?: number }) {
      calls.push('list')
      if (broken) throw new Error('kv down')
      const prefix = options?.prefix ?? ''
      const names = [...store.keys()].filter((name) => name.startsWith(prefix))
      const limited = options?.limit === undefined ? names : names.slice(0, options.limit)
      return { keys: limited.map((name) => ({ name })), list_complete: true, cacheStatus: null }
    },
  }
  return { kv: fake as unknown as KVNamespace, store, calls, break: () => { broken = true }, breakGet: () => { getBroken = true } }
}

function depsWith(mem = memoryKv({ ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: ADMIN_SUB }) })) {
  const api: AdminAuthDeps = {
    verify: vi.fn(verify),
    fetchJwks: async () => [],
    kv: mem.kv,
    nowMs: () => NOW_MS,
    sha256Hex,
  }
  return { deps: api, mem }
}

function req(o: { method?: string; origin?: string | null; contentType?: string | null; token?: string | null; body?: string } = {}): Request {
  const headers: Record<string, string> = {}
  const origin = o.origin === undefined ? ORIGIN : o.origin
  if (origin !== null) headers['Origin'] = origin
  const contentType = o.contentType === undefined ? 'application/json' : o.contentType
  if (contentType !== null) headers['Content-Type'] = contentType
  if (o.token !== undefined && o.token !== null) headers['Authorization'] = 'Bearer ' + o.token
  const method = o.method ?? 'POST'
  const text = o.body ?? '{}'
  // A string body adds text/plain;charset=UTF-8, so with no content type the body is sent as bytes.
  const body = method === 'GET' ? undefined : (contentType === null ? new TextEncoder().encode(text) : text)
  return new Request(BASE + '/v1/admin/overview', { method, headers, body })
}

const validNonce = async (secret = NONCE_KEY, atMs = ISSUED_MS): Promise<string> =>
  (await issueAdminNonce(secret, atMs)).nonce

const goodTokenFor = (nonce: string, over: Record<string, unknown> = {}) =>
  tokenFor({ nonce, iat: IAT_S, ...over })

/** The refusal of the gate as a Response; fails the test when the gate let the request through. */
async function refused(gate: AdminGate): Promise<Response> {
  expect(gate.ok).toBe(false)
  if (gate.ok) throw new Error('the gate passed')
  return gate.response
}

async function expectNotFound(res: Response): Promise<void> {
  expect(res.status).toBe(404)
  expect(res.headers.get('Content-Type')).toContain('application/json')
  expect(await res.json()).toEqual({ error: { code: 'not_found', message: 'No such route.' } })
}

describe('checkAdmin', () => {
  it('passes a fresh token carrying a valid nonce and iat for the admin sub, with the session hashes and issue time', async () => {
    const { deps } = depsWith()
    const nonce = await validNonce()
    const token = goodTokenFor(nonce)
    const gate = await checkAdmin(req({ token }), envWith(), deps, 'overview')
    expect(gate.ok).toBe(true)
    if (!gate.ok) return
    expect(gate.origin).toBe(ORIGIN)
    expect(gate.pinSub).toBe(false)
    expect(gate.admin).toEqual({
      email: ADMIN_EMAIL,
      sub: ADMIN_SUB,
      nonceHash: await sha256Hex(nonce),
      tokenHash: await sha256Hex(token),
      iatSec: IAT_S,
      expMs: (NOW_S + 3600) * 1000,
      issuedAtMs: ISSUED_MS,
      pinSub: false,
    })
  })

  it('{"sub":null} in KV passes with pinSub true (decision A0, pin the sub at the first fresh sign-in)', async () => {
    const mem = memoryKv({ ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: null }) })
    const { deps } = depsWith(mem)
    const gate = await checkAdmin(req({ token: goodTokenFor(await validNonce()) }), envWith(), deps, 'overview')
    expect(gate.ok).toBe(true)
    if (!gate.ok) return
    expect(gate.pinSub).toBe(true)
    expect(gate.admin?.sub).toBe(ADMIN_SUB)
  })

  it('no ADMIN_GOOGLE_CLIENT_ID is 404, also for nonce', async () => {
    const { deps } = depsWith()
    const nonce = await validNonce()
    for (const op of ['nonce', 'overview'] as const) {
      await expectNotFound(await refused(await checkAdmin(req({ token: goodTokenFor(nonce) }), envWith({ ADMIN_GOOGLE_CLIENT_ID: undefined }), deps, op)))
      await expectNotFound(await refused(await checkAdmin(req({ token: goodTokenFor(nonce) }), envWith({ ADMIN_GOOGLE_CLIENT_ID: '' }), deps, op)))
    }
  })

  it('no ADMIN_NONCE_SECRET is 404 for every op, nonce included (admin is off)', async () => {
    const { deps } = depsWith()
    const nonce = await validNonce()
    for (const op of ['nonce', 'overview'] as const) {
      await expectNotFound(await refused(await checkAdmin(req({ token: goodTokenFor(nonce) }), envWith({ ADMIN_NONCE_SECRET: undefined }), deps, op)))
      await expectNotFound(await refused(await checkAdmin(req({ token: goodTokenFor(nonce) }), envWith({ ADMIN_NONCE_SECRET: '' }), deps, op)))
    }
  })

  it('with both secrets set and no admin: key in KV: nonce passes with no KV call, overview is 404 after the KV read (fix AF4, item 2)', async () => {
    // Decision (fix AF4, Opus N2 / Fable M2): admin is on from the two secrets alone; the admin: key is the check
    // after a token verifies, never before /nonce.
    const mem = memoryKv({ [('allow:advocate' + '@' + 'example.com')]: 'approved' })
    const { deps } = depsWith(mem)
    const nonceGate = await checkAdmin(req({ body: '{}' }), envWith(), deps, 'nonce')
    expect(nonceGate).toEqual({ ok: true, origin: ORIGIN, body: {}, admin: null, pinSub: false })
    expect(mem.calls).toEqual([])
    const gate = await checkAdmin(req({ token: goodTokenFor(await validNonce()) }), envWith(), deps, 'overview')
    await expectNotFound(await refused(gate))
    expect(mem.calls).toEqual(['get'])
  })

  it('the nonce op costs no KV call: 50 calls read, list and write nothing (fix AF4, item 2)', async () => {
    const mem = memoryKv({ ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: ADMIN_SUB }) })
    const { deps } = depsWith(mem)
    for (let index = 0; index < 50; index += 1) {
      const gate = await checkAdmin(req({ body: '{}' }), envWith(), deps, 'nonce')
      expect(gate.ok).toBe(true)
    }
    expect(mem.calls).toEqual([])
  })

  it('a KV read error is 404 too (fail closed)', async () => {
    const mem = memoryKv({ ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: ADMIN_SUB }) })
    mem.break()
    const { deps } = depsWith(mem)
    const gate = await checkAdmin(req({ token: goodTokenFor(await validNonce()) }), envWith(), deps, 'overview')
    await expectNotFound(await refused(gate))
    expect(mem.calls).toEqual(['get'])
  })

  it('a nonce signed with another secret, more than 60 s in the future or garbled is 404', async () => {
    const { deps } = depsWith()
    const wrongSecret = await validNonce(OTHER_KEY)
    const future = await validNonce(NONCE_KEY, NOW_MS + 60_001)
    for (const nonce of [wrongSecret, future, 'not-a-nonce', 'a.b', '']) {
      const gate = await checkAdmin(req({ token: goodTokenFor(nonce) }), envWith(), deps, 'overview')
      await expectNotFound(await refused(gate))
    }
  })

  it('a nonce issued 11 minutes ago passes the gate: the 10-minute age is the DO first-bind rule (fix AF4, item 1)', async () => {
    // Decision (fix AF4, Opus N1 / Fable M1 / DeepSeek N-H1): a bound session lasts one ID token, so the gate must
    // not cut it off 10 minutes after the nonce was issued. The DO refuses an unbound nonce older than 10 minutes.
    const { deps } = depsWith()
    const issuedMs = NOW_MS - 11 * 60_000
    const nonce = await validNonce(NONCE_KEY, issuedMs)
    const token = tokenFor({ nonce, iat: issuedMs / 1000 })
    const gate = await checkAdmin(req({ token }), envWith(), deps, 'overview')
    expect(gate.ok).toBe(true)
    if (!gate.ok) return
    expect(gate.admin?.issuedAtMs).toBe(issuedMs)
  })

  it('a valid nonce for another account sub (not admin:<email>) is 404', async () => {
    const { deps } = depsWith(memoryKv({}))
    const gate = await checkAdmin(req({ token: goodTokenFor(await validNonce()) }), envWith(), deps, 'overview')
    await expectNotFound(await refused(gate))
  })

  it('a KV read of the admin key that throws is 404 too', async () => {
    const mem = memoryKv({ ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: ADMIN_SUB }) })
    mem.breakGet()
    const { deps } = depsWith(mem)
    const gate = await checkAdmin(req({ token: goodTokenFor(await validNonce()) }), envWith(), deps, 'overview')
    await expectNotFound(await refused(gate))
  })

  it('a KV value of another shape is 404', async () => {
    const nonce = await validNonce()
    for (const value of ['approved', '{}', '{"sub":123}', '{"sub":""}', '{"sub":"x","extra":1}', '[]', 'null']) {
      const { deps } = depsWith(memoryKv({ ['admin:' + ADMIN_EMAIL]: value }))
      const gate = await checkAdmin(req({ token: goodTokenFor(nonce) }), envWith(), deps, 'overview')
      expect(gate.ok).toBe(false)
    }
  })

  it('another sub than the one in KV is 404', async () => {
    const nonce = await validNonce()
    const { deps } = depsWith(memoryKv({ ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: 'someone-else' }) }))
    const gate = await checkAdmin(req({ token: goodTokenFor(nonce) }), envWith(), deps, 'overview')
    expect(gate.ok).toBe(false)
    if (!gate.ok) await expectNotFound(gate.response)
  })

  it('a missing Origin or one not on the list is 404, with no CORS header for the unlisted one', async () => {
    const { deps } = depsWith()
    const nonce = await validNonce()
    const missing = await checkAdmin(req({ origin: null, token: goodTokenFor(nonce) }), envWith(), deps, 'overview')
    expect(missing.ok).toBe(false)
    if (!missing.ok) await expectNotFound(missing.response)
    const unlisted = await checkAdmin(req({ origin: 'https://evil.example', token: goodTokenFor(nonce) }), envWith(), deps, 'overview')
    expect(unlisted.ok).toBe(false)
    if (!unlisted.ok) {
      await expectNotFound(unlisted.response)
      expect(unlisted.response.headers.get('Access-Control-Allow-Origin')).toBeNull()
    }
  })

  it('GET and a form body are 404 before any token is read', async () => {
    const { deps } = depsWith()
    const verifySpy = deps.verify as unknown as ReturnType<typeof vi.fn>
    await expectNotFound(await refused(await checkAdmin(req({ method: 'GET' }), envWith(), deps, 'overview')))
    const form = req({ contentType: 'application/x-www-form-urlencoded', body: 'a=1' })
    await expectNotFound(await refused(await checkAdmin(form, envWith(), deps, 'overview')))
    const noContentType = req({ contentType: null })
    expect(noContentType.headers.get('content-type')).toBeNull()
    await expectNotFound(await refused(await checkAdmin(noContentType, envWith(), deps, 'overview')))
    const badJson = req({ body: '{not json' })
    await expectNotFound(await refused(await checkAdmin(badJson, envWith(), deps, 'overview')))
    expect(verifySpy).not.toHaveBeenCalled()
  })

  it('a JSON body that is not an object is 404', async () => {
    const { deps } = depsWith()
    for (const body of ['[]', 'null', '"text"', '1']) {
      await expectNotFound(await refused(await checkAdmin(req({ body }), envWith(), deps, 'overview')))
    }
  })

  it('stops reading a chunked body as soon as it passes 16 KB and does not wait for a cancel that never ends', async () => {
    const { deps } = depsWith()
    let pulled = 0
    const chunk = new Uint8Array(4096).fill(0x41)
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (pulled >= 4_000_000) {
          controller.close()
          return
        }
        pulled += chunk.byteLength
        controller.enqueue(chunk)
      },
      cancel() {
        return new Promise<void>(() => undefined)
      },
    })
    const request = new Request(BASE + '/v1/admin/overview', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body,
      duplex: 'half',
    } as RequestInit)
    await expectNotFound(await refused(await checkAdmin(request, envWith(), deps, 'nonce')))
    expect(pulled).toBeLessThan(40_000)
  })

  it('Bearer only: no header or another scheme is 404', async () => {
    const { deps } = depsWith()
    await expectNotFound(await refused(await checkAdmin(req({}), envWith(), deps, 'overview')))
    const basic = new Request(BASE + '/v1/admin/overview', {
      method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', Authorization: 'Basic abc' }, body: '{}',
    })
    await expectNotFound(await refused(await checkAdmin(basic, envWith(), deps, 'overview')))
  })

  it('a token without a nonce or without an iat is 404; a renewed token carries no nonce', async () => {
    const { deps } = depsWith()
    const noNonce = tokenFor({ iat: IAT_S })
    await expectNotFound(await refused(await checkAdmin(req({ token: noNonce }), envWith(), deps, 'overview')))
    const noIat = tokenFor({ nonce: await validNonce() })
    await expectNotFound(await refused(await checkAdmin(req({ token: noIat }), envWith(), deps, 'overview')))
  })

  it('a token that does not verify is 404, also when Google keys are down', async () => {
    const { deps } = depsWith()
    const nonce = await validNonce()
    await expectNotFound(await refused(await checkAdmin(req({ token: KEYS_DOWN }), envWith(), deps, 'overview')))
    await expectNotFound(await refused(await checkAdmin(req({ token: 'not-a-token' }), envWith(), deps, 'overview')))
    const wrongAudience = goodTokenFor(nonce, { aud: 'client-1.apps.example' })
    await expectNotFound(await refused(await checkAdmin(req({ token: wrongAudience }), envWith(), deps, 'overview')))
  })

  it('the nonce op reads no token and writes nothing anywhere: Origin, POST JSON, config and an admin key only', async () => {
    const mem = memoryKv({ ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: ADMIN_SUB }) })
    const { deps } = depsWith(mem)
    const before = new Map(mem.store)
    const gate = await checkAdmin(req({ body: '{}' }), envWith(), deps, 'nonce')
    expect(gate).toEqual({ ok: true, origin: ORIGIN, body: {}, admin: null, pinSub: false })
    expect(deps.verify).not.toHaveBeenCalled()
    expect(mem.store).toEqual(before)
  })

  it('every refusal carries the CORS header for a listed origin so the page can read its 404', async () => {
    const { deps } = depsWith(memoryKv({}))
    const gate = await checkAdmin(req({ token: goodTokenFor(await validNonce()) }), envWith(), deps, 'overview')
    expect(gate.ok).toBe(false)
    if (!gate.ok) {
      await expectNotFound(gate.response)
      expect(gate.response.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
      expect(gate.response.headers.get('Cache-Control')).toBe('no-store')
    }
  })

  it('calls the verifier with the admin client id and the injected clock', async () => {
    const { deps } = depsWith()
    await checkAdmin(req({ token: goodTokenFor(await validNonce()) }), envWith(), deps, 'overview')
    const calls = (deps.verify as unknown as ReturnType<typeof vi.fn>).mock.calls
    expect(calls.length).toBe(1)
    const passed = calls[0]?.[1] as { clientId: string; nowMs: () => number }
    expect(passed.clientId).toBe(CLIENT_ID)
    expect(passed.nowMs()).toBe(NOW_MS)
  })

  it('the op argument only decides whether a token is read', async () => {
    const { deps } = depsWith()
    const nonce = await validNonce()
    const ops: AdminOperation[] = ['nonce', 'overview', 'preview-bonus', 'give-bonus', 'pause', 'allow-add', 'allow-remove', 'audit']
    for (const op of ops) {
      const token = op === 'nonce' ? undefined : goodTokenFor(nonce)
      const gate = await checkAdmin(req({ token }), envWith(), deps, op)
      expect(gate.ok).toBe(true)
    }
  })
})