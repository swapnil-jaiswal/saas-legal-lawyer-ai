import type { FetchGoogleJwks, Jwk, VerifyFailure, VerifyGoogleIdToken, VerifyResult } from './signatures'

const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs'

/** Google issues ID tokens under both forms of its issuer name. */
const GOOGLE_ISSUERS: readonly string[] = ['https://accounts.google.com', 'accounts.google.com']

/** The only algorithm we accept. The token header is attacker controlled and is never consulted for this. */
const ALG = 'RS256'
const IMPORT_PARAMS = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }
const VERIFY_PARAMS = { name: 'RSASSA-PKCS1-v1_5' }

/** Google stamps its key set with a long max-age; these bounds keep a copy from outliving it or expiring at once. */
const MIN_KEY_TTL_MS = 5 * 60_000
const MAX_KEY_TTL_MS = 6 * 60 * 60_000
/** A rotated key id asks for a new set at once, but a second fetch is never made within a minute. */
const MIN_REFRESH_INTERVAL_MS = 60_000
/** 2048 bits is the smallest modulus Google signs with, so a shorter one cannot be a usable signing key. */
const MIN_MODULUS_BYTES = 256

const fail = (reason: VerifyFailure): VerifyResult => ({ ok: false, reason })

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const nonEmptyString = (value: unknown): value is string => typeof value === 'string' && value !== ''

/** Decodes one base64url segment as UTF-8 text. Returns null for anything that is not valid base64url UTF-8. */
function decodeSegment(segment: string): string | null {
  if (segment === '') return null
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/')
  try {
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
    const binary = atob(padded)
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
    // fatal: invalid UTF-8 is a rejection, not a replacement character.
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes)
  } catch {
    return null
  }
}

function decodeJsonSegment(segment: string): Record<string, unknown> | null {
  const text = decodeSegment(segment)
  if (text === null) return null
  try {
    const parsed: unknown = JSON.parse(text)
    return isRecord(parsed) ? parsed : null
  } catch {
    return null
  }
}

function decodeSignature(segment: string): Uint8Array | null {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/')
  try {
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
    const binary = atob(padded)
    return Uint8Array.from(binary, (c) => c.charCodeAt(0))
  } catch {
    return null
  }
}

/** Decodes base64url text as bytes. Returns null for anything that is not base64url. */
function decodeBase64Url(text: string): Uint8Array | null {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/')
  try {
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
    const binary = atob(padded)
    return Uint8Array.from(binary, (c) => c.charCodeAt(0))
  } catch {
    return null
  }
}

/** A modulus long enough to sign with and an exponent that decodes. Anything else is not a signing key. */
function hasUsableMaterial(key: Jwk): boolean {
  const modulus = decodeBase64Url(key.n)
  if (modulus === null || modulus.length < MIN_MODULUS_BYTES) return false
  const exponent = decodeBase64Url(key.e)
  return exponent !== null && exponent.length >= 1 && exponent.length <= 4
}

/** A key we are willing to verify with: RSA, this algorithm, usable for signatures, with sound material. */
function isUsableKey(key: unknown): key is Jwk {
  if (!isRecord(key)) return false
  const { kid, n, e } = key
  if (key.kty !== 'RSA') return false
  if (!nonEmptyString(kid) || !nonEmptyString(n) || !nonEmptyString(e)) return false
  if (key.alg !== undefined && key.alg !== ALG) return false
  if (key.use !== undefined && key.use !== 'sig') return false
  return hasUsableMaterial({ kty: 'RSA', kid, n, e })
}

/** What a key id resolves to. A matching key we cannot use is an upstream fault, never "no such key". */
type KeyChoice = { kind: 'ok'; key: Jwk } | { kind: 'missing' } | { kind: 'unusable' }

/** Picks the one key for this kid. Two keys under one kid is ambiguous, so we refuse to choose. */
function selectKey(jwks: readonly Jwk[], kid: string): KeyChoice {
  let found: Jwk | null = null
  for (const key of jwks) {
    if (!isRecord(key) || key.kid !== kid) continue
    if (!isUsableKey(key)) return { kind: 'unusable' }
    if (found !== null) return { kind: 'unusable' }
    found = key
  }
  return found === null ? { kind: 'missing' } : { kind: 'ok', key: found }
}

async function importKey(jwk: Jwk): Promise<CryptoKey | null> {
  try {
    return await crypto.subtle.importKey(
      'jwk',
      { kty: 'RSA', n: jwk.n, e: jwk.e, alg: ALG, ext: true },
      IMPORT_PARAMS,
      false,
      ['verify'],
    )
  } catch {
    return null
  }
}

async function checkSignature(key: CryptoKey, signature: Uint8Array, input: Uint8Array): Promise<boolean> {
  try {
    return await crypto.subtle.verify(VERIFY_PARAMS, key, signature, input)
  } catch {
    return false
  }
}

/**
 * Reads a JWKS document and keeps the RS256 signing keys. A key that matches a key id but cannot be used as one
 * is an upstream fault, so the whole answer is refused rather than reported as a key we do not have; a repeated
 * key id is refused too.
 */
function parseJwks(body: unknown): Jwk[] {
  if (!isRecord(body) || !Array.isArray(body.keys)) throw new Error('google_jwks_invalid')
  const keys: Jwk[] = []
  const seenKids = new Set<string>()
  for (const entry of body.keys) {
    if (!isRecord(entry) || !nonEmptyString(entry.kid)) continue
    if (!isUsableKey(entry)) throw new Error('google_jwks_unusable_key')
    const { kid, n, e } = entry
    if (seenKids.has(kid)) throw new Error('google_jwks_duplicate_kid')
    seenKids.add(kid)
    keys.push({ kty: 'RSA', kid, n, e, alg: ALG, use: 'sig' })
  }
  if (keys.length === 0) throw new Error('google_jwks_empty')
  return keys
}

