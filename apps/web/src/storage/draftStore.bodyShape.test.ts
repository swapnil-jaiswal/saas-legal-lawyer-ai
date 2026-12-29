// A draft whose body is no object (damaged in storage) is named as damaged; it must not stop the backup of the others.
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { checkBackupPayload } from '@arzi/core/backup';
import { mergeDrafts } from '@arzi/core/drafts';
import type { DraftRecord } from '@arzi/core/types';
import type { DriveApi } from '../contract';
import { syncDrafts } from '../sync/sync';
import { openDraftStore } from './draftStore';

const make = (id: string, body: unknown): DraftRecord => {
  const at = '2030-01-01T00:00:00.000Z';
  return { schemaVersion: 1, body, meta: { id, title: `Invented ${id}`, status: 'in_progress', dueDate: null, urgent: false,
    nextDate: null, orderNote: '', paperSize: 'A4', versions: { 'dev-a': 1 }, revision: 1, createdAt: at, updatedAt: at,
    deleted: false } } as unknown as DraftRecord;
};

describe.each([['text', '{"bareFacts":"invented words"}'], ['list', ['invented words']], ['number', 7]])(
  'a stored draft whose body is a %s', (shape, body) => {
    it('is named as damaged, is never written over, and the other drafts still make a backup', async () => {
      const store = await openDraftStore(`invented-body-${shape}`);
      await store.put(make('good', { bareFacts: 'other invented words' }));
      await store.put(make('bad', body));

      const all = await store.all();
      expect(all.map((one) => one.meta.id)).toEqual(['good']);
      expect(() => checkBackupPayload({ schemaVersion: 1, exportedAt: '2030-01-02T00:00:00.000Z', drafts: all })).not.toThrow();
      expect((await store.unreadable!()).map((one) => [one.title, (one.record as DraftRecord).body])).toEqual([['Invented bad', body]]);
      expect(await store.replaceIf('bad', make('bad', body).meta.versions, make('bad', {}))).toBe(false);
    });
  });

describe('a Drive file whose body is no object', () => {
  it('never stands in for a damaged record, so repeated syncs do not set the same damage aside again and again', async () => {
    const store = await openDraftStore('invented-body-sync');
    await store.put(make('bad', 'invented words'));
    const remote = make('bad', 'invented words');
    const drive: DriveApi = {
      listRemote: async () => [{ fileId: 'f1', draftId: 'bad', revision: 1, updatedAt: remote.meta.updatedAt }],
      download: async () => structuredClone(remote),
      upload: async () => { throw new Error('nothing to upload'); },
      remove: async () => { throw new Error('nothing to remove'); },
    } as unknown as DriveApi;
    for (let run = 0; run < 3; run += 1) {
      await syncDrafts(store, drive, mergeDrafts, () => '2030-01-03T00:00:00.000Z', () => `copy-${run}`).catch(() => undefined);
    }
    expect((await store.unreadable!()).map((one) => one.key)).toEqual(['bad']);
  });
});
