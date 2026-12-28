// A draft restored from a backup on a device that has never seen it must survive the first sync against a deletion
// on Drive made before the restore. The restore marker is used once; a deletion made after the restore still wins,
// and data without the marker behaves as before. Made-up drafts only.
import { describe, expect, it } from 'vitest';
import { bumpVersion, mergeDrafts } from '@arzi/core/drafts';
import type { DraftRecord } from '@arzi/core/types';
import { restoreBackup } from '../app/restoreBackup';
import { DEVICE, NOW, fakeStore, record } from '../app/appFakes';
import type { DraftStore, DriveApi, RemoteDraftFile } from '../contract';
import { syncDrafts } from './sync';

const saved = record(
  { id: 'd2', title: 'Invented kept draft', versions: { [DEVICE]: 3 }, revision: 3, updatedAt: '2026-12-01T10:00:00.000Z' },
  { note: 'invented note' },
);
const DELETED_BEFORE = '2026-12-05T10:00:00.000Z';
const DELETED_AFTER = '2026-12-13T10:00:00.000Z';

const goneAt = (at: string, device = 'device-b'): DraftRecord =>
  ({ ...saved, meta: bumpVersion({ ...saved.meta, deleted: true }, device, at) });

const restore = (store: DraftStore, drafts: DraftRecord[]) => {
  let n = 0;
  return restoreBackup(drafts, {
    store,
    merge: mergeDrafts,
    now: () => NOW,
    newId: () => `copy-${(n += 1)}`,
    isCurrent: () => true,
    deviceId: 'device-new',
  });
};

// createdAt: when Drive itself received each file, by Drive's clock.
const fakeDrive = (initial: DraftRecord[], createdAt: string[] = []) => {
  const files = initial.map((record, index) => ({
    file: { fileId: `f${index + 1}`, draftId: record.meta.id, revision: record.meta.revision, updatedAt: record.meta.updatedAt, createdAt: createdAt[index] } as RemoteDraftFile & { createdAt?: string },
    record,
  }));
  const uploaded: DraftRecord[] = [];
  const drive = {
    listRemote: async () => files.map(({ file }) => file),
    download: async (fileId: string) => files.find(({ file }) => file.fileId === fileId)?.record ?? null,
    upload: async (record: DraftRecord) => {
      uploaded.push(record);
      const file = {
        fileId: `up-${uploaded.length}`,
        draftId: record.meta.id,
        revision: record.meta.revision,
        updatedAt: record.meta.updatedAt,
      };
      files.push({ file, record });
      return file;
    },
    remove: async (fileId: string) => {
      const index = files.findIndex(({ file }) => file.fileId === fileId);
      if (index >= 0) files.splice(index, 1);
    },
    accountEmail: async () => 'advocate@example.com',
  } satisfies DriveApi;
  return { drive, uploaded };
};

const sync = (store: DraftStore, drive: DriveApi) =>
  syncDrafts(store, drive, mergeDrafts, () => NOW, () => 'copy', { deviceId: 'device-new' });

