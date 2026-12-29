// A record file in Drive whose body is missing or is not an object is damaged: it never empties words on a device,
// never counts as a deletion, and a device with a good copy puts a sound file back. Real store, made-up words only.
import { describe, expect, it } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { mergeDrafts } from '@arzi/core/drafts';
import type { DriveApi, RemoteDraftFile } from '../contract';
import { openDraftStore } from '../storage/draftStore';
import { syncDrafts } from './sync';

const NOW = '2026-12-12T10:00:00.000Z';
let keys = 0;
// Leaves the body out altogether (an undefined argument would take the default).
const NONE = Symbol('no body');

const draft = (id: string, over: Record<string, unknown> = {}, body: unknown = { text: 'good words' }) => ({
  schemaVersion: 1,
  meta: {
    id, title: 'Invented petition', status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
    paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-05T10:00:00.000Z',
    versions: { devA: 2 }, revision: 2, deleted: false, ...over,
  },
  ...(body === NONE ? {} : { body }),
}) as unknown as DraftRecord;

const STAMPS = {
  older: { versions: { devA: 1 }, revision: 1, updatedAt: '2026-12-03T10:00:00.000Z' },
  equal: {},
  newer: { versions: { devA: 3 }, revision: 3, updatedAt: '2026-12-09T10:00:00.000Z' },
};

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
  const store = await openDraftStore(`damaged-body-${Date.now()}-${keys++}`);
  for (const record of local) await store.put(record);
  let copies = 0;
  const sync = () => syncDrafts(store, drive, mergeDrafts, () => NOW, () => `${deviceId}-copy-${copies++}`, { deviceId });
  return { store, sync };
};

const DAMAGE: Array<[string, unknown]> = [['no body', NONE], ['a null body', null], ['a number', 7], ['an empty list', []], ['empty text', '']];

describe.each(DAMAGE)('a Drive record with %s', (_name, body) => {
  it.each(Object.entries(STAMPS))('is healed by a device with a good copy, stamp %s, and the next device reads it', async (_when, stamp) => {
    const shared = sharedDrive([draft('d1', stamp, body)]);
    const b = await device(shared.drive, 'devB', [draft('d1')]);
    await b.sync();
    expect(await b.store.get('d1')).toEqual(draft('d1'));
    expect((await b.store.all()).length).toBe(1);
    expect([...shared.files.values()]).toEqual([draft('d1')]);
    const a = await device(shared.drive, 'devA');
    await a.sync();
    expect(await a.store.get('d1')).toEqual(draft('d1'));
  });

  it('gives a device without the draft nothing, names it, and leaves the other drafts syncing', async () => {
    const shared = sharedDrive([draft('d1', {}, body), draft('d2')]);
    const c = await device(shared.drive, 'devC', [draft('d3')]);
    await expect(c.sync()).rejects.toThrow('1 skipped draft(s): d1');
    expect((await c.store.all()).map((record) => record.meta.id).sort()).toEqual(['d2', 'd3']);
    expect(shared.files.size).toBe(3);
    expect(shared.files.get('f0')).toEqual(JSON.parse(JSON.stringify(draft('d1', {}, body))));
  });
});

describe('a damaged record that still holds something readable', () => {
  it.each([
    ['text in place of the body', draft('d1', STAMPS.newer, 'newer words kept as text')],
    ['a list in place of the body', draft('d1', STAMPS.newer, [{ text: 'newer words in a list' }])],
    ['a newer order note and no body', draft('d1', { ...STAMPS.newer, orderNote: 'Invented note' }, NONE)],
  ])('keeps its file: %s', async (_name, broken) => {
    const shared = sharedDrive([broken]);
    const b = await device(shared.drive, 'devB', [draft('d1')]);
    await b.sync();
    await b.sync();
    expect(await b.store.get('d1')).toEqual(draft('d1'));
    expect(shared.files.get('f0')).toEqual(broken);
    expect([...shared.files.values()]).toEqual([broken, draft('d1')]);
    const a = await device(shared.drive, 'devA');
    await a.sync();
    expect(await a.store.get('d1')).toEqual(draft('d1'));
  });
});

describe('what is not damage', () => {
  it.each([['no body', NONE], ['a body', { text: 'good words' }]])('a deletion mark with %s still deletes', async (_name, body) => {
    const shared = sharedDrive([draft('d1', { ...STAMPS.newer, deleted: true }, body)]);
    const b = await device(shared.drive, 'devB', [draft('d1')]);
    await b.sync();
    expect((await b.store.get('d1'))?.meta.deleted).toBe(true);
  });

  it('a newer record with an empty object for a body is taken as before', async () => {
    const shared = sharedDrive([draft('d1', STAMPS.newer, {})]);
    const b = await device(shared.drive, 'devB', [draft('d1')]);
    await b.sync();
    expect((await b.store.get('d1'))?.body).toEqual({});
  });
});
