/**
 * One sign-in, relay side: /v1/auth/config, /v1/auth/code, /v1/auth/renew, /v1/auth/signout and
 * /v1/auth/disconnect. docs/ONE_SIGN_IN.md holds the rules. Every failure is answered with one of the fixed
 * texts below: no code, verifier, token, renewal key, email or Google text ever reaches an answer or a log.
 */
import { ERROR_STATUS } from '@arzi/core/api'
import type { ErrorCode } from '@arzi/core/api'
import { DRIVE_APPDATA_SCOPE, RENEWAL_LIFETIME_MS } from '@arzi/core/apiAuth'
import type { AuthCodeAnswer, AuthConfigResponse, AuthDisconnectResponse, AuthRenewAnswer, AuthSignOutResponse,
  DriveAnswer } from '@arzi/core/apiAuth'
import type { Env } from '../env'
import type { AccountId, AuthorizeResult } from '../signatures'
import type { AuthRouteDeps, GoogleOAuth, GoogleTokens, Grant, GrantCipher, GrantStore, HandleAuth } from '../signaturesAuth'
import type { GoogleTokenResult, RenewableSession, RevokeResult, SealedGrant } from '../signaturesAuth'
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
const MAX_SUB_CHARS = 255
/** A PKCE verifier is 43 to 128 characters of A-Z a-z 0-9 - . _ ~. */
const CODE_VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/
/** 32 random bytes as base64url without padding: 43 characters of A-Z a-z 0-9 _ -. */
const RENEW_KEY = /^[A-Za-z0-9_-]{43}$/
/** A browser id the page made up: 22 to 64 characters of A-Z a-z 0-9 _ -. */
const BROWSER_ID = /^[A-Za-z0-9_-]{22,64}$/
/** At most this many /code calls a minute from one address. */
const RATE_LIMIT_PER_MINUTE = 30
/** The in-memory rate map holds at most this many addresses; old minutes are dropped on every call. */
const RATE_LIMIT_MAX_ADDRESSES = 1000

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

const parseJson = (text: string): Json | null => {
  let value: unknown
  try {
    value = JSON.parse(text) as unknown
  } catch {
    return null
  }
  return isObject(value) ? value : null
}

/** Exactly four fields, all valid: an unknown field is refused so a page cannot pick a redirect address. */
const parseCodeRequest = (
  text: string,
): { code: string; codeVerifier: string; drive: boolean; browser: string } | null => {
  const value = parseJson(text)
  if (value === null) return null
  const keys = Object.keys(value)
  if (
    keys.length !== 4 ||
    !keys.includes('code') ||
    !keys.includes('codeVerifier') ||
    !keys.includes('drive') ||
    !keys.includes('browser')
  ) {
    return null
  }
  const { code, codeVerifier, drive, browser } = value
  if (typeof code !== 'string' || code.length < 1 || code.length > MAX_CODE_CHARS) return null
  if (typeof codeVerifier !== 'string' || !CODE_VERIFIER.test(codeVerifier)) return null
  if (typeof drive !== 'boolean') return null
  if (typeof browser !== 'string' || !BROWSER_ID.test(browser)) return null
  return { code, codeVerifier, drive, browser }
}

/** Exactly two fields: sub is 1 to 255 characters and renewKey is 43 base64url characters. */
const parseSessionRequest = (text: string): { sub: string; renewKey: string } | null => {
  const value = parseJson(text)
  if (value === null) return null
  const keys = Object.keys(value)
  if (keys.length !== 2 || !keys.includes('sub') || !keys.includes('renewKey')) return null
  const { sub, renewKey } = value
  if (typeof sub !== 'string' || sub.length < 1 || sub.length > MAX_SUB_CHARS) return null
  if (typeof renewKey !== 'string' || !RENEW_KEY.test(renewKey)) return null
  return { sub, renewKey }
}

