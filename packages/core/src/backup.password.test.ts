import { describe, expect, it } from 'vitest'
import { decryptBackup, encryptBackup } from './backup'

describe('a Hindi backup password', () => {
  it('opens with the same Hindi password typed in the other Unicode form', async () => {
    const precomposed = '\u0958\u093f\u0932\u093e\u092a\u093e\u0938\u0935\u0930\u094d\u0921' // qa as one code point
    const decomposed = '\u0915\u093c\u093f\u0932\u093e\u092a\u093e\u0938\u0935\u0930\u094d\u0921' // ka + nukta
    expect(precomposed.normalize('NFC')).toBe(decomposed.normalize('NFC'))
    const file = await encryptBackup({ schemaVersion: 1, exportedAt: '2026-12-01T10:00:00.000Z', drafts: [] },
      precomposed, { iterations: 10 })
    await expect(decryptBackup(file, decomposed)).resolves.toBeTruthy()
  })

  // Older files were made with the password exactly as the keyboard gave it: no normalising.
  const olderFile = async (password: string) => {
    const file = await encryptBackup({ schemaVersion: 1, exportedAt: '2026-12-01T10:00:00.000Z', drafts: [] }, 'placeholder', { iterations: 10 })
    const bytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(file.kdf.salt), iterations: 10 },
      material, { name: 'AES-GCM', length: 256 }, false, ['encrypt'])
    const plain = new TextEncoder().encode(JSON.stringify({ schemaVersion: 1, exportedAt: '2026-12-01T10:00:00.000Z', drafts: [] }))
    const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: bytes(file.cipher.iv) }, key, plain))
    return { ...file, data: btoa(String.fromCharCode(...data)) }
  }

  it.each([
    ['the same letters', '\u0958\u093f\u0932\u093e-2026', '\u0958\u093f\u0932\u093e-2026'],
    ['one nukta letter, typed as two', '\u0958\u093f\u0932\u093e-2026', '\u0915\u093c\u093f\u0932\u093e-2026'],
    ['two code points, typed as one', '\u0915\u093c\u093f\u0932\u093e-2026', '\u0958\u093f\u0932\u093e-2026'],
    ['an accent apart, typed as one letter', 'cafe\u0301-2026', 'caf\u00e9-2026'],
  ])('opens an older file: %s', async (_name, made, typed) => {
    await expect(decryptBackup(await olderFile(made), typed)).resolves.toBeTruthy()
    await expect(decryptBackup(await olderFile(made), `${typed}x`)).rejects.toMatchObject({ code: 'wrong_password' })
  })
})
