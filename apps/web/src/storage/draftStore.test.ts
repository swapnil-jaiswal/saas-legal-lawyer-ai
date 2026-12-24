import { describe, expect, it } from 'vitest';
import type { DraftMeta, DraftRecord } from '@arzi/core/types';
import type { DraftStore, OpenDraftStore } from '../contract';
import { openDraftStore as openDraftStoreImpl } from './draftStore';

const openDraftStore: OpenDraftStore = openDraftStoreImpl;

// fake-indexeddb is installed by test-setup.ts. Each test uses its own account key.
let keyCounter = 0;
const freshKey = () => `test-account-${Date.now()}-${keyCounter++}`;

const record = (id: string, title = 'Invented petition', versions: Record<string, number> = { devA: 1 }): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id,
    title,
    status: 'in_progress',
    dueDate: null,
    urgent: false,
    nextDate: null,
    orderNote: '',
    paperSize: 'A4',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    versions,
    revision: Object.values(versions).reduce((a, b) => a + b, 0),
    deleted: false,
  },
  body: {},
});

const NOW = '2026-12-12T10:00:00.000Z';

describe('openDraftStore', () => {
  it('returns a stored record unchanged', async () => {
    const store = await openDraftStore(freshKey());
    const r = record('d1', 'Invented petition', { devA: 3, devB: 2 });
    await store.put(r);
    expect(await store.get('d1')).toEqual(r);
  });

  it('lists the metas of all records', async () => {
    const store = await openDraftStore(freshKey());
    await store.put(record('d1'));
    await store.put(record('d2'));
    const metas = await store.list();
    expect(metas).toHaveLength(2);
    expect(metas.map((m: DraftMeta) => m.id).sort()).toEqual(['d1', 'd2']);
  });

  it('turns remove into a tombstone that bumps the vector and updatedAt', async () => {
    const store = await openDraftStore(freshKey());
    await store.put(record('d1', 'Invented petition', { devA: 1 }));
    expect(await store.remove('d1', { devA: 1 }, 'devB', NOW)).toBe(true);
    const got = await store.get('d1');
    expect(got?.meta.deleted).toBe(true);
    expect(got?.meta.versions).toEqual({ devA: 1, devB: 1 });
    expect(got?.meta.revision).toBe(2);
    expect(got?.meta.updatedAt).toBe(NOW);
  });

  it('includes tombstones in all()', async () => {
    const store = await openDraftStore(freshKey());
    await store.put(record('d1'));
    await store.put(record('d2'));
    expect(await store.remove('d1', { devA: 1 }, 'devA', NOW)).toBe(true);
    const all = await store.all();
    expect(all).toHaveLength(2);
    expect(all.find((r: DraftRecord) => r.meta.id === 'd1')?.meta.deleted).toBe(true);
  });

  it('keeps stores for different accounts separate', async () => {
    const suffix = freshKey();
    const a: DraftStore = await openDraftStore(`a-${suffix}`);
    const b: DraftStore = await openDraftStore(`b-${suffix}`);
    await a.put(record('d1'));
    expect(await b.get('d1')).toBeNull();
    expect(await b.all()).toEqual([]);
    const again = await openDraftStore(`a-${suffix}`);
    expect(await again.get('d1')).toEqual(record('d1'));
  });

  it('put creates only: it rejects when a record with that id exists and writes nothing', async () => {
    const store = await openDraftStore(freshKey());
    const first = record('d1', 'First');
    await store.put(first);
    await expect(store.put(record('d1', 'Second', { devA: 2 }))).rejects.toBeDefined();
    expect(await store.get('d1')).toEqual(first);
  });

  it('put rejects over a tombstone too', async () => {
    const store = await openDraftStore(freshKey());
    await store.put(record('d1'));
    expect(await store.remove('d1', { devA: 1 }, 'devA', NOW)).toBe(true);
    await expect(store.put(record('d1'))).rejects.toBeDefined();
    expect((await store.get('d1'))?.meta.deleted).toBe(true);
  });

  it('put rejects an id of spaces only and writes nothing', async () => {
    const store = await openDraftStore(freshKey());
    await expect(store.put(record('   '))).rejects.toThrow(TypeError);
    await expect(store.put(record('\t\n'))).rejects.toThrow(TypeError);
    expect(await store.all()).toEqual([]);
    expect(await store.unreadable?.()).toEqual([]);
  });

  it('put rejects a record with no id, and the store opens only with a non-blank account key', async () => {
    const store = await openDraftStore(freshKey());
    await expect(store.put(record(''))).rejects.toThrow(TypeError);
    await expect(openDraftStore('')).rejects.toThrow(TypeError);
    await expect(openDraftStore('   ')).rejects.toThrow(TypeError);
  });

  it('returns null for a missing id', async () => {
    const store = await openDraftStore(freshKey());
    expect(await store.get('nope')).toBeNull();
  });
});

