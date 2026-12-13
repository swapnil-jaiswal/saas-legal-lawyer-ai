/**
 * Hostile tests for origins: a page on another site never gets to read an answer, and no answer ever carries a
 * wildcard or an origin that is not on the owner's list.
 *
 * The whole path is the real code: handleRequest, corsHeaders, errorResponse, authorize and the route handlers.
 * Only the outside world is stubbed (a sign-in that never succeeds, an empty approved-email store, no ledger), so
 * every answer here is the answer the deployed relay would build for that request.
 *
 * Made-up names, hosts and addresses only.
 */
import { describe, expect, it } from 'vitest'
import type { Env } from './env'
import type { FetchGoogleJwks, RouterDeps, VerifyGoogleIdToken } from './signatures'
import { handleRequest } from './router'

const BASE = 'https://relay.example'
const APP = 'https://app.example'
const STAGING = 'https://staging.example'
/** The owner's list, written the way the setup guide shows it: comma separated, with stray spaces. */
const ALLOWED = ' ' + APP + ' , ' + STAGING + ' ,, '
const PUBLIC_PATHS = ['/v1/health', '/v1/me', '/v1/model', '/v1/ik/search', '/v1/ik/meta', '/v1/ik/doc',
  '/v1/ik/fragment', '/v1/not-a-route']

const env = (allowedOrigins: string = ALLOWED): Env =>
  ({ ALLOWED_ORIGINS: allowedOrigins, RELEASE_VERSION: '0.1.0-test' }) as unknown as Env

/** Nobody is signed in and nobody is approved: an origin is judged before either of those is looked at. */
const deps = (): RouterDeps => ({
  verify: (async () => ({ ok: false, reason: 'missing' })) as unknown as VerifyGoogleIdToken,
  fetchJwks: (async () => []) as unknown as FetchGoogleJwks,
  allowList: { isAllowed: async () => false },
  ledger: null,
  now: () => new Date(0),
})

interface Ask {
  path?: string
  method?: string
  /** Omitted means "no Origin header at all", which is not the same as the text "null". */
  origin?: string
  /** Two Origin headers, which the platform joins into one value. */
  origins?: string[]
  requestedMethod?: string
  allowedOrigins?: string
}

async function ask(o: Ask = {}): Promise<Response> {
  const path = o.path ?? '/v1/health'
  const method = o.method ?? 'GET'
  const headers = new Headers()
  if (o.requestedMethod !== undefined) {
    headers.set('Access-Control-Request-Method', o.requestedMethod)
    headers.set('Access-Control-Request-Headers', 'authorization, content-type')
  }
  if (o.origins !== undefined) for (const value of o.origins) headers.append('Origin', value)
  else if (o.origin !== undefined) headers.set('Origin', o.origin)
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') headers.set('Content-Type', 'application/json')
  const body = method === 'GET' || method === 'HEAD' || method === 'OPTIONS' ? undefined : '{"query":"tenancy notice","page":0}'
  return handleRequest(new Request(BASE + path, { method, headers, body }), env(o.allowedOrigins), deps())
}

const grant = (res: Response): string | null => res.headers.get('access-control-allow-origin')

/** The page origin the request claimed, as the relay read it (the platform joins repeated headers with ", "). */
const originSent = (o: Ask): string | null => (o.origins !== undefined ? o.origins.join(', ') : (o.origin ?? null))

/**
 * The one rule every answer follows: a grant is either absent, or exactly the origin that asked and a member of
 * the owner's list. A wildcard is never acceptable, in any header.
 */
function expectNoBadGrant(res: Response, o: Ask): void {
  const sent = originSent(o)
  const echoed = grant(res)
  if (echoed !== null) {
    expect(echoed).not.toBe('*')
    // The grant is the text the caller sent (or that text with the header padding trimmed), never a rewrite.
    expect(echoed).toBe((sent ?? '').trim())
    expect([APP, STAGING]).toContain(echoed.toLowerCase())
  }
  for (const [, value] of res.headers) expect(value.trim()).not.toBe('*')
}

