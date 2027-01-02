// Admin page v1, fix AF1 (shared contract): the stateless admin nonce. /v1/admin/nonce writes nothing anywhere:
// the nonce carries its own issue time and a keyed MAC so the relay can check it later without storing it.
//
// nonce = base64url(16 random bytes || issuedAtMs as 8 big-endian bytes) + '.' +
//         base64url(HMAC-SHA256(ADMIN_NONCE_SECRET, those 24 bytes))
//
// verifyAdminNonce checks the format, the MAC and that the issue time is not more than 60 s in the future, and
// returns the SHA-256 hex hash of the whole nonce (the key the DO binds the session under) and issuedAtMs.
// A nonce is valid for ADMIN_NONCE_TTL_MS (10 minutes) from issuedAtMs: that age limit is the DO's rule at first
// bind (ledgerAdminGate.ts, gateCheck first-use branch), and it is verifyAdminNonce's default here. The admin gate
// passes maxAgeMs null (fix AF4, Opus N1 / Fable M1 / DeepSeek N-H1): a session bound to a nonce lasts one ID token,
// so the route must not cut a bound session off 10 minutes after the nonce was issued. The secret is never logged
// and an unreadable or wrongly signed nonce is simply { ok: false }.
import { ADMIN_IAT_SKEW_MS, ADMIN_NONCE_TTL_MS } from '@arzi/core/apiAdmin'

const NONCE_BYTES = 16
const PAYLOAD_BYTES = NONCE_BYTES + 8
const MAC_BYTES = 32
const BASE64URL = /^[A-Za-z0-9_-]+$/

const encoder = new TextEncoder()

export interface IssuedAdminNonce {
  nonce: string
  expiresAtMs: number
}

export type AdminNonceCheck =
  | { ok: true; nonceHash: string; issuedAtMs: number }
  | { ok: false }

export interface AdminNonceVerifyOptions {
  /** Longest accepted age (nowMs - issuedAtMs) in ms; null skips the age check. Default ADMIN_NONCE_TTL_MS. */
  maxAgeMs?: number | null
}

const REFUSED: AdminNonceCheck = { ok: false }

function base64url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Strict base64url decode: no padding, no other characters, a whole byte count and the one standard spelling. */
function fromBase64url(text: string): Uint8Array | null {
  if (text === '' || !BASE64URL.test(text)) return null
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
  if (padded.length % 4 !== 0) return null
  let binary: string
  try {
    binary = atob(padded)
  } catch {
    return null
  }
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  // Spare trailing bits decode to the same bytes but do not encode back to this text.
  if (base64url(bytes) !== text) return null
  return bytes
}

function requireSecret(secret: unknown): string {
  if (typeof secret !== 'string' || secret === '') throw new RangeError('nonce secret must be a non-empty string')
  return secret
}

function requireNowMs(nowMs: unknown): number {
  if (typeof nowMs !== 'number' || !Number.isSafeInteger(nowMs) || nowMs < 0) {
    throw new RangeError('nowMs must be a non-negative safe integer')
  }
  return nowMs
}

async function hmac(secret: string, payload: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signature = await crypto.subtle.sign('HMAC', key, payload as Uint8Array<ArrayBuffer>)
  return new Uint8Array(signature)
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** A fresh nonce for the clock reading nowMs: 16 random bytes and the issue time, signed with the secret. */
export async function issueAdminNonce(secret: string, nowMs: number): Promise<IssuedAdminNonce> {
  const key = requireSecret(secret)
  const issuedAtMs = requireNowMs(nowMs)
  const expiresAtMs = issuedAtMs + ADMIN_NONCE_TTL_MS
  if (!Number.isSafeInteger(expiresAtMs)) throw new RangeError('nowMs is out of range')
  const payload = new Uint8Array(PAYLOAD_BYTES)
  payload.set(crypto.getRandomValues(new Uint8Array(NONCE_BYTES)), 0)
  new DataView(payload.buffer).setBigUint64(NONCE_BYTES, BigInt(issuedAtMs), false)
  const mac = await hmac(key, payload)
  return { nonce: base64url(payload) + '.' + base64url(mac), expiresAtMs }
}

/**
 * The payload, issue time and hash of a nonce signed with this secret whose issue time is not more than 60 s in the
 * future; else {ok:false}. With maxAgeMs (the default, ADMIN_NONCE_TTL_MS) the nonce must also be no older than that;
 * null leaves the age to the DO's first-bind rule (fix AF4, item 1).
 */
export async function verifyAdminNonce(
  secret: string, nonce: string, nowMs: number, options: AdminNonceVerifyOptions = {},
): Promise<AdminNonceCheck> {
  const key = requireSecret(secret)
  const now = requireNowMs(nowMs)
  const maxAgeMs = options.maxAgeMs === undefined ? ADMIN_NONCE_TTL_MS : options.maxAgeMs
  if (maxAgeMs !== null && (typeof maxAgeMs !== 'number' || !Number.isSafeInteger(maxAgeMs) || maxAgeMs < 0)) {
    throw new RangeError('maxAgeMs must be a non-negative safe integer or null')
  }
  if (typeof nonce !== 'string') return REFUSED
  const parts = nonce.split('.')
  if (parts.length !== 2) return REFUSED
  const payload = fromBase64url(parts[0] as string)
  const presented = fromBase64url(parts[1] as string)
  if (payload === null || presented === null) return REFUSED
  if (payload.length !== PAYLOAD_BYTES || presented.length !== MAC_BYTES) return REFUSED
  const expected = await hmac(key, payload)
  let difference = 0
  for (let index = 0; index < MAC_BYTES; index += 1) difference |= expected[index]! ^ presented[index]!
  if (difference !== 0) return REFUSED
  const issuedAtMs = Number(new DataView(payload.buffer).getBigUint64(NONCE_BYTES, false))
  if (!Number.isSafeInteger(issuedAtMs) || issuedAtMs < 0) return REFUSED
  // A nonce issued further than 60 s after our clock is not valid (fix AF4, item 1: the same 60 s skew).
  if (issuedAtMs - now > ADMIN_IAT_SKEW_MS) return REFUSED
  // The 10-minute age applies at first bind only: here by default (the TTL), skipped when the gate says maxAgeMs null.
  if (maxAgeMs !== null && now - issuedAtMs > maxAgeMs) return REFUSED
  return { ok: true, nonceHash: await sha256Hex(nonce), issuedAtMs }
}
