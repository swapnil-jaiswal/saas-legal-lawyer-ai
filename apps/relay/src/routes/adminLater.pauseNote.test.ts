// Admin page pause-all and set-note, piece T3: POST /v1/admin/pause-all and /v1/admin/set-note through v1's gate
// (routes/admin.ts → routes/adminLater.ts) with the DO client replaced by a fake. The route's own work is what is
// tested here: the gate (every failure 404), the body checks (exact keys, noteText, the allow-list check), the act
// handed to the ledger and its body hash, the one resume refusal text, and that no note text ever comes back in an
// error answer.
import { describe, expect, it, vi, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import type { AdminActResponse, PauseFlags } from '@arzi/core/apiAdmin'
import type { AdminLaterPath, AdminPauseAllResponse, AdminSetNoteResponse } from '@arzi/core/apiAdminLater'
import type { Env } from '../env'
import type { AllowList } from '../signatures'
import type { AdminRouteDeps, AdminSessionClaim } from '../signaturesAdmin'
import type { AdminLaterAct, AdminLaterLedger } from '../signaturesAdminLater'
import { issueAdminNonce } from '../admin/adminNonce'
import { adminOperation, handleAdminRoute, MESSAGES, REFUSAL } from './admin'

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const CLIENT_ID = 'admin-client-1.apps.example'
const ADMIN_EMAIL = ('admin' + '@' + 'example.com')
const ADMIN_SUB = 'admin-sub-1'
const ADVOCATE = 'advocate@example.com'
const ADVOCATE_SUB = 'sub-1'
const UNBOUND = 'unbound' + '@' + 'example.com'
const STRANGER = 'stranger' + '@' + 'example.com'
const NOW_MS = Date.UTC(2030, 0, 15, 12, 0, 0)
const NOW_S = NOW_MS / 1000
const ISSUED_MS = NOW_MS - 60_000
const NONCE_KEY = 'fake-secret-1'
const ID = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const NOTHING = 'Nothing to put back. Use the three switches one by one.'
const NOTE = 'Delhi High Court, Court 32'

const limitsJson = JSON.stringify({
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000, dictationSecondsPerDayPerAccount: 120, dictationSecondsPerDayTotal: 1200,
})

const env: Env = {
  ARZI_KV: {} as KVNamespace,
  USAGE_LEDGER: {} as DurableObjectNamespace,
  GOOGLE_CLIENT_ID: 'client-1.apps.example',
  ADMIN_GOOGLE_CLIENT_ID: CLIENT_ID,
  ADMIN_NONCE_SECRET: 'fake-secret-1',
  ALLOWED_ORIGINS: ORIGIN,
  LIMITS_JSON: limitsJson,
  RELEASE_VERSION: '0.1.0-test',
}

const enc = new TextEncoder()
const b64urlJson = (value: unknown): string => {
  let binary = ''
  for (const b of enc.encode(JSON.stringify(value))) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const tokenFor = (claims: Record<string, unknown>): string =>
  b64urlJson({ alg: 'RS256', kid: 'k1' }) + '.' +
  b64urlJson({ sub: ADMIN_SUB, email: ADMIN_EMAIL, exp: NOW_S + 3600, ...claims }) + '.sig'
let ADMIN_TOKEN = ''
beforeAll(async () => {
  const nonce = (await issueAdminNonce(NONCE_KEY, ISSUED_MS)).nonce
  ADMIN_TOKEN = tokenFor({ nonce, iat: NOW_S - 30 })
})

function decodeJson(segment: string): Record<string, unknown> {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
  const binary = atob(padded)
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)))) as Record<string, unknown>
}

const verify = async (token: string | null, d: { clientId: string }) => {
  if (token === null) return { ok: false as const, reason: 'malformed' as const }
  const parts = token.split('.')
  if (parts.length !== 3) return { ok: false as const, reason: 'malformed' as const }
  const claims = decodeJson(parts[1] as string)
  if (claims.aud !== undefined && claims.aud !== d.clientId) return { ok: false as const, reason: 'wrong_audience' as const }
  return {
    ok: true as const,
    identity: {
      email: String(claims.email).toLowerCase(), sub: String(claims.sub),
      nonce: typeof claims.nonce === 'string' ? claims.nonce : undefined,
      iatSec: typeof claims.iat === 'number' ? claims.iat : undefined,
    },
  }
}

