// The draft the advocate just changed reaches Drive first (improvement 2): it is merged and uploaded before the other
// drafts are even downloaded, and nothing is removed from Drive until every upload has succeeded. Made-up names only.
import { describe, expect, it } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { mergeDrafts } from '@arzi/core/drafts';
import type { DriveApi, RemoteDraftFile } from '../contract';
import { openDraftStore } from '../storage/draftStore';
import { syncDrafts } from './sync';

const NOW = '2026-12-12T10:00:00.000Z';
let keys = 0;
const rec = (id: string, versions: Record<string, number>, minute: number, text = `words of ${id}`): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id, title: 'Invented draft', status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
    paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: `2026-12-01T10:${String(minute).padStart(2, '0')}:00.000Z`,
    versions, revision: Object.values(versions).reduce((a, b) => a + b, 0), deleted: false,
  },
  body: { text },
});
const setUp = async (local: DraftRecord[], remote: DraftRecord[]) => {
  const store = await openDraftStore(`first-${Date.now()}-${keys++}`);
  for (const record of local) await store.put(record);
  const files = new Map<string, DraftRecord>(remote.map((record) => [`f-${record.meta.id}`, record]));
  const steps: string[] = [];
  const failing = new Set<string>();
  const listed = (fileId: string, record: DraftRecord): RemoteDraftFile =>
    ({ fileId, draftId: record.meta.id, revision: record.meta.revision, updatedAt: record.meta.updatedAt });
  const drive: DriveApi = {
    listRemote: async () => [...files].map(([id, record]) => listed(id, record)),
    download: async (id) => { steps.push(`download ${id}`); return files.get(id) ?? null; },
    upload: async (record) => {
      steps.push(`upload ${record.meta.id}`);
      if (failing.has(record.meta.id)) throw new Error('no network');
      files.set(`up-${record.meta.id}`, record);
      return listed(`up-${record.meta.id}`, record);
    },
    remove: async (id) => { steps.push(`remove ${id}`); files.delete(id); },
    accountEmail: async () => 'advocate@example.com',
  };
  const run = (signal?: AbortSignal) => syncDrafts(store, drive, mergeDrafts, () => NOW, () => `copy-${(keys += 1)}`,
    { deviceId: 'devA', ...(signal === undefined ? {} : { signal }) });
  return { store, files, steps, failing, run };
};

describe('the order of a sync', () => {
  it('sends the changed drafts first, the latest edit before the others, and cleans up last', async () => {
    const same = rec('a', { devA: 1 }, 1);
    const w = await setUp(
      [same, rec('b', { devA: 2 }, 5), rec('c', { devA: 1 }, 1), rec('d', { devA: 3 }, 9), rec('e', { devA: 1 }, 7)],
      // e is only on this device; f is only on Drive; c is newer on Drive.
      [same, rec('b', { devA: 1 }, 1), rec('c', { devA: 1, devB: 1 }, 3), rec('d', { devA: 1 }, 1), rec('f', { devB: 1 }, 2)],
    );
    const report = await w.run();
    expect(report).toMatchObject({ uploaded: 3, downloaded: 2, conflictCopies: [] });
    expect(w.steps).toEqual([
      'download f-d', 'download f-b', 'upload d', 'upload e', 'upload b',
      'download f-a', 'download f-c', 'download f-f', 'remove f-d', 'remove f-b',
    ]);
  });

  it('removes nothing when any upload failed, early or late', async () => {
    const w = await setUp([rec('b', { devA: 2 }, 5), rec('d', { devA: 3 }, 9)], [rec('b', { devA: 1 }, 1), rec('d', { devA: 1 }, 1)]);
    w.failing.add('d');
    await expect(w.run()).rejects.toThrow('1 failed draft(s)');
    expect(w.steps.filter((step) => step.startsWith('remove'))).toEqual([]);
    expect([...w.files.keys()].sort()).toEqual(['f-b', 'f-d', 'up-b']);
  });

  it('uploads each record once, conflict copies included, and keeps both texts', async () => {
    const w = await setUp([rec('b', { devA: 2 }, 5, 'edited here')], [rec('b', { devA: 1, devB: 1 }, 3, 'edited elsewhere'), rec('z', { devB: 1 }, 1)]);
    const report = await w.run();
    expect(report.conflictCopies).toHaveLength(1);
    const uploads = w.steps.filter((step) => step.startsWith('upload'));
    expect(new Set(uploads).size).toBe(uploads.length);
    // The losing text is safe on Drive before the draft it lost to.
    expect(uploads).toEqual([`upload ${report.conflictCopies[0]}`, 'upload b']);
    expect([...w.files.values()].map((record) => record.body.text).sort()).toEqual(['edited elsewhere', 'edited here', 'words of z']);
  });

  it('stopped after the changed draft was sent, removes nothing and downloads no more', async () => {
    const w = await setUp([rec('b', { devA: 2 }, 5), rec('c', { devA: 1 }, 1)], [rec('b', { devA: 1 }, 1), rec('c', { devA: 1 }, 1)]);
    const stop = new AbortController();
    const upload = w.files.set.bind(w.files);
    w.files.set = (id, record) => { upload(id, record); stop.abort(); return w.files; };
    await w.run(stop.signal);
    expect(w.steps).toEqual(['download f-b', 'upload b']);
  });
});
