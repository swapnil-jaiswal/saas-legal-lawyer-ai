/**
 * One sign-in, relay side: /v1/auth/config, /v1/auth/code, /v1/auth/renew and /v1/auth/disconnect.
 * docs/ONE_SIGN_IN.md holds the rules. Every failure is answered with one of the fixed texts below: no
 * code, verifier, token, key, email or Google text ever reaches an answer or a log.
 */
import { ERROR_STATUS } from '@arzi/core/api'
import type { ErrorCode } from '@arzi/core/api'
import { DRIVE_APPDATA_SCOPE } from '@arzi/core/apiAuth'
import type { AuthAnswer, AuthConfigResponse, AuthDisconnectResponse, DriveAnswer } from '@arzi/core/apiAuth'
import type { Env } from '../env'
import type { AccountId, AuthorizeResult } from '../signatures'
import type { AuthRouteDeps, GoogleOAuth, GoogleTokens, Grant, GrantCipher, GrantStore, HandleAuth } from '../signaturesAuth'
import type { GoogleTokenResult, SealedGrant } from '../signaturesAuth'
import { corsHeaders } from '../http'

/** Fixed texts only: no secret or upstream detail ever reaches an answer. */
const MESSAGES = {
  badRequest: 'The request is missing a valid field.',
  methodNotAllowed: 'This route does not take that method.',
  payloadTooLarge: 'The request is too large.',
  notConfigured: 'This feature is not configured.',
  unauthenticated: 'Sign in again.',
  notAllowed: 'This account is not approved.',
  originNotAllowed: 'This site may not call the relay.',
  upstreamUnavailable: 'A service the relay needs could not be reached.',
} as const satisfies Record<string, string>

/** The body of any auth POST is read with this cap: a long code or verifier is refused before it is parsed. */
const MAX_AUTH_BODY_BYTES = 8 * 1024
const MAX_CODE_CHARS = 2048
/** A PKCE verifier is 43 to 128 characters of A-Z a-z 0-9 - . _ ~. */
const CODE_VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Every refusal goes through deps.respond, so a route never builds its own answer format. */
const fail = (deps: AuthRouteDeps, code: ErrorCode, message: string): Response =>
  deps.respond(ERROR_STATUS[code], { error: { code, message } })

type BodyRead = { kind: 'ok'; text: string } | { kind: 'too_large' } | { kind: 'unreadable' }

/** Bytes and not characters, never more than the cap: an oversized body is refused, not parsed. */
const readBody = async (req: Request): Promise<BodyRead> => {
  let text: string
  try {
    text = await req.text()
  } catch {
    return { kind: 'unreadable' }
  }
  if (new TextEncoder().encode(text).length > MAX_AUTH_BODY_BYTES) return { kind: 'too_large' }
  return { kind: 'ok', text }
}

/** Exactly two fields, both valid: an unknown field is refused so a page cannot pick a redirect address. */
const parseCodeRequest = (text: string): { code: string; codeVerifier: string } | null => {
  let value: unknown
  try {
    value = JSON.parse(text) as unknown
  } catch {
    return null
  }
  if (!isObject(value)) return null
  const keys = Object.keys(value)
  if (keys.length !== 2 || !keys.includes('code') || !keys.includes('codeVerifier')) return null
  const { code, codeVerifier } = value
  if (typeof code !== 'string' || code.length < 1 || code.length > MAX_CODE_CHARS) return null
  if (typeof codeVerifier !== 'string' || !CODE_VERIFIER.test(codeVerifier)) return null
  return { code, codeVerifier }
}

/** The Origin header is required for /code and must be on the allowed list. It is the redirect address base. */
const allowedOrigin = (req: Request, env: Env): string | null => {
  const raw = req.headers.get('origin')
  if (raw === null) return null
  const origin = raw.trim()
  if (origin === '') return null
  const cors = corsHeaders(origin, env.ALLOWED_ORIGINS)
  return cors['Access-Control-Allow-Origin'] === undefined ? null : origin
}

const verifyDeps = (deps: AuthRouteDeps, env: Env) => ({
  clientId: env.GOOGLE_CLIENT_ID,
  nowMs: () => deps.now().getTime(),
  fetchJwks: deps.fetchJwks,
})

/** true only when Google says the token really carries the Drive scope, exactly. */
const driveAnswer = (tokens: GoogleTokens): DriveAnswer =>
  tokens.scopes.includes(DRIVE_APPDATA_SCOPE)
    ? { state: 'granted', accessToken: tokens.accessToken, expiresInSeconds: tokens.expiresInSeconds }
    : { state: 'off' }

const hasRefreshToken = (tokens: GoogleTokens): tokens is GoogleTokens & { refreshToken: string } =>
  tokens.refreshToken !== null && tokens.refreshToken !== ''