const sha256Hex = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** In-memory KV, get/put/delete/list over a Map. */
function memoryKv(entries: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(entries))
  const fake = {
    async get(key: string) { return store.get(key) ?? null },
    async put(key: string, value: string) { store.set(key, value) },
    async delete(key: string) { store.delete(key) },
    async list(options?: { prefix?: string }) {
      const prefix = options?.prefix ?? ''
      return {
        keys: [...store.keys()].filter((name) => name.startsWith(prefix)).map((name) => ({ name })),
        list_complete: true, cacheStatus: null,
      }
    },
  }
  return { kv: fake as unknown as KVNamespace, store }
}

const baseEntries = (over: Record<string, string> = {}): Record<string, string> => ({
  ['admin:' + ADMIN_EMAIL]: JSON.stringify({ sub: ADMIN_SUB }),
  ['allow:' + ADVOCATE]: 'approved',
  ['bind:' + ADVOCATE]: JSON.stringify({ sub: ADVOCATE_SUB }),
  ['allow:' + UNBOUND]: 'approved',
  ...over,
})

const respond = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } })

type LaterFake = AdminLaterLedger & {
  read: ReturnType<typeof vi.fn>
  act: ReturnType<typeof vi.fn>
  noteOutcome: ReturnType<typeof vi.fn>
  getMeAdmin: ReturnType<typeof vi.fn>
}

const FLAGS_BEFORE: PauseFlags = { drafting: false, ik: true, dictation: false }
const FLAGS_ALL: PauseFlags = { drafting: true, ik: true, dictation: true }
const PAUSE_APPLIED: AdminPauseAllResponse = { result: 'applied', before: FLAGS_BEFORE, after: FLAGS_ALL }
const NOTE_APPLIED: AdminSetNoteResponse = { result: 'applied', before: { text: '' }, after: { text: NOTE } }

function fakeLaterLedger(o: { act?: AdminLaterLedger['act'] } = {}): LaterFake {
  const okAct = (async () => ({ ok: true, value: PAUSE_APPLIED, kvStep: null })) as unknown as AdminLaterLedger['act']
  return {
    read: vi.fn(),
    act: vi.fn(o.act ?? okAct),
    noteOutcome: vi.fn(async () => undefined),
    getMeAdmin: vi.fn(),
  } as unknown as LaterFake
}

function depsFor(kv: KVNamespace, laterLedger: AdminLaterLedger | null | undefined): AdminRouteDeps & {
  laterLedger: AdminLaterLedger | null
} {
  const base = {
    verify: async () => ({ ok: false, reason: 'malformed' }),
    fetchJwks: async () => [],
    allowList: { isAllowed: async () => false } satisfies AllowList,
    ledger: null,
    now: () => new Date(NOW_MS),
    authorize: async () => ({ ok: false, response: new Response() }),
    respond,
    waitUntil: () => undefined,
    auth: { verify: verify as unknown as AdminRouteDeps['auth']['verify'], fetchJwks: async () => [], kv, nowMs: () => NOW_MS, sha256Hex },
    adminLedger: null,
    kv,
    ...(laterLedger === undefined ? {} : { laterLedger }),
  }
  return base as unknown as AdminRouteDeps & { laterLedger: AdminLaterLedger | null }
}

function post(path: string, body: unknown, over: { token?: string | null; origin?: string | null } = {}): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const origin = over.origin === undefined ? ORIGIN : over.origin
  if (origin !== null) headers['Origin'] = origin
  const token = over.token === undefined ? ADMIN_TOKEN : over.token
  if (token !== null) headers['Authorization'] = 'Bearer ' + token
  return new Request(BASE + '/v1/admin/' + path, { method: 'POST', headers, body: JSON.stringify(body) })
}

async function errorOf(res: Response): Promise<{ code: string; message: string }> {
  return ((await res.json()) as { error: { code: string; message: string } }).error
}

const pauseAll = (body: unknown) => post('pause-all', body)
const setNote = (body: unknown) => post('set-note', body)

