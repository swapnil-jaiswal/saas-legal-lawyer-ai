// The court and the type of a draft are the advocate's own fields, kept beside the body. Two records that differ
// only in one of them are two different edits, so a sync must never treat the losing record as already kept.
// Invented content only.
import { describe, expect, it } from 'vitest'
import { mergeDrafts } from '@arzi/core/drafts'
import type { DraftRecord } from '@arzi/core/types'
import { NOW, fakeStore, record } from '../app/appFakes'
import type { DriveApi, RemoteDraftFile } from '../contract'
import { EDITABLE_FIELDS, editedKey, syncDrafts } from './sync'

const FULL_BODY = {
  kind: 'matter',
  version: 1,
  entryMode: 'interview',
  bareFacts: 'The notice was served on 1 March 2027.',
  reliefSought: 'quash the order',
  annexures: [{ id: 'a1', title: 'Invented annexure', pages: 4 }],
  sections: {
    grounds: {
      sectionId: 'grounds',
      status: 'drafted',
      currentRev: 2,
      staleBecause: null,
      revisions: [
        { rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
          paragraphs: [{ id: 'p1', text: 'First invented ground.', factIds: ['f1'], basis: null }] },
        { rev: 2, createdAt: NOW, instruction: null, model: null, promptVersion: null,
          paragraphs: [{ id: 'p2', text: 'Second invented ground.', factIds: ['f1'], basis: null }] },
      ],
    },
  },
}

describe('edited key and the court and type of a draft', () => {
  it('lists the court and the draft type as editable fields', () => {
    expect(EDITABLE_FIELDS).toContain('court')
    expect(EDITABLE_FIELDS).toContain('docType')
  })

  it('tells apart two records that differ only in the court they name', () => {
    const plain = record({ id: 'd1' }, FULL_BODY)
    const other = { ...plain, meta: { ...plain.meta, court: 'Invented District Court' } }
    expect(editedKey(other)).not.toBe(editedKey(plain))
  })
})

describe('a local draft its own device counter in Drive is ahead of', () => {
  it('keeps the local court in a conflict copy when the Drive record differs only in the court', async () => {
    const local = record(
      { id: 'd1', court: 'Invented Court One', versions: { 'dev-a': 1 }, revision: 1 },
      FULL_BODY,
    )
    const remote: DraftRecord = record(
      { id: 'd1', court: 'Invented Court Two', versions: { 'dev-a': 2, 'dev-b': 1 }, revision: 3,
        updatedAt: '2026-12-13T10:00:00.000Z' },
      FULL_BODY,
    )
    const { store, rows } = fakeStore([local])
    const files = [{ fileId: 'f1', record: remote }]
    const drive: DriveApi = {
      listRemote: async () => files.map(({ fileId, record: file }) =>
        ({ fileId, draftId: file.meta.id, revision: file.meta.revision, updatedAt: file.meta.updatedAt }) as RemoteDraftFile),
      download: async (fileId) => files.find((file) => file.fileId === fileId)?.record ?? null,
      upload: async (record) => ({ fileId: 'up-1', draftId: record.meta.id, revision: record.meta.revision,
        updatedAt: record.meta.updatedAt }),
      remove: async () => undefined,
      accountEmail: async () => 'advocate@example.com',
    }

    await syncDrafts(store, drive, mergeDrafts, () => NOW, () => 'copy-1', { deviceId: 'dev-a' })

    const courts = [...rows.values()]
      .filter((row) => !row.meta.deleted)
      .map((row) => row.meta.court)
      .sort()
    expect(courts).toEqual(['Invented Court One', 'Invented Court Two'])
  })
})
