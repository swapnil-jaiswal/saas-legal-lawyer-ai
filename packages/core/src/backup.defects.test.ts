import { describe, expect, it } from 'vitest'
import type { BackupPayload } from './types'
import { decryptBackup, encryptBackup } from './backup'
import { emptyDefectSettings } from './defectSettings'

const PASSWORD = 'made-up ' + 'pass 123'

const base = (over: Partial<BackupPayload> = {}): BackupPayload =>
  ({ schemaVersion: 1, exportedAt: '2030-01-10T12:00:00Z', drafts: [], ...over })

describe('backup with defect settings', () => {
  it('carries own checks and switched-off built-ins round the trip', async () => {
    const defectChecks = {
      ...emptyDefectSettings(),
      own: [{ id: 'own-1', title: 'Made-up title', description: 'Made-up text.', enabled: true }],
      disabledBuiltIn: ['built-in-1'],
    }
    const payload = base({ defectChecks })
    const file = await encryptBackup(payload, PASSWORD, { iterations: 1000 })
    expect(await decryptBackup(file, PASSWORD)).toEqual(payload)
  })

  it('reads an older file with no defect settings as before', async () => {
    const file = await encryptBackup(base(), PASSWORD, { iterations: 1000 })
    const read = await decryptBackup(file, PASSWORD)
    expect(read.defectChecks).toBeUndefined()
    expect(read).toEqual(base())
  })

  // Decision: a damaged defectChecks field is dropped on its own, not the whole backup, so the drafts and every
  // other field still restore; this replaces the earlier refusal of the whole file.
  it('drops damaged defect settings and restores everything else', async () => {
    for (const bad of [
      'junk', null, [], {}, { kind: 'other', version: 1, own: [], disabledBuiltIn: [] },
      { kind: 'arzi-defect-checks', version: 1, own: 'none', disabledBuiltIn: [] },
      { kind: 'arzi-defect-checks', version: 1, own: [{ id: 'own-1', title: '', description: '', enabled: true }],
        disabledBuiltIn: [] },
      { kind: 'arzi-defect-checks', version: 1, own: [], disabledBuiltIn: [7] },
    ]) {
      const sent = base({ defectChecks: bad as never })
      const file = await encryptBackup(sent, PASSWORD, { iterations: 1000 })
      const read = await decryptBackup(file, PASSWORD)
      expect(read.defectChecks).toBeUndefined()
      expect(read).toEqual(base())
    }
  })
})
