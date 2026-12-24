// Edges of the backup import that decide what a damaged file is refused for, and what the refusal names.
// Invented data only.
import { describe, expect, it } from 'vitest'
import { checkBackupPayload, decryptBackup, duplicateDraftTitles, encryptBackup } from './backup'
import { AT } from './caseFixtures'
import type { BackupPayload, DraftRecord } from './types'

const PASSWORD = ['invented', 'pass', 'words'].join(' ')
const payload = (over: Partial<BackupPayload> = {}): BackupPayload => ({ schemaVersion: 1, exportedAt: AT, drafts: [], ...over })

const draft = (id: string, title: string, note: string): DraftRecord =>
  ({
    schemaVersion: 1,
    meta: {
      id, title, status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
      orderNote: '', paperSize: 'A4', createdAt: '2030-01-01T09:00:00Z', updatedAt: '2030-01-02T09:00:00Z',
      versions: { devA: 1 }, revision: 1, deleted: false,
    },
    body: { note },
  }) as unknown as DraftRecord

describe('edges of a backup file on the way in', () => {
  it('refuses the whole file when the cases list holds an entry that is not a case record', () => {
    expect(() =>
      checkBackupPayload(payload({ drafts: [draft('d1', 'Invented draft', 'text')], cases: [{ not: 'a case' }] as never })),
    ).toThrow(
      expect.objectContaining({ code: 'bad_format' }),
    )
  })

  it('leaves no cases key for an empty cases list', () => {
    const checked = checkBackupPayload(payload({ cases: [] })) as unknown as Record<string, unknown>
    expect('cases' in checked).toBe(false)
  })

  it('refuses a file that asks for more than ten million key derivations', async () => {
    const file = await encryptBackup(payload(), PASSWORD, { iterations: 1000 })
    const heavy = { ...file, kdf: { ...file.kdf, iterations: 10_000_001 } }
    await expect(decryptBackup(heavy, PASSWORD)).rejects.toMatchObject({ code: 'bad_format' })
  })

  it('names each draft once when two drafts share one id and one title', () => {
    const titles = duplicateDraftTitles([draft('d1', 'Invented title', 'one'), draft('d1', 'Invented title', 'two')])
    expect(titles).toEqual(['Invented title'])
  })
})
