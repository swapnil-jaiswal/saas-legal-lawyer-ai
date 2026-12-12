import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BackupPayload, DraftRecord } from './types'
import { decryptBackup, encryptBackup } from './backup'

// Passwords are assembled at runtime (fixture rule).
const PASSWORD = 'correct ' + 'horse 1'
const OTHER_PASSWORD = 'other ' + 'password 2'

type Pbkdf2Params = { name: string; iterations?: number }
type Subtle = {
  deriveKey(alg: Pbkdf2Params, ...rest: unknown[]): Promise<unknown>
  deriveBits(alg: Pbkdf2Params, ...rest: unknown[]): Promise<unknown>
}
const subtle = (globalThis as unknown as { crypto: { subtle: Subtle } }).crypto.subtle

const draft = (id: string): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id,
    title: 'Invented draft ' + id,
    status: 'in_progress',
    dueDate: '2030-01-20',
    urgent: false,
    nextDate: null,
    orderNote: '',
    paperSize: 'A4',
    createdAt: '2030-01-01T09:00:00Z',
    updatedAt: '2030-01-02T09:00:00Z',
    versions: { devA: 2 },
    revision: 2,
    deleted: false,
  },
  body: { text: 'placeholder body ' + id },
})

const payload: BackupPayload = { schemaVersion: 1, exportedAt: '2030-01-10T12:00:00Z', drafts: [draft('d1'), draft('d2')] }

afterEach(() => {
  vi.restoreAllMocks()
})

describe('backup', () => {
  it('round trip', async () => {
    const file = await encryptBackup(payload, PASSWORD, { iterations: 1000 })
    expect(await decryptBackup(file, PASSWORD)).toEqual(payload)
  })

  it('wrong password', async () => {
    const file = await encryptBackup(payload, PASSWORD, { iterations: 1000 })
    await expect(decryptBackup(file, OTHER_PASSWORD)).rejects.toMatchObject({ code: 'wrong_password' })
  })

  it('bad format', async () => {
    await expect(decryptBackup({}, PASSWORD)).rejects.toMatchObject({ code: 'bad_format' })
  })

  it('bad version', async () => {
    const file = await encryptBackup(payload, PASSWORD, { iterations: 1000 })
    await expect(decryptBackup({ ...file, version: 2 }, PASSWORD)).rejects.toMatchObject({ code: 'unsupported_version' })
  })

  it('weak password', async () => {
    await expect(encryptBackup(payload, 'short')).rejects.toMatchObject({ code: 'weak_password' })
  })

  it('unique salt and iv', async () => {
    const a = await encryptBackup(payload, PASSWORD, { iterations: 1000 })
    const b = await encryptBackup(payload, PASSWORD, { iterations: 1000 })
    expect(a.kdf.salt).not.toBe(b.kdf.salt)
    expect(a.cipher.iv).not.toBe(b.cipher.iv)
  })

  it('default iterations', async () => {
    // Spy only: record the requested iteration count, then derive with 1 iteration to keep the test fast.
    const seen: number[] = []
    const origKey = subtle.deriveKey.bind(subtle)
    const origBits = subtle.deriveBits.bind(subtle)
    vi.spyOn(subtle, 'deriveKey').mockImplementation((alg, ...rest) => {
      if (alg.name === 'PBKDF2') seen.push(alg.iterations ?? -1)
      return origKey(alg.name === 'PBKDF2' ? { ...alg, iterations: 1 } : alg, ...rest)
    })
    vi.spyOn(subtle, 'deriveBits').mockImplementation((alg, ...rest) => {
      if (alg.name === 'PBKDF2') seen.push(alg.iterations ?? -1)
      return origBits(alg.name === 'PBKDF2' ? { ...alg, iterations: 1 } : alg, ...rest)
    })
    const file = await encryptBackup(payload, PASSWORD)
    expect(file.kdf.iterations).toBe(600000)
    expect(seen).toContain(600000)
  })
})
