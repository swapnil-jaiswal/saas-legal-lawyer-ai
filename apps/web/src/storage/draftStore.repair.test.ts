// The store hands out and keeps only repaired drafts (improvement 3): an old damaged draft still opens, saves, deletes and
// goes into a backup, and none of its words are lost. Made-up names only.
import { openDB } from 'idb';
import { describe, expect, it } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { checkBackupPayload } from '@arzi/core/backup';
import { REPAIRED_VERSION_KEY } from '@arzi/core/draftRepair';
import { bumpVersion } from '@arzi/core/drafts';
import type { DraftStore } from '../contract';
import { UnreadableDraftError } from '../contract';
import { openDraftStore } from './draftStore';

const NOW = '2026-12-12T10:00:00.000Z';
let keys = 0;
const draft = (id: string, over: Record<string, unknown> = {}, body: unknown = { note: `words of ${id}` }): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id, title: 'Invented petition', status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
    paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
    versions: { devA: 1 }, revision: 1, deleted: false, ...over,
  },
  body,
}) as unknown as DraftRecord;

/** A store that already holds these records, written past the store's own door as an older build would have left them. */
const holding = async (...records: DraftRecord[]): Promise<{ store: DraftStore; raw: (id: string) => Promise<DraftRecord>;
  seed: (id: string, record: DraftRecord) => Promise<unknown> }> => {
  const key = `repair-${Date.now()}-${keys++}`;
  const store = await openDraftStore(key);
  const db = await openDB(`arzi-${key}`, 1);
  for (const record of records) await db.put('drafts', record, record.meta.id);
  return { store, raw: async (id) => (await db.get('drafts', id)) as DraftRecord, seed: (id, record) => db.put('drafts', record, id) };
};
const file = (drafts: DraftRecord[]) => ({ schemaVersion: 1, exportedAt: NOW, drafts });

describe('a damaged draft already on the device', () => {
  it('is read repaired by get, all and list, and does not block a backup of the others', async () => {
    const { store } = await holding(
      draft('sound'), draft('a', { status: 'done', deleted: 'true' }), draft('b', { title: '', createdAt: 'x' }),
      draft('c', { versions: undefined, revision: undefined }), draft('d', { orderNote: undefined, paperSize: 'letter' }),
    );
    const all = await store.all();
    expect(() => checkBackupPayload(file(all))).not.toThrow();
    expect(all.map((record) => record.body.note)).toEqual(['words of a', 'words of b', 'words of c', 'words of d', 'words of sound']);
    expect((await store.get('a'))?.meta).toMatchObject({ status: 'in_progress', deleted: false });
    expect((await store.list()).map((meta) => meta.title)).toEqual(['Invented petition', 'Untitled draft', 'Invented petition', 'Invented petition', 'Invented petition']);
  });

  it('can be saved on the counts it was read with, and the repair is then stored', async () => {
    const { store, raw } = await holding(draft('c', { versions: { devA: 2, devB: 'x' }, urgent: 'no' }));
    const read = (await store.get('c'))!;
    const next = { ...read, meta: bumpVersion(read.meta, 'devA', NOW), body: { note: 'new words' } };
    expect(await store.replaceIf('c', { ...read.meta.versions }, next)).toBe(true);
    expect(await raw('c')).toEqual(next);
    expect((await raw('c')).meta.versions).toEqual({ devA: 3, [REPAIRED_VERSION_KEY]: 1 });
  });

  it('can be deleted on the counts it was read with', async () => {
    const { store, raw } = await holding(draft('c', { versions: null, deleted: 'no' }));
    const read = (await store.get('c'))!;
    expect(await store.remove('c', { ...read.meta.versions }, 'devA', NOW)).toBe(true);
    expect((await raw('c')).meta).toMatchObject({ deleted: true, versions: { [REPAIRED_VERSION_KEY]: 1, devA: 1 }, revision: 2 });
  });

  it('is not rewritten by reading it, and a stale save is still refused', async () => {
    const damaged = draft('c', { status: 'done', versions: { devA: 4 }, revision: 4 });
    const { store, raw } = await holding(damaged);
    await store.all();
    await store.get('c');
    expect(await store.replaceIf('c', { devA: 3 }, draft('c'))).toBe(false);
    expect(await raw('c')).toEqual(damaged);
  });
});

