// Admin page v1, piece P5: the gate of every /v1/admin/* path. Every failure is 404 not_found, never a hint of
// which check failed (a KV error and a JWKS outage included).
//
// Order: ADMIN_GOOGLE_CLIENT_ID set; Origin present and listed (as allowedOrigin in routes/auth.ts); POST with a JSON
// body; Bearer only; the token verifies for ADMIN_GOOGLE_CLIENT_ID with email_verified, `nonce` and `iat`; KV
// `admin:<email>` = {"sub":"..."} equal to its sub (a KV error is 404 too). The DO session check follows in every op.
//
// For 'nonce' no token is read: Origin, POST JSON and the configuration only, and admin is null.
//
// Decision (A0, trust on first use): KV `admin:<email>` may hold {"sub":null}, meaning "pin the sub at the first
// successful fresh admin sign-in". The gate then passes a token that meets every other check with pinSub true, and
// the route writes {"sub":"<that sub>"} over the key only after the DO bound the token's fresh nonce (the first op
// answered ok). From then on only that sub passes. Any other shape is 404. See packages/core/src/apiAdmin.ts.
import { allowedOrigin, corsHeaders, errorResponse } from '../http'
import type { AdminGate, AdminSessionClaim, CheckAdmin } from '../signaturesAdmin'

/** The one text every refusal carries, the same as the router's fixed not_found text. */
const NOT_FOUND = 'No such route.'

/** The gate reads a tiny JSON body at most; anything larger is refused before it is parsed. */
const MAX_BODY_BYTES = 16 * 1024

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The token as text when the Authorization header is `Bearer <token>`; otherwise null (another scheme is no token). */
function bearerToken(req: Request): string | null {
  const header = req.headers.get('authorization')
  if (header === null) return null
  const [scheme, token] = header.split(' ')
  if (scheme?.toLowerCase() !== 'bearer' || token === undefined || token === '') return null
  return token
}

/**
 * The `exp` claim, in seconds, of a token whose signature has already been verified. Nothing here is trusted
 * before that: the gate calls this only on a verified token, and null means the payload is not readable.
 */
function tokenExpSec(token: string): number | null {
  const payloadSegment = token.split('.')[1]
  if (payloadSegment === undefined || payloadSegment === '') return null
  try {
    const base64 = payloadSegment.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
    const binary = atob(padded)
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
    const parsed: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes))
    if (!isRecord(parsed)) return null
    const exp = parsed.exp
    return typeof exp === 'number' && Number.isFinite(exp) ? exp : null
  } catch {
    return null
  }
}

/** The stored value of KV `admin:<email>`: {"sub":"..."} or {"sub":null}. Any other shape or text is null. */
function parseAdminValue(raw: string | null): { sub: string | null } | null {
  if (raw === null) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isRecord(parsed)) return null
  if (Object.keys(parsed).length !== 1 || !('sub' in parsed)) return null
  const sub = parsed.sub
  if (sub === null) return { sub: null }
  if (typeof sub !== 'string' || sub === '') return null
  return { sub }
}

export const checkAdmin: CheckAdmin = async (req, env, deps, op) => {
  const cors = corsHeaders(req.headers.get('origin'), env.ALLOWED_ORIGINS)
  // Every failure answers the same 404, with the CORS headers of a listed origin so the page can read it.
  const refuse: AdminGate = { ok: false, response: errorResponse('not_found', NOT_FOUND, cors) }
  try {
    const clientId = env.ADMIN_GOOGLE_CLIENT_ID
    if (clientId === undefined || clientId === '') return refuse

    const origin = allowedOrigin(req, env.ALLOWED_ORIGINS)
    if (origin === null) return refuse

    if (req.method !== 'POST') return refuse
    const contentType = req.headers.get('content-type')
    if (contentType === null || contentType.split(';')[0]?.trim().toLowerCase() !== 'application/json') return refuse

    let text: string
    try {
      text = await req.text()
    } catch {
      return refuse
    }
    if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return refuse
    let body: unknown
    try {
      body = JSON.parse(text)
    } catch {
      return refuse
    }
    if (!isRecord(body)) return refuse

    // The nonce op takes no token: Origin, POST JSON and the client id are the whole gate. The DO keeps the nonce
    // and the first real call checks the admin's KV key.
    if (op === 'nonce') return { ok: true, origin, body, admin: null, pinSub: false }

    const token = bearerToken(req)
    if (token === null) return refuse

    const verified = await deps.verify(token, {
      clientId,
      nowMs: () => deps.nowMs(),
      fetchJwks: deps.fetchJwks,
    })
    if (!verified.ok) return refuse

    const { email, sub, nonce, iatSec } = verified.identity
    // An admin token comes from a fresh sign-in with the nonce the relay issued: without both claims it is no
    // admin token (a renewed ID token carries no nonce).
    if (nonce === undefined || nonce === '' || iatSec === undefined || !Number.isFinite(iatSec)) return refuse
    const expSec = tokenExpSec(token)
    if (expSec === null) return refuse

    let raw: string | null
    try {
      raw = await deps.kv.get('admin:' + email)
    } catch {
      return refuse
    }
    const stored = parseAdminValue(raw)
    if (stored === null) return refuse
    const pinSub = stored.sub === null
    if (stored.sub !== null && stored.sub !== sub) return refuse

    const tokenHash = await deps.sha256Hex(token)
    const nonceHash = await deps.sha256Hex(nonce)
    const admin: AdminSessionClaim = { email, sub, nonceHash, tokenHash, iatSec, expMs: expSec * 1000 }
    return { ok: true, origin, body, admin, pinSub }
  } catch {
    return refuse
  }
}
