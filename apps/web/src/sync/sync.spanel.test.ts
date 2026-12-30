// A damaged record on this device may hold the newest words: a sync never hides it without a word. It is set aside only
// for a Drive copy that can stand in for it, and it stays stored and named either way. Real store, made-up names only.
import { openDB } from 'idb';
import { describe, expect, it, vi } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { mergeDrafts } from '@arzi/core/drafts';
import type { DriveApi, RemoteDraftFile } from '../contract';
import { openDraftStore } from '../storage/draftStore';
import { syncDrafts } from './sync';

const NOW = '2026-12-12T10:00:00.000Z';
let keys = 0;
const draft = (id: string, over: Record<string, unknown> = {}, body: Record<string, unknown> = { text: 'older words' }) => ({
  schemaVersion: 1,
  meta: {
    id, title: 'Invented petition', status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
    paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
    versions: { devA: 1 }, revision: 1, deleted: false, ...over,
  },
  body,
}) as unknown as DraftRecord;
const damaged = (words = 'newest words') => ({ schemaVersion: 1, meta: { title: 'Invented damaged' }, body: { text: words } });

const setUp = async (local: Array<[string, unknown]>, remote: Array<[string, unknown]>) => {
  const key = `spanel-${Date.now()}-${keys++}`;
  const store = await openDraftStore(key);
  const db = await openDB(`arzi-${key}`, 1);
  for (const [id, value] of local) await db.put('drafts', value as DraftRecord, id);
  const files = new Map(remote.map(([id, record], at) => [`f${at}`, { id, record: record as DraftRecord }]));
  const drive = {
    listRemote: vi.fn(async (): Promise<RemoteDraftFile[]> => [...files].map(([fileId, file]) =>
      ({ fileId, draftId: file.id, revision: 1, updatedAt: '2026-12-01T10:00:00.000Z' }))),
    download: vi.fn(async (fileId: string) => files.get(fileId)?.record ?? null),
    upload: vi.fn(async (record: DraftRecord): Promise<RemoteDraftFile> =>
      ({ fileId: 'up', draftId: record.meta.id, revision: 1, updatedAt: record.meta.updatedAt })),
    remove: vi.fn(async () => undefined),
    accountEmail: vi.fn(async () => 'advocate@example.com'),
  } satisfies DriveApi;
  const sync = (signal?: AbortSignal) => syncDrafts(store, drive, mergeDrafts, () => NOW, () => 'copy-1',
    { deviceId: 'devB', ...(signal === undefined ? {} : { signal }) });
  const named = async () => (await store.unreadable?.())?.map((one) => one.key);
  return { store, drive, sync, named, raw: (id: string) => db.get('drafts', id) };
};

const untouched = async (copy: unknown, local: unknown = damaged()) => {
  const h = await setUp([['d1', local]], [['d1', copy]]);
  for (let run = 0; run < 2; run += 1) await expect(h.sync()).rejects.toThrow('1 skipped draft(s): d1');
  expect(await h.raw('d1')).toEqual(local);
  expect(await h.raw('unreadable:d1')).toBeUndefined();
  expect(await h.named()).toEqual(['d1']);
  expect(await h.store.all()).toEqual([]);
  expect(h.drive.upload).not.toHaveBeenCalled();
  expect(h.drive.remove).not.toHaveBeenCalled();
};