describe('replaceIf', () => {
  it('writes when the stored vector equals expected', async () => {
    const store = await openDraftStore(freshKey());
    await store.put(record('d1', 'Old title', { devA: 1, devB: 2 }));
    const next = record('d1', 'New title', { devA: 2, devB: 2 });
    expect(await store.replaceIf('d1', { devB: 2, devA: 1 }, next)).toBe(true);
    expect(await store.get('d1')).toEqual(next);
  });

  it('refuses a stale expected vector and writes nothing', async () => {
    const store = await openDraftStore(freshKey());
    const current = record('d1', 'Edited meanwhile', { devA: 2 });
    await store.put(current);
    expect(await store.replaceIf('d1', { devA: 1 }, record('d1', 'From sync', { devA: 1, devB: 1 }))).toBe(false);
    expect(await store.get('d1')).toEqual(current);
  });

  it('null expected writes only when there is no record', async () => {
    const store = await openDraftStore(freshKey());
    const first = record('d1', 'First');
    expect(await store.replaceIf('d1', null, first)).toBe(true);
    expect(await store.get('d1')).toEqual(first);
    expect(await store.replaceIf('d1', null, record('d1', 'Second'))).toBe(false);
    expect(await store.get('d1')).toEqual(first);
  });

  it('two tabs that loaded the same versions: the second replaceIf is false and the first edit stays', async () => {
    const suffix = freshKey();
    const tab1 = await openDraftStore(suffix);
    const tab2 = await openDraftStore(suffix);
    await tab1.put(record('d1', 'Loaded', { devA: 1 }));
    const loaded = (await tab1.get('d1'))?.meta.versions ?? {};
    const edit1 = record('d1', 'Edit in tab 1', { devA: 2 });
    const edit2 = record('d1', 'Edit in tab 2', { devA: 2 });
    expect(await tab1.replaceIf('d1', loaded, edit1)).toBe(true);
    expect(await tab2.replaceIf('d1', loaded, edit2)).toBe(false);
    expect(await tab2.get('d1')).toEqual(edit1);
  });

  it('a non-null expected fails when there is no record', async () => {
    const store = await openDraftStore(freshKey());
    expect(await store.replaceIf('d1', { devA: 1 }, record('d1'))).toBe(false);
    expect(await store.get('d1')).toBeNull();
  });
});

