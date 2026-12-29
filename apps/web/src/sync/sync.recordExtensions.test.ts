// A sync that folds several records of one draft into one must keep a field of the record it does not know,
// wherever the fold meets it. Invented content only.
import { describe, expect, it } from 'vitest'
import { mergeDrafts } from '@arzi/core/drafts'
import { NOW, fakeStore, record } from '../app/appFakes'
import type { DriveApi, RemoteDraftFile } from '../contract'
import { syncDrafts } from './sync'

const body = (text: string): Record<string, unknown> => ({
  kind: 'matter',
  version: 1,
  entryMode: 'interview',
  bareFacts: text,
  annexures: [{ id: 'a1', title: 'Invented annexure', pages: 2 }],
})

describe('a record extension field through a sync fold of three records', () => {
  it('is kept on the merged draft after the first pair has met', async () => {
    const ext = { futureRecordField: { seal: 'kept' } }
    const local = { ...record({ id: 'd1', versions: { 'dev-a': 1 }, revision: 1 }, body('Local invented text.')), ...ext }
    const one = { ...record({ id: 'd1', versions: { 'dev-b': 1 }, revision: 1 }, body('First Drive text.')), ...ext }
    const two = { ...record({ id: 'd1', versions: { 'dev-c': 1 }, revision: 1 }, body('Second Drive text.')), ...ext }
    const { store, rows } = fakeStore([local])
    const files = [
      { fileId: 'f1', record: one },
      { fileId: 'f2', record: two },
    ]
    let made = 0
    const drive: DriveApi = {
      listRemote: async () => files.map(({ fileId, record: file }) =>
        ({ fileId, draftId: file.meta.id, revision: file.meta.revision, updatedAt: file.meta.updatedAt }) as RemoteDraftFile),
      download: async (fileId) => files.find((file) => file.fileId === fileId)?.record ?? null,
      upload: async (record) => ({ fileId: `up-${(made += 1)}`, draftId: record.meta.id, revision: record.meta.revision,
        updatedAt: record.meta.updatedAt }),
      remove: async () => undefined,
      accountEmail: async () => 'advocate@example.com',
    }

    let copies = 0
    await syncDrafts(store, drive, mergeDrafts, () => NOW, () => `copy-${(copies += 1)}`, { deviceId: 'dev-a' })

    expect((rows.get('d1') as unknown as Record<string, unknown> | undefined)?.futureRecordField)
      .toEqual({ seal: 'kept' })
  })
})
