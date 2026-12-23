// Draft records that cannot be read: they are counted, they are never listed and a sync sets the damaged bytes aside
// instead of ending in an error when Drive holds a good copy. Made-up names only.
import { openDB } from 'idb';
import { describe, expect, it, vi } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { mergeDrafts } from '@arzi/core/drafts';
import type { DriveApi, RemoteDraftFile } from '../contract';
import { syncDrafts } from '../sync/sync';
import { openDraftStore } from './draftStore';

const NOW = '2026-12-12T10:00:00.000Z';
let keys = 0;
const draft = (id: string, over: Record<string, unknown> = {}): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id, title: 'Invented petition', status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
    paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
    versions: { devA: 1 }, revision: 1, deleted: false, ...over,
  },
  body: { text: `words of ${id}` },
}) as unknown as DraftRecord;
// The same draft with its details gone: no meta.id, so the store cannot read it.
const damaged = (): DraftRecord => ({
  schemaVersion: 1,
  meta: { title: 'Invented damaged', status: 'in_progress', versions: { devA: 1 }, revision: 1, deleted: false },
  body: { text: 'damaged words' },
}) as unknown as DraftRecord;

/** A store whose database already holds these raw records, written past the store's own door. */
const openWith = async (raw: Array<[string, unknown]>) => {
  const key = `unreadable-${Date.now()}-${keys++}`;
  const store = await openDraftStore(key);
  const db = await openDB(`arzi-${key}`, 1);
  for (const [id, value] of raw) await db.put('drafts', value as DraftRecord, id);
  return { store, db, raw: (id: string) => db.get('drafts', id) };
};

describe('the store counts and sets aside a draft that cannot be read', () => {
  it('counts the unreadable records and lists only the readable ones', async () => {
    const { store } = await openWith([['ok', draft('ok')], ['bad', damaged()]]);
    expect(await store.unreadable?.()).toHaveLength(1);
    expect((await store.list()).map((meta) => meta.id)).toEqual(['ok']);
  });

  it('setAsideUnreadable moves the bytes unchanged, counts them still and never lists them', async () => {
    const { store, raw } = await openWith([['bad', damaged()]]);
    expect(await store.setAsideUnreadable?.('bad')).toBe(true);
    expect(await raw('bad')).toBeUndefined();
    expect(await raw('unreadable:bad')).toEqual(damaged());
    expect(await store.unreadable?.()).toHaveLength(1);
    expect(await store.list()).toEqual([]);
    expect(await store.all()).toEqual([]);
  });

  it('keeps naming a set-aside record when a readable draft or a deletion mark is stored under its id', async () => {
    const { store } = await openWith([['bad', damaged()], ['worse', damaged()]]);
    await store.setAsideUnreadable?.('bad');
    await store.setAsideUnreadable?.('worse');
    await store.put(draft('bad'));
    await store.put(draft('worse', { deleted: true }));
    expect((await store.unreadable?.())?.map((one) => one.key)).toEqual(['unreadable:bad', 'unreadable:worse']);
  });

  it('leaves a readable record and a missing one where they are', async () => {
    const { store, raw } = await openWith([['ok', draft('ok')]]);
    expect(await store.setAsideUnreadable?.('ok')).toBe(false);
    expect(await store.setAsideUnreadable?.('none')).toBe(false);
    expect(await raw('ok')).toEqual(draft('ok'));
    expect(await raw('unreadable:ok')).toBeUndefined();
  });

  it('never overwrites an earlier set-aside record', async () => {
    const { store, raw, db } = await openWith([['bad', damaged()]]);
    await store.setAsideUnreadable?.('bad');
    const second = { ...damaged(), body: { text: 'second damaged words' } };
    await db.put('drafts', second, 'bad');
    expect(await store.setAsideUnreadable?.('bad')).toBe(true);
    expect(await raw('unreadable:bad')).toEqual(damaged());
    expect(await raw('unreadable:bad:2')).toEqual(second);
    expect(await store.unreadable?.()).toHaveLength(2);
  });
});

describe('a sync with a damaged local record and a good Drive copy', () => {
  it('stores the Drive copy, keeps the damaged bytes and a second sync does nothing more', async () => {
    const good = draft('d1');
    const key = `unreadable-sync-${Date.now()}-${keys++}`;
    const store = await openDraftStore(key);
    const db = await openDB(`arzi-${key}`, 1);
    await db.put('drafts', damaged(), 'd1');

    const files = new Map<string, DraftRecord>([['f1', good]]);
    const listed = (fileId: string, record: DraftRecord): RemoteDraftFile =>
      ({ fileId, draftId: record.meta.id, revision: record.meta.revision, updatedAt: record.meta.updatedAt });
    const drive = {
      listRemote: vi.fn(async () => [...files].map(([id, record]) => listed(id, record))),
      download: vi.fn(async (id: string) => files.get(id) ?? null),
      upload: vi.fn(async (record: DraftRecord) => {
        files.set('up1', record);
        return listed('up1', record);
      }),
      remove: vi.fn(async (id: string) => { files.delete(id); }),
      accountEmail: vi.fn(async () => 'advocate@example.com'),
    } satisfies DriveApi;
    const newId = () => 'copy-1';

    const first = await syncDrafts(store, drive, mergeDrafts, () => NOW, newId, { deviceId: 'devB' });
    expect(first).toMatchObject({ downloaded: 1, uploaded: 0, conflictCopies: [] });
    expect(await store.get('d1')).toEqual(good);
    expect(await db.get('drafts', 'unreadable:d1')).toEqual(damaged());
    expect([...files.values()]).toEqual([good]);
    expect(drive.remove).not.toHaveBeenCalled();
    expect(drive.upload).not.toHaveBeenCalled();

    const second = await syncDrafts(store, drive, mergeDrafts, () => NOW, newId, { deviceId: 'devB' });
    expect(second).toMatchObject({ downloaded: 0, uploaded: 0, conflictCopies: [] });
    expect(await db.get('drafts', 'unreadable:d1')).toEqual(damaged());
    expect([...files.values()]).toEqual([good]);
    expect(drive.remove).not.toHaveBeenCalled();
    expect(drive.upload).not.toHaveBeenCalled();
  });
});
