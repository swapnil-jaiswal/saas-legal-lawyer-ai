// C2d-1: cases in the backup file. The file with cases carries version 2, so an older build refuses it plainly.
import { describe, expect, it } from 'vitest'
import { decryptBackup, encryptBackup } from './backup'
import { AT, caseRecordOf, entryOf, versionOf } from './caseFixtures'
import { BACKUP_VERSION_WITH_CASES } from './caseTypes'
import type { BackupPayload } from './types'

const PASSWORD = ['invented', 'pass', 'words'].join(' ')
const payload = (over: Partial<BackupPayload> = {}): BackupPayload => ({ schemaVersion: 1, exportedAt: AT, drafts: [], ...over })
const write = (one: BackupPayload) => encryptBackup(one, PASSWORD, { iterations: 1000 })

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
  it('still refuse a version nobody wrote', async () => {
    await expect(decryptBackup({ ...(await write(payload())), version: 3 } as never, PASSWORD)).rejects.toMatchObject({ code: 'unsupported_version' })
  })
})