describe('remove with the versions the advocate saw', () => {
  it('writes the tombstone when the stored versions equal expected, whatever the key order', async () => {
    const store = await openDraftStore(freshKey());
    await store.put(record('d1', 'Invented petition', { devA: 2, devB: 1 }));
    expect(await store.remove('d1', { devB: 1, devA: 2 }, 'devA', NOW)).toBe(true);
    const got = await store.get('d1');
    expect(got?.meta.deleted).toBe(true);
    expect(got?.meta.versions).toEqual({ devA: 3, devB: 1 });
    expect(got?.meta.revision).toBe(4);
    expect(got?.meta.updatedAt).toBe(NOW);
  });

  it('returns false and writes nothing when the record changed since the advocate saw it', async () => {
    const store = await openDraftStore(freshKey());
    const edited = record('d1', 'Edited elsewhere', { devA: 1, devB: 1 });
    await store.put(edited);
    expect(await store.remove('d1', { devA: 1 }, 'devA', NOW)).toBe(false);
    expect(await store.get('d1')).toEqual(edited);
  });

  it('returns false for expected versions with an extra key or a different count', async () => {
    const store = await openDraftStore(freshKey());
    const r = record('d1', 'Invented petition', { devA: 2 });
    await store.put(r);
    expect(await store.remove('d1', { devA: 2, devB: 1 }, 'devA', NOW)).toBe(false);
    expect(await store.remove('d1', { devA: 1 }, 'devA', NOW)).toBe(false);
    expect(await store.remove('d1', {}, 'devA', NOW)).toBe(false);
    expect(await store.get('d1')).toEqual(r);
  });

  it('a missing id is true and writes nothing', async () => {
    const store = await openDraftStore(freshKey());
    expect(await store.remove('nope', { devA: 1 }, 'devA', NOW)).toBe(true);
    expect(await store.get('nope')).toBeNull();
    expect(await store.all()).toEqual([]);
  });

  it('a tombstone is true and writes nothing, whatever expected says', async () => {
    const store = await openDraftStore(freshKey());
    await store.put(record('d1', 'Invented petition', { devA: 1 }));
    expect(await store.remove('d1', { devA: 1 }, 'devA', NOW)).toBe(true);
    const tomb = await store.get('d1');
    const LATER = '2026-12-13T10:00:00.000Z';
    expect(await store.remove('d1', { devA: 2 }, 'devB', LATER)).toBe(true);
    expect(await store.remove('d1', { devA: 1 }, 'devB', LATER)).toBe(true);
    expect(await store.get('d1')).toEqual(tomb);
  });

  it('two tabs that saw the same versions: once one tab edited, the other tab\'s remove is false and the edit stays', async () => {
    const suffix = freshKey();
    const tab1 = await openDraftStore(suffix);
    const tab2 = await openDraftStore(suffix);
    await tab1.put(record('d1', 'Loaded', { devA: 1 }));
    const seen = (await tab2.get('d1'))?.meta.versions ?? {};
    const edit = record('d1', 'Edit in tab 1', { devA: 2 });
    expect(await tab1.replaceIf('d1', seen, edit)).toBe(true);
    expect(await tab2.remove('d1', seen, 'devA', NOW)).toBe(false);
    expect(await tab1.get('d1')).toEqual(edit);
  });

  it('two tabs removing with the same versions: both true, one tombstone, bumped once', async () => {
    const suffix = freshKey();
    const tab1 = await openDraftStore(suffix);
    const tab2 = await openDraftStore(suffix);
    await tab1.put(record('d1', 'Loaded', { devA: 1 }));
    const seen = { devA: 1 };
    expect(await tab1.remove('d1', seen, 'devA', NOW)).toBe(true);
    expect(await tab2.remove('d1', seen, 'devA', '2026-12-13T10:00:00.000Z')).toBe(true);
    const got = await tab2.get('d1');
    expect(got?.meta.deleted).toBe(true);
    expect(got?.meta.versions).toEqual({ devA: 2 });
    expect(got?.meta.updatedAt).toBe(NOW);
  });

  it('after a remove that saw stale versions, an edit made in another tab can still be removed with its own versions', async () => {
    const suffix = freshKey();
    const tab1 = await openDraftStore(suffix);
    const tab2 = await openDraftStore(suffix);
    await tab1.put(record('d1', 'Loaded', { devA: 1 }));
    await tab1.replaceIf('d1', { devA: 1 }, record('d1', 'Edited', { devA: 2 }));
    expect(await tab2.remove('d1', { devA: 1 }, 'devA', NOW)).toBe(false);
    const fresh = (await tab2.get('d1'))?.meta.versions ?? {};
    expect(await tab2.remove('d1', fresh, 'devA', NOW)).toBe(true);
    expect((await tab1.get('d1'))?.meta.deleted).toBe(true);
  });
});