describe('pause-all and set-note: the gate first', () => {
  it('admin off (either secret missing): both paths are 404 not_found and the ledger is not touched', async () => {
    const cases: [AdminLaterPath, unknown][] = [
      ['pause-all', { paused: true, idempotencyId: ID }],
      ['set-note', { email: ADVOCATE, text: NOTE, idempotencyId: ID }],
    ]
    for (const off of [{ ...env, ADMIN_GOOGLE_CLIENT_ID: undefined }, { ...env, ADMIN_NONCE_SECRET: undefined }]) {
      for (const [path, body] of cases) {
        const ledger = fakeLaterLedger()
        const res = await handleAdminRoute(post(path, body), off, depsFor(memoryKv(baseEntries()).kv, ledger), path)
        expect(res.status, path).toBe(404)
        expect((await errorOf(res)).code, path).toBe('not_found')
        expect(ledger.act, path).not.toHaveBeenCalled()
      }
    }
  })

  it('no token, unlisted origin or no later ledger: 404 and no ledger call', async () => {
    const mem = memoryKv(baseEntries())
    const cases: [Request, AdminLaterLedger | null, AdminLaterPath][] = [
      [post('pause-all', { paused: true, idempotencyId: ID }, { token: null }), fakeLaterLedger(), 'pause-all'],
      [post('set-note', { email: ADVOCATE, text: NOTE, idempotencyId: ID }, { token: null }), fakeLaterLedger(), 'set-note'],
      [post('pause-all', { paused: true, idempotencyId: ID }, { origin: 'https://evil.example' }), fakeLaterLedger(), 'pause-all'],
      [post('set-note', { email: ADVOCATE, text: NOTE, idempotencyId: ID }, { origin: 'https://evil.example' }), fakeLaterLedger(), 'set-note'],
      [pauseAll({ paused: true, idempotencyId: ID }), null, 'pause-all'],
      [setNote({ email: ADVOCATE, text: NOTE, idempotencyId: ID }), null, 'set-note'],
    ]
    for (const [req, ledger, path] of cases) {
      const res = await handleAdminRoute(req, env, depsFor(mem.kv, ledger), path)
      expect(res.status, path).toBe(404)
      expect((await errorOf(res)).code).toBe('not_found')
      if (ledger !== null && ledger !== undefined) expect((ledger as LaterFake).act).not.toHaveBeenCalled()
    }
  })

  it('adminOperation recognises pause-all and set-note, and nothing near them', () => {
    expect(adminOperation('/v1/admin/pause-all')).toBe('pause-all')
    expect(adminOperation('/v1/admin/set-note')).toBe('set-note')
    expect(adminOperation('/v1/admin/pause-all/')).toBeNull()
    expect(adminOperation('/v1/admin/pauseall')).toBeNull()
    expect(adminOperation('/v1/admin/set-notes')).toBeNull()
    expect(adminOperation('/v1/admin/set-note/')).toBeNull()
  })
})

describe('pause-all: body checks', () => {
  it('each bad body is 400 bad_request and touches no ledger', async () => {
    const mem = memoryKv(baseEntries())
    const bad: unknown[] = [
      { paused: true },                                            // no idempotencyId
      { idempotencyId: ID },                                       // no paused
      { paused: 'true', idempotencyId: ID },                       // not a boolean
      { paused: 1, idempotencyId: ID },                            // not a boolean
      { paused: null, idempotencyId: ID },                         // not a boolean
      { paused: true, idempotencyId: 'nope' },                     // not a UUID
      { paused: true, idempotencyId: ID, extra: 1 },               // extra key
      { paused: false, idempotencyId: ID, service: 'ik' },         // extra key
    ]
    for (const body of bad) {
      const ledger = fakeLaterLedger()
      const res = await handleAdminRoute(pauseAll(body), env, depsFor(mem.kv, ledger), 'pause-all')
      expect(res.status, JSON.stringify(body)).toBe(400)
      expect((await errorOf(res)).code).toBe('bad_request')
      expect(ledger.act, JSON.stringify(body)).not.toHaveBeenCalled()
    }
    // A body that is not a JSON object is the gate's business: 404 (never a hint), and no ledger call.
    const notObject: unknown[] = [null, [], 'pause', 3]
    for (const body of notObject) {
      const ledger = fakeLaterLedger()
      const res = await handleAdminRoute(pauseAll(body), env, depsFor(mem.kv, ledger), 'pause-all')
      expect(res.status, JSON.stringify(body)).toBe(404)
      expect(ledger.act, JSON.stringify(body)).not.toHaveBeenCalled()
    }
  })
})

