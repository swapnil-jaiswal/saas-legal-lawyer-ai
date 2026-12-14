// The bench's stand-in for Google's one sign-in: the authorization page, the token address and the revoke address.
// Pure state and answers, no sockets and no logging, so a unit test can drive every case directly. Every account,
// code and token here is made up; the only email is advocate@example.com, assembled from parts. The three account ids
// match the three people in relay-entry.ts, so a code for testbench-a mints a token that the bench relay's own verify
// step accepts. The authorization checks follow docs/ONE_SIGN_IN.md: PKCE S256, the site root as the redirect,
// prompt only select_account, consent or none, and login_hint only ever an account id.
import { createHash } from 'node:crypto'

const EMAIL = ['advocate', 'example.com'].join('@')

/** The three made-up people: two approved, and the stranger the relay's allow-list refuses. */
export const GOOGLE_PEOPLE = Object.freeze([
  Object.freeze({ sub: 'testbench-a', approved: true }),
  Object.freeze({ sub: 'testbench-b', approved: true }),
  Object.freeze({ sub: 'testbench-stranger', approved: false }),
])

const PROMPTS = new Set(['', 'select_account', 'consent', 'none'])

const b64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
const escapeAttr = (text) =>
  String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** The URL a redirect_uri must be: the site's own root on this machine, never anywhere else. */
const staysHere = (value) => {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' &&
      (url.hostname === '127.0.0.1' || url.hostname === 'localhost') &&
      url.pathname === '/' && url.search === '' && url.hash === ''
  } catch {
    return false
  }
}

/** A refusal with fixed words only: no value that arrived is ever repeated in the answer. */
const badRequest = (error = 'invalid_request') => ({
  status: 400,
  json: { error, error_description: 'an invented request' },
})

/**
 * @param {{ clientId?: string, clientSecret?: string, nowSec?: () => number }} [options]
 */