async function errorCode(res: Response): Promise<string | null> {
  const text = await res.text()
  try {
    return (JSON.parse(text) as { error?: { code?: string } }).error?.code ?? null
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------------------------------------------

describe('a request with no Origin at all', () => {
  it('is answered, and carries no grant of any kind', async () => {
    for (const [path, method] of [['/v1/health', 'GET'], ['/v1/me', 'GET'], ['/v1/model', 'POST'],
      ['/v1/ik/search', 'POST'], ['/v1/not-a-route', 'GET']] as [string, string][]) {
      const res = await ask({ path, method })
      expect(grant(res)).toBeNull()
      expect(res.headers.get('vary')).toBe('Origin')
      expect(res.headers.get('cache-control')).toBe('no-store')
    }
    expect((await ask({ path: '/v1/health' })).status).toBe(200)
    expect((await ask({ path: '/v1/me' })).status).toBe(401)
  })

  it('is not refused as a foreign origin: a plain tool has no Origin to judge', async () => {
    for (const [path, method] of [['/v1/model', 'POST'], ['/v1/ik/doc', 'POST']] as [string, string][]) {
      const res = await ask({ path, method })
      expect(await errorCode(res.clone())).not.toBe('origin_not_allowed')
    }
  })
})

describe('the text "null", which a sandboxed or file page sends', () => {
  it('is refused on every route, in every casing and with any padding', async () => {
    for (const origin of ['null', 'NULL', 'Null', 'null ', ' null', 'null\t']) {
      for (const path of PUBLIC_PATHS) {
        const o: Ask = { origin, path, method: path === '/v1/model' || path.startsWith('/v1/ik/') ? 'POST' : 'GET' }
        const res = await ask(o)
        expect(await errorCode(res.clone())).toBe('origin_not_allowed')
        expect(res.status).toBe(403)
        expect(grant(res)).toBeNull()
        expectNoBadGrant(res, o)
      }
    }
  })

  it('is refused for a preflight too, so the browser never gets to send the request', async () => {
    for (const path of PUBLIC_PATHS) {
      const o: Ask = { origin: 'null', path, method: 'OPTIONS', requestedMethod: 'POST' }
      const res = await ask(o)
      expect(res.status).toBe(403)
      expect(grant(res)).toBeNull()
    }
  })
})

describe('other schemes', () => {
  it('are refused even when the host is the allowed one', async () => {
    for (const origin of ['http://app.example', 'ws://app.example', 'wss://app.example', 'ftp://app.example',
      'file://app.example', 'chrome-extension://app.example', 'android-app://app.example', 'app.example',
      '//app.example', 'https:/app.example', 'https:///app.example']) {
      const o: Ask = { origin, path: '/v1/model', method: 'POST' }
      const res = await ask(o)
      expect(res.status).toBe(403)
      expect(await errorCode(res.clone())).toBe('origin_not_allowed')
      expect(grant(res)).toBeNull()
    }
  })
})

describe('ports and sub-domains', () => {
  it('are refused, including the default port a browser normally leaves out', async () => {
    for (const origin of ['https://app.example:443', 'https://app.example:8443', 'https://app.example:0',
      'https://sub.app.example', 'https://a.b.app.example', 'https://app.example.', 'https://app.example..',
      'https://' + 'user' + ':' + 'pw' + '@' + 'app.example', 'https://' + 'user' + '@' + 'app.example']) {
      const o: Ask = { origin, path: '/v1/ik/search', method: 'POST' }
      const res = await ask(o)
      expect(res.status).toBe(403)
      expect(grant(res)).toBeNull()
    }
  })
})

describe('a host that merely starts or ends with the allowed one', () => {
  it('is refused, because the comparison is of the whole origin', async () => {
    for (const origin of ['https://app.example.evil.example', 'https://evil-app.example', 'https://evilapp.example',
      'https://app.examplemore.example', 'https://app.exampl', 'https://app.examples', 'https://xapp.example',
      'https://evil.example/app.example', 'https://evil.example?https://app.example',
      'https://evil.example#https://app.example']) {
      const o: Ask = { origin, path: '/v1/me', method: 'GET' }
      const res = await ask(o)
      expect(res.status).toBe(403)
      expect(await errorCode(res.clone())).toBe('origin_not_allowed')
      expect(grant(res)).toBeNull()
    }
  })
})

describe('capitals, a trailing slash and the rest of a URL', () => {
  it('a scheme or host in capitals is the same origin, and the exact text sent is echoed, never a wildcard', async () => {
    for (const origin of ['https://APP.example', 'HTTPS://App.Example', 'HtTpS://aPp.ExAmPlE']) {
      const o: Ask = { origin, path: '/v1/health' }
      const res = await ask(o)
      expect(res.status).toBe(200)
      expect(grant(res)).toBe(origin)
      expectNoBadGrant(res, o)
    }
  })

  it('a trailing slash, a path, a query or a fragment is not an origin and is refused', async () => {
    for (const origin of [APP + '/', APP + '/console', APP + '/?x=1', APP + '/#top', APP + '?x=1', APP + '#top',
      APP + ' ', APP + '/ ']) {
      const o: Ask = { origin, path: '/v1/health' }
      const res = await ask(o)
      // A trailing space is stripped from the header by the platform, so the origin itself is the allowed one.
      const expected = origin.trim() === APP ? 200 : 403
      expect(res.status).toBe(expected)
      expectNoBadGrant(res, o)
    }
  })

  it('an entry in the owner\'s list is compared after trimming, so stray spaces and empty entries still work', async () => {
    for (const list of [ALLOWED, '   ' + APP + '   ', ' , , ' + APP + ' , ', APP.toUpperCase()]) {
      const res = await ask({ origin: APP, path: '/v1/health', allowedOrigins: list })
      expect(res.status).toBe(200)
      expect(grant(res)).toBe(APP)
    }
  })

  it('an empty list, and a list of nothing but blanks and commas, refuse every origin', async () => {
    for (const list of ['', ' ', ',', ' , , ']) {
      for (const origin of [APP, STAGING, 'https://evil.example']) {
        const res = await ask({ origin, path: '/v1/health', allowedOrigins: list })
        expect(res.status).toBe(403)
        expect(grant(res)).toBeNull()
      }
      // No Origin is still answered, because there is no page to judge.
      expect((await ask({ path: '/v1/health', allowedOrigins: list })).status).toBe(200)
    }
  })
})

describe('several origins in one request', () => {
  it('is refused, even when every value in it is on the list', async () => {
    for (const o of [
      { origins: [APP, APP] },
      { origins: [APP, STAGING] },
      { origins: [APP, 'https://evil.example'] },
      { origin: APP + ', ' + STAGING },
      { origin: APP + ' ' + APP },
      { origin: APP + '; ' + APP },
    ] as Ask[]) {
      const res = await ask({ ...o, path: '/v1/health' })
      expect(res.status).toBe(403)
      expect(await errorCode(res.clone())).toBe('origin_not_allowed')
      expect(grant(res)).toBeNull()
      expectNoBadGrant(res, o)
    }
  })
})

describe('preflight', () => {
  it('from an allowed origin answers 204 with the grant, the methods and the headers, for every route and method', async () => {
    for (const path of PUBLIC_PATHS) {
      for (const requested of ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD']) {
        const o: Ask = { path, method: 'OPTIONS', requestedMethod: requested, origin: APP }
        const res = await ask(o)
        expect(res.status).toBe(204)
        expect(grant(res)).toBe(APP)
        expect(res.headers.get('vary')).toBe('Origin')
        const methods = (res.headers.get('access-control-allow-methods') ?? '').split(',').map((m) => m.trim())
        expect(methods).toContain('POST')
        expect(methods).toContain('GET')
        const allowedHeaders = (res.headers.get('access-control-allow-headers') ?? '').toLowerCase()
        expect(allowedHeaders).toContain('authorization')
        expect(allowedHeaders).toContain('content-type')
        expectNoBadGrant(res, o)
      }
    }
  })

  it('from a refused origin is refused, so the browser never sends the real request', async () => {
    for (const origin of ['https://evil.example', 'null', 'http://app.example', APP + '/']) {
      for (const path of PUBLIC_PATHS) {
        const o: Ask = { path, method: 'OPTIONS', requestedMethod: 'POST', origin }
        const res = await ask(o)
        expect(res.status).toBe(403)
        expect(await errorCode(res.clone())).toBe('origin_not_allowed')
        expect(grant(res)).toBeNull()
        expect(res.headers.get('access-control-allow-methods')).toBeNull()
        expect(res.headers.get('access-control-allow-headers')).toBeNull()
      }
    }
  })

  it('without an Origin answers 204 and grants nothing', async () => {
    for (const path of PUBLIC_PATHS) {
      const res = await ask({ path, method: 'OPTIONS', requestedMethod: 'POST' })
      expect(res.status).toBe(204)
      expect(grant(res)).toBeNull()
      expect(res.headers.get('vary')).toBe('Origin')
    }
  })
})

describe('the answer an allowed origin reads', () => {
  it('carries the grant on every outcome, including a refusal the site must show', async () => {
    const cases: [string, string, number[]][] = [['/v1/health', 'GET', [200]], ['/v1/health', 'POST', [405]],
      ['/v1/me', 'GET', [401]], ['/v1/model', 'POST', [400, 401]], ['/v1/model', 'GET', [405]],
      ['/v1/ik/doc', 'POST', [400, 401]], ['/v1/not-a-route', 'GET', [404]], ['/v1/not-a-route', 'POST', [404]]]
    for (const [path, method, statuses] of cases) {
      const o: Ask = { path, method, origin: STAGING }
      const res = await ask(o)
      expect(statuses).toContain(res.status)
      expect(grant(res)).toBe(STAGING)
      expect(res.headers.get('vary')).toBe('Origin')
      expectNoBadGrant(res, o)
    }
  })

  it('is never stored: no-store is on every answer, so one advocate\'s answer cannot be handed to another site', async () => {
    for (const path of PUBLIC_PATHS) {
      for (const method of ['GET', 'POST', 'OPTIONS']) {
        const res = await ask({ path, method, origin: APP, requestedMethod: 'POST' })
        expect(res.headers.get('cache-control')).toBe('no-store')
      }
    }
  })
})

describe('every route, every method, every origin', () => {
  it('never grants a wildcard or an origin that is not on the list, and always varies on Origin', async () => {
    const origins = [undefined, 'null', 'https://evil.example', 'http://app.example', 'https://app.example.evil.example',
      'https://app.example:8443', APP + '/', APP, STAGING, APP.toUpperCase(), '']
    for (const origin of origins) {
      for (const path of PUBLIC_PATHS) {
        for (const method of ['GET', 'POST', 'PUT', 'OPTIONS']) {
          const o: Ask = { path, method, origin, requestedMethod: 'POST' }
          const res = await ask(o)
          expectNoBadGrant(res, o)
          expect(res.headers.get('vary')).toBe('Origin')
          // A page on a foreign origin reads nothing: every such request is refused, whatever the route.
          const foreign = origin !== undefined && origin !== '' && origin.trim().toLowerCase() !== APP
            && origin.trim().toLowerCase() !== STAGING
          if (foreign) {
            expect(res.status).toBe(403)
            expect(await errorCode(res.clone())).toBe('origin_not_allowed')
          }
        }
      }
    }
  })

  it('refuses a foreign origin with one fixed answer, so it learns nothing about the route behind it', async () => {
    let seen: string | null = null
    for (const path of PUBLIC_PATHS) {
      for (const method of ['GET', 'POST', 'DELETE', 'OPTIONS']) {
        const res = await ask({ path, method, origin: 'https://evil.example', requestedMethod: 'POST' })
        const text = await res.text()
        expect(res.status).toBe(403)
        if (seen === null) seen = text
        expect(text).toBe(seen)
        expect(text).not.toContain('relay.example')
        expect(res.headers.has('access-control-allow-methods')).toBe(false)
      }
    }
  })
})
