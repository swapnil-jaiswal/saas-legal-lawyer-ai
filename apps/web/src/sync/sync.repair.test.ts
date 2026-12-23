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
  it('is set aside with its bytes kept, the Drive copies are merged once and the other drafts still sync', async () => {
    const key = `sync-unreadable-${Date.now()}-${keys++}`;
    const store = await openDraftStore(key);
    const damaged = { schemaVersion: 1, meta: null, body: { text: 'words on this device' } };
    const db = await openDB(`arzi-${key}`, 1);
    await db.put('drafts', damaged, 'd1');
    await store.put(rec({ id: 'other' }));
    const { drive, files } = driveWith(rec({ versions: { devA: 2 }, revision: 2 }, 'one text'), rec({ versions: { devC: 2 }, revision: 2 }, 'another text'));
    // The damaged record is set aside, so the sync ends well: the two Drive copies merge into one draft, the losing text is
    // one conflict copy and the next runs have nothing to do.
    const reports = [];
    for (let run = 0; run < 3; run += 1) reports.push(await syncDrafts(store, drive, mergeDrafts, () => NOW, newId, { deviceId: 'devB' }));
    expect(reports).toMatchObject([
      { uploaded: 3, downloaded: 1, conflictCopies: [expect.any(String)] },
      { uploaded: 0, downloaded: 0, conflictCopies: [] },
      { uploaded: 0, downloaded: 0, conflictCopies: [] },
    ]);
    const copy = reports[0]?.conflictCopies[0] ?? '';
    const stored = await store.all();
    expect(stored.map((record) => record.meta.id).sort()).toEqual([copy, 'd1', 'other'].sort());
    expect(stored.find((record) => record.meta.id === 'd1')?.body).toEqual({ text: 'another text' });
    expect(new Set([...files.values()].map((record) => record.meta.id))).toEqual(new Set([copy, 'd1', 'other']));
    expect(await db.get('drafts', 'unreadable:d1')).toEqual(damaged);
  });
});
