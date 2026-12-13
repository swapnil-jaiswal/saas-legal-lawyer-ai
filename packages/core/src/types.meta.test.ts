// Piece W2-DRAFTS: DraftMeta gains two optional fields, docType and court. A draft stored without them is a version 1
// petition: it stays valid, merges and keeps its other fields exactly as before. A draft that carries them keeps them
// through a merge, and the losing concurrent edit keeps them in its conflict copy.
import { describe, expect, it } from 'vitest'
import type { DraftMeta, DraftRecord } from './types'
import { mergeDrafts, validateMeta } from './drafts'

const base = (over: Partial<DraftMeta> = {}): DraftMeta => ({
  id: 'd1',
  title: 'Invented stay application',
  status: 'in_progress',
  dueDate: null,
  urgent: false,
  nextDate: null,
  orderNote: '',
  paperSize: 'A4',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { devA: 1 },
  revision: 1,
  deleted: false,
  ...over,
})

const record = (over: Partial<DraftMeta> = {}): DraftRecord => ({ schemaVersion: 1, meta: base(over), body: {} })

const TYPED = { docType: 'stay', court: 'Invented Court, Zorvan' }

describe('DraftMeta docType and court', () => {
  it('accepts a meta with them and a version 1 meta without them', () => {
    expect(validateMeta(base())).toEqual([])
    expect(validateMeta(base(TYPED))).toEqual([])
  })

  it('keeps the type and the court in the merged record and in the conflict copy', () => {
    // Two versions written at the same time: neither vector sees the other, so one is the record and the other a copy.
    const local = record({ ...TYPED, versions: { devA: 2 }, revision: 2, updatedAt: '2026-12-10T10:00:00.000Z' })
    const remote = record({ ...TYPED, versions: { devA: 1, devB: 1 }, revision: 2, updatedAt: '2026-12-11T10:00:00.000Z' })

    const merged = mergeDrafts(local, remote, '2026-12-12T10:00:00.000Z', () => 'copy-1')

    expect(merged.record?.meta).toMatchObject(TYPED)
    expect(merged.conflictCopy?.meta).toMatchObject(TYPED)
  })

  it('merges a version 1 meta without them and writes no such field', () => {
    const local = record({ versions: { devA: 2 }, revision: 2 })
    const remote = record({ versions: { devA: 1, devB: 1 }, revision: 2, title: 'Invented renamed stay' })

    const merged = mergeDrafts(local, remote, '2026-12-12T10:00:00.000Z', () => 'copy-1')

    expect(merged.record).not.toBeNull()
    expect(validateMeta(merged.record!.meta)).toEqual([])
    expect(Object.hasOwn(merged.record!.meta, 'docType')).toBe(false)
    expect(Object.hasOwn(merged.record!.meta, 'court')).toBe(false)
  })

  it('reads a stored record that a version 1 backup wrote, field for field', () => {
    // A backup file is JSON: what a version 1 build wrote is read back without these fields and stays valid.
    const stored = JSON.parse(JSON.stringify(record())) as DraftRecord
    expect(validateMeta(stored.meta)).toEqual([])
    expect(stored.meta.docType).toBeUndefined()
    expect(stored.meta.court).toBeUndefined()
  })
})
