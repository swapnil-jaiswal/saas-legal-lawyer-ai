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
})