describe('a save with a damaged detail', () => {
  it('is stored with its words and the detail repaired, by put and by replaceIf', async () => {
    const { store, raw } = await holding();
    await store.put(draft('a', { title: '', revision: 8 }));
    expect(await raw('a')).toEqual(draft('a', { title: 'Untitled draft' }));
    expect(await store.replaceIf('b', null, draft('b', { status: 'done' }))).toBe(true);
    expect(await raw('b')).toEqual(draft('b'));
  });

  it('keeps a bad date and a missing paper size as they are: the export and restore screens name those', async () => {
    const { store } = await holding();
    const old = draft('a', { dueDate: '0202-01-01' });
    delete (old.meta as unknown as Record<string, unknown>).paperSize;
    await store.put(old);
    expect(await store.get('a')).toEqual(old);
  });
});

describe('a stored record without readable details', () => {
  it('is left out of every read, stays stored as it is, and no write replaces it', async () => {
    const damaged = { schemaVersion: 1, meta: null, body: {} } as unknown as DraftRecord;
    const { store, raw, seed } = await holding(draft('good', {}));
    await seed('bad', damaged);
    expect((await store.list()).map((meta) => meta.id)).toEqual(['good']);
    expect((await store.all()).map((record) => record.meta.id)).toEqual(['good']);
    await expect(store.get('bad')).rejects.toThrow(UnreadableDraftError);
    expect(await store.replaceIf('bad', null, draft('bad', {}))).toBe(false);
    expect(await store.replaceIf('bad', { devA: 1 }, draft('bad', {}))).toBe(false);
    expect(await store.remove('bad', { devA: 1 }, 'devA', '2030-01-01T00:00:00.000Z')).toBe(false);
    await expect(store.put(draft('bad', {}))).rejects.toThrow();
    expect(await raw('bad')).toEqual(damaged);
  });

  it('an unknown schema version is left out too, named damaged, and a backup of the others still works', async () => {
    const old = { ...draft('old', {}, { note: 'old words' }) } as unknown as Record<string, unknown>;
    delete old.schemaVersion;
    const newer = { ...draft('newer'), schemaVersion: 2 } as unknown as DraftRecord;
    // A record of the app that wrote the version as text "1" is still read as version 1.
    const asText = { ...draft('text'), schemaVersion: '1' } as unknown as DraftRecord;
    const { store, raw } = await holding(draft('good', {}), old as unknown as DraftRecord, newer, asText);
    expect((await store.list()).map((meta) => meta.id)).toEqual(['good', 'text']);
    const all = await store.all();
    expect(all.map((record) => record.meta.id)).toEqual(['good', 'text']);
    expect(() => checkBackupPayload(file(all))).not.toThrow();
    expect(all.find((record) => record.meta.id === 'text')?.schemaVersion).toBe(1);
    expect((await store.unreadable?.())?.map((one) => one.key)).toEqual(['newer', 'old']);
    await expect(store.get('old')).rejects.toThrow(UnreadableDraftError);
    await expect(store.get('newer')).rejects.toThrow(UnreadableDraftError);
    expect(await store.replaceIf('old', null, draft('old', {}))).toBe(false);
    expect(await raw('old')).toEqual(old);
  });

  it('get does not report a stored empty value as a missing draft', async () => {
    const { store, seed } = await holding(draft('good', {}));
    for (const [id, value] of [['null', null], ['zero', 0], ['empty', ''], ['no', false]] as const) {
      await seed(id, value as unknown as DraftRecord);
      await expect(store.get(id), id).rejects.toThrow(UnreadableDraftError);
    }
    expect((await store.list()).map((meta) => meta.id)).toEqual(['good']);
    expect((await store.unreadable?.())?.map((one) => one.key)).toEqual(['empty', 'no', 'null', 'zero']);
  });
});
