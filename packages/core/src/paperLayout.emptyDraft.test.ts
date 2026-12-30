// A new draft saved before any entry holds only the paper-layout mark {paperLayout: 2}: it is an empty body, the same
// as {} is, everywhere a body is read or judged: open (parseMatterBody), repair, conflict copies, version round trip,
// restore and import. Invented data only.
import { describe, expect, it } from 'vitest'
import { isNewPaperLayout, NEW_PAPER_LAYOUT } from './paperLayout'
import { emptyMatter, parseMatterBody } from './matterOps'
import { repairDraft } from './draftRepair'
import { conflictCopiesOf } from './conflictCopies'
import { checkBackupPayload, decryptBackup, encryptBackup, normalizeDraftForRestore } from './backup'
import { mergeDrafts } from './drafts'
import type { DraftRecord } from './types'

const MARK = { paperLayout: NEW_PAPER_LAYOUT }
const record = (body: Record<string, unknown>, over: Record<string, unknown> = {}): DraftRecord => ({
  schemaVersion: 1,
  meta: { id: 'd1', title: 'Invented draft', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
    orderNote: '', paperSize: 'A4', createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
    versions: { devA: 1 }, revision: 1, deleted: false, ...over },
  body,
} as unknown as DraftRecord)

describe('a body holding only the paper-layout mark opens like {}', () => {
  it('opens on parseMatterBody as the empty matter, the mark kept so it stays a new draft', () => {
    const read = parseMatterBody(MARK)
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.matter).toEqual({ ...emptyMatter(), paperLayout: NEW_PAPER_LAYOUT })
    expect(isNewPaperLayout(read.matter)).toBe(true)
    expect(read.matter.bareFacts).toBe('')
  })

  it('is left alone by the repair, exactly as {} is', () => {
    const marked = record(MARK)
    const empty = record({})
    expect(repairDraft(marked)).toBe(marked)
    expect(repairDraft(empty)).toBe(empty)
  })

  it('is no conflict copy, exactly as {} is not', () => {
    const draft = { id: 'd1', title: 'Invented draft' }
    expect(conflictCopiesOf(draft, [record(MARK, { id: 'c1', conflictOf: 'd1' })])).toEqual([])
    expect(conflictCopiesOf(draft, [record({}, { id: 'c1', conflictOf: 'd1' })])).toEqual([])
  })

  it('survives a save-and-read version round trip with its mark', () => {
    const merged = mergeDrafts(record(MARK), record(MARK, { versions: { devA: 1, devB: 1 }, revision: 2 }), '2030-01-02T00:00:00.000Z', () => 'c1').record
    if (merged === null) throw new Error('invented merge lost its record')
    const read = parseMatterBody(JSON.parse(JSON.stringify(merged.body)) as Record<string, unknown>)
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(isNewPaperLayout(read.matter)).toBe(true)
    expect(read.matter.paperLayout).toBe(NEW_PAPER_LAYOUT)
  })

  it('is accepted by restore and by the import check, exactly as {} is', () => {
    expect(normalizeDraftForRestore(record(MARK)).body).toEqual(MARK)
    expect(checkBackupPayload({ schemaVersion: 1, exportedAt: '2030-01-01T00:00:00.000Z', drafts: [record(MARK)] }).drafts[0]?.body).toEqual(MARK)
    const payload = { schemaVersion: 1, exportedAt: '2030-01-01T00:00:00.000Z', drafts: [record(MARK)] }
    void encryptBackup
    void decryptBackup
    void payload
  })
})
