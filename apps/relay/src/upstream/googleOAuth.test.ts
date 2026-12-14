// Expects ./googleOAuth to export createGoogleOAuth: CreateGoogleOAuth (form posts to Google's token and revoke addresses).
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CreateGoogleOAuth, GoogleTokenResult } from '../signaturesAuth'
import { createGoogleOAuth as impl } from './googleOAuth'

const createGoogleOAuth: CreateGoogleOAuth = impl

const CLIENT_ID = ['fake', 'client', 'id', '1'].join('-')
const CLIENT_SECRET = ['fake', 'client', 'secret', '1'].join('-')
const ACCESS = ['fake', 'access', '1'].join('-')
const REFRESH = ['fake', 'refresh', '1'].join('-')
const ID_TOKEN = ['fake', 'id', '1'].join('-')
const CODE = 'fake-code-1'
const VERIFIER = 'fake-verifier-1'
const REDIRECT = 'https://site.example/'
const LEAK = 'UPSTREAM-' + 'ERROR-Zorvan'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke'

type Handler = (url: string, init: RequestInit) => Promise<Response>
function setup(handler: Handler, timeoutMs?: number) {
  const fetchImpl = vi.fn((u: RequestInfo | URL, init?: RequestInit) => handler(String(u), init ?? {}))
  const api = createGoogleOAuth({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    fetchImpl: fetchImpl as unknown as typeof fetch,
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  })
  return { api, fetchImpl }
}

const json = (status: number, body: unknown): Handler => async () => new Response(JSON.stringify(body), { status })
const exchange = (api: ReturnType<typeof setup>['api']) =>
  api.exchangeCode({ code: CODE, codeVerifier: VERIFIER, redirectUri: REDIRECT })
const formOf = (fetchImpl: ReturnType<typeof setup>['fetchImpl'], i = 0) =>
  new URLSearchParams(typeof fetchImpl.mock.calls[i]?.[1]?.body === 'string' ? fetchImpl.mock.calls[i]?.[1]?.body as string : '')
const clean = (r: GoogleTokenResult) => {
  const s = JSON.stringify(r)
  expect(s).not.toContain(LEAK)
  expect(s).not.toContain(CLIENT_SECRET)
}

/** A fetch that never answers and rejects on abort, as a real fetch does. */
const hanging = (): Handler => (_url, init) =>
  new Promise<Response>((_resolve, reject) => {
    init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
  })

afterEach(() => {
  vi.useRealTimers()
})

describe('createGoogleOAuth requests', () => {
  it('exchangeCode posts a form to the token address with client id and secret in the body, redirect manual', async () => {
    const { api, fetchImpl } = setup(json(200, { access_token: ACCESS, expires_in: 3600 }))
    await exchange(api)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [url, init] = fetchImpl.mock.calls[0] ?? []
    expect(String(url)).toBe(TOKEN_URL)
    expect(String(url)).not.toContain(CLIENT_SECRET)
    expect(init?.method).toBe('POST')
    expect(init?.redirect).toBe('manual')
    expect(new Headers(init?.headers).get('content-type')).toMatch(/application\/x-www-form-urlencoded/)
    const form = formOf(fetchImpl)
    expect(form.get('grant_type')).toBe('authorization_code')
    expect(form.get('code')).toBe(CODE)
    expect(form.get('code_verifier')).toBe(VERIFIER)
    expect(form.get('redirect_uri')).toBe(REDIRECT)
    expect(form.get('client_id')).toBe(CLIENT_ID)
    expect(form.get('client_secret')).toBe(CLIENT_SECRET)
  })

  it('refresh posts refresh_token with grant_type refresh_token and the client pair', async () => {
    const { api, fetchImpl } = setup(json(200, { access_token: ACCESS, expires_in: 3600 }))
    await api.refresh(REFRESH)
    const [url, init] = fetchImpl.mock.calls[0] ?? []
    expect(String(url)).toBe(TOKEN_URL)
    expect(init?.method).toBe('POST')
    expect(init?.redirect).toBe('manual')
    const form = formOf(fetchImpl)
    expect(form.get('grant_type')).toBe('refresh_token')
    expect(form.get('refresh_token')).toBe(REFRESH)
    expect(form.get('client_id')).toBe(CLIENT_ID)
    expect(form.get('client_secret')).toBe(CLIENT_SECRET)
  })

  it('revoke posts the token and client pair as a form to the revoke address', async () => {
    const { api, fetchImpl } = setup(async () => new Response('', { status: 200 }))
    await api.revoke(REFRESH)
    const [url, init] = fetchImpl.mock.calls[0] ?? []
    expect(String(url)).toBe(REVOKE_URL)
    expect(init?.method).toBe('POST')
    expect(init?.redirect).toBe('manual')
    expect(new Headers(init?.headers).get('content-type')).toMatch(/application\/x-www-form-urlencoded/)
    const form = formOf(fetchImpl)
    expect(form.get('token')).toBe(REFRESH)
    expect(form.get('client_id')).toBe(CLIENT_ID)
    expect(form.get('client_secret')).toBe(CLIENT_SECRET)
  })

  it('calls fetchImpl as a plain function, with no this binding', async () => {
    const seenThis: unknown[] = []
    const fetchImpl = function (this: unknown) {
      seenThis.push(this)
      return Promise.resolve(new Response(JSON.stringify({ access_token: ACCESS, expires_in: 3600 }), { status: 200 }))
    }
    const api = createGoogleOAuth({ clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, fetchImpl: fetchImpl as unknown as typeof fetch })
    await api.refresh(REFRESH)
    expect(seenThis).toEqual([undefined])
  })
})