describe('a damaged record holding the newest words', () => {
  it('(1) stays named after an older Drive copy is stored, on a second sync too', async () => {
    const h = await setUp([['d1', damaged()]], [['d1', draft('d1')]]);
    await h.sync();
    await h.sync();
    expect(await h.store.get('d1')).toEqual(draft('d1'));
    expect(await h.raw('unreadable:d1')).toEqual(damaged());
    expect(await h.named()).toEqual(['unreadable:d1']);
    expect(h.drive.upload).not.toHaveBeenCalled();
    expect(h.drive.remove).not.toHaveBeenCalled();
  });

  it('(2) is left where it is when Drive has only a deletion mark', async () => {
    await untouched(draft('d1', { deleted: true }));
  });

  it('(3) is left where it is when the Drive copy would have to be repaired into an empty draft', async () => {
    await untouched({ schemaVersion: 1, meta: { id: 'd1' } });
  });

  it('is left where it is when the Drive copy holds no typed text or has a bad date', async () => {
    await untouched(draft('d1', {}, { kind: 'matter', version: 1, entryMode: 'interview', bareFacts: '', parties: [] }));
    await untouched(draft('d1', { dueDate: '2026-02-31' }));
  });

  it('is left where it is when the Drive copy holds only the grounds flag', async () => {
    await untouched(draft('d1', {}, { groundsNumbering: 'roman' }));
  });

  it('is left where it is when the Drive copy holds only the application sides flag', async () => {
    await untouched(draft('d1', {}, { applicationSides: 'applicant' }));
  });

  it('is left where it is when the Drive copy holds only ids and links the app fills in itself', async () => {
    const empty = { kind: 'matter', version: 1, entryMode: 'interview', bareFacts: '', parties: [] };
    await untouched(draft('d1', {}, { ...empty, caseLink: { root: 'd1', sourceDraftId: 'd1' } }));
    await untouched(draft('d1', {}, { ...empty, caseRegister: { version: 1, state: 'in', links: [{
      itemKind: 'fact', itemId: 'f1', entryId: 'e1', versionId: 'v1', words: { kind: 'fact', text: 'placeholder' },
      direction: 'taken', at: NOW, decision: null, declined: null,
    }] } }));
  });

  it('is left where it is when the Drive copy holds only page settings, paper choices or filing ticks', async () => {
    const empty = { kind: 'matter', version: 1, entryMode: 'interview', bareFacts: '', parties: [] };
    await untouched(draft('d1', {}, { ...empty, pageSettings: { version: 1, name: 'Invented set',
      fontName: 'Invented Serif', values: { bodyFontPt: 12 } } }));
    await untouched(draft('d1', {}, { ...empty, paperChoices: { dateStyle: 'dmy_words', order: ['index'] } }));
    await untouched(draft('d1', {}, { ...empty, filingChecks: ['affidavit_sworn'], stayFilingChecks: ['dispatch_proof_kept'] }));
  });

  const withMeta = (meta: object) => ({ schemaVersion: 1, meta: { title: 'Invented damaged', ...meta }, body: { text: 'newest words' } });

  it('is left where it is when the Drive copy is older, by its versions or else by its date', async () => {
    await untouched(draft('d1'), withMeta({ versions: { devA: 4 }, updatedAt: '2026-12-10T10:00:00.000Z' }));
    await untouched(draft('d1', { versions: { devB: 9 }, revision: 9, updatedAt: '2026-12-20T10:00:00.000Z' }), withMeta({ versions: { devA: 1 } }));
    await untouched(draft('d1'), withMeta({ updatedAt: '2026-12-10T10:00:00.000Z' }));
    await untouched(draft('d1'), withMeta({ versions: { devA: 'four' }, updatedAt: '2026-12-10T10:00:00.000Z' }));
  });

  it('gives way, still named, to a Drive copy that holds every save it names, even when its clock ran ahead', async () => {
    const local = withMeta({ versions: { devA: 2 }, updatedAt: '2026-12-30T10:00:00.000Z' });
    const copy = draft('d1', { versions: { devA: 3 }, revision: 3 });
    const h = await setUp([['d1', local]], [['d1', copy]]);
    await h.sync();
    expect(await h.store.get('d1')).toEqual(copy);
    expect(await h.raw('unreadable:d1')).toEqual(local);
    expect(await h.named()).toEqual(['unreadable:d1']);
  });

  it('gives way when one Drive file is behind the damaged record and another holds every save', async () => {
    const local = withMeta({ versions: { devA: 3 }, updatedAt: '2026-12-10T10:00:00.000Z' });
    const older = draft('d1', { versions: { devA: 1 } });
    const current = draft('d1', { versions: { devA: 4 }, revision: 4, updatedAt: '2026-12-11T10:00:00.000Z' });
    const h = await setUp([['d1', local]], [['d1', older], ['d1', current]]);

    await h.sync();

    expect(await h.store.get('d1')).toEqual(current);
    expect(await h.named()).toEqual(['unreadable:d1']);
  });

  it('is left where it is when Drive has a later deletion mark that never saw its saves', async () => {
    await untouched(draft('d1', { deleted: true, versions: { devA: 2 }, revision: 2, updatedAt: '2026-12-11T10:00:00.000Z' }), withMeta({ versions: { devA: 3 }, updatedAt: '2026-12-10T10:00:00.000Z' }));
  });

  it('is left where it is when one of several Drive files is sound but another is a deletion or damaged', async () => {
    const more: unknown[] = [
      draft('d1', { deleted: true, versions: { devA: 2 }, revision: 2, updatedAt: '2026-12-05T10:00:00.000Z' }),
      { schemaVersion: 1, meta: { id: 'd1', title: 'x' }, body: {} },
    ];
    for (const other of more) {
      for (const files of [[draft('d1'), other], [other, draft('d1')]]) {
        const h = await setUp([['d1', damaged()]], files.map((file): [string, unknown] => ['d1', file]));
        await expect(h.sync()).rejects.toThrow('1 skipped draft(s): d1');
        expect(await h.raw('d1')).toEqual(damaged());
        expect(await h.named()).toEqual(['d1']);
        expect(h.drive.upload).not.toHaveBeenCalled();
        expect(h.drive.remove).not.toHaveBeenCalled();
      }
    }
  });

  it('is left where it is beside an empty Hindi draft, and when it is a deletion mark', async () => {
    await untouched(draft('d1', {}, { kind: 'matter', version: 1, draftLanguage: 'hi', draftNumerals: 'latin', bareFacts: '' }));
    await untouched(draft('d1'), { schemaVersion: 1, meta: { title: 'Invented damaged', deleted: true }, body: { text: 'w' } });
  });

  it('gives way to a copy that has seen its deletion and was restored elsewhere', async () => {
    const mark = { schemaVersion: 1, meta: { title: 'Invented damaged', deleted: true, versions: { devA: 2 } }, body: { text: 'w' } };
    const h = await setUp([['d1', mark]], [['d1', draft('d1', { versions: { devA: 2, devC: 1 }, revision: 3 })]]);
    await h.sync();
    expect((await h.store.all()).map((one) => one.meta.id)).toEqual(['d1']);
    expect(await h.named()).toEqual(['unreadable:d1']);
  });

  it('keeps ids with a colon apart and names two damaged records', async () => {
    const h = await setUp([['a', damaged('one')], ['a:b', damaged('two')]], [['a', draft('a')], ['a:b', draft('a:b')]]);
    await h.sync();
    expect(await h.named()).toEqual(['unreadable:a', 'unreadable:a:b']);
    expect(await h.raw('unreadable:a')).toEqual(damaged('one'));
    expect(await h.raw('unreadable:a:b')).toEqual(damaged('two'));
  });

  it('is not moved by a sync that is stopped', async () => {
    const h = await setUp([['d1', damaged()]], [['d1', draft('d1')]]);
    const stop = new AbortController();
    h.drive.download.mockImplementation(async () => {
      stop.abort();
      return draft('d1');
    });
    await h.sync(stop.signal);
    expect(await h.raw('d1')).toEqual(damaged());
    expect(await h.named()).toEqual(['d1']);
    expect(h.drive.upload).not.toHaveBeenCalled();
  });

  it('is moved to kept:, bytes unchanged, only when damaged and then neither named nor offered', async () => {
    const h = await setUp([['d1', damaged()], ['kept:d1', damaged('earlier')], ['ok', draft('ok')]], []);
    expect(await h.store.markUnreadableKept?.('ok')).toBe(false);
    expect(await h.store.markUnreadableKept?.('none')).toBe(false);
    expect(await h.store.markUnreadableKept?.('kept:d1')).toBe(false);
    expect(await h.store.markUnreadableKept?.('d1')).toBe(true);
    expect(await h.raw('kept:d1')).toEqual(damaged('earlier'));
    expect(await h.raw('kept:d1:2')).toEqual(damaged());
    expect(await h.raw('d1')).toBeUndefined();
    expect(await h.named()).toEqual([]);
    expect((await h.store.list()).map((meta) => meta.id)).toEqual(['ok']);
  });

  it('gives the title and date only when the record still holds them', async () => {
    const dated = { meta: { title: 'Invented dated', updatedAt: '2026-12-05T10:00:00.000Z' } };
    const h = await setUp([['a', dated], ['b', { meta: { title: 5, updatedAt: 'soon' } }]], []);
    expect(await h.store.unreadable?.()).toEqual([
      { key: 'a', title: 'Invented dated', updatedAt: '2026-12-05T10:00:00.000Z', record: dated },
      { key: 'b', title: null, updatedAt: null, record: { meta: { title: 5, updatedAt: 'soon' } } },
    ]);
  });
});