export const createGoogleOAuthStandIn = (options = {}) => {
  const clientId = options.clientId ?? 'bench-client.apps.example'
  const clientSecret = options.clientSecret ?? 'fake-client-secret'
  const nowSec = options.nowSec ?? (() => Math.floor(Date.now() / 1000))
  let seq = 0
  /** code -> { sub, scopes, redirectUri, challenge } */
  const codes = new Map()
  /** refresh token -> { sub, scopes } */
  const refreshTokens = new Map()
  /** access token -> the refresh token of the same grant. */
  const accessToRefresh = new Map()
  /** Tokens that were withdrawn at the revoke address. */
  const revoked = new Set()

  const idTokenFor = (sub) => {
    const now = nowSec()
    const header = b64url({ alg: 'RS256', typ: 'JWT' })
    const payload = b64url({
      iss: 'https://accounts.google.com', aud: clientId, sub, email: EMAIL, email_verified: true,
      iat: now, exp: now + 3600,
    })
    return `${header}.${payload}.fake-signature`
  }

  const mintCode = (sub, scopes, redirectUri, challenge) => {
    seq += 1
    const code = `fake-code-${seq}`
    codes.set(code, { sub, scopes, redirectUri, challenge })
    return code
  }

  const tokensFor = (sub, scopes) => {
    seq += 1
    const refreshToken = `fake-refresh-${seq}`
    const accessToken = `fake-access-${seq}`
    refreshTokens.set(refreshToken, { sub, scopes })
    accessToRefresh.set(accessToken, refreshToken)
    return {
      status: 200,
      json: {
        access_token: accessToken,
        expires_in: 3600,
        refresh_token: refreshToken,
        id_token: idTokenFor(sub),
        scope: scopes.join(' '),
        token_type: 'Bearer',
      },
    }
  }

  const backTo = (redirectUri, fields) => {
    const url = new URL(redirectUri)
    for (const [key, value] of Object.entries(fields)) url.searchParams.set(key, value)
    return { status: 302, location: url.toString() }
  }

  /**
   * GET /o/oauth2/v2/auth. A request that breaks the contract is refused with fixed words. Without prompt=none it
   * shows the three made-up people (the account list, or the consent screen); with prompt=none and a known
   * login_hint it answers at once, as Google does when the browser already has that account.
   */
  const authorize = (params) => {
    const client = params.get('client_id') ?? ''
    const redirectUri = params.get('redirect_uri') ?? ''
    const responseType = params.get('response_type') ?? ''
    const state = params.get('state') ?? ''
    const prompt = params.get('prompt') ?? ''
    const loginHint = params.get('login_hint') ?? ''
    const scopes = (params.get('scope') ?? '').split(/\s+/).filter((scope) => scope !== '')
    const challenge = params.get('code_challenge') ?? ''
    const method = params.get('code_challenge_method') ?? ''
    if (client !== clientId) return badRequest('invalid_client')
    if (!staysHere(redirectUri)) return badRequest()
    if (responseType !== 'code') return badRequest()
    if (scopes.length === 0) return badRequest()
    if (state === '') return badRequest()
    if (challenge === '' || method !== 'S256') return badRequest()
    if ((params.get('access_type') ?? '') !== 'offline') return badRequest()
    if (params.has('include_granted_scopes')) return badRequest()
    if (!PROMPTS.has(prompt)) return badRequest()
    // login_hint is an account id (sub), never an email address.
    if (loginHint.includes('@')) return badRequest()
    if (prompt === 'none') {
      if (!GOOGLE_PEOPLE.some((person) => person.sub === loginHint)) {
        return backTo(redirectUri, { error: 'login_required', state })
      }
      const code = mintCode(loginHint, scopes, redirectUri, challenge)
      return backTo(redirectUri, { code, state, ...(scopes.length > 0 ? { scope: scopes.join(' ') } : {}) })
    }
    const items = GOOGLE_PEOPLE.map((person) => {
      const code = mintCode(person.sub, scopes, redirectUri, challenge)
      const href = new URL(redirectUri)
      href.searchParams.set('code', code)
      href.searchParams.set('state', state)
      if (scopes.length > 0) href.searchParams.set('scope', scopes.join(' '))
      const note = person.approved ? 'approved' : 'not on the approved list'
      return `<li><a href="${escapeAttr(href.toString())}">${escapeAttr(person.sub)}</a> (${note})</li>`
    }).join('')
    const heading = prompt === 'consent'
      ? 'Choose a made-up account and allow Drive'
      : 'Choose a made-up account'
    return {
      status: 200,
      contentType: 'text/html; charset=utf-8',
      html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Invented Google sign-in</title></head>`
        + `<body><h1>${heading}</h1><p>This is the bench's stand-in for Google's sign-in page.</p>`
        + `<ul>${items}</ul></body></html>`,
    }
  }

  /**
   * POST /token. A form body with grant_type=authorization_code or refresh_token. The client id and secret must be
   * the bench's own; PKCE is checked when the authorization request carried a challenge.
   */
  const token = (params) => {
    const get = (name) => params.get(name) ?? ''
    if (get('client_id') !== clientId || get('client_secret') !== clientSecret) {
      return { status: 401, json: { error: 'invalid_client', error_description: 'an invented client' } }
    }
    if (get('grant_type') === 'authorization_code') {
      const code = get('code')
      const entry = codes.get(code)
      codes.delete(code)
      if (entry === undefined || get('redirect_uri') !== entry.redirectUri) {
        return { status: 400, json: { error: 'invalid_grant', error_description: 'an invented code' } }
      }
      if (entry.challenge !== '') {
        const check = createHash('sha256').update(get('code_verifier')).digest('base64url')
        if (check !== entry.challenge) {
          return { status: 400, json: { error: 'invalid_grant', error_description: 'an invented verifier' } }
        }
      }
      return tokensFor(entry.sub, entry.scopes)
    }
    if (get('grant_type') === 'refresh_token') {
      const old = get('refresh_token')
      const entry = refreshTokens.get(old)
      if (entry === undefined || revoked.has(old)) {
        return { status: 400, json: { error: 'invalid_grant', error_description: 'an invented refresh token' } }
      }
      // Every refresh rotates the token, as Google may, so the relay's storing of a rotated one is exercised.
      refreshTokens.delete(old)
      return tokensFor(entry.sub, entry.scopes)
    }
    return { status: 400, json: { error: 'unsupported_grant_type', error_description: 'an invented request' } }
  }

  /**
   * POST /revoke. 200 for a withdrawn token or one already gone; a withdrawn refresh token stops working at once,
   * and withdrawing either token of a grant ends the grant.
   */
  const revoke = (params) => {
    const tokenText = params.get('token') ?? ''
    if (tokenText === '') return badRequest()
    revoked.add(tokenText)
    const linked = accessToRefresh.get(tokenText)
    if (linked !== undefined) {
      revoked.add(linked)
      refreshTokens.delete(linked)
      accessToRefresh.delete(tokenText)
    }
    refreshTokens.delete(tokenText)
    return { status: 200, json: {} }
  }

  return { authorize, token, revoke, clientId }
}