describe('pause-all: the act handed to the ledger', () => {
  it('paused true: act is {pauseAll, paused: true} with the v1 body hash', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLaterLedger()
    const res = await handleAdminRoute(pauseAll({ paused: true, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'pause-all')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(PAUSE_APPLIED)
    expect(ledger.act).toHaveBeenCalledTimes(1)
    const [session, nowMs, idempotencyId, act, hash] = ledger.act.mock.calls[0] as
      [AdminSessionClaim, number, string, AdminLaterAct, string]
    expect(session.sub).toBe(ADMIN_SUB)
    expect(session.email).toBe(ADMIN_EMAIL)
    expect(nowMs).toBe(NOW_MS)
    expect(idempotencyId).toBe(ID)
    expect(act).toEqual({ act: 'pauseAll', paused: true })
    expect(hash).toBe(await sha256Hex('pause-all\n{"paused":true}'))
  })

  it('paused false: act is {pauseAll, paused: false} with its own hash', async () => {
    const mem = memoryKv(baseEntries())
    const resumed: AdminPauseAllResponse = { result: 'applied', before: FLAGS_ALL, after: FLAGS_BEFORE }
    const ledger = fakeLaterLedger({ act: async () => ({ ok: true, value: resumed, kvStep: null }) })
    const res = await handleAdminRoute(pauseAll({ paused: false, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'pause-all')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(resumed)
    const [, , , act, hash] = ledger.act.mock.calls[0] as [AdminSessionClaim, number, string, AdminLaterAct, string]
    expect(act).toEqual({ act: 'pauseAll', paused: false })
    expect(hash).toBe(await sha256Hex('pause-all\n{"paused":false}'))
  })

  it('a repeat answer (result repeat) is passed through unchanged', async () => {
    const mem = memoryKv(baseEntries())
    const repeat: AdminPauseAllResponse = { result: 'repeat', before: FLAGS_BEFORE, after: FLAGS_ALL }
    const ledger = fakeLaterLedger({ act: async () => ({ ok: true, value: repeat, kvStep: null }) })
    const res = await handleAdminRoute(pauseAll({ paused: true, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'pause-all')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(repeat)
  })
})

describe('pause-all: refusals', () => {
  it('a refused resume is 400 bad_request with the one message, and that message is not v1\'s bad_request text', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLaterLedger({ act: async () => ({ ok: false, reason: 'bad_request' }) })
    const res = await handleAdminRoute(pauseAll({ paused: false, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'pause-all')
    expect(res.status).toBe(400)
    const error = await errorOf(res)
    expect(error).toEqual({ code: 'bad_request', message: NOTHING })
    expect(error.message).not.toBe(MESSAGES.badRequest)
    expect(error.message).not.toBe(REFUSAL.bad_request[1])
  })

  it('the message is said only for a resume: a pause-all true bad_request and a set-note bad_request keep v1\'s text', async () => {
    const mem = memoryKv(baseEntries())
    const refusing = fakeLaterLedger({ act: async () => ({ ok: false, reason: 'bad_request' }) })
    const pausedRes = await handleAdminRoute(
      pauseAll({ paused: true, idempotencyId: ID }), env, depsFor(mem.kv, refusing), 'pause-all',
    )
    expect(pausedRes.status).toBe(400)
    expect(await errorOf(pausedRes)).toEqual({ code: 'bad_request', message: MESSAGES.badRequest })
    const noteRes = await handleAdminRoute(
      setNote({ email: ADVOCATE, text: NOTE, idempotencyId: ID }), env, depsFor(mem.kv, refusing), 'set-note',
    )
    expect(noteRes.status).toBe(400)
    expect(await errorOf(noteRes)).toEqual({ code: 'bad_request', message: MESSAGES.badRequest })
  })

  it('the other v1 refusals map as before for both acts', async () => {
    const mem = memoryKv(baseEntries())
    const cases = [
      ['rate_limited', 429, 'rate_limited'], ['no_session', 404, 'not_found'], ['bonus_cap_reached', 409, 'bonus_cap_reached'],
    ] as const
    for (const [reason, status, code] of cases) {
      for (const [path, body] of [
        ['pause-all', { paused: true, idempotencyId: ID }],
        ['set-note', { email: ADVOCATE, text: NOTE, idempotencyId: ID }],
      ] as [AdminLaterPath, unknown][]) {
        const ledger = fakeLaterLedger({ act: async () => ({ ok: false, reason }) })
        const res = await handleAdminRoute(post(path, body), env, depsFor(mem.kv, ledger), path)
        expect(res.status, path + ' ' + reason).toBe(status)
        expect((await errorOf(res)).code, path + ' ' + reason).toBe(code)
      }
    }
  })

  it('a rejected ledger is 503 upstream_unavailable for both acts', async () => {
    const mem = memoryKv(baseEntries())
    const upstream = {
      error: { code: 'upstream_unavailable', message: 'A service the relay needs could not be reached.' },
    }
    for (const [path, body] of [
      ['pause-all', { paused: false, idempotencyId: ID }],
      ['set-note', { email: ADVOCATE, text: NOTE, idempotencyId: ID }],
    ] as [AdminLaterPath, unknown][]) {
      const ledger = fakeLaterLedger({ act: async () => { throw new Error('do down') } })
      const res = await handleAdminRoute(post(path, body), env, depsFor(mem.kv, ledger), path)
      expect(res.status, path).toBe(503)
      expect(await res.json()).toEqual(upstream)
      expect(ledger.act).toHaveBeenCalledTimes(1)
    }
  })
})

describe('set-note: body checks', () => {
  it('each bad body is 400 bad_request and touches no ledger', async () => {
    const mem = memoryKv(baseEntries())
    const bad: unknown[] = [
      { email: ADVOCATE, idempotencyId: ID },                                       // no text
      { email: ADVOCATE, text: null, idempotencyId: ID },                           // null
      { email: ADVOCATE, text: 7, idempotencyId: ID },                              // not a string
      { email: ADVOCATE, text: ['Court 32'], idempotencyId: ID },                   // array
      { email: ADVOCATE, text: 'a'.repeat(121), idempotencyId: ID },                // 121 code points
      { email: ADVOCATE, text: '\u{1F600}'.repeat(121), idempotencyId: ID },        // 121 code points, one emoji each
      { email: ADVOCATE, text: 'Court 32\nChamber 7', idempotencyId: ID },          // two lines
      { email: ADVOCATE, text: 'See https://example.com/x', idempotencyId: ID },    // a link
      { email: ADVOCATE, text: 'See www.example.com', idempotencyId: ID },          // a bare domain
      { email: ADVOCATE, text: '<b>Court 32</b>', idempotencyId: ID },              // markup
      { email: ADVOCATE, text: 'Court\u000732', idempotencyId: ID },                // control character
      { email: ADVOCATE, text: NOTE, idempotencyId: 'nope' },                       // not a UUID
      { email: ADVOCATE, text: NOTE },                                              // no idempotencyId
      { email: ADVOCATE, text: NOTE, idempotencyId: ID, extra: 1 },                 // extra key
      { email: 'not an email', text: NOTE, idempotencyId: ID },                     // bad email
      { text: NOTE, idempotencyId: ID },                                            // no email
    ]
    for (const body of bad) {
      const ledger = fakeLaterLedger()
      const res = await handleAdminRoute(setNote(body), env, depsFor(mem.kv, ledger), 'set-note')
      expect(res.status, JSON.stringify(body)).toBe(400)
      expect((await errorOf(res)).code).toBe('bad_request')
      expect(ledger.act, JSON.stringify(body)).not.toHaveBeenCalled()
    }
  })

  it('an email that is not on the allow list is 400 bad_request and writes nothing; one that never signed in may have a note', async () => {
    const mem = memoryKv(baseEntries())
    const waiting = fakeLaterLedger()
    const accepted = await handleAdminRoute(
      setNote({ email: UNBOUND, text: NOTE, idempotencyId: ID }), env, depsFor(mem.kv, waiting), 'set-note',
    )
    expect(accepted.status).toBe(200)
    expect(waiting.act).toHaveBeenCalledTimes(1)
    for (const email of [STRANGER]) {
      const ledger = fakeLaterLedger()
      const res = await handleAdminRoute(
        setNote({ email, text: NOTE, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'set-note',
      )
      expect(res.status, email).toBe(400)
      expect((await errorOf(res)).code).toBe('bad_request')
      expect(ledger.act, email).not.toHaveBeenCalled()
    }
  })

  it('an address not on the allow list may still have its note removed (empty text goes through)', async () => {
    const mem = memoryKv(baseEntries())
    const removed: AdminSetNoteResponse = { result: 'applied', before: { text: NOTE }, after: { text: '' } }
    for (const raw of ['', '   ']) {
      const ledger = fakeLaterLedger({ act: async () => ({ ok: true, value: removed, kvStep: null }) })
      const res = await handleAdminRoute(
        setNote({ email: STRANGER, text: raw, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'set-note',
      )
      expect(res.status, JSON.stringify(raw)).toBe(200)
      expect(await res.json()).toEqual(removed)
      expect(ledger.act).toHaveBeenCalledTimes(1)
      const [, , , act] = ledger.act.mock.calls[0] as [AdminSessionClaim, number, string, AdminLaterAct, string]
      expect(act).toEqual({ act: 'setNote', email: STRANGER, text: '' })
    }
  })

  it('a failed KV lookup for the email is 503 upstream_unavailable and writes nothing', async () => {
    const mem = memoryKv(baseEntries())
    // Only the allow: and bind: reads fail (the gate's admin:<email> read and the rest still work).
    const broken = {
      get: async (key: string) => {
        if (key.startsWith('allow:') || key.startsWith('bind:')) throw new Error('kv down')
        return mem.kv.get(key)
      },
      put: async () => undefined,
      delete: async () => undefined,
      list: async () => ({ keys: [], list_complete: true, cacheStatus: null }),
    } as unknown as KVNamespace
    const ledger = fakeLaterLedger()
    const res = await handleAdminRoute(
      setNote({ email: ADVOCATE, text: NOTE, idempotencyId: ID }), env, depsFor(broken, ledger), 'set-note',
    )
    expect(res.status).toBe(503)
    expect((await errorOf(res)).code).toBe('upstream_unavailable')
    expect(ledger.act).not.toHaveBeenCalled()
  })
})

describe('set-note: the act handed to the ledger', () => {
  it('text goes through noteText (trimmed) and the email is lowercased; the hash is over the raw body', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLaterLedger({ act: async () => ({ ok: true, value: NOTE_APPLIED, kvStep: null }) })
    const body = { email: 'Advocate@Example.COM', text: '  ' + NOTE + '  ', idempotencyId: ID }
    const res = await handleAdminRoute(setNote(body), env, depsFor(mem.kv, ledger), 'set-note')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(NOTE_APPLIED)
    expect(ledger.act).toHaveBeenCalledTimes(1)
    const [session, nowMs, idempotencyId, act, hash] = ledger.act.mock.calls[0] as
      [AdminSessionClaim, number, string, AdminLaterAct, string]
    expect(session.sub).toBe(ADMIN_SUB)
    expect(nowMs).toBe(NOW_MS)
    expect(idempotencyId).toBe(ID)
    expect(act).toEqual({ act: 'setNote', email: ADVOCATE, text: NOTE })
    const canonical = '{"email":"Advocate@Example.COM","text":"  ' + NOTE + '  "}'
    expect(hash).toBe(await sha256Hex('set-note\n' + canonical))
  })

  it('text \'\' (and whitespace only) is a removal: a well-formed body handed to the ledger as text \'\'', async () => {
    const mem = memoryKv(baseEntries())
    for (const raw of ['', '   ']) {
      const removed: AdminSetNoteResponse = { result: 'applied', before: { text: NOTE }, after: { text: '' } }
      const ledger = fakeLaterLedger({ act: async () => ({ ok: true, value: removed, kvStep: null }) })
      const res = await handleAdminRoute(
        setNote({ email: ADVOCATE, text: raw, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'set-note',
      )
      expect(res.status, JSON.stringify(raw)).toBe(200)
      expect(await res.json()).toEqual(removed)
      const [, , , act] = ledger.act.mock.calls[0] as [AdminSessionClaim, number, string, AdminLaterAct, string]
      expect(act).toEqual({ act: 'setNote', email: ADVOCATE, text: '' })
    }
  })

  it('120 emoji (120 code points) are allowed and reach the ledger unchanged', async () => {
    const mem = memoryKv(baseEntries())
    const emoji = '\u{1F600}'.repeat(120)
    const ledger = fakeLaterLedger({ act: async () => ({ ok: true, value: { result: 'applied', before: { text: '' }, after: { text: emoji } }, kvStep: null }) })
    const res = await handleAdminRoute(
      setNote({ email: ADVOCATE, text: emoji, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'set-note',
    )
    expect(res.status).toBe(200)
    const [, , , act] = ledger.act.mock.calls[0] as [AdminSessionClaim, number, string, AdminLaterAct, string]
    expect(act).toEqual({ act: 'setNote', email: ADVOCATE, text: emoji })
  })

  it('a repeat answer (result repeat) is passed through unchanged', async () => {
    const mem = memoryKv(baseEntries())
    const repeat: AdminSetNoteResponse = { result: 'repeat', before: { text: '' }, after: { text: NOTE } }
    const ledger = fakeLaterLedger({ act: async () => ({ ok: true, value: repeat, kvStep: null }) })
    const res = await handleAdminRoute(
      setNote({ email: ADVOCATE, text: NOTE, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'set-note',
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(repeat)
  })
})

describe('set-note: no note text in any error answer', () => {
  const secretNote = 'Chamber 7, Tis Hazari'
  const cases: [string, () => AdminLaterLedger][] = [
    ['invalid text (newline)', () => fakeLaterLedger()],
    ['ledger refuses bad_request', () => fakeLaterLedger({ act: async () => ({ ok: false, reason: 'bad_request' }) })],
    ['ledger refuses rate_limited', () => fakeLaterLedger({ act: async () => ({ ok: false, reason: 'rate_limited' }) })],
    ['ledger throws', () => fakeLaterLedger({ act: async () => { throw new Error('do down') } })],
  ]

  it('error answers for a bad text, a refusal and a failed ledger never echo the note', async () => {
    const mem = memoryKv(baseEntries())
    for (const [label, make] of cases) {
      const body = label === 'invalid text (newline)'
        ? { email: ADVOCATE, text: secretNote + '\nnext line', idempotencyId: ID }
        : { email: ADVOCATE, text: secretNote, idempotencyId: ID }
      const ledger = make()
      const res = await handleAdminRoute(setNote(body), env, depsFor(mem.kv, ledger), 'set-note')
      expect(res.status, label).toBeGreaterThanOrEqual(400)
      const raw = await res.text()
      expect(raw, label).not.toContain('Tis Hazari')
      expect(raw, label).not.toContain('Chamber 7')
    }
  })

  it('the refusal of an address off the list never echoes the note either', async () => {
    const mem = memoryKv(baseEntries())
    const ledger = fakeLaterLedger()
    const res = await handleAdminRoute(
      setNote({ email: STRANGER, text: secretNote, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'set-note',
    )
    expect(res.status).toBe(400)
    const raw = await res.text()
    expect(raw).not.toContain('Tis Hazari')
    expect(ledger.act).not.toHaveBeenCalled()
  })

  it('positive control: the applied answer carries the note, and the act carried it to the ledger', async () => {
    const mem = memoryKv(baseEntries())
    const value: AdminActResponse<{ text: string }> = { result: 'applied', before: { text: '' }, after: { text: secretNote } }
    const ledger = fakeLaterLedger({ act: async () => ({ ok: true, value, kvStep: null }) })
    const res = await handleAdminRoute(
      setNote({ email: ADVOCATE, text: secretNote, idempotencyId: ID }), env, depsFor(mem.kv, ledger), 'set-note',
    )
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('Tis Hazari')
    const [, , , act] = ledger.act.mock.calls[0] as [AdminSessionClaim, number, string, AdminLaterAct, string]
    expect(act).toEqual({ act: 'setNote', email: ADVOCATE, text: secretNote })
  })

  it('the route file makes no console or log call', () => {
    const source = readFileSync(new URL('./adminLater.ts', import.meta.url), 'utf8')
    expect(source).not.toMatch(/console\s*\./)
  })
})
