// C2d-1: cases in the backup file. The file with cases carries version 2, so an older build refuses it plainly.
import { describe, expect, it } from 'vitest'
import { decryptBackup, encryptBackup } from './backup'
import { AT, caseRecordOf, entryOf, versionOf } from './caseFixtures'
import { BACKUP_VERSION_WITH_CASES } from './caseTypes'
import type { BackupPayload, DraftRecord } from './types'

const PASSWORD = ['invented', 'pass', 'words'].join(' ')
const payload = (over: Partial<BackupPayload> = {}): BackupPayload => ({ schemaVersion: 1, exportedAt: AT, drafts: [], ...over })
const write = (one: BackupPayload) => encryptBackup(one, PASSWORD, { iterations: 1000 })
const draft = (id: string): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id, title: `Invented draft ${id}`, status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
    orderNote: '', paperSize: 'A4', createdAt: '2030-01-01T09:00:00Z', updatedAt: '2030-01-02T09:00:00Z',
    versions: { devA: 1 }, revision: 1, deleted: false,
  },
  body: { note: 'invented text' },
})

describe('cases in a backup', () => {
  it('raise the file version and come back as stored, a damaged version included', async () => {
    const cases = [caseRecordOf({ entries: [entryOf('e1', versionOf('v1'), { odd: true })] })]
    const file = await write(payload({ cases }))
    expect(file.version).toBe(BACKUP_VERSION_WITH_CASES)
    expect((await decryptBackup(file, PASSWORD)).cases).toEqual(cases)
  })
  it('leave a file without cases at version 1', async () => {
    const file = await write(payload())
    expect(file.version).toBe(1)
    expect(await decryptBackup(file, PASSWORD)).toEqual(payload())
    expect((await write(payload({ cases: [] }))).version).toBe(1)
  })
  it('still opens an earlier build file holding a case with an empty or whitespace id, with its drafts', async () => {
    // Decision (rev-a6-3 M1): the earlier build could write a case with such an id. The read rule stays as it was,
    // so the whole backup opens and its drafts are not refused for the one case.
    const cases = [caseRecordOf({ id: '' }), caseRecordOf({ id: '   ' })]
    const file = await write(payload({ drafts: [draft('d1')], cases }))
    expect(file.version).toBe(BACKUP_VERSION_WITH_CASES)
    const opened = await decryptBackup(file, PASSWORD)
    expect(opened.drafts).toHaveLength(1)
    expect(opened.drafts[0]?.meta.id).toBe('d1')
    expect(opened.cases?.map((one) => one.id)).toEqual(['', '   '])
  })
  it('still refuse a version nobody wrote', async () => {
    await expect(decryptBackup({ ...(await write(payload())), version: 3 } as never, PASSWORD)).rejects.toMatchObject({ code: 'unsupported_version' })
  })
})
