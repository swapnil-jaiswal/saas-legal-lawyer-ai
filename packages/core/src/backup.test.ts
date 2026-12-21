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

  it('carries a notice sender label in docAnswers through the backup file', async () => {
    const notice = draft('notice');
    notice.body = { ...(notice.body as Record<string, unknown>), docTypeId: 'notice_tpa_106',
      docAnswers: { sender_label: 'Landlord' } };
    const file = await encryptBackup({ ...payload, drafts: [notice] }, PASSWORD, { iterations: 1000 });
    expect(await decryptBackup(file, PASSWORD)).toEqual({ ...payload, drafts: [notice] });
  });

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

  it('an iv that is not 12 bytes is refused', async () => {
    const file = await encryptBackup(payload, PASSWORD, { iterations: 1000 })
    const asBase64 = (bytes: number[]): string => btoa(String.fromCharCode(...bytes))
    for (const length of [8, 16]) {
      const bad = { ...file, cipher: { ...file.cipher, iv: asBase64(new Array<number>(length).fill(1)) } }
      await expect(decryptBackup(bad, PASSWORD)).rejects.toMatchObject({ code: 'bad_format' })
    }
  })

  it('needs a password of at least 10 characters', async () => {
    await expect(encryptBackup(payload, 'nine' + 'char1')).rejects.toMatchObject({ code: 'weak_password' })
    await expect(encryptBackup(payload, 'ten ' + 'chars1', { iterations: 1000 })).resolves.toBeTruthy()
  })

  it('correctly encrypted contents of the wrong shape are refused', async () => {
    const one = draft('d1')
    const cases: unknown[] = [
      { schemaVersion: 1, exportedAt: '2030-01-10T12:00:00Z', drafts: [null] },
      { schemaVersion: 1, exportedAt: '2030-01-10T12:00:00Z', drafts: 'none' },
      { schemaVersion: 1, exportedAt: 'not a date', drafts: [] },
      { schemaVersion: 1, exportedAt: '2031-02-30T12:00:00Z', drafts: [] },
      { schemaVersion: 1, exportedAt: '2030-01-10T24:00:00Z', drafts: [] },
      { schemaVersion: 2, exportedAt: '2030-01-10T12:00:00Z', drafts: [] },
      { schemaVersion: 1, exportedAt: '2030-01-10T12:00:00Z', drafts: [{ ...one, schemaVersion: 2 }] },
      { schemaVersion: 1, exportedAt: '2030-01-10T12:00:00Z', drafts: [{ ...one, schemaVersion: undefined }] },
      { schemaVersion: 1, exportedAt: '2030-01-10T12:00:00Z', drafts: [{ ...one, meta: null }] },
      { schemaVersion: 1, exportedAt: '2030-01-10T12:00:00Z', drafts: [{ ...one, meta: { ...one.meta, deleted: 'false' } }] },
      { schemaVersion: 1, exportedAt: '2030-01-10T12:00:00Z', drafts: [{ ...one, meta: { ...one.meta, revision: 9 } }] },
      { schemaVersion: 1, exportedAt: '2030-01-10T12:00:00Z', drafts: [{ ...one, body: 'text' }] },
      { schemaVersion: 1, exportedAt: '2030-01-10T12:00:00Z', drafts: [{ ...one, body: ['not', 'an', 'object'] }] },
      { schemaVersion: 1, exportedAt: '2030-01-10T12:00:00Z', drafts: [{ ...one, body: null }] },
    ]
    for (const value of cases) {
      const file = await encryptBackup(value as unknown as BackupPayload, PASSWORD, { iterations: 1000 })
      await expect(decryptBackup(file, PASSWORD)).rejects.toMatchObject({ code: 'bad_format' })
    }
  })

  it('an export timestamp may carry any number of fraction digits', async () => {
    for (const exportedAt of ['2030-01-10T12:00:00.0001Z', '2030-01-10T12:00:00.123456789Z', '2030-01-10T12:00:00Z']) {
      const file = await encryptBackup({ schemaVersion: 1, exportedAt, drafts: [] }, PASSWORD, { iterations: 1000 })
      await expect(decryptBackup(file, PASSWORD)).resolves.toMatchObject({ exportedAt })
    }
  })

  it('an impossible counter on import is refused', async () => {
    const one = draft('d1')
    const over = Number.MAX_SAFE_INTEGER + 1
    const value = {
      schemaVersion: 1,
      exportedAt: '2030-01-10T12:00:00Z',
      drafts: [{ ...one, meta: { ...one.meta, versions: { devA: over }, revision: over } }],
    }
    const file = await encryptBackup(value as unknown as BackupPayload, PASSWORD, { iterations: 1000 })
    await expect(decryptBackup(file, PASSWORD)).rejects.toMatchObject({ code: 'bad_format' })
  })

  it('keeps fields it does not know yet', async () => {
    const one = draft('d1')
    const future = {
      schemaVersion: 1,
      exportedAt: '2030-01-10T12:00:00Z',
      appVersion: '0.0.0',
      drafts: [
        { ...one, futureDraftField: { a: 1 }, meta: { ...one.meta, futureMetaField: 'kept' }, body: { text: 'kept', extra: [1, 2] } },
      ],
    }
    const file = await encryptBackup(future as unknown as BackupPayload, PASSWORD, { iterations: 1000 })
    await expect(decryptBackup(file, PASSWORD)).resolves.toEqual(future)
  })

  it('round trips settings in the backup with the drafts', async () => {
    const withSettings: BackupPayload = { ...payload, settings: { reportOrder: ['LiveLaw', 'SCC'] } }
    const file = await encryptBackup(withSettings, PASSWORD, { iterations: 1000 })
    expect(await decryptBackup(file, PASSWORD)).toEqual(withSettings)
  })

  // Decision (Sol #13): an optional settings field that is damaged is dropped on its own; the drafts and the other
  // fields are still restored, so one bad optional field never refuses the whole backup.
  it('drops a damaged settings block or report order and keeps the drafts', async () => {
    const cases: unknown[] = [
      { ...payload, settings: null },
      { ...payload, settings: 'SCC' },
      { ...payload, settings: { reportOrder: 'SCC' } },
      { ...payload, settings: { reportOrder: ['SCC', 7] } },
    ]
    for (const value of cases) {
      const file = await encryptBackup(value as unknown as BackupPayload, PASSWORD, { iterations: 1000 })
      const read = await decryptBackup(file, PASSWORD)
      expect(read.drafts).toEqual(payload.drafts)
      expect(read.settings?.reportOrder).toBeUndefined()
    }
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
