// F1: the case link carried in the body of a new paper. Invented ids and names only.
import { describe, expect, it } from 'vitest'
import { caseOf, readCaseLink } from './newPaperCase'
import { validateMeta } from './drafts'
import { decryptBackup, encryptBackup } from './backup'
import type { BackupPayload, DraftMeta, DraftRecord } from './types'

const AT = '2031-03-01T10:00:00.000Z'
const PASSWORD = 'correct ' + 'horse 1'

const meta = (id: string, over: Partial<DraftMeta> = {}): DraftMeta => ({
  id, title: 'Invented draft ' + id, status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
  paperSize: 'A4', createdAt: AT, updatedAt: AT, versions: { [id]: 1 }, revision: 1, deleted: false, ...over,
})
const record = (m: DraftMeta, body: Record<string, unknown> = {}): DraftRecord => ({ schemaVersion: 1, meta: m, body })
const linked = (id: string, root: string, sourceDraftId: string): DraftRecord =>
  record(meta(id), { caseLink: { root, sourceDraftId } })

// Decision (F1 join): the case link is a top-level key of the body, not meta, so an older build keeps it unchanged.
describe('newPaperCase', () => {
  it('falls back to the draft id when the draft has no case link, and reads body.caseLink.root otherwise', () => {
    expect(caseOf(record(meta('d1')))).toBe('d1')
    expect(caseOf(linked('d2', 'd1', 'd1'))).toBe('d1')
    expect(caseOf(linked('d3', 'd1', 'd2'))).toBe('d1')
  })

  it('ignores a caseLink that is not two non-empty strings', () => {
    expect(readCaseLink(undefined)).toBeNull()
    expect(readCaseLink(null)).toBeNull()
    expect(readCaseLink('d1')).toBeNull()
    expect(readCaseLink({ root: 'd1' })).toBeNull()
    expect(readCaseLink({ root: '', sourceDraftId: 'd1' })).toBeNull()
    expect(readCaseLink({ root: 'd1', sourceDraftId: '' })).toBeNull()
    expect(readCaseLink({ root: 1, sourceDraftId: 'd1' })).toBeNull()
    expect(readCaseLink([])).toBeNull()
    expect(caseOf(record(meta('d2'), { caseLink: { root: '', sourceDraftId: 'd2' } }))).toBe('d2')
    expect(caseOf(record(meta('d2'), { caseLink: 'broken' }))).toBe('d2')
  })

  it('links a third paper started from the second to the first case', () => {
    const first = record(meta('d1'))
    const second = linked('d2', caseOf(first), first.meta.id)
    const third = linked('d3', caseOf(second), second.meta.id)
    expect(third.body.caseLink).toEqual({ root: 'd1', sourceDraftId: 'd2' })
    expect((second.body.caseLink as { sourceDraftId: string }).sourceDraftId).toBe('d1')
    expect(caseOf(third)).toBe('d1')
  })

  it('leaves a draft without the fields valid and readable', () => {
    expect(validateMeta(meta('d1'))).toEqual([])
  })

  it('keeps the case link through a backup round trip and validateMeta accepts the plain meta', async () => {
    const payload: BackupPayload = { schemaVersion: 1, exportedAt: '2031-03-02T12:00:00Z',
      drafts: [record(meta('d1')), linked('d2', 'd1', 'd1')] }
    expect(validateMeta(payload.drafts[1]!.meta)).toEqual([])
    const file = await encryptBackup(payload, PASSWORD, { iterations: 1000 })
    const back = await decryptBackup(file, PASSWORD)
    expect(back).toEqual(payload)
    const restored = back.drafts[1] as DraftRecord
    expect(restored.body.caseLink).toEqual({ root: 'd1', sourceDraftId: 'd1' })
    expect(caseOf(restored)).toBe('d1')
    expect(validateMeta(restored.meta)).toEqual([])
  })
})
