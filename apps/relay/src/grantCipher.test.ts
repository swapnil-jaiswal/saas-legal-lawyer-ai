import { describe, expect, it } from 'vitest'
import type { Grant, SealedGrant } from './signaturesAuth'
import { createGrantCipher } from './grantCipher'

const A = 'sub-0001'
const B = 'sub-0002'
const SAVED_AT = '2030-01-01T00:00:00.000Z'
const GRANT: Grant = { refreshToken: 'fake-refresh-1', scopes: ['openid', 'email'] }

const b64 = (bytes: Uint8Array): string => {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** A clearly fake 32-byte key, built in code so no key literal sits in the source. */
const keyOf = (fill: number): string => b64(new Uint8Array(32).fill(fill))

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function mustCipher(rawKey: string | undefined) {
  const cipher = await createGrantCipher(rawKey)
  if (cipher === null) throw new Error('expected a cipher')
  return cipher
}

/** Builds a sealed value with the real key and additional data, around a plaintext chosen by the test. */
async function sealRaw(account: string, fill: number, plaintext: string): Promise<SealedGrant> {
  const keyBytes = new Uint8Array(32).fill(fill)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
  const encoder = new TextEncoder()
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode('arzi-grant-v1:' + account) },
    key,
    encoder.encode(plaintext),
  )
  return {
    v: 1,
    id: crypto.randomUUID(),
    iv: b64(iv),
    data: b64(new Uint8Array(ciphertext)),
    savedAt: SAVED_AT,
  }
}

describe('createGrantCipher key check', () => {
  it('refuses anything that is not strict base64 of exactly 32 bytes', async () => {
    const good = keyOf(7)
    expect(good).toHaveLength(44)
    expect(await createGrantCipher(good)).not.toBeNull()
    expect(await createGrantCipher(undefined)).toBeNull()
    expect(await createGrantCipher('')).toBeNull()
    expect(await createGrantCipher('not base64!')).toBeNull()
    expect(await createGrantCipher(b64(new Uint8Array(31).fill(7)))).toBeNull()
    expect(await createGrantCipher(b64(new Uint8Array(33).fill(7)))).toBeNull()
    expect(await createGrantCipher(b64(new Uint8Array(16).fill(7)))).toBeNull()
    // Whitespace, URL-safe letters and missing padding are not this format.
    expect(await createGrantCipher(' ' + good)).toBeNull()
    expect(await createGrantCipher(good + '\n')).toBeNull()
    expect(await createGrantCipher(good.slice(0, -1))).toBeNull()
    expect(await createGrantCipher(good.slice(0, 42) + '-_=')).toBeNull()
    // Non-canonical trailing bits decode to the same 32 bytes but are not strict base64.
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
    const last = alphabet.indexOf(good[42] ?? '')
    const alteredChar = alphabet[(last + 1) % 64] ?? 'A'
    const altered = good.slice(0, 42) + alteredChar + '='
    expect(altered).not.toBe(good)
    expect(await createGrantCipher(altered)).toBeNull()
  })
})

describe('grant seal and open', () => {
  it('seals version 1 with a new id and a fresh 12-byte IV every time', async () => {
    const cipher = await mustCipher(keyOf(7))
    const first = await cipher.seal(A, GRANT, SAVED_AT)
    const second = await cipher.seal(A, GRANT, SAVED_AT)
    expect(first.v).toBe(1)
    expect(first.savedAt).toBe(SAVED_AT)
    expect(first.id).toMatch(UUID)
    expect(second.id).not.toBe(first.id)
    expect(second.iv).not.toBe(first.iv)
    expect(second.data).not.toBe(first.data)
    expect(atob(first.iv)).toHaveLength(12)
    expect(atob(second.iv)).toHaveLength(12)
    // The plaintext token never appears in what storage holds.
    expect(JSON.stringify(first)).not.toContain('fake-refresh-1')
    expect(JSON.stringify(second)).not.toContain('fake-refresh-1')
  })

  it('opens what it sealed for the same account', async () => {
    const cipher = await mustCipher(keyOf(7))
    const sealed = await cipher.seal(A, { refreshToken: 'fake-refresh-2', scopes: [] }, SAVED_AT)
    expect(await cipher.open(A, sealed)).toEqual({ refreshToken: 'fake-refresh-2', scopes: [] })
  })

  it('a changed key or another account does not open the seal', async () => {
    const cipher = await mustCipher(keyOf(7))
    const other = await mustCipher(keyOf(9))
    const sealed = await cipher.seal(A, GRANT, SAVED_AT)
    expect(await cipher.open(A, sealed)).toEqual(GRANT)
    expect(await other.open(A, sealed)).toBeNull()
    expect(await cipher.open(B, sealed)).toBeNull()
  })

  it('a damaged or unknown sealed value reads as nothing stored and never throws', async () => {
    const cipher = await mustCipher(keyOf(7))
    const sealed = await cipher.seal(A, GRANT, SAVED_AT)
    const flip = (text: string): string => {
      const chars = text.split('')
      const index = 4
      chars[index] = chars[index] === 'A' ? 'B' : 'A'
      return chars.join('')
    }
    const damaged: unknown[] = [
      null,
      undefined,
      'sealed',
      [],
      {},
      { ...sealed, v: 2 },
      { ...sealed, v: '1' },
      { ...sealed, id: '' },
      { ...sealed, savedAt: '' },
      { ...sealed, iv: '' },
      { ...sealed, data: '' },
      { ...sealed, extra: 'x' },
      { ...sealed, data: flip(sealed.data) },
      { ...sealed, iv: flip(sealed.iv) },
      { ...sealed, data: 'not base64!' },
      { ...sealed, iv: b64(new Uint8Array(16).fill(1)) },
      { ...sealed, iv: b64(new Uint8Array(11).fill(1)) },
      { ...sealed, data: b64(new Uint8Array(32).fill(1)) },
    ]
    for (const value of damaged) await expect(cipher.open(A, value)).resolves.toBeNull()
    // A valid sealed value for another account is still only a null.
    const forB = await cipher.seal(B, GRANT, SAVED_AT)
    await expect(cipher.open(A, forB)).resolves.toBeNull()
  })

  it('checks the plaintext Grant strictly on open', async () => {
    const cipher = await mustCipher(keyOf(7))
    const bad: string[] = [
      'not json',
      '[]',
      'null',
      '"text"',
      '{}',
      JSON.stringify({ refreshToken: '', scopes: [] }),
      JSON.stringify({ refreshToken: 1, scopes: [] }),
      JSON.stringify({ refreshToken: 'fake-refresh-1' }),
      JSON.stringify({ refreshToken: 'fake-refresh-1', scopes: 'openid' }),
      JSON.stringify({ refreshToken: 'fake-refresh-1', scopes: [1] }),
      JSON.stringify({ refreshToken: 'fake-refresh-1', scopes: [''] }),
      JSON.stringify({ refreshToken: 'fake-refresh-1', scopes: [], extra: true }),
    ]
    for (const plaintext of bad) {
      const sealed = await sealRaw(A, 7, plaintext)
      await expect(cipher.open(A, sealed)).resolves.toBeNull()
    }
    const good = await sealRaw(A, 7, JSON.stringify({ refreshToken: 'fake-refresh-3', scopes: ['openid'] }))
    expect(await cipher.open(A, good)).toEqual({ refreshToken: 'fake-refresh-3', scopes: ['openid'] })
  })
})
