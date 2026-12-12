import type { FetchGoogleJwks, Jwk, VerifyFailure, VerifyGoogleIdToken, VerifyResult } from './signatures'

const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs'

/** Google issues ID tokens under both forms of its issuer name. */
const GOOGLE_ISSUERS: readonly string[] = ['https://accounts.google.com', 'accounts.google.com']

/** The only algorithm we accept. The token header is attacker controlled and is never consulted for this. */
const ALG = 'RS256'
const IMPORT_PARAMS = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }
const VERIFY_PARAMS = { name: 'RSASSA-PKCS1-v1_5' }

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

/** A key we are willing to verify with: RSA, this algorithm, usable for signatures. */
function isUsableKey(key: Jwk): boolean {
  if (!isRecord(key)) return false
  if (key.kty !== 'RSA') return false
  if (!nonEmptyString(key.kid) || !nonEmptyString(key.n) || !nonEmptyString(key.e)) return false
  if (key.alg !== undefined && key.alg !== ALG) return false
  if (key.use !== undefined && key.use !== 'sig') return false
  return true
}

/** Picks the one key for this kid. Two keys under one kid is ambiguous, so we refuse to choose. */
function selectKey(jwks: readonly Jwk[], kid: string): Jwk | null {
  let found: Jwk | null = null
  for (const key of jwks) {
    if (!isUsableKey(key) || key.kid !== kid) continue
    if (found !== null) return null
    found = key
  }
  return found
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

/** Reads a JWKS document and keeps the RS256 signing keys. Malformed keys are dropped, a repeated kid is an error. */
function parseJwks(body: unknown): Jwk[] {
  if (!isRecord(body) || !Array.isArray(body.keys)) throw new Error('google_jwks_invalid')
  const keys: Jwk[] = []
  const seenKids = new Set<string>()
  for (const entry of body.keys) {
    if (!isRecord(entry)) continue
    const { kty, kid, n, e, alg, use } = entry
    if (kty !== 'RSA' || !nonEmptyString(kid) || !nonEmptyString(n) || !nonEmptyString(e)) continue
    if (alg !== undefined && alg !== ALG) continue
    if (use !== undefined && use !== 'sig') continue
    if (seenKids.has(kid)) throw new Error('google_jwks_duplicate_kid')
    seenKids.add(kid)
    keys.push({ kty: 'RSA', kid, n, e, alg: ALG, use: 'sig' })
  }
  if (keys.length === 0) throw new Error('google_jwks_empty')
  return keys
}

export const fetchGoogleJwks: FetchGoogleJwks = async () => {
  const res = await fetch(GOOGLE_JWKS_URL, { headers: { accept: 'application/json' } })
  if (!res.ok) throw new Error('google_jwks_unavailable')
  let body: unknown
  try {
    body = await res.json()
  } catch {
    throw new Error('google_jwks_invalid')
  }
  return parseJwks(body)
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
  let jwks: Jwk[]
  try {
    jwks = await deps.fetchJwks()
    if (!Array.isArray(jwks)) throw new Error('google_jwks_invalid')
  } catch {
    return fail('keys_unavailable')
  }

  const jwk = selectKey(jwks, header.kid)
  if (jwk === null) return fail('unknown_kid')

  const signingKey = await importKey(jwk)
  if (signingKey === null) return fail('unknown_kid')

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