/** Exactly one field: driveToken is text or null. */
const parseDisconnectRequest = (text: string): { driveToken: string | null } | null => {
  const value = parseJson(text)
  if (value === null) return null
  const keys = Object.keys(value)
  if (keys.length !== 1 || !keys.includes('driveToken')) return null
  const { driveToken } = value
  if (driveToken !== null && typeof driveToken !== 'string') return null
  return { driveToken }
}

/** The Origin header is required for /code, /renew and /signout and must be on the allowed list. */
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

const hasDriveScope = (scopes: readonly string[]): boolean => scopes.includes(DRIVE_APPDATA_SCOPE)

/** true only when Google says the token really carries the Drive scope, exactly, AND this session chose Drive. */
const driveFor = (tokens: GoogleTokens, choseDrive: boolean): DriveAnswer =>
  choseDrive && hasDriveScope(tokens.scopes)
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

/** Best effort: a refused step never changes the answer the caller has already chosen. */
const bestEffort = async (work: () => Promise<unknown>): Promise<void> => {
  try {
    await work()
  } catch {
    // Best effort only.
  }
}

/** Withdraw a token and delete the stored grant and every session, all after the answer, through waitUntil. */
const cleanupLater = (
  deps: AuthRouteDeps,
  oauth: GoogleOAuth,
  grants: GrantStore,
  account: AccountId,
  token: string,
): void => {
  const work = (async () => {
    await bestEffort(() => oauth.revoke(token))
    await bestEffort(() => grants.remove(account, null))
    await bestEffort(() => grants.removeSession(account, null))
  })()
  deps.waitUntil(work)
}

const notConfigured = (deps: AuthRouteDeps): Response =>
  fail(deps, 'not_configured', MESSAGES.notConfigured)

const handleConfig = async (req: Request, deps: AuthRouteDeps): Promise<Response> => {
  if (req.method !== 'GET') return fail(deps, 'method_not_allowed', MESSAGES.methodNotAllowed)
  const body: AuthConfigResponse = { oneSignIn: deps.oauth !== null && deps.cipher !== null && deps.grants !== null }
  return deps.respond(200, body)
}

// ---------------------------------------------------------------------------------------------------------------
// /code rate limit: one small in-memory Map keyed by CF-Connecting-IP (one shared bucket without the header).
// It is never stored or logged, old minutes are dropped and the map holds at most 1000 addresses.

interface RateBucket { minute: number; count: number }
const rateBuckets = new Map<string, RateBucket>()

/** true when this address has used its 30 calls of the minute; the counter is kept in this module only. */
const rateLimited = (req: Request, nowMs: number): boolean => {
  const minute = Math.floor(nowMs / 60_000)
  for (const [key, bucket] of rateBuckets) {
    if (bucket.minute !== minute) rateBuckets.delete(key)
  }
  const address = req.headers.get('cf-connecting-ip')?.trim() ?? ''
  const current = rateBuckets.get(address)
  if (current === undefined) {
    if (rateBuckets.size >= RATE_LIMIT_MAX_ADDRESSES) {
      const oldest = rateBuckets.keys().next().value
      if (oldest !== undefined) rateBuckets.delete(oldest)
    }
    rateBuckets.set(address, { minute, count: 1 })
    return false
  }
  if (current.count >= RATE_LIMIT_PER_MINUTE) return true
  current.count += 1
  return false
}