describe('token reply reading', () => {
  it('maps the token fields and splits scope on spaces', async () => {
    const { api } = setup(json(200, {
      access_token: ACCESS, expires_in: 3600, refresh_token: REFRESH, id_token: ID_TOKEN, scope: 'openid email profile',
    }))
    expect(await exchange(api)).toEqual({
      ok: true,
      tokens: { accessToken: ACCESS, expiresInSeconds: 3600, refreshToken: REFRESH, idToken: ID_TOKEN, scopes: ['openid', 'email', 'profile'] },
    })
  })

  it('a missing scope is an empty list, and missing refresh and id tokens are null', async () => {
    const { api } = setup(json(200, { access_token: ACCESS, expires_in: 120 }))
    expect(await api.refresh(REFRESH)).toEqual({
      ok: true,
      tokens: { accessToken: ACCESS, expiresInSeconds: 120, refreshToken: null, idToken: null, scopes: [] },
    })
  })

  it('a non-string or empty optional field counts as not sent', async () => {
    const { api } = setup(json(200, { access_token: ACCESS, expires_in: 60, refresh_token: 7, id_token: '', scope: 99 }))
    const r = await api.refresh(REFRESH)
    if (!r.ok) throw new Error('expected tokens')
    expect(r.tokens.refreshToken).toBeNull()
    expect(r.tokens.idToken).toBeNull()
    expect(r.tokens.scopes).toEqual([])
  })

  it.each([
    ['missing access_token', { expires_in: 3600 }],
    ['null access_token', { access_token: null, expires_in: 3600 }],
    ['numeric access_token', { access_token: 42, expires_in: 3600 }],
    ['empty access_token', { access_token: '', expires_in: 3600 }],
    ['missing expires_in', { access_token: ACCESS }],
    ['string expires_in', { access_token: ACCESS, expires_in: '3600' }],
    ['zero expires_in', { access_token: ACCESS, expires_in: 0 }],
    ['negative expires_in', { access_token: ACCESS, expires_in: -5 }],
    ['null expires_in', { access_token: ACCESS, expires_in: null }],
  ])('%s is unavailable, never guessed', async (_name, body) => {
    const { api } = setup(json(200, body))
    expect(await api.refresh(REFRESH)).toEqual({ ok: false, reason: 'unavailable' })
  })

  it('an infinite expires_in from JSON is not a finite number, so unavailable', async () => {
    const { api } = setup(async () => new Response('{"access_token":"' + ACCESS + '","expires_in":1e999}', { status: 200 }))
    expect(await api.refresh(REFRESH)).toEqual({ ok: false, reason: 'unavailable' })
  })

  it('non-JSON or a non-object 200 body is unavailable', async () => {
    for (const handler of [
      async () => new Response('<html>' + LEAK, { status: 200 }),
      json(200, [ACCESS]),
      json(200, 'ok'),
      async () => new Response('{"access_token":', { status: 200 }),
    ] as Handler[]) {
      const r = await setup(handler).api.refresh(REFRESH)
      expect(r).toEqual({ ok: false, reason: 'unavailable' })
      clean(r)
    }
  })

  it('extra fields in a token reply never come out in the result', async () => {
    const { api } = setup(json(200, { access_token: ACCESS, expires_in: 3600, error_description: LEAK }))
    const r = await api.refresh(REFRESH)
    if (!r.ok) throw new Error('expected tokens')
    expect(JSON.stringify(r)).not.toContain(LEAK)
  })
})

