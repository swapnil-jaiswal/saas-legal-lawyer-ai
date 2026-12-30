// A new draft's body holding only the paper-layout mark {paperLayout: 2} is empty for sync too: it takes words from
// Drive as {} does and never forms a conflict copy over the mark. Real store, made-up words only.
import { describe, expect, it } from 'vitest';
import { openDB } from 'idb';
import type { DraftRecord } from '@arzi/core/types';
import { mergeDrafts } from '@arzi/core/drafts';
import { NEW_PAPER_LAYOUT } from '@arzi/core/paperLayout';
import type { DriveApi, RemoteDraftFile } from '../contract';
import { openDraftStore } from '../storage/draftStore';
import { syncDrafts } from './sync';

const NOW = '2026-12-12T10:00:00.000Z';
let keys = 0;
const draft = (id: string, over: Record<string, unknown> = {}, body: Record<string, unknown> = { text: 'invented words' }) => ({
  schemaVersion: 1,
  meta: {
    id, title: 'Invented petition', status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
    paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-05T10:00:00.000Z',
    versions: { devA: 1 }, revision: 1, deleted: false, ...over,
  },
  body,
}) as unknown as DraftRecord;

const sharedDrive = (initial: DraftRecord[]) => {
  let seq = 0;
  const files = new Map<string, DraftRecord>(initial.map((record) => [`f${seq++}`, record]));
  const listed = (fileId: string, record: DraftRecord): RemoteDraftFile =>
    ({ fileId, draftId: record.meta.id, revision: record.meta.revision, updatedAt: record.meta.updatedAt });
  const drive: DriveApi = {
    listRemote: async () => [...files].map(([fileId, record]) => listed(fileId, record)),
    download: async (fileId) => {
      const record = files.get(fileId);
      return record === undefined ? null : (JSON.parse(JSON.stringify(record)) as DraftRecord);
    },
    upload: async (record) => {
      const fileId = `f${seq++}`;
      files.set(fileId, JSON.parse(JSON.stringify(record)) as DraftRecord);
      return listed(fileId, record);
    },
    remove: async (fileId) => { files.delete(fileId); },
    accountEmail: async () => ['advocate', 'example.com'].join('@'),
  };
  return { drive, files };
};

const device = async (drive: DriveApi, deviceId: string, local: DraftRecord[] = []) => {
  const key = `paper-layout-sync-${Date.now()}-${keys++}`;
  const store = await openDraftStore(key);
  const db = await openDB(`arzi-${key}`, 1);
  for (const record of local) await db.put('drafts', record, record.meta.id);
  let copies = 0;
  const sync = () => syncDrafts(store, drive, mergeDrafts, () => NOW, () => `${deviceId}-copy-${copies++}`, { deviceId });
  return { store, sync };
};

const WORDS = { kind: 'matter', version: 1, note: 'invented words' };
const words = (record: DraftRecord | null): unknown => record?.body;

describe('a new draft marked {paperLayout: 2} in sync', () => {
  it('takes words from Drive as {} does, with no conflict copy', async () => {
    const shared = sharedDrive([draft('d1', {}, WORDS)]);
    const b = await device(shared.drive, 'devB',
      [draft('d1', { versions: { devA: 1, devB: 1 }, revision: 2, updatedAt: '2026-12-09T10:00:00.000Z' },
        { paperLayout: NEW_PAPER_LAYOUT })]);
    await b.sync();
    expect(words(await b.store.get('d1'))).toEqual(WORDS);
    expect((await b.store.all()).length).toBe(1);
  });

  it('syncs a brand-new marked empty draft to another device without copies, the mark kept', async () => {
    const shared = sharedDrive([]);
    const fresh = draft('d1', {}, { paperLayout: NEW_PAPER_LAYOUT });
    const a = await device(shared.drive, 'devA', [fresh]);
    await a.sync();
    const b = await device(shared.drive, 'devB');
    await b.sync();
    expect(await b.store.get('d1')).toEqual(fresh);
    expect(shared.files.size).toBe(1);
  });
});
