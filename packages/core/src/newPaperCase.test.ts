// F1: the case link carried by a new paper. Invented ids and names only.
import { describe, expect, it } from 'vitest'
import { caseOf } from './newPaperCase'
import { validateMeta } from './drafts'
import { decryptBackup, encryptBackup } from './backup'
import type { BackupPayload, DraftMeta, DraftRecord } from './types'

const AT = '2031-03-01T10:00:00.000Z'
const PASSWORD = 'correct ' + 'horse 1'

const meta = (id: string, over: Partial<DraftMeta> = {}): DraftMeta => ({
  id, title: 'Invented draft ' + id, status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
  paperSize: 'A4', createdAt: AT, updatedAt: AT, versions: { [id]: 1 }, revision: 1, deleted: false, ...over,
})
const record = (m: DraftMeta): DraftRecord => ({ schemaVersion: 1, meta: m, body: {} })

describe('newPaperCase', () => {
  it('falls back to the draft id when the draft has no case link, and reads the stored caseId otherwise', () => {
    expect(caseOf(meta('d1'))).toBe('d1')
    expect(caseOf(meta('d2', { caseId: 'd1', sourceDraftId: 'd1' }))).toBe('d1')
  })

  it('links a third paper started from the second to the first case', () => {
    const first = meta('d1')
    const second = meta('d2', { caseId: caseOf(first), sourceDraftId: first.id })
    const third = meta('d3', { caseId: caseOf(second), sourceDraftId: second.id })
    expect(third.caseId).toBe('d1')
    expect(second.sourceDraftId).toBe('d1')
    expect(third.sourceDraftId).toBe('d2')
  })

  it('leaves a draft without the fields valid and readable', () => {
    expect(validateMeta(meta('d1'))).toEqual([])
  })

  it('keeps both fields through a backup round trip and validateMeta accepts them', async () => {
    const linked = meta('d2', { caseId: 'd1', sourceDraftId: 'd1' })
    expect(validateMeta(linked)).toEqual([])
    const payload: BackupPayload = { schemaVersion: 1, exportedAt: '2031-03-02T12:00:00Z', drafts: [record(meta('d1')), record(linked)] }
    const file = await encryptBackup(payload, PASSWORD, { iterations: 1000 })
    const back = await decryptBackup(file, PASSWORD)
    expect(back).toEqual(payload)
    const restored = (back.drafts[1] as DraftRecord).meta
    expect(restored.caseId).toBe('d1')
    expect(restored.sourceDraftId).toBe('d1')
    expect(validateMeta(restored)).toEqual([])
  })
})
