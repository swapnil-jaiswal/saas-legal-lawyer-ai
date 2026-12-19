// Admin page v1, piece P5 and fixes AF1, AF4: the gate of every /v1/admin/* path. Every failure is 404 not_found,
// never a hint of which check failed (a KV error and a JWKS outage included).
//
// Admin is ON when ADMIN_GOOGLE_CLIENT_ID and ADMIN_NONCE_SECRET are both set; otherwise every /v1/admin/* path and
// its OPTIONS is 404. Only the two unauthenticated paths answer while admin is on, and neither reads KV: /nonce
// (writes nothing anywhere) and an OPTIONS preflight from a listed origin. No KV read happens before a token
// verifies (fix AF4, Opus N2 / Fable M2: no kv.list, so a flood of /nonce or OPTIONS costs no KV operation).
//
// Then, in order: Origin present and listed (as allowedOrigin in routes/auth.ts); POST with a JSON body; for every
// op but 'nonce': Bearer only; the token verifies for ADMIN_GOOGLE_CLIENT_ID with email_verified, `nonce` and
// `iat`; the nonce is a stateless nonce signed with ADMIN_NONCE_SECRET (admin/adminNonce.ts): its format, MAC and
// issue time (not more than 60 s in the future) are checked here. Its 10-minute age is NOT checked here: that rule
// is the DO gate's first-bind rule (ledgerAdminGate.ts, gateCheck first-use branch), so a session bound to the
// nonce lasts until the token's exp (fix AF4, item 1). Then KV `admin:<email>` is read: {"sub":"..."} equal to
// its sub or {"sub":null} with pinSub true; a missing key, another shape or a KV error is 404. The DO
// session check follows in every op.
//
// For 'nonce' no token is read: Origin, POST JSON and the two secrets only, and admin is null.
//
// Decision (A0, trust on first use): KV `admin:<email>` may hold {"sub":null}, meaning "pin the sub at the first
// successful fresh admin sign-in". The gate passes a token that meets every other check with pinSub true; the DO
// gate pins the sub on the first call (adminOwner:<email>, written once) and refuses any other sub with no_session.
// After the DO answers ok the route mirrors {"sub":"<sub>"} to KV, best effort, once (routes/admin.ts, fix AF4,
// item 3). Any other shape is 404. See packages/core/src/apiAdmin.ts.
import { allowedOrigin, corsHeaders, errorResponse } from '../http'
import type { Env } from '../env'
import type { AdminGate, AdminSessionClaim, CheckAdmin } from '../signaturesAdmin'
import { verifyAdminNonce } from './adminNonce'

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

/** The admin nonce secret when admin can be on: both secrets set and non-empty. */
function adminSecrets(env: { ADMIN_GOOGLE_CLIENT_ID?: string; ADMIN_NONCE_SECRET?: string }): { clientId: string; secret: string } | null {
  const clientId = env.ADMIN_GOOGLE_CLIENT_ID
  const secret = env.ADMIN_NONCE_SECRET
  if (clientId === undefined || clientId === '') return null
  if (secret === undefined || secret === '') return null
  return { clientId, secret }
}

/**
 * Whether admin is on at all (fix AF4, Opus N2 / Fable M2): ADMIN_GOOGLE_CLIENT_ID and ADMIN_NONCE_SECRET both
 * set. This is the whole rule for the unauthenticated paths (/nonce and the OPTIONS preflight) and it reads no KV,
 * so such a request costs no KV operation. The router asks this before answering an OPTIONS preflight; checkAdmin
 * asks it again for every request. After a token verifies, the KV `admin:<email>` read is the check.
 */
export function adminConfigured(env: Env): boolean {
  return adminSecrets(env) !== null
}

export const checkAdmin: CheckAdmin = async (req, env, deps, op) => {
  const cors = corsHeaders(req.headers.get('origin'), env.ALLOWED_ORIGINS)
  // Every failure answers the same 404, with the CORS headers of a listed origin so the page can read it.
  const refuse: AdminGate = { ok: false, response: errorResponse('not_found', NOT_FOUND, cors) }
  try {
    const secrets = adminSecrets(env)
    if (secrets === null) return refuse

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

    // Admin is off unless both secrets are set: the same 404 for every path, nonce included. No KV read here
    // (fix AF4, item 2): the admin:<email> read below, after the token, is the check.
    if (!adminConfigured(env)) return refuse

    // The nonce op takes no token. The DO stores nothing until a token carrying this nonce binds it.
    if (op === 'nonce') return { ok: true, origin, body, admin: null, pinSub: false }

    const token = bearerToken(req)
    if (token === null) return refuse

    const verified = await deps.verify(token, {
      clientId: secrets.clientId,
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

    // Stateless nonce (AF1): its format, MAC and issue time (not more than 60 s in the future) are checked here.
    // The 10-minute age is the DO gate's first-bind rule, so a bound session lasts until the token's exp (fix AF4,
    // item 1). The hash of the whole nonce and its issue time go on to the DO gate, which does the rest.
    const checkedNonce = await verifyAdminNonce(secrets.secret, nonce, deps.nowMs(), { maxAgeMs: null })
    if (!checkedNonce.ok) return refuse

    // After the token verifies, KV admin:<email> is the check: missing, another shape or a KV error is 404.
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
    const admin: AdminSessionClaim & { issuedAtMs: number; pinSub: boolean } = {
      email, sub, nonceHash: checkedNonce.nonceHash, tokenHash, iatSec, expMs: expSec * 1000,
      issuedAtMs: checkedNonce.issuedAtMs, pinSub,
    }
    return { ok: true, origin, body, admin, pinSub }
  } catch {
    return refuse
  }
}
