// A draft written by a newer build may carry a field of its own on the record beside its body. The backup check
// keeps such a field, and a merge of two devices must keep it too, in the merged draft and in a conflict copy.
// Invented content only.
import { describe, expect, it } from 'vitest'
import { mergeDrafts } from './drafts'
import type { DraftRecord } from './types'

const AT = '2026-12-13T10:00:00.000Z'
const LATER = '2026-12-13T10:05:00.000Z'

const body = (facts: string): Record<string, unknown> => ({
  kind: 'matter',
  version: 1,
  entryMode: 'interview',
  bareFacts: facts,
  annexures: [{ id: 'a1', title: 'Invented annexure', pages: 3 }],
  sections: {
    grounds: {
      sectionId: 'grounds',
      status: 'drafted',
      currentRev: 2,
      staleBecause: null,
      revisions: [
        { rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
          paragraphs: [{ id: 'p1', text: 'First invented ground.', factIds: ['f1'], basis: null }] },
        { rev: 2, createdAt: LATER, instruction: null, model: null, promptVersion: null,
          paragraphs: [{ id: 'p2', text: facts, factIds: ['f1'], basis: null }] },
      ],
    },
  },
})

const draft = (id: string, text: string, updatedAt: string, over: Record<string, unknown>): DraftRecord =>
  ({
    schemaVersion: 1,
    meta: {
      id, title: 'Invented writ petition', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
      orderNote: 'Invented note', paperSize: 'A4', createdAt: AT, updatedAt,
      versions: { [id]: 1 }, revision: 1, deleted: false,
    },
    body: body(text),
    ...over,
  }) as DraftRecord

describe('a record field the merge does not know', () => {
  it('is kept in the merged draft and in the conflict copy of a concurrent edit', () => {
    const local = draft('d1', 'The notice was served on 1 March 2027.', LATER,
      { futureRecordField: { seal: 'from-this-device' } })
    const remote = draft('d1', 'The notice was served on 2 March 2027.', AT,
      { futureRecordField: { seal: 'from-the-other-device' } })

    const merged = mergeDrafts(local, remote, LATER, () => 'copy-1')

    expect((merged.record as unknown as Record<string, unknown> | null)?.futureRecordField)
      .toEqual({ seal: 'from-this-device' })
    expect((merged.conflictCopy as unknown as Record<string, unknown> | null)?.futureRecordField)
      .toEqual({ seal: 'from-the-other-device' })
  })
})
