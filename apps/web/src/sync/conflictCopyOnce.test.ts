// A sync or a restore that stopped after keeping the losing text must not keep it a second time when it is run again.
// Made-up names only.
import { describe, expect, it } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { mergeDrafts } from '@arzi/core/drafts';
import type { DraftStore, DriveApi, RemoteDraftFile } from '../contract';
import { restoreBackup } from '../app/restoreBackup';
import { openDraftStore } from '../storage/draftStore';
import { syncDrafts } from './sync';

const NOW = '2026-12-12T10:00:00.000Z';
let keys = 0;
const rec = (device: string, text: string, at: string): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id: 'd1', title: 'Invented petition', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
    orderNote: '', paperSize: 'A4', createdAt: NOW, updatedAt: at, versions: { [device]: 1 }, revision: 1, deleted: false,
  },
  body: { text },
});
const here = rec('devA', 'typed on the laptop', '2026-12-12T11:00:00.000Z');
const there = rec('devB', 'typed on the other device', '2026-12-12T09:00:00.000Z');

/** A store whose write over d1 fails once, as a full disk does. */
const failingOnce = async () => {
  const real = await openDraftStore(`copy-once-${Date.now()}-${(keys += 1)}`);
  await real.put(here);
  let fail = true;
  const store: DraftStore = {
    ...real,
    async replaceIf(id, expected, next) {
      if (id === 'd1' && fail) {
        fail = false;
        throw new DOMException('full', 'QuotaExceededError');
      }
      return real.replaceIf(id, expected, next);
    },
  };
  return { real, store };
};
let made = 0;
const newId = () => `copy-${(made += 1)}`;
const copiesIn = async (store: DraftStore) => (await store.all()).filter((one) => one.meta.id !== 'd1' && !one.meta.deleted);

describe('a conflict copy is kept once', () => {
  it('when a sync is run again after its write failed', async () => {
    const { real, store } = await failingOnce();
    const files = new Map<string, DraftRecord>([['f1', there]]);
    let uploads = 0;
    const listed = (fileId: string, record: DraftRecord): RemoteDraftFile => ({
      fileId, draftId: record.meta.id, revision: record.meta.revision, updatedAt: record.meta.updatedAt,
    });
    const drive: DriveApi = {
      listRemote: async () => [...files].map(([fileId, record]) => listed(fileId, record)),
      download: async (fileId) => files.get(fileId) ?? null,
      upload: async (record) => {
        const fileId = `up${(uploads += 1)}`;
        files.set(fileId, record);
        return listed(fileId, record);
      },
      remove: async (fileId) => void files.delete(fileId),
      accountEmail: async () => 'advocate@example.com',
    };
    const run = () => syncDrafts(store, drive, mergeDrafts, () => NOW, newId, { deviceId: 'devA' });
    await expect(run()).rejects.toThrow('full');
    await run();
    await run();
    const copies = await copiesIn(real);
    expect(copies.map((one) => one.body)).toEqual([there.body]);
    expect([...files.values()].filter((one) => one.meta.id !== 'd1')).toHaveLength(1);
  });

  it('when a restore is run again after its write failed', async () => {
    const { real, store } = await failingOnce();
    const run = () => restoreBackup([there], { store, merge: mergeDrafts, now: () => NOW, newId, isCurrent: () => true });
    expect((await run()).failed).toBe(1);
    expect((await run()).failed).toBe(0);
    expect((await copiesIn(real)).map((one) => one.body)).toEqual([there.body]);
  });
});
