// A record file in Drive whose body is missing or is not an object is damaged: it never empties words on a device,
// never counts as a deletion, and a device with a good copy puts a sound file back. Real store, made-up words only.
import { describe, expect, it } from 'vitest';
import { openDB } from 'idb';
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
  const key = `damaged-body-${Date.now()}-${keys++}`;
  const store = await openDraftStore(key);
  // Written straight into the database: put() would repair a missing or null body before sync ever saw it.
  const db = await openDB(`arzi-${key}`, 1);
  for (const record of local) await db.put('drafts', record, record.meta.id);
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
    const left = [...shared.files.values()];
    const broken = JSON.parse(JSON.stringify(draft('d1', stamp, body))) as DraftRecord;
    expect(left).toEqual(_when === 'older' && body !== 7 ? [draft('d1')] : [broken, draft('d1')]);
    await b.sync();
    expect([...shared.files.values()]).toEqual(left);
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

const words = (record: DraftRecord | null | undefined): unknown => record?.body;
const others = async (store: Awaited<ReturnType<typeof device>>['store']) =>
  (await store.all()).filter((record) => record.meta.id !== 'd1');

const LOCAL_DAMAGE: Array<[string, unknown, boolean]> = [
  ['no body', NONE, false], ['a null body', null, false], ['text', 'words kept as text', true],
  ['a number', 45000, true], ['a list', [{ amount: 45000 }], true],
];

describe.each(LOCAL_DAMAGE)("this device's own record with %s", (_name, body, readableContent) => {
  it.each(Object.entries(STAMPS))('takes the sound words from Drive and uploads nothing damaged, Drive stamp %s', async (_when, stamp) => {
    const sound = draft('d1', stamp);
    const shared = sharedDrive([sound]);
    const a = await device(shared.drive, 'devA', [draft('d1', {}, body)]);
    await a.sync();
    await a.sync();
    await a.sync();
    expect(words(await a.store.get('d1'))).toEqual({ text: 'good words' });
    expect(shared.files.get('f0')).toEqual(sound);
    expect(shared.files.size).toBe(readableContent ? 2 : 1);
    const copies = await others(a.store);
    expect(copies.map(words)).toEqual(readableContent ? [{ damagedBody: body }] : []);
  });

  it('is not uploaded when Drive holds no sound copy', async () => {
    const shared = sharedDrive([]);
    const a = await device(shared.drive, 'devA', [draft('d1', {}, body)]);
    await expect(a.sync()).rejects.toThrow('1 skipped draft(s): d1');
    expect(shared.files.size).toBe(0);
  });
});

describe('an empty body an older version made from a damaged file', () => {
  const broken = () => draft('d1', STAMPS.newer, NONE);
  const hollow = () => draft('d1', STAMPS.newer, {});

  it.each(['C first', 'B first'])('never empties the good words: %s', async (order) => {
    const shared = sharedDrive([broken()]);
    const c = await device(shared.drive, 'devC', [hollow()]);
    const b = await device(shared.drive, 'devB', [draft('d1')]);
    const turns = order === 'C first' ? [c, b, c, b] : [b, c, b, c];
    for (const turn of turns) await turn.sync().catch(() => undefined);
    expect(words(await b.store.get('d1'))).toEqual({ text: 'good words' });
    expect(words(await c.store.get('d1'))).toEqual({ text: 'good words' });
    expect([...shared.files.values()].map(words).filter((body) => body !== undefined)).toEqual([{ text: 'good words' }]);
  });

  it('is not taken from a Drive file beside the damaged one either', async () => {
    const shared = sharedDrive([broken(), hollow()]);
    const b = await device(shared.drive, 'devB', [draft('d1')]);
    await b.sync();
    expect(words(await b.store.get('d1'))).toEqual({ text: 'good words' });
  });

  it('a new, still empty draft syncs as before', async () => {
    const fresh = draft('d1', STAMPS.older, {});
    const shared = sharedDrive([]);
    const a = await device(shared.drive, 'devA', [fresh]);
    await a.sync();
    const b = await device(shared.drive, 'devB');
    await b.sync();
    expect(await b.store.get('d1')).toEqual(fresh);
    expect([...shared.files.values()]).toEqual([fresh]);
  });
});

describe('beside other files', () => {
  it('a record that cannot be read here is recovered when a damaged file is kept beside a sound one', async () => {
    const shared = sharedDrive([draft('d1', STAMPS.newer, 'kept as text'), draft('d1')]);
    const unread = { schemaVersion: 2, meta: { ...draft('d1').meta }, body: { text: 'x' } } as unknown as DraftRecord;
    const a = await device(shared.drive, 'devA', [unread]);
    await a.sync();
    expect(words(await a.store.get('d1'))).toEqual({ text: 'good words' });
  });

  it.each([['a list of numbers', [{ amount: 45000 }]], ['a number', 45000]])('keeps a damaged file holding %s', async (_name, body) => {
    const shared = sharedDrive([draft('d1', STAMPS.older, body)]);
    const b = await device(shared.drive, 'devB', [draft('d1')]);
    await b.sync();
    expect(shared.files.get('f0')).toEqual(draft('d1', STAMPS.older, body));
  });

  it('removes an empty damaged file behind a deletion, also without the newer meta fields', async () => {
    const bare = (over: Record<string, unknown>, body: unknown) => {
      const record = draft('d1', over, body);
      const { dueDate: _due, nextDate: _next, paperSize: _paper, ...meta } = record.meta;
      return { ...record, meta } as unknown as DraftRecord;
    };
    const shared = sharedDrive([bare({}, null)]);
    const b = await device(shared.drive, 'devB', [bare({ ...STAMPS.newer, deleted: true }, { text: 'good words' })]);
    await b.sync();
    expect([...shared.files.values()].map((record) => record.meta.deleted)).toEqual([true]);
  });
});