/** A stored grant that does not open (the key changed) counts as nothing stored. */
const openGrant = async (cipher: GrantCipher, account: AccountId, sealed: SealedGrant): Promise<Grant | null> => {
  try {
    return await cipher.open(account, sealed)
  } catch {
    return null
  }
}

/** A sign-in never fails because storing failed: it answers with needsConsent: true instead. */
const sealAndPut = async (
  cipher: GrantCipher,
  grants: GrantStore,
  account: AccountId,
  refreshToken: string,
  scopes: readonly string[],
  savedAt: string,
): Promise<boolean> => {
  try {
    const sealed = await cipher.seal(account, { refreshToken, scopes: [...scopes] }, savedAt)
    await grants.put(account, sealed)
    return true
  } catch {
    return false
  }
}

/** Withdraw a new token at Google after the answer; best effort and never awaited before replying. */
const withdrawLater = (deps: AuthRouteDeps, oauth: GoogleOAuth, token: string): void => {
  const work = (async () => {
    try {
      await oauth.revoke(token)
    } catch {
      // Best effort only: the account is already refused, so a late failure changes nothing here.
    }
  })()
  deps.waitUntil(work)
}

/** The answer when nothing is stored that can renew the session: the next visible sign-in asks consent. */
const noGrantAnswer: AuthAnswer = { idToken: null, drive: { state: 'off' }, needsConsent: true }

const notConfigured = (deps: AuthRouteDeps): Response =>
  fail(deps, 'not_configured', MESSAGES.notConfigured)

const handleConfig = async (req: Request, deps: AuthRouteDeps): Promise<Response> => {
  if (req.method !== 'GET') return fail(deps, 'method_not_allowed', MESSAGES.methodNotAllowed)
  const body: AuthConfigResponse = { oneSignIn: deps.oauth !== null && deps.cipher !== null && deps.grants !== null }
  return deps.respond(200, body)
}

