// A draft file on Drive with a damaged detail (improvement 3) is repaired before it is merged: the sync finishes, the
// words are kept, and the Drive file that held the damage is replaced. Made-up names only.
import { openDB } from 'idb';
import { describe, expect, it, vi } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { REPAIRED_VERSION_KEY } from '@arzi/core/draftRepair';
import { mergeDrafts, validateMeta } from '@arzi/core/drafts';
import type { DriveApi, RemoteDraftFile } from '../contract';
import { openDraftStore } from '../storage/draftStore';
import { syncDrafts } from './sync';

const NOW = '2026-12-12T10:00:00.000Z';
let keys = 0;
const rec = (over: Record<string, unknown> = {}, text = 'invented words'): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id: 'd1', title: 'Invented draft', status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
    paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
    versions: { devA: 1 }, revision: 1, deleted: false, ...over,
  },
  body: { text },
}) as unknown as DraftRecord;

const driveWith = (...records: DraftRecord[]) => {
  let made = 0;
  const files = new Map<string, DraftRecord>(records.map((record, i) => [`f${i + 1}`, record]));
  const listed = (fileId: string, record: DraftRecord): RemoteDraftFile =>
    ({ fileId, draftId: record.meta.id, revision: record.meta.revision, updatedAt: record.meta.updatedAt });
  const drive = {
    listRemote: vi.fn(async () => [...files].map(([id, record]) => listed(id, record))),
    download: vi.fn(async (id: string) => files.get(id) ?? null),
    upload: vi.fn(async (record: DraftRecord) => {
      const id = `up${(made += 1)}`;
      files.set(id, record);
      return listed(id, record);
    }),
    remove: vi.fn(async (id: string) => { files.delete(id); }),
    accountEmail: vi.fn(async () => 'advocate@example.com'),
  } satisfies DriveApi;
  return { drive, files };
};
const openStore = () => openDraftStore(`sync-repair-${Date.now()}-${keys++}`);
let copies = 0;
const newId = () => `copy-${(copies += 1)}`;

describe('a Drive file with a damaged detail', () => {
  it('is stored repaired and replaced on Drive, and the next run has nothing to do', async () => {
    const store = await openStore();
    const { drive, files } = driveWith(rec({ status: 'done', deleted: 'true', urgent: 'no' }));
    const first = await syncDrafts(store, drive, mergeDrafts, () => NOW, newId, { deviceId: 'devB' });
    expect(first).toMatchObject({ downloaded: 1, uploaded: 1, conflictCopies: [] });
    expect(await store.get('d1')).toEqual(rec());
    expect([...files.values()]).toEqual([rec()]);
    const second = await syncDrafts(store, drive, mergeDrafts, () => NOW, newId, { deviceId: 'devB' });
    expect(second).toMatchObject({ downloaded: 0, uploaded: 0, conflictCopies: [] });
  });

  it('with no save counts does not stop the sync, and both texts are kept', async () => {
    const store = await openStore();
    await store.put(rec({ versions: { devB: 3 }, revision: 3 }, 'words on this device'));
    const { drive, files } = driveWith(rec({ versions: undefined }, 'words on Drive'));
    const report = await syncDrafts(store, drive, mergeDrafts, () => NOW, newId, { deviceId: 'devB' });
    expect(report.conflictCopies).toHaveLength(1);
    const all = await store.all();
    expect(all.map((record) => record.body.text).sort()).toEqual(['words on Drive', 'words on this device']);
    expect([...files.values()].map((record) => record.body.text).sort()).toEqual(['words on Drive', 'words on this device']);
    for (const record of all) expect(validateMeta(record.meta)).toEqual([]);
    expect(all.find((record) => record.meta.id === 'd1')?.meta.versions).toEqual({ devB: 3, [REPAIRED_VERSION_KEY]: 1 });
  });

  it('that an older build damaged the same way on both sides makes no conflict copy', async () => {
    const store = await openStore();
    await store.put(rec({ title: '' }));
    const { drive } = driveWith(rec({ title: '' }));
    const report = await syncDrafts(store, drive, mergeDrafts, () => NOW, newId, { deviceId: 'devA' });
    expect(report.conflictCopies).toEqual([]);
    expect((await store.all()).map((record) => record.meta.title)).toEqual(['Untitled draft']);
  });
});

describe('a record on this device whose details cannot be read', () => {
  it('is left as it is, makes no copies run after run, and the other drafts still sync', async () => {
    const key = `sync-unreadable-${Date.now()}-${keys++}`;
    const store = await openDraftStore(key);
    const damaged = { schemaVersion: 1, meta: null, body: { text: 'words on this device' } };
    await (await openDB(`arzi-${key}`, 1)).put('drafts', damaged, 'd1');
    await store.put(rec({ id: 'other' }));
    const { drive, files } = driveWith(rec({ versions: { devA: 2 }, revision: 2 }, 'one text'), rec({ versions: { devC: 2 }, revision: 2 }, 'another text'));
    for (let run = 0; run < 3; run += 1) {
      await expect(syncDrafts(store, drive, mergeDrafts, () => NOW, newId, { deviceId: 'devB' })).rejects.toThrow(/skipped/);
    }
    expect((await store.all()).map((record) => record.meta.id)).toEqual(['other']);
    expect([...files.values()].map((record) => record.meta.id).sort()).toEqual(['d1', 'd1', 'other']);
    expect(await (await openDB(`arzi-${key}`, 1)).get('drafts', 'd1')).toEqual(damaged);
  });
});
