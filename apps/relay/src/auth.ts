import type { FetchGoogleJwks, Jwk, VerifiedIdentity, VerifyFailure, VerifyGoogleIdToken, VerifyResult } from './signatures'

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
/** Sign-in may depend on the next answer, so a failed attempt is only remembered this long. */
const FAILURE_PAUSE_MS = 5_000
/** Longest wait for Google's key set, its body included. */
const JWKS_TIMEOUT_MS = 8_000
/** Fetches that may run at once. Anyone can send a made-up key id, so requests must not each start one. */
const MAX_RUNNING_FETCHES = 3
/** A request over that number looks this often, and this many times (two seconds), for the keys to arrive. */
const WAIT_STEP_MS = 50
const WAIT_STEPS = 40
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

/** A modulus long enough to sign with and an exponent RSA can use: an odd value above one. */
function hasUsableMaterial(key: Jwk): boolean {
  const modulus = decodeBase64Url(key.n)
  if (modulus === null || modulus.length < MIN_MODULUS_BYTES) return false
  const exponent = decodeBase64Url(key.e)
  if (exponent === null || exponent.length < 1 || exponent.length > 4) return false
  let value = 0
  for (const byte of exponent) value = value * 256 + byte
  // A zero or even exponent cannot verify a signature, and the attempt would surface as a bad signature
  // instead of the upstream fault it is.
  return value >= 3 && value % 2 === 1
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

/**
 * Key ids that Google's answer held under material we dropped when we read the set. The set is handed on as a
 * plain array of keys, so this is how a token naming one of them still learns that its key exists and is unusable.
 */
const unusableKids = new WeakMap<readonly Jwk[], ReadonlySet<string>>()

/** Picks the one key for this kid. Two keys under one kid is ambiguous, so we refuse to choose. */
function selectKey(jwks: readonly Jwk[], kid: string): KeyChoice {
  let found: Jwk | null = null
  for (const key of jwks) {
    if (!isRecord(key) || key.kid !== kid) continue
    if (!isUsableKey(key)) return { kind: 'unusable' }
    if (found !== null) return { kind: 'unusable' }
    found = key
  }
  if (found !== null) return { kind: 'ok', key: found }
  // The key id may have been in the answer under material we could not use, which parseJwks dropped.
  return unusableKids.get(jwks)?.has(kid) === true ? { kind: 'unusable' } : { kind: 'missing' }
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
 * Reads a JWKS document and keeps the RS256 signing keys. An entry we cannot use is dropped and its key id is
 * remembered as unusable, so one bad key in Google's set never refuses the others: only a token naming that key
 * id meets the outage. A repeated key id is kept twice, which selectKey reports as unusable rather than picking
 * one of the two.
 */
function parseJwks(body: unknown): Jwk[] {
  if (!isRecord(body) || !Array.isArray(body.keys)) throw new Error('google_jwks_invalid')
  const keys: Jwk[] = []
  const dropped = new Set<string>()
  for (const entry of body.keys) {
    if (!isRecord(entry) || !nonEmptyString(entry.kid)) continue
    if (!isUsableKey(entry)) {
      dropped.add(entry.kid)
      continue
    }
    const { kid, n, e } = entry
    keys.push({ kty: 'RSA', kid, n, e, alg: ALG, use: 'sig' })
  }
  if (keys.length === 0) throw new Error('google_jwks_empty')
  unusableKids.set(keys, dropped)
  return keys
}

/** `attempt` numbers the fetches in the order they started, so that a late answer never replaces a newer one. */
interface KeyCache { keys: Jwk[]; expiresAtMs: number; attempt: number }

/**
 * The last answer from Google, and when an attempt last succeeded and last failed. A fetch belongs to the request
 * that started it: when that request is cancelled its fetch may never end, so its promise must never be kept for
 * other requests. One that was kept (21 Dec 2026) refused every sign-in until the Worker was restarted. Only plain
 * values are kept here, and a fetch that never reports its end stops counting as running after its time limit.
 */
let keyCache: KeyCache | null = null
let lastSuccessMs = 0
let lastFailureMs = 0
let attempts = 0
/** Attempt number to start time, for the fetches that have not reported their end. */
const running = new Map<number, number>()

/** The answer's Cache-Control max-age, kept between five minutes and six hours. */
function keyTtlMs(headers: Headers): number {
  const value = headers.get('cache-control') ?? ''
  const match = /(?:^|,)\s*max-age\s*=\s*(\d+)/i.exec(value)
  if (match === null) return MIN_KEY_TTL_MS
  const seconds = Number(match[1])
  if (!Number.isFinite(seconds) || seconds <= 0) return MIN_KEY_TTL_MS
  return Math.min(MAX_KEY_TTL_MS, Math.max(MIN_KEY_TTL_MS, seconds * 1000))
}

async function loadJwks(startedMs: number, attempt: number): Promise<KeyCache> {
  const res = await fetch(GOOGLE_JWKS_URL, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(JWKS_TIMEOUT_MS),
  })
  if (!res.ok) throw new Error('google_jwks_unavailable')
  const ttl = keyTtlMs(res.headers)
  let body: unknown
  try {
    body = await res.json()
  } catch {
    throw new Error('google_jwks_invalid')
  }
  return { keys: parseJwks(body), expiresAtMs: startedMs + ttl, attempt }
}

/** The keys in hand, or null when there are none or their time is over at this moment. */
const validKeys = (): Jwk[] | null => (keyCache !== null && Date.now() < keyCache.expiresAtMs ? keyCache.keys : null)

const within = (sinceMs: number, periodMs: number): boolean => sinceMs !== 0 && Date.now() - sinceMs < periodMs

/** Fetches still running. One past its time limit belonged to a cancelled request and is forgotten. */
function runningFetches(): number {
  for (const [attempt, startedMs] of running) {
    if (Date.now() - startedMs >= JWKS_TIMEOUT_MS) running.delete(attempt)
  }
  return running.size
}

/** Waits on this request's own timer, never on another request's promise, for keys other than the ones in hand. */
async function waitForKeys(held: Jwk[] | null): Promise<Jwk[]> {
  for (let step = 0; step < WAIT_STEPS; step += 1) {
    await new Promise<void>((resolve) => { setTimeout(resolve, WAIT_STEP_MS) })
    const keys = validKeys()
    if (keys !== null && keys !== held) return keys
    if (runningFetches() === 0) break
  }
  const keys = validKeys()
  if (keys === null) throw new Error('google_jwks_throttled')
  return keys
}

/**
 * Google's key set, kept in memory for the max-age of its answer (at least five minutes, at most six hours).
 * A refresh asks for a new set at once, because a rotated key id must work immediately, but not within a minute of
 * the last answer or five seconds of the last failure. A failed fetch is never a reason to drop keys that are still
 * valid. A few requests may fetch at the same time, so that no request depends on another one ending well; the rest
 * wait for the result to appear.
 */
export const fetchGoogleJwks: FetchGoogleJwks = async (refresh = false) => {
  const held = validKeys()
  // The keys in hand answer this call. For a refresh it is the same array, so the caller can tell that no new set
  // arrived, unless another request brought a new one in since the caller looked.
  if (held !== null && (!refresh || within(lastSuccessMs, MIN_REFRESH_INTERVAL_MS))) return held
  if (within(lastFailureMs, FAILURE_PAUSE_MS)) {
    if (held !== null) return held
    throw new Error('google_jwks_throttled')
  }
  if (runningFetches() >= MAX_RUNNING_FETCHES) return waitForKeys(held)

  attempts += 1
  const attempt = attempts
  running.set(attempt, Date.now())
  try {
    const next = await loadJwks(Date.now(), attempt)
    lastSuccessMs = Date.now()
    lastFailureMs = 0
    if (keyCache === null || keyCache.attempt < attempt) keyCache = next
    return validKeys() ?? next.keys
  } catch (error) {
    lastFailureMs = Date.now()
    // The keys in hand may have run out, or another request may have brought new ones in, while this one failed.
    const usable = validKeys()
    if (usable !== null) return usable
    throw error
  } finally {
    running.delete(attempt)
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
    // A key id Google has just rotated in: ask for the set again at once. The source answers with the very
    // array it already holds when it cannot fetch (the minute limit, or a failed fetch), and with a new array
    // when it has fetched. Only a new set can tell us the key id is not published.
    const fresh = await loadKeys(true)
    if (fresh === null || fresh === held) return fail('keys_unavailable')
    choice = selectKey(fresh, header.kid)
  }
  // A matching key we cannot use is Google's fault, not the holder's: 503, never a bad signature.
  if (choice.kind === 'unusable') return fail('keys_unavailable')
  if (choice.kind === 'missing') return fail('unknown_kid')

  const signingKey = await importKey(choice.key)
  if (signingKey === null) return fail('keys_unavailable')

  const signedInput = new TextEncoder().encode(headerSegment + '.' + payloadSegment)
  if (!(await checkSignature(signingKey, signature, signedInput))) return fail('bad_signature')

  // Claims are only trusted once the signature has held.
  const { iss, aud, exp, sub, email, email_verified: emailVerified, nonce, iat } = payload
  if (typeof iss !== 'string' || !GOOGLE_ISSUERS.includes(iss)) return fail('wrong_issuer')
  if (typeof aud !== 'string' || aud !== deps.clientId) return fail('wrong_audience')
  // A token with no usable expiry never counts as live.
  if (typeof exp !== 'number' || !Number.isFinite(exp)) return fail('malformed')
  if (Math.floor(deps.nowMs() / 1000) >= exp) return fail('expired')
  if (!nonEmptyString(sub) || !nonEmptyString(email)) return fail('malformed')
  if (emailVerified !== true) return fail('email_unverified')

  const identity: VerifiedIdentity = { email: email.toLowerCase(), sub }
  // Admin page v1 (signatures.ts): the admin gate needs the token's nonce and its issue time; handed on when the
  // token has them, left out otherwise so every other caller's identity reads as it always has.
  if (nonEmptyString(nonce)) identity.nonce = nonce
  if (typeof iat === 'number' && Number.isFinite(iat)) identity.iatSec = iat
  return { ok: true, identity }
}