const handleCode = async (req: Request, env: Env, deps: AuthRouteDeps): Promise<Response> => {
  const oauth = deps.oauth
  const cipher = deps.cipher
  const grants = deps.grants
  if (oauth === null || cipher === null || grants === null) return notConfigured(deps)

  const origin = allowedOrigin(req, env)
  if (origin === null) return fail(deps, 'origin_not_allowed', MESSAGES.originNotAllowed)

  const body = await readBody(req)
  if (body.kind === 'too_large') return fail(deps, 'payload_too_large', MESSAGES.payloadTooLarge)
  if (body.kind === 'unreadable') return fail(deps, 'bad_request', MESSAGES.badRequest)
  const parsed = parseCodeRequest(body.text)
  if (parsed === null) return fail(deps, 'bad_request', MESSAGES.badRequest)

  let exchanged: GoogleTokenResult
  try {
    exchanged = await oauth.exchangeCode({
      code: parsed.code,
      codeVerifier: parsed.codeVerifier,
      redirectUri: origin + '/',
    })
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  if (!exchanged.ok) {
    return exchanged.reason === 'refused'
      ? fail(deps, 'unauthenticated', MESSAGES.unauthenticated)
      : fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  const tokens = exchanged.tokens

  // No ID token, or one that does not verify, gives no session and nothing is stored.
  const idToken = tokens.idToken
  if (idToken === null) return fail(deps, 'unauthenticated', MESSAGES.unauthenticated)
  let verified: Awaited<ReturnType<AuthRouteDeps['verify']>>
  try {
    verified = await deps.verify(idToken, verifyDeps(deps, env))
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  if (!verified.ok) {
    return verified.reason === 'keys_unavailable'
      ? fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
      : fail(deps, 'unauthenticated', MESSAGES.unauthenticated)
  }
  const { email, sub: account } = verified.identity

  // The approved list is checked BEFORE anything is stored. A refused account's new tokens are withdrawn.
  let allowed: boolean
  try {
    allowed = await deps.allowList.isAllowed(email, account)
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  if (!allowed) {
    withdrawLater(deps, oauth, hasRefreshToken(tokens) ? tokens.refreshToken : tokens.accessToken)
    return fail(deps, 'not_allowed', MESSAGES.notAllowed)
  }

  let needsConsent: boolean
  if (hasRefreshToken(tokens)) {
    // A refresh token that came with the code replaces the stored one.
    const stored = await sealAndPut(cipher, grants, account, tokens.refreshToken, tokens.scopes, deps.now().toISOString())
    needsConsent = !stored
  } else {
    // No refresh token came: the stored grant is kept only if it opens, otherwise the next sign-in asks consent.
    try {
      const sealed = await grants.get(account)
      needsConsent = sealed === null || (await openGrant(cipher, account, sealed)) === null
    } catch {
      needsConsent = true
    }
  }

  const answer: AuthAnswer = { idToken, drive: driveAnswer(tokens), needsConsent }
  return deps.respond(200, answer)
}

/** Sign-in and approval for /renew and /disconnect: deps.authorize as every other route uses it. */
const authorized = async (
  req: Request,
  env: Env,
  deps: AuthRouteDeps,
): Promise<AuthorizeResult | Response> => {
  try {
    return await deps.authorize(req, env, deps)
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
}

const handleRenew = async (req: Request, env: Env, deps: AuthRouteDeps): Promise<Response> => {
  const oauth = deps.oauth
  const cipher = deps.cipher
  const grants = deps.grants
  if (oauth === null || cipher === null || grants === null) return notConfigured(deps)

  const read = await readBody(req)
  if (read.kind === 'too_large') return fail(deps, 'payload_too_large', MESSAGES.payloadTooLarge)
  if (read.kind === 'unreadable') return fail(deps, 'bad_request', MESSAGES.badRequest)

  const auth = await authorized(req, env, deps)
  if (auth instanceof Response) return auth
  if (!auth.ok) return auth.response
  const account = auth.account

  let sealed: SealedGrant | null
  try {
    sealed = await grants.get(account)
  } catch {
    // The grant store could not be read, so nothing is known to be stored; a retry is safe.
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  if (sealed === null) return deps.respond(200, noGrantAnswer)
  const grant = await openGrant(cipher, account, sealed)
  if (grant === null) return deps.respond(200, noGrantAnswer)

  let refreshed: GoogleTokenResult
  try {
    refreshed = await oauth.refresh(grant.refreshToken)
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  if (!refreshed.ok) {
    if (refreshed.reason === 'refused') {
      // Remove exactly the grant that was tried: a newer one stored meanwhile is never lost.
      try {
        await grants.remove(account, sealed.id)
      } catch {
        // The token is dead at Google either way; the answer still asks the next sign-in for consent.
      }
      return deps.respond(200, noGrantAnswer)
    }
    // Google being down removes nothing.
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  const tokens = refreshed.tokens

  // A new ID token is verified and its sub must equal the caller's; otherwise 401 and nothing is stored.
  let idToken: string | null = null
  if (tokens.idToken !== null) {
    let verified: Awaited<ReturnType<AuthRouteDeps['verify']>>
    try {
      verified = await deps.verify(tokens.idToken, verifyDeps(deps, env))
    } catch {
      return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
    }
    if (!verified.ok) {
      return verified.reason === 'keys_unavailable'
        ? fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
        : fail(deps, 'unauthenticated', MESSAGES.unauthenticated)
    }
    if (verified.identity.sub !== account) return fail(deps, 'unauthenticated', MESSAGES.unauthenticated)
    idToken = tokens.idToken
  }

  let needsConsent = false
  if (hasRefreshToken(tokens)) {
    // A rotated refresh token is stored. When that fails the session in hand still runs; the next visible
    // sign-in is asked for consent because the stored grant may no longer renew it.
    const stored = await sealAndPut(cipher, grants, account, tokens.refreshToken, tokens.scopes, deps.now().toISOString())
    needsConsent = !stored
  }

  const answer: AuthAnswer = { idToken, drive: driveAnswer(tokens), needsConsent }
  return deps.respond(200, answer)
}

const handleDisconnect = async (req: Request, env: Env, deps: AuthRouteDeps): Promise<Response> => {
  const oauth = deps.oauth
  const cipher = deps.cipher
  const grants = deps.grants
  if (oauth === null || cipher === null || grants === null) return notConfigured(deps)

  const read = await readBody(req)
  if (read.kind === 'too_large') return fail(deps, 'payload_too_large', MESSAGES.payloadTooLarge)
  if (read.kind === 'unreadable') return fail(deps, 'bad_request', MESSAGES.badRequest)

  const auth = await authorized(req, env, deps)
  if (auth instanceof Response) return auth
  if (!auth.ok) return auth.response
  const account = auth.account

  let sealed: SealedGrant | null
  try {
    sealed = await grants.get(account)
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  if (sealed === null) {
    const body: AuthDisconnectResponse = { disconnected: true }
    return deps.respond(200, body)
  }
  const grant = await openGrant(cipher, account, sealed)
  if (grant === null) {
    // A stored grant that does not open counts as nothing stored.
    const body: AuthDisconnectResponse = { disconnected: true }
    return deps.respond(200, body)
  }

  let revoked: boolean
  try {
    revoked = await oauth.revoke(grant.refreshToken)
  } catch {
    revoked = false
  }
  if (!revoked) {
    // Google could not be reached: the grant stays so the advocate can try again.
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  try {
    await grants.remove(account, sealed.id)
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  const body: AuthDisconnectResponse = { disconnected: true }
  return deps.respond(200, body)
}

export const handleAuth: HandleAuth = async (req, env, deps, op) => {
  if (op === 'config') return handleConfig(req, deps)
  if (req.method !== 'POST') return fail(deps, 'method_not_allowed', MESSAGES.methodNotAllowed)
  if (op === 'code') return handleCode(req, env, deps)
  if (op === 'renew') return handleRenew(req, env, deps)
  return handleDisconnect(req, env, deps)
}
