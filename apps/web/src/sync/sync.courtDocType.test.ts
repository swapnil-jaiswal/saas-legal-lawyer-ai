// A record stored before court and type were kept, and one where the app filled them in itself, are the same
// edit: the court is read trimmed, absent is empty, and a missing type is the version 1 petition. A real change
// of court or type is still a different edit and keeps its copy. Invented content only.
import { describe, expect, it } from 'vitest'
import { mergeDrafts } from '@arzi/core/drafts'
import type { DraftRecord } from '@arzi/core/types'
import { NOW, fakeStore, record } from '../app/appFakes'
import type { DriveApi, RemoteDraftFile } from '../contract'
import { editedKey, syncDrafts } from './sync'

const BODY = { kind: 'matter', version: 1, entryMode: 'interview', bareFacts: 'The notice was served on 1 March 2027.' }

describe('edited key reads court and draft type like the tracker', () => {
  it('treats a missing type as the default petition type', () => {
    const old = record({ id: 'd1' }, BODY)
    const filled = { ...old, meta: { ...old.meta, docType: 'petition' } }
    expect(editedKey(filled)).toBe(editedKey(old))
  })

  it('treats a missing, empty and untrimmed court as the same', () => {
    const old = record({ id: 'd1' }, BODY)
    const empty = { ...old, meta: { ...old.meta, court: '' } }
    const spaces = { ...old, meta: { ...old.meta, court: '   ' } }
    expect(editedKey(empty)).toBe(editedKey(old))
    expect(editedKey(spaces)).toBe(editedKey(old))
  })

  it('treats a court with spaces around it as the trimmed court', () => {
    const plain = record({ id: 'd1', court: 'Invented District Court' }, BODY)
    const untrimmed = { ...plain, meta: { ...plain.meta, court: '  Invented District Court  ' } }
    expect(editedKey(untrimmed)).toBe(editedKey(plain))
  })

  it('still tells apart a real change of type', () => {
    const petition = record({ id: 'd1', docType: 'petition' }, BODY)
    const stay = { ...petition, meta: { ...petition.meta, docType: 'stay' } }
    expect(editedKey(stay)).not.toBe(editedKey(petition))
  })
})

describe('a contested sync of the same edit', () => {
  it('keeps no conflict copy when the only difference is court or type the app filled in', async () => {
    const local = record({ id: 'd1', versions: { 'dev-a': 1 }, revision: 1 }, BODY)
    const remote: DraftRecord = record(
      { id: 'd1', court: '  ', docType: 'petition', versions: { 'dev-a': 2, 'dev-b': 1 }, revision: 3,
        updatedAt: '2026-12-13T10:00:00.000Z' },
      BODY,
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

    const report = await syncDrafts(store, drive, mergeDrafts, () => NOW, () => 'copy-1', { deviceId: 'dev-a' })

    expect(report.conflictCopies).toEqual([])
    expect([...rows.keys()]).toEqual(['d1'])
  })
})
