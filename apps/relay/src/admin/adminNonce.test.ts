// Admin page v1, fix AF1: the stateless admin nonce (admin/adminNonce.ts).
import { describe, expect, it } from 'vitest'
import { ADMIN_NONCE_TTL_MS } from '@arzi/core/apiAdmin'
import { issueAdminNonce, verifyAdminNonce } from './adminNonce'

const NONCE_KEY = 'fake-secret-1'
const OTHER_KEY = 'fake-secret-2'
const NOW_MS = Date.UTC(2030, 0, 15, 12, 0, 0)

const enc = new TextEncoder()

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function fromBase64url(text: string): Uint8Array {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
  const binary = atob(padded)
  return Uint8Array.from(binary, (c) => c.charCodeAt(0))
}

function toBase64url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

describe('issueAdminNonce and verifyAdminNonce', () => {
  it('issues payload + MAC and verifies back with the hash of the whole nonce and its issue time', async () => {
    const issued = await issueAdminNonce(NONCE_KEY, NOW_MS)
    expect(issued.expiresAtMs).toBe(NOW_MS + ADMIN_NONCE_TTL_MS)
    const parts = issued.nonce.split('.')
    expect(parts.length).toBe(2)
    const payload = fromBase64url(parts[0] as string)
    expect(payload.length).toBe(24)
    expect(Number(new DataView(payload.buffer).getBigUint64(16, false))).toBe(NOW_MS)
    expect(fromBase64url(parts[1] as string).length).toBe(32)
    const checked = await verifyAdminNonce(NONCE_KEY, issued.nonce, NOW_MS + 1000)
    expect(checked).toEqual({ ok: true, nonceHash: await sha256Hex(issued.nonce), issuedAtMs: NOW_MS })
  })

  it('uses 16 fresh random bytes: two issues at the same moment differ', async () => {
    const first = await issueAdminNonce(NONCE_KEY, NOW_MS)
    const second = await issueAdminNonce(NONCE_KEY, NOW_MS)
    expect(first.nonce).not.toBe(second.nonce)
    expect(fromBase64url(first.nonce.split('.')[0] as string).slice(0, 16))
      .not.toEqual(fromBase64url(second.nonce.split('.')[0] as string).slice(0, 16))
  })

  it('is valid for exactly 10 minutes and not after', async () => {
    const issued = await issueAdminNonce(NONCE_KEY, NOW_MS)
    expect(await verifyAdminNonce(NONCE_KEY, issued.nonce, NOW_MS + ADMIN_NONCE_TTL_MS)).toMatchObject({ ok: true })
    expect(await verifyAdminNonce(NONCE_KEY, issued.nonce, NOW_MS + ADMIN_NONCE_TTL_MS + 1)).toEqual({ ok: false })
  })

  it('allows 60 s of clock skew on the issue time and refuses a nonce further in the future (fix AF4, item 1)', async () => {
    const inSkew = await issueAdminNonce(NONCE_KEY, NOW_MS + 60_000)
    expect(await verifyAdminNonce(NONCE_KEY, inSkew.nonce, NOW_MS)).toMatchObject({ ok: true })
    const tooFar = await issueAdminNonce(NONCE_KEY, NOW_MS + 60_001)
    expect(await verifyAdminNonce(NONCE_KEY, tooFar.nonce, NOW_MS)).toEqual({ ok: false })
  })

  it('maxAgeMs null skips the 10-minute age check: a bound session lives until its token exp (fix AF4, item 1)', async () => {
    const issued = await issueAdminNonce(NONCE_KEY, NOW_MS)
    // The route checks only the MAC, the format and "not in the future"; the DO applies the 10 minutes at first bind.
    const at11 = await verifyAdminNonce(NONCE_KEY, issued.nonce, NOW_MS + 11 * 60_000, { maxAgeMs: null })
    expect(at11).toEqual({ ok: true, nonceHash: await sha256Hex(issued.nonce), issuedAtMs: NOW_MS })
    // Skipping the age check skips nothing else: another secret or a tampered MAC is still refused.
    expect(await verifyAdminNonce(OTHER_KEY, issued.nonce, NOW_MS + 11 * 60_000, { maxAgeMs: null })).toEqual({ ok: false })
    const [payloadText, macText] = issued.nonce.split('.') as [string, string]
    const mac = fromBase64url(macText)
    mac[0] = (mac[0] as number) ^ 0x01
    expect(await verifyAdminNonce(NONCE_KEY, payloadText + '.' + toBase64url(mac), NOW_MS + 11 * 60_000, { maxAgeMs: null })).toEqual({ ok: false })
    // The default stays the 10-minute TTL (the nonce is aged by 11 minutes here).
    expect(await verifyAdminNonce(NONCE_KEY, issued.nonce, NOW_MS + 11 * 60_000)).toEqual({ ok: false })
  })

  it('another secret, a tampered payload or a tampered MAC is refused', async () => {
    const issued = await issueAdminNonce(NONCE_KEY, NOW_MS)
    const [payloadText, macText] = issued.nonce.split('.') as [string, string]
    expect(await verifyAdminNonce(OTHER_KEY, issued.nonce, NOW_MS)).toEqual({ ok: false })
    const payload = fromBase64url(payloadText)
    payload[0] = (payload[0] as number) ^ 0xff
    expect(await verifyAdminNonce(NONCE_KEY, toBase64url(payload) + '.' + macText, NOW_MS)).toEqual({ ok: false })
    const mac = fromBase64url(macText)
    mac[0] = (mac[0] as number) ^ 0x01
    expect(await verifyAdminNonce(NONCE_KEY, payloadText + '.' + toBase64url(mac), NOW_MS)).toEqual({ ok: false })
    // A different issue time with the old MAC is a forged payload too.
    const later = fromBase64url(payloadText)
    new DataView(later.buffer).setBigUint64(16, BigInt(NOW_MS - 60_000), false)
    expect(await verifyAdminNonce(NONCE_KEY, toBase64url(later) + '.' + macText, NOW_MS)).toEqual({ ok: false })
  })

  it('accepts a value only in its standard base64url form', async () => {
    const secret = 'invented-nonce-secret'
    const issued = await issueAdminNonce(secret, NOW_MS)
    expect(await verifyAdminNonce(secret, issued.nonce, NOW_MS)).toMatchObject({ ok: true })

    const [payloadText, macText] = issued.nonce.split('.') as [string, string]
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
    const last = macText[macText.length - 1] as string
    const bits = alphabet.indexOf(last)
    const altLast = alphabet[(bits & ~3) | ((bits + 1) & 3)] as string
    const altNonce = payloadText + '.' + macText.slice(0, -1) + altLast
    expect(altNonce).not.toBe(issued.nonce)
    expect(await verifyAdminNonce(secret, altNonce, NOW_MS)).toEqual({ ok: false })
  })

  it('malformed nonces are refused without throwing', async () => {
    const bads = [
      '', 'x', '.', 'a.b', '.b', 'a.', 'a.b.c', 'not base64! .abc',
      toBase64url(new Uint8Array(23)) + '.' + toBase64url(new Uint8Array(32)),
      toBase64url(new Uint8Array(24)) + '.' + toBase64url(new Uint8Array(31)),
      null as unknown as string, 42 as unknown as string,
    ]
    for (const bad of bads) expect(await verifyAdminNonce(NONCE_KEY, bad, NOW_MS)).toEqual({ ok: false })
  })

  it('an empty secret is programmer error, not a silent pass', async () => {
    await expect(issueAdminNonce('', NOW_MS)).rejects.toThrow(RangeError)
  })
})