describe('a draft brought back by a restore and its first sync', () => {
  it('survives a deletion on Drive made before the restore and is uploaded again without the marker', async () => {
    const { store, rows } = fakeStore([]);
    expect((await restore(store, [saved])).imported).toBe(1);
    expect(rows.get('d2')?.meta.restoredAt).toBe(NOW);

    const { drive, uploaded } = fakeDrive([goneAt(DELETED_BEFORE)]);
    const report = await sync(store, drive);

    const kept = rows.get('d2');
    expect(kept?.meta.deleted).toBe(false);
    expect(kept?.body.note).toBe('invented note');
    expect(kept?.meta.restoredAt).toBeUndefined();
    expect(uploaded).toHaveLength(1);
    expect(uploaded[0]?.meta.deleted).toBe(false);
    // The upload is an ordinary Drive record: an older client reads it as it always read a save.
    expect(Object.prototype.hasOwnProperty.call(uploaded[0]?.meta, 'restoredAt')).toBe(false);
    expect(report.uploaded).toBe(1);
  });

  it('lets a deletion made after the restore remove the draft', async () => {
    const { store, rows } = fakeStore([]);
    await restore(store, [saved]);
    const { drive, uploaded } = fakeDrive([goneAt(DELETED_AFTER)]);

    await sync(store, drive);

    expect(rows.get('d2')?.meta.deleted).toBe(true);
    expect(rows.get('d2')?.meta.restoredAt).toBeUndefined();
    expect(uploaded).toHaveLength(0);
  });

  it('uses the restore marker only once', async () => {
    const { store, rows } = fakeStore([]);
    await restore(store, [saved]);
    const first = fakeDrive([goneAt(DELETED_BEFORE)]);
    await sync(store, first.drive);
    expect(rows.get('d2')?.meta.deleted).toBe(false);
    expect(rows.get('d2')?.meta.restoredAt).toBeUndefined();

    // Another deletion, still stamped before the restore: the marker is spent, so the normal merge lets it win.
    const kept = rows.get('d2');
    if (kept === undefined) throw new Error('the restored draft is missing');
    const oldAgain = {
      ...kept,
      meta: bumpVersion({ ...kept.meta, deleted: true }, 'device-c', DELETED_BEFORE),
    };
    const second = fakeDrive([oldAgain]);
    await sync(store, second.drive);

    expect(rows.get('d2')?.meta.deleted).toBe(true);
  });

  it('never keeps a restore marker that a Drive file carries', async () => {
    const marked = { ...saved, meta: { ...saved.meta, restoredAt: NOW } };
    const { store, rows } = fakeStore([]);
    const { drive } = fakeDrive([marked]);

    await sync(store, drive);

    expect(rows.get('d2')?.meta.restoredAt).toBeUndefined();
    expect(rows.get('d2')?.body.note).toBe('invented note');
  });

  it('treats a deletion stamped at the restore instant as made before the restore', async () => {
    const { store, rows } = fakeStore([]);
    await restore(store, [saved]);
    const { drive, uploaded } = fakeDrive([goneAt(NOW)]);

    await sync(store, drive);

    expect(rows.get('d2')?.meta.deleted).toBe(false);
    expect(rows.get('d2')?.meta.restoredAt).toBeUndefined();
    expect(uploaded).toHaveLength(1);
  });

  it('lets a deletion made after the restore win even beside an older deletion', async () => {
    const { store, rows } = fakeStore([]);
    await restore(store, [saved]);
    const { drive } = fakeDrive([goneAt(DELETED_BEFORE), goneAt(DELETED_AFTER)]);

    await sync(store, drive);

    expect(rows.get('d2')?.meta.deleted).toBe(true);
    expect([...rows.values()].map((one) => one.meta.id)).toEqual(['d2']);
  });

  it('keeps the restored draft when a fast clock stamped a deletion that Drive already held', async () => {
    const { store, rows } = fakeStore([]);
    await restore(store, [saved]);
    // Stamped a day ahead by the deleting device, but Drive received the file before the restore.
    const { drive, uploaded } = fakeDrive([goneAt(DELETED_AFTER)], [DELETED_BEFORE]);

    await sync(store, drive);

    expect(rows.get('d2')?.meta.deleted).toBe(false);
    expect(rows.get('d2')?.body.note).toBe('invented note');
    expect(uploaded).toHaveLength(1);
  });

  it('lets a deletion that reached Drive after the restore remove the draft', async () => {
    const { store, rows } = fakeStore([]);
    await restore(store, [saved]);
    const { drive } = fakeDrive([goneAt(DELETED_AFTER)], [DELETED_AFTER]);

    await sync(store, drive);

    expect(rows.get('d2')?.meta.deleted).toBe(true);
  });

  it('behaves as before when an old local draft has no restore marker', async () => {
    const { store, rows } = fakeStore([saved]);
    const { drive, uploaded } = fakeDrive([goneAt(DELETED_BEFORE)]);

    await sync(store, drive);

    expect(rows.get('d2')?.meta.deleted).toBe(true);
    expect(uploaded).toHaveLength(0);
  });
});