interface KeyCache { keys: Jwk[]; expiresAtMs: number }

/** The last answer from Google, and when the last attempt was made, whichever way it went. */
let keyCache: KeyCache | null = null
let lastAttemptMs = 0

/** The answer's Cache-Control max-age, kept between five minutes and six hours. */
function keyTtlMs(headers: Headers): number {
  const value = headers.get('cache-control') ?? ''
  const match = /(?:^|,)\s*max-age\s*=\s*(\d+)/i.exec(value)
  if (match === null) return MIN_KEY_TTL_MS
  const seconds = Number(match[1])
  if (!Number.isFinite(seconds) || seconds <= 0) return MIN_KEY_TTL_MS
  return Math.min(MAX_KEY_TTL_MS, Math.max(MIN_KEY_TTL_MS, seconds * 1000))
}

async function loadJwks(nowMs: number): Promise<KeyCache> {
  const res = await fetch(GOOGLE_JWKS_URL, { headers: { accept: 'application/json' } })
  if (!res.ok) throw new Error('google_jwks_unavailable')
  const ttl = keyTtlMs(res.headers)
  let body: unknown
  try {
    body = await res.json()
  } catch {
    throw new Error('google_jwks_invalid')
  }
  return { keys: parseJwks(body), expiresAtMs: nowMs + ttl }
}

/**
 * Google's key set, kept in memory for the max-age of its answer (at least five minutes, at most six hours).
 * A refresh asks for a new set at once, because a rotated key id must work immediately, but no attempt is made
 * within a minute of the last one. A failed fetch is never a reason to drop keys that are still valid.
 */
export const fetchGoogleJwks: FetchGoogleJwks = async (refresh = false) => {
  const nowMs = Date.now()
  const cached = keyCache
  const stillValid = cached !== null && nowMs < cached.expiresAtMs
  if (cached !== null && stillValid && (!refresh || nowMs - lastAttemptMs < MIN_REFRESH_INTERVAL_MS)) {
    return cached.keys
  }
  if (lastAttemptMs !== 0 && nowMs - lastAttemptMs < MIN_REFRESH_INTERVAL_MS) {
    // Too soon to ask again: the keys in hand if they are still valid, otherwise an upstream failure.
    if (cached !== null && stillValid) return cached.keys
    throw new Error('google_jwks_throttled')
  }
  lastAttemptMs = nowMs
  try {
    const next = await loadJwks(nowMs)
    keyCache = next
    return next.keys
  } catch (error) {
    if (cached !== null && stillValid) return cached.keys
    throw error
  }
}

export const verifyGoogleIdToken: VerifyGoogleIdToken = async (token, deps) => {
  if (!nonEmptyString(token)) return fail('missing')

  const parts = token.split('.')
  if (parts.length !== 3) return fail('malformed')
  const [headerSegment, payloadSegment, signatureSegment] = parts
  if (headerSegment === undefined || payloadSegment === undefined || !nonEmptyString(signatureSegment)) {
    return fail('malformed')
  }

  const header = decodeJsonSegment(headerSegment)
  if (header === null) return fail('malformed')
  // Pin the algorithm: "none", HS256 or anything else in the header is rejected outright.
  if (header.alg !== ALG) return fail('malformed')
  if (!nonEmptyString(header.kid)) return fail('malformed')

  const payload = decodeJsonSegment(payloadSegment)
  if (payload === null) return fail('malformed')

  const signature = decodeSignature(signatureSegment)
  if (signature === null) return fail('malformed')

  // No keys means we cannot check the token at all: that is an upstream failure, not a bad token, so it must
  // stay distinguishable from bad_signature and unknown_kid (the router answers 503 and the site keeps the session).
  const loadKeys = async (refresh: boolean): Promise<Jwk[] | null> => {
    try {
      const keys = await deps.fetchJwks(refresh)
      return Array.isArray(keys) ? keys : null
    } catch {
      return null
    }
  }

  const held = await loadKeys(false)
  if (held === null) return fail('keys_unavailable')

  let choice = selectKey(held, header.kid)
  if (choice.kind === 'missing') {
    // A key id Google has just rotated in: ask for the set again at once. The source answers from the keys it
    // already holds rather than fetching twice within a minute.
    const fresh = await loadKeys(true)
    if (fresh !== null) choice = selectKey(fresh, header.kid)
  }
  // A matching key we cannot use is Google's fault, not the holder's: 503, never a bad signature.
  if (choice.kind === 'unusable') return fail('keys_unavailable')
  if (choice.kind === 'missing') return fail('unknown_kid')

  const signingKey = await importKey(choice.key)
  if (signingKey === null) return fail('keys_unavailable')

  const signedInput = new TextEncoder().encode(headerSegment + '.' + payloadSegment)
  if (!(await checkSignature(signingKey, signature, signedInput))) return fail('bad_signature')

  // Claims are only trusted once the signature has held.
  const { iss, aud, exp, sub, email, email_verified: emailVerified } = payload
  if (typeof iss !== 'string' || !GOOGLE_ISSUERS.includes(iss)) return fail('wrong_issuer')
  if (typeof aud !== 'string' || aud !== deps.clientId) return fail('wrong_audience')
  // A token with no usable expiry never counts as live.
  if (typeof exp !== 'number' || !Number.isFinite(exp)) return fail('malformed')
  if (Math.floor(deps.nowMs() / 1000) >= exp) return fail('expired')
  if (!nonEmptyString(sub) || !nonEmptyString(email)) return fail('malformed')
  if (emailVerified !== true) return fail('email_unverified')

  return { ok: true, identity: { email: email.toLowerCase(), sub } }
}
