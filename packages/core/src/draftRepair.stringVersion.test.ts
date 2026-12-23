// Contract of repairDraft for a record whose schemaVersion is the text "1": it is repaired as version 1 and returned as
// version 1, so the list, backup and sync read it like any other draft. Other versions are returned untouched. Made-up names only.
import { describe, expect, it } from 'vitest'
import type { DraftRecord } from './types'
import { validateMeta } from './drafts'
import { REPAIRED_TITLE, repairDraft } from './draftRepair'

const BODY = { note: 'invented words that must stay whole' }
const withVersion = (schemaVersion: unknown, meta: Record<string, unknown> = {}): DraftRecord => ({
  schemaVersion,
  meta: {
    id: 'd1', title: 'Invented petition', status: 'ready', dueDate: '2027-01-05', urgent: true, nextDate: null,
    orderNote: 'Invented note', paperSize: 'legal',
    createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-02T10:00:00.000Z',
    versions: { devA: 2, devB: 1 }, revision: 3, deleted: false, ...meta,
  },
  body: BODY,
}) as unknown as DraftRecord

describe('repairDraft: a record whose schemaVersion is the text "1"', () => {
  it('is repaired like a numeric version 1 record, so a deleted "no" is read as not deleted', () => {
    const repaired = repairDraft(withVersion('1', { deleted: 'no', title: '', status: 'filed' }))
    expect(repaired.schemaVersion).toBe(1)
    expect(repaired.meta.deleted).toBe(false)
    expect(repaired.meta.title).toBe(REPAIRED_TITLE)
    expect(repaired.meta.status).toBe('filed')
    expect(validateMeta(repaired.meta)).toEqual([])
  })

  it('counts a padded text "1" as version 1', () => {
    expect(repairDraft(withVersion(' 1 ')).schemaVersion).toBe(1)
  })

  it('returns a sound record with schemaVersion 1 and the same words', () => {
    const repaired = repairDraft(withVersion('1'))
    expect(repaired.schemaVersion).toBe(1)
    expect(repaired.meta).toEqual(withVersion(1).meta)
    expect(repaired.body).toEqual(BODY)
  })

  it('never cuts a long note', () => {
    const repaired = repairDraft({ ...withVersion('1'), body: { note: 'x'.repeat(5000) } } as unknown as DraftRecord)
    expect(repaired.body).toEqual({ note: 'x'.repeat(5000) })
  })

  it('gives a record with no body an empty one', () => {
    const draft = { ...withVersion('1'), body: undefined } as unknown as DraftRecord
    expect(repairDraft(draft).body).toEqual({})
  })
})

describe('repairDraft: any other schemaVersion is returned untouched', () => {
  for (const version of [2, '2', undefined, null]) {
    it(`leaves schemaVersion ${String(version)} as the same record`, () => {
      const draft = withVersion(version, { deleted: 'no', title: '' })
      expect(repairDraft(draft)).toBe(draft)
    })
  }
})