/** 32 random bytes as base64url without padding, and the lower-case hex SHA-256 of its text. */
const makeRenewKey = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const sha256Hex = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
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

  const now = deps.now()
  const nowMs = now.getTime()
  if (rateLimited(req, nowMs)) {
    // packages/core/src/api.ts has no 'rate_limited' code, so the contract asks for 503 upstream_unavailable.
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }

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

  // The approved list is checked BEFORE anything is stored. A refused account's new tokens are withdrawn and
  // its stored grant and sessions are deleted, all best effort after the answer.
  let allowed: boolean
  try {
    allowed = await deps.allowList.isAllowed(email, account)
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  if (!allowed) {
    cleanupLater(deps, oauth, grants, account, hasRefreshToken(tokens) ? tokens.refreshToken : tokens.accessToken)
    return fail(deps, 'not_allowed', MESSAGES.notAllowed)
  }

  const savedAt = now.toISOString()
  const choseDrive = parsed.drive
  let renewKey: string | null = null
  let needsConsent = false
  let storageFailed = false
  let grantUsable = false
  const hasToken = hasRefreshToken(tokens)

  // Grant and session are written in one step (signIn) and only while the stored grant is still the one that was
  // read. On false the stored grant is read again and the decision made again, up to 3 attempts; then it counts
  // as a storage failure.
  for (let attempt = 0; attempt < 3; attempt++) {
    let existing: SealedGrant | null
    try {
      existing = await grants.get(account)
    } catch {
      storageFailed = true
      break
    }
    const existingGrant = existing === null ? null : await openGrant(cipher, account, existing)
    let sealedToWrite: SealedGrant | null = null
    let usable: boolean
    let consent = false

    if (hasToken) {
      // A refresh token that came with the code replaces the stored one, except that a grant with the Drive scope
      // is never replaced by one without it.
      const keepExisting = existingGrant !== null && hasDriveScope(existingGrant.scopes) && !hasDriveScope(tokens.scopes)
      if (keepExisting) {
        // A grant kept because it has Drive still gives this session a renewKey.
        usable = true
      } else {
        try {
          sealedToWrite = await cipher.seal(
            account,
            { refreshToken: tokens.refreshToken, scopes: [...tokens.scopes] },
            savedAt,
          )
          usable = true
        } catch {
          // A refresh token that is not stored is dropped and NOT withdrawn at Google.
          storageFailed = true
          break
        }
      }
    } else {
      // No refresh token came: the stored grant is kept only if it opens, otherwise the next sign-in asks consent.
      usable = existingGrant !== null
      // A stored grant from a "this device only" sign-in can't renew the Drive this session chose and Google gave:
      // only a consent makes Google send a refresh token that can.
      consent = existingGrant === null ||
        (choseDrive && hasDriveScope(tokens.scopes) && !hasDriveScope(existingGrant.scopes))
    }

    if (!usable) {
      // Nothing stored that opens and no refresh token: no session can be written.
      grantUsable = false
      needsConsent = consent
      break
    }

    try {
      const key = makeRenewKey()
      const hash = await sha256Hex(key)
      const session: RenewableSession = {
        hash,
        drive: choseDrive,
        endsAtMs: nowMs + RENEWAL_LIFETIME_MS,
        browser: parsed.browser,
      }
      const written = await grants.signIn(account, {
        sealed: sealedToWrite,
        expectId: existing === null ? null : existing.id,
        session,
        nowMs,
      })
      if (written) {
        grantUsable = true
        needsConsent = consent
        renewKey = key
        break
      }
    } catch {
      storageFailed = true
      break
    }
    if (attempt === 2) {
      // Still contended after three attempts: counts as a storage failure.
      storageFailed = true
    }
  }

  if (storageFailed) {
    // A storage that failed gives renewKey null and needsConsent false: consent would not repair it.
    renewKey = null
    needsConsent = false
  } else if (!grantUsable) {
    renewKey = null
  }

  const answer: AuthCodeAnswer = {
    idToken,
    drive: driveFor(tokens, choseDrive),
    renewKey,
    needsConsent,
  }
  return deps.respond(200, answer)
}

/** Sign-in and approval for /disconnect: deps.authorize as every other route uses it. */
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

/** Remove exactly the grant that was tried (by id) and one session; false when the storage is down. */
const removeTried = async (
  grants: GrantStore,
  account: AccountId,
  id: string,
  hash: string,
): Promise<boolean> => {
  try {
    await grants.remove(account, id)
    await grants.removeSession(account, hash)
    return true
  } catch {
    return false
  }
}