describe('token failures', () => {
  it('refused only for HTTP 400 whose JSON error is exactly invalid_grant', async () => {
    for (const call of [(api: ReturnType<typeof setup>['api']) => exchange(api), (api: ReturnType<typeof setup>['api']) => api.refresh(REFRESH)]) {
      const { api } = setup(json(400, { error: 'invalid_grant', error_description: LEAK }))
      const r = await call(api)
      expect(r).toEqual({ ok: false, reason: 'refused' })
      clean(r)
    }
  })

  it('HTTP 400 with another error or unreadable body is unavailable, never refused', async () => {
    for (const handler of [
      json(400, { error: 'invalid_client', error_description: LEAK }),
      json(400, { error: 'invalid_request' }),
      json(400, { error: 'INVALID_GRANT' }),
      json(400, { error_description: 'invalid_grant' }),
      json(400, { error: ['invalid_grant'] }),
      json(400, 'invalid_grant'),
      async () => new Response(LEAK, { status: 400 }),
    ] as Handler[]) {
      const r = await setup(handler).api.refresh(REFRESH)
      expect(r).toEqual({ ok: false, reason: 'unavailable' })
      clean(r)
    }
  })

  it('invalid_grant on any status other than 400 is unavailable, not refused', async () => {
    for (const status of [401, 403, 404, 429, 500, 502, 503]) {
      const r = await setup(json(status, { error: 'invalid_grant', error_description: LEAK })).api.refresh(REFRESH)
      expect(r).toEqual({ ok: false, reason: 'unavailable' })
      clean(r)
    }
  })

  it('a thrown fetch is unavailable and leaks nothing', async () => {
    const { api } = setup(async () => { throw new TypeError(LEAK + ' ' + CLIENT_SECRET) })
    const r = await exchange(api)
    expect(r).toEqual({ ok: false, reason: 'unavailable' })
    clean(r)
  })

  it('a body read that throws is unavailable', async () => {
    const { api } = setup(async () => ({ status: 200, text: async () => { throw new Error(LEAK) } } as unknown as Response))
    const r = await exchange(api)
    expect(r).toEqual({ ok: false, reason: 'unavailable' })
    clean(r)
  })
})

