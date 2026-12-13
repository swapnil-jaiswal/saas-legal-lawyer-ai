// Break-the-code pass (piece X2): a very large draft, and a backup file that was cut short.
// Invented data only; passwords are assembled at runtime.
import { describe, expect, it } from 'vitest'
import type { BackupPayload, DraftRecord } from './types'
import { decryptBackup, encryptBackup } from './backup'
import { backupWords } from './i18n-areas/backup'

const PASSWORD = 'correct ' + 'horse 1'

const draft = (id: string, body: Record<string, unknown>): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id,
    title: 'Invented draft ' + id,
    status: 'in_progress',
    dueDate: null,
    urgent: false,
    nextDate: null,
    orderNote: '',
    paperSize: 'A4',
    createdAt: '2030-01-01T09:00:00Z',
    updatedAt: '2030-01-02T09:00:00Z',
    versions: { devA: 1 },
    revision: 1,
    deleted: false,
  },
  body,
})

describe('a very large draft', () => {
  it('a body of 400 000 characters comes back word for word', async () => {
    // Input: one invented draft whose longest field is 400 000 characters (a long petition, well past the
    //   8 KiB base64 chunk in backup.ts:15, so the chunked conversion is exercised over many dozens of chunks).
    // Result today: it round trips.
    // Expected: every character back unchanged, and no stack overflow while the bytes are turned into base64.
    const text = ('invented paragraph for a long petition. ').repeat(10_000)
    const payload: BackupPayload = { schemaVersion: 1, exportedAt: '2030-01-10T12:00:00Z', drafts: [draft('big', { text })] }

    const file = await encryptBackup(payload, PASSWORD, { iterations: 1000 })
    expect(file.data.length).toBeGreaterThan(8 * 1024)

    const opened = await decryptBackup(file, PASSWORD)
    expect(opened.drafts).toHaveLength(1)
    expect(opened.drafts[0]?.body.text).toBe(text)
  })
})

describe('a backup file that was cut short', () => {
  it('is named as a damaged file as well as a wrong password, because the two cannot be told apart', async () => {
    // Input: a sound backup file, then its ciphertext cut in half at a base64 boundary (a download that stopped,
    //   a copied file that lost its end), opened with the password the advocate used to make it.
    // Result before this fix: AES-GCM fails to authenticate the short ciphertext and decryptBackup reports
    //   code wrong_password (backup.ts:156), so the panel says "Wrong password. Check the password and try again."
    //   The password is right and the file is damaged: the advocate was sent back to a correct password.
    // The tester asked for a code other than wrong_password, and his own note says why that cannot be done: the
    //   cipher cannot tell a wrong key from a changed ciphertext, so no code can name the cause, and this test is
    //   corrected with that reason. It now holds what can be: the cut file reports the same code as a wrong
    //   password, and the sentence shown for that code names a damaged file, so a right password is not a dead end.
    const payload: BackupPayload = { schemaVersion: 1, exportedAt: '2030-01-10T12:00:00Z', drafts: [draft('d1', { text: 'invented body' })] }
    const file = await encryptBackup(payload, PASSWORD, { iterations: 1000 })
    const kept = Math.floor(file.data.length / 2 / 4) * 4
    const cut = { ...file, data: file.data.slice(0, kept) }

    const error: unknown = await decryptBackup(cut, PASSWORD).then(
      () => null,
      (err: unknown) => err,
    )
    expect(error).not.toBeNull()
    expect(error).toMatchObject({ code: 'wrong_password' })
    // A password that really is wrong lands on the same code: the two causes are one answer, so it must name both.
    const wrong = await decryptBackup(file, 'another ' + 'horse 2').then(
      () => null,
      (err: unknown) => err,
    )
    expect(wrong).toMatchObject({ code: 'wrong_password' })
    expect(backupWords['backup.error_wrong_password']?.en).toMatch(/may be damaged/)
    expect(backupWords['backup.error_wrong_password']?.en).toMatch(/try another copy/)
    expect(backupWords['backup.error_wrong_password']?.hi).toMatch(/खराब/)
  })
})