const handleRenew = async (req: Request, env: Env, deps: AuthRouteDeps): Promise<Response> => {
  const oauth = deps.oauth
  const cipher = deps.cipher
  const grants = deps.grants
  if (oauth === null || cipher === null || grants === null) return notConfigured(deps)

  const origin = allowedOrigin(req, env)
  if (origin === null) return fail(deps, 'origin_not_allowed', MESSAGES.originNotAllowed)

  const read = await readBody(req)
  if (read.kind === 'too_large') return fail(deps, 'payload_too_large', MESSAGES.payloadTooLarge)
  if (read.kind === 'unreadable') return fail(deps, 'bad_request', MESSAGES.badRequest)
  const parsed = parseSessionRequest(read.text)
  if (parsed === null) return fail(deps, 'bad_request', MESSAGES.badRequest)

  const account = parsed.sub
  const now = deps.now()
  const nowMs = now.getTime()
  const hash = await sha256Hex(parsed.renewKey)

  let session: RenewableSession | null
  try {
    session = await grants.findSession(account, hash, nowMs)
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  if (session === null) return fail(deps, 'unauthenticated', MESSAGES.unauthenticated)

  let sealed: SealedGrant | null
  try {
    sealed = await grants.get(account)
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  if (sealed === null) {
    // No grant: the session is removed and the answer is 401.
    try {
      await grants.removeSession(account, hash)
    } catch {
      return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
    }
    return fail(deps, 'unauthenticated', MESSAGES.unauthenticated)
  }
  const grant = await openGrant(cipher, account, sealed)
  if (grant === null) {
    // One that does not open: exactly the grant that was tried is removed, the session too, answer 401.
    const removed = await removeTried(grants, account, sealed.id, hash)
    return removed
      ? fail(deps, 'unauthenticated', MESSAGES.unauthenticated)
      : fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }

  let refreshed: GoogleTokenResult
  try {
    refreshed = await oauth.refresh(grant.refreshToken)
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  if (!refreshed.ok) {
    if (refreshed.reason === 'refused') {
      // Exactly the grant that was tried (by id) and the session are removed; the answer is 401.
      const removed = await removeTried(grants, account, sealed.id, hash)
      return removed
        ? fail(deps, 'unauthenticated', MESSAGES.unauthenticated)
        : fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
    }
    // Google being down removes nothing.
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  const tokens = refreshed.tokens

  // No ID token in Google's answer is 503 and removes nothing.
  if (tokens.idToken === null) return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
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

  // The account must still be approved, read again with the email in the new token.
  let allowed: boolean
  try {
    allowed = await deps.allowList.isAllowed(verified.identity.email, account)
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  if (!allowed) {
    // Not approved: the grant and the sessions are deleted and withdrawn (best effort), answer 403.
    await bestEffort(() => oauth.revoke(hasRefreshToken(tokens) ? tokens.refreshToken : grant.refreshToken))
    await bestEffort(() => grants.remove(account, null))
    await bestEffort(() => grants.removeSession(account, null))
    return fail(deps, 'not_allowed', MESSAGES.notAllowed)
  }

  // A rotated refresh token is stored only while the stored grant still has the id that was tried.
  if (hasRefreshToken(tokens)) {
    try {
      const sealedNew = await cipher.seal(
        account,
        { refreshToken: tokens.refreshToken, scopes: [...tokens.scopes] },
        now.toISOString(),
      )
      await grants.put(account, sealedNew, sealed.id)
    } catch {
      // The tokens in hand are good, and throwing them away would not bring the new refresh token back.
    }
  }

  // The very last step before the answer: the session is looked up again, after the ID token check, the
  // approved list and the storing of a rotated token. One signed out by now gets 401 and no token; a token
  // rotated for a session that has just ended never brings the grant back (the put above needs the tried id).
  let stillThere: RenewableSession | null
  try {
    stillThere = await grants.findSession(account, hash, deps.now().getTime())
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  if (stillThere === null) return fail(deps, 'unauthenticated', MESSAGES.unauthenticated)

  // Renewing does not move the end of the session. Drive is off for a session that chose device only.
  const answer: AuthRenewAnswer = {
    idToken: tokens.idToken,
    drive: driveFor(tokens, session.drive),
  }
  return deps.respond(200, answer)
}

const handleSignOut = async (req: Request, env: Env, deps: AuthRouteDeps): Promise<Response> => {
  const oauth = deps.oauth
  const cipher = deps.cipher
  const grants = deps.grants
  if (oauth === null || cipher === null || grants === null) return notConfigured(deps)

  const origin = allowedOrigin(req, env)
  if (origin === null) return fail(deps, 'origin_not_allowed', MESSAGES.originNotAllowed)

  const read = await readBody(req)
  if (read.kind === 'too_large') return fail(deps, 'payload_too_large', MESSAGES.payloadTooLarge)
  if (read.kind === 'unreadable') return fail(deps, 'bad_request', MESSAGES.badRequest)
  const parsed = parseSessionRequest(read.text)
  if (parsed === null) return fail(deps, 'bad_request', MESSAGES.badRequest)

  const hash = await sha256Hex(parsed.renewKey)
  try {
    await grants.endSession(parsed.sub, hash, deps.now().getTime())
  } catch {
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  const body: AuthSignOutResponse = { signedOut: true }
  return deps.respond(200, body)
}

const handleDisconnect = async (req: Request, env: Env, deps: AuthRouteDeps): Promise<Response> => {
  const oauth = deps.oauth
  const cipher = deps.cipher
  const grants = deps.grants
  if (oauth === null || cipher === null || grants === null) return notConfigured(deps)

  const read = await readBody(req)
  if (read.kind === 'too_large') return fail(deps, 'payload_too_large', MESSAGES.payloadTooLarge)
  if (read.kind === 'unreadable') return fail(deps, 'bad_request', MESSAGES.badRequest)
  const parsed = parseDisconnectRequest(read.text)
  if (parsed === null) return fail(deps, 'bad_request', MESSAGES.badRequest)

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
  const grant = sealed === null ? null : await openGrant(cipher, account, sealed)
  const storedToken = grant !== null ? grant.refreshToken : null
  const driveToken = parsed.driveToken !== null && parsed.driveToken !== '' ? parsed.driveToken : null
  const token = storedToken ?? driveToken

  if (token === null) {
    // Nothing to withdraw with: the stored value is deleted and the answer is disconnected false.
    if (sealed !== null) {
      try {
        await grants.remove(account, sealed.id)
      } catch {
        return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
      }
    }
    const body: AuthDisconnectResponse = { disconnected: false }
    return deps.respond(200, body)
  }

  let revoked: RevokeResult
  try {
    revoked = await oauth.revoke(token)
  } catch {
    revoked = 'unknown'
  }
  if (revoked === 'gone' && storedToken === null) {
    // The page's own Drive token had only ended: that says nothing about the permission, so nothing is claimed.
    if (sealed !== null) await bestEffort(() => grants.remove(account, sealed.id))
    const body: AuthDisconnectResponse = { disconnected: false }
    return deps.respond(200, body)
  }
  if (revoked === 'unknown') {
    // Google could not be reached: 503 and nothing is deleted.
    return fail(deps, 'upstream_unavailable', MESSAGES.upstreamUnavailable)
  }
  // Google confirmed: the stored value is deleted whether or not it opened, and every session is removed. A storage
  // that fails now changes nothing about the permission: what is left over ends at its first renewal.
  if (sealed !== null) await bestEffort(() => grants.remove(account, sealed.id))
  await bestEffort(() => grants.removeSession(account, null))
  const body: AuthDisconnectResponse = { disconnected: true }
  return deps.respond(200, body)
}

export const handleAuth: HandleAuth = async (req, env, deps, op) => {
  if (op === 'config') return handleConfig(req, deps)
  if (req.method !== 'POST') return fail(deps, 'method_not_allowed', MESSAGES.methodNotAllowed)
  if (op === 'code') return handleCode(req, env, deps)
  if (op === 'renew') return handleRenew(req, env, deps)
  if (op === 'signout') return handleSignOut(req, env, deps)
  return handleDisconnect(req, env, deps)
}