describe('timeouts', () => {
  it('the default timeout is 10000 ms', async () => {
    vi.useFakeTimers()
    const { api } = setup(hanging())
    const p = exchange(api)
    let settled = false
    void p.then(() => { settled = true })
    await vi.advanceTimersByTimeAsync(9999)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await p).toEqual({ ok: false, reason: 'unavailable' })
  })

  it('a configured timeout aborts the request and gives unavailable', async () => {
    vi.useFakeTimers()
    const { api, fetchImpl } = setup(hanging(), 500)
    const p = api.refresh(REFRESH)
    await vi.advanceTimersByTimeAsync(500)
    expect(await p).toEqual({ ok: false, reason: 'unavailable' })
    expect((fetchImpl.mock.calls[0]?.[1]?.signal as AbortSignal).aborted).toBe(true)
  })

  it('the timeout covers reading the reply body', async () => {
    vi.useFakeTimers()
    const { api } = setup(async (_url, init) => ({
      status: 200,
      text: () => new Promise<string>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      }),
    } as unknown as Response), 100)
    const p = exchange(api)
    let settled = false
    void p.then(() => { settled = true })
    await vi.advanceTimersByTimeAsync(99)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await p).toEqual({ ok: false, reason: 'unavailable' })
  })

  it('a late answer that arrives after the timeout is dropped, not trusted', async () => {
    vi.useFakeTimers()
    let release: () => void = () => {}
    const { api } = setup((_url, _init) => new Promise<Response>((resolve) => {
      release = () => resolve(new Response(JSON.stringify({ access_token: ACCESS, expires_in: 3600 }), { status: 200 }))
    }), 100)
    const p = exchange(api)
    await vi.advanceTimersByTimeAsync(100)
    release()
    expect(await p).toEqual({ ok: false, reason: 'unavailable' })
  })

  it('a body that arrives late after the timeout is dropped too', async () => {
    vi.useFakeTimers()
    let release: () => void = () => {}
    const { api } = setup(async () => ({
      status: 200,
      text: () => new Promise<string>((resolve) => {
        release = () => resolve(JSON.stringify({ access_token: ACCESS, expires_in: 3600 }))
      }),
    } as unknown as Response), 100)
    const p = exchange(api)
    await vi.advanceTimersByTimeAsync(100)
    release()
    expect(await p).toEqual({ ok: false, reason: 'unavailable' })
  })

  it('a revoke that times out is unknown', async () => {
    vi.useFakeTimers()
    const { api } = setup(hanging(), 100)
    const p = api.revoke(REFRESH)
    await vi.advanceTimersByTimeAsync(100)
    expect(await p).toBe('unknown')
  })

  it('two calls at once get separate timers and signals', async () => {
    vi.useFakeTimers()
    const signals: AbortSignal[] = []
    const { api } = setup((url, init) => {
      if (init.signal) signals.push(init.signal)
      const body = typeof init.body === 'string' ? init.body : ''
      if (url === TOKEN_URL && body.includes('grant_type=refresh_token')) return hanging()(url, init)
      return Promise.resolve(new Response(JSON.stringify({ access_token: ACCESS, expires_in: 3600 }), { status: 200 }))
    }, 300)
    const first = exchange(api)
    const second = api.refresh(REFRESH)
    expect(await first).toMatchObject({ ok: true })
    await vi.advanceTimersByTimeAsync(300)
    expect(await second).toEqual({ ok: false, reason: 'unavailable' })
    expect(signals).toHaveLength(2)
    expect(signals[0]).not.toBe(signals[1])
    expect(signals[0]?.aborted).toBe(false)
    expect(signals[1]?.aborted).toBe(true)
  })
})

describe('revoke', () => {
  it('200 is withdrawn', async () => {
    for (const handler of [async () => new Response('', { status: 200 }), json(200, { note: LEAK })]) {
      expect(await setup(handler).api.revoke(REFRESH)).toBe('withdrawn')
    }
  })

  it('HTTP 400 with error invalid_token is gone', async () => {
    expect(await setup(json(400, { error: 'invalid_token', error_description: LEAK })).api.revoke(REFRESH)).toBe('gone')
  })

  it('HTTP 400 with any other error or unreadable body is unknown', async () => {
    for (const handler of [
      json(400, { error: 'invalid_grant' }),
      json(400, { error: 'INVALID_TOKEN' }),
      json(400, { error: ['invalid_token'] }),
      json(400, 'invalid_token'),
      async () => new Response(LEAK, { status: 400 }),
    ] as Handler[]) {
      expect(await setup(handler).api.revoke(REFRESH)).toBe('unknown')
    }
  })

  it('any other status is unknown', async () => {
    for (const status of [201, 204, 401, 403, 404, 429, 500, 503]) {
      expect(await setup(json(status, { error: 'invalid_token' })).api.revoke(REFRESH)).toBe('unknown')
    }
  })

  it('never throws: a thrown fetch, a throwing body read and a broken reply all give unknown', async () => {
    for (const handler of [
      async () => { throw new TypeError(LEAK + ' ' + CLIENT_SECRET) },
      async () => ({ status: 200, text: async () => { throw new Error(LEAK) } } as unknown as Response),
      async () => ({ status: 400, text: async () => { throw new Error(LEAK) } } as unknown as Response),
      json(400, { error: 'other' }),
    ] as Handler[]) {
      expect(await setup(handler).api.revoke(REFRESH)).toBe('unknown')
    }
  })
})
