// syncDrafts with a fake store, a fake drive and a fake merge function; then two devices with the real mergeDrafts
// against one shared fake Drive whose files never change (upload creates, remove deletes, nothing else).
import { describe, expect, it, vi } from 'vitest';
import type { DraftRecord, MergeResult } from '@arzi/core/types';
import type { MergeDraftsFn } from '@arzi/core/signatures';
import { bumpVersion, mergeDrafts, validateMeta } from '@arzi/core/drafts';
import { openDraftStore } from '../storage/draftStore';
import { DriveAccountError, type DraftStore, type DriveApi, type RemoteDraftFile, type SyncDrafts } from '../contract';
import { syncDrafts as syncDraftsImpl } from './sync';

const syncDrafts: SyncDrafts = syncDraftsImpl;

const rec = (id: string, versions: Record<string, number> = { devA: 1 }, text = 'placeholder'): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id,
    title: `Invented draft ${id}`,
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
  body: { text },
});

const remoteOf = (r: DraftRecord, fileId: string): RemoteDraftFile => ({
  fileId,
  draftId: r.meta.id,
  revision: r.meta.revision,
  updatedAt: r.meta.updatedAt,
});

const sameVector = (a: Record<string, number>, b: Record<string, number>) =>
  Object.keys({ ...a, ...b }).every((k) => (a[k] ?? 0) === (b[k] ?? 0));

const fakeStore = (initial: DraftRecord[]) => {
  const rows = new Map(initial.map((r) => [r.meta.id, r]));
  const store = {
    list: vi.fn(async () => [...rows.values()].map((r) => r.meta)),
    get: vi.fn(async (id: string) => rows.get(id) ?? null),
    put: vi.fn(async (r: DraftRecord) => {
      rows.set(r.meta.id, r);
    }),
    replaceIf: vi.fn(async (id: string, expected: Record<string, number> | null, next: DraftRecord) => {
      const cur = rows.get(id) ?? null;
      const ok = expected === null ? cur === null : cur !== null && sameVector(cur.meta.versions, expected);
      if (ok) rows.set(id, next);
      return ok;
    }),
    remove: vi.fn(async () => true),
    all: vi.fn(async () => [...rows.values()]),
  } satisfies DraftStore;
  return { store, rows };
};

// Files never change: upload creates a new one, remove deletes one, so a later run sees what an earlier one left.
const fakeDrive = (remote: { file: RemoteDraftFile; record: DraftRecord }[]) => {
  const files = remote;
  const drive = {
    listRemote: vi.fn(async () => files.map((x) => x.file)),
    download: vi.fn(async (fileId: string): Promise<DraftRecord | null> => {
      const hit = files.find((x) => x.file.fileId === fileId);
      if (!hit) throw new Error('no such file');
      return hit.record;
    }),
    upload: vi.fn(async (r: DraftRecord) => {
      const file = remoteOf(r, `f-new-${r.meta.id}`);
      files.push({ file, record: r });
      return file;
    }),
    remove: vi.fn(async (fileId: string) => {
      const index = files.findIndex((x) => x.file.fileId === fileId);
      if (index >= 0) files.splice(index, 1);
    }),
    accountEmail: vi.fn(async () => 'advocate@example.com'),
  } satisfies DriveApi;
  return drive;
};

/** A merge that always settles on `merged`; winner names the side that already holds it. */
const settleOn = (merged: DraftRecord, conflictCopy: DraftRecord | null = null) =>
  vi.fn<MergeDraftsFn>((local, remote) => {
    const same = (x: DraftRecord | null) => JSON.stringify(x) === JSON.stringify(merged);
    const winner: MergeResult['winner'] = same(local) && same(remote) ? 'none' : same(local) ? 'local' : 'remote';
    return { winner, record: merged, conflictCopy: winner === 'none' ? null : conflictCopy };
  });

const now = () => '2026-12-12T10:00:00.000Z';
const newId = () => 'copy-1';

describe('syncDrafts', () => {
  it('uploads a local-only draft', async () => {
    const { store } = fakeStore([rec('d1')]);
    const drive = fakeDrive([]);
    const merge = vi.fn<MergeDraftsFn>((l, r) => ({ winner: l ? 'local' : 'remote', record: l ?? r, conflictCopy: null }));
    const report = await syncDrafts(store, drive, merge, now, newId);
    expect(report.uploaded).toBe(1);
    expect(report.downloaded).toBe(0);
    expect(drive.upload.mock.calls[0]).toEqual([rec('d1')]);
  });

  it('stops the run when Drive refuses the account while downloading', async () => {
    const local = rec('d1');
    const remote = rec('d1');
    const { store } = fakeStore([local]);
    const drive = fakeDrive([{ file: remoteOf(remote, 'f1'), record: remote }]);
    drive.download.mockRejectedValue(new DriveAccountError('mismatch'));
    const merge = vi.fn<MergeDraftsFn>((l, r) => ({ winner: l ? 'local' : 'remote', record: l ?? r, conflictCopy: null }));

    await expect(syncDrafts(store, drive, merge, now, newId)).rejects.toBeInstanceOf(DriveAccountError);
  });

  it('downloads and stores a remote-only draft through replaceIf', async () => {
    const remote = rec('d2');
    const { store } = fakeStore([]);
    const drive = fakeDrive([{ file: remoteOf(remote, 'f2'), record: remote }]);
    const merge = vi.fn<MergeDraftsFn>((l, r) => ({ winner: r ? 'remote' : 'local', record: r ?? l, conflictCopy: null }));
    const report = await syncDrafts(store, drive, merge, now, newId);
    expect(report.downloaded).toBe(1);
    expect(report.uploaded).toBe(0);
    expect(store.replaceIf).toHaveBeenCalledWith('d2', null, remote);
    expect(store.put).not.toHaveBeenCalled();
    expect(await store.get('d2')).toEqual(remote);
  });

  it('saves the conflict copy from merge', async () => {
    const local = rec('d1', { devA: 2 }, 'local text');
    const remote = rec('d1', { devA: 1, devB: 1 }, 'remote text');
    const merged = rec('d1', { devA: 2, devB: 1 }, 'remote text');
    const copy = { ...rec('copy-1', { 'copy-1': 1 }, 'local text'), meta: { ...rec('copy-1', { 'copy-1': 1 }).meta, title: 'Invented draft d1 (conflict copy)' } };
    const { store } = fakeStore([local]);
    const drive = fakeDrive([{ file: remoteOf(remote, 'f1'), record: remote }]);
    const report = await syncDrafts(store, drive, settleOn(merged, copy), now, newId);
    expect(store.replaceIf).toHaveBeenCalledWith('d1', { devA: 2 }, merged);
    expect(store.replaceIf).toHaveBeenCalledWith('copy-1', null, copy);
    expect(store.put).not.toHaveBeenCalled();
    expect(report.conflictCopies).toEqual(['copy-1']);
    expect(drive.upload).toHaveBeenCalledWith(copy);
  });

  it('does nothing when local and remote are equal', async () => {
    const local = rec('d1', { devA: 2 });
    const { store } = fakeStore([local]);
    const drive = fakeDrive([{ file: remoteOf(local, 'f1'), record: local }]);
    const merge = vi.fn<MergeDraftsFn>(() => ({ winner: 'none', record: local, conflictCopy: null }));
    const report = await syncDrafts(store, drive, merge, now, newId);
    expect(report.uploaded).toBe(0);
    expect(report.downloaded).toBe(0);
    expect(drive.upload).not.toHaveBeenCalled();
    expect(store.replaceIf).not.toHaveBeenCalled();
    expect(store.put).not.toHaveBeenCalled();
  });

  it("merges when Drive holds another device's concurrent version (overwritten upload)", async () => {
    // devA uploaded {devA: 1}; devB edited that and uploaded over it; devA kept editing offline.
    // Both now have revision 2, so only the vectors show that neither is newer.
    const local = rec('d1', { devA: 2 }, 'edit on device A');
    const remote = rec('d1', { devA: 1, devB: 1 }, 'edit on device B');
    const merged = rec('d1', { devA: 2, devB: 1 }, 'edit on device B');
    const copy = rec('copy-1', { 'copy-1': 1 }, 'edit on device A');
    const { store, rows } = fakeStore([local]);
    const drive = fakeDrive([{ file: remoteOf(remote, 'f1'), record: remote }]);
    const merge = settleOn(merged, copy);
    const report = await syncDrafts(store, drive, merge, now, newId);
    expect(drive.download).toHaveBeenCalledWith('f1');
    expect(merge).toHaveBeenCalledWith(local, remote, expect.any(String), expect.any(Function));
    // A new file for the merged record; f1 (holding device B's edit) is removed only after that upload.
    expect(drive.upload).toHaveBeenCalledWith(merged);
    expect(drive.upload).not.toHaveBeenCalledWith(local);
    expect(drive.remove).toHaveBeenCalledWith('f1');
    const mergedAt = drive.upload.mock.invocationCallOrder[drive.upload.mock.calls.findIndex(([u]) => u === merged)] ?? Infinity;
    expect(drive.remove.mock.invocationCallOrder[0]).toBeGreaterThan(mergedAt);
    expect(rows.get('d1')).toEqual(merged);
    expect(rows.get('copy-1')).toEqual(copy);
    expect(report.conflictCopies).toEqual(['copy-1']);
  });

  it('reports a draft it skipped instead of success when replaceIf is false twice', async () => {
    const local = rec('d1', { devA: 1 }, 'local');
    const remote = rec('d1', { devA: 1, devB: 1 }, 'remote');
    const { store, rows } = fakeStore([local]);
    const editedMeanwhile = rec('d1', { devA: 2 }, 'typed during sync');
    store.replaceIf.mockImplementation(async () => {
      rows.set('d1', editedMeanwhile);
      return false;
    });
    const drive = fakeDrive([{ file: remoteOf(remote, 'f1'), record: remote }]);
    await expect(syncDrafts(store, drive, settleOn(remote), now, newId)).rejects.toThrow(/skipped.*d1/i);
    expect(store.replaceIf.mock.calls.filter(([id]) => id === 'd1')).toHaveLength(2);
    expect(store.put).not.toHaveBeenCalled();
    expect(rows.get('d1')).toEqual(editedMeanwhile);
    expect(drive.download).toHaveBeenCalledTimes(1);
    expect(drive.upload).not.toHaveBeenCalledWith(remote);
    expect(drive.remove).not.toHaveBeenCalled();
  });

  it('retries once after a false replaceIf with a fresh local read and the files already downloaded', async () => {
    const local = rec('d1', { devA: 1 }, 'local');
    const remote = rec('d1', { devA: 1, devB: 1 }, 'remote');
    const { store, rows } = fakeStore([local]);
    const editedMeanwhile = rec('d1', { devA: 2 }, 'typed during sync');
    const base = store.replaceIf.getMockImplementation();
    store.replaceIf.mockImplementationOnce(async () => {
      rows.set('d1', editedMeanwhile);
      return false;
    });
    if (base) store.replaceIf.mockImplementation(base);
    const merged = rec('d1', { devA: 2, devB: 1 }, 'typed during sync');
    const merge = vi.fn<MergeDraftsFn>((l, r) => {
      const isFresh = l !== null && JSON.stringify(l) === JSON.stringify(editedMeanwhile);
      return { winner: 'remote', record: isFresh ? merged : (r ?? l), conflictCopy: null };
    });
    const drive = fakeDrive([{ file: remoteOf(remote, 'f1'), record: remote }]);
    await syncDrafts(store, drive, merge, now, newId);
    expect(drive.download).toHaveBeenCalledTimes(1);
    const d1Calls = store.replaceIf.mock.calls.filter(([id]) => id === 'd1');
    expect(d1Calls).toHaveLength(2);
    expect(d1Calls[0]?.[1]).toEqual({ devA: 1 });
    expect(d1Calls[1]?.[1]).toEqual({ devA: 2 });
    expect(d1Calls[1]?.[2]).toEqual(merged);
    expect(merge.mock.calls.some(([l]) => JSON.stringify(l) === JSON.stringify(editedMeanwhile))).toBe(true);
    expect(rows.get('d1')).toEqual(merged);
    expect(drive.upload).toHaveBeenCalledWith(merged);
    expect(drive.remove.mock.calls).toEqual([['f1']]);
  });

  it('refuses a stale save and delete even when the local text won an equal-vector conflict', async () => {
    const store = await openDraftStore('invented-stale-tab');
    const local = rec('X', { d: 4 }, 'v4');
    const remote = rec('X', { d: 4 }, 'r4');
    await store.put(local);
    const drive = fakeDrive([{ file: remoteOf(remote, 'f1'), record: remote }]);
    await syncDrafts(store, drive, mergeDrafts, now, newId);
    const merged = await store.get('X');
    expect(merged?.body).toEqual(local.body);
    expect((await store.get('copy-1'))?.body).toEqual(remote.body);
    const stale = { ...local, meta: bumpVersion(local.meta, 'd', now()), body: { text: 'stale save' } };
    expect(await store.replaceIf('X', local.meta.versions, stale)).toBe(false);
    expect(await store.remove('X', local.meta.versions, 'd', now())).toBe(false);
    expect(await store.get('X')).toEqual(merged);
    expect(drive.upload).toHaveBeenCalledWith(merged);
  });

  it.each([
    ['no editable field', {}],
    ['title', { title: 'Invented revised draft' }],
    ['status', { status: 'ready' }],
    ['dueDate', { dueDate: '2026-12-18' }],
    ['urgent', { urgent: true }],
    ['nextDate', { nextDate: '2026-12-19' }],
    ['orderNote', { orderNote: 'Invented new note' }],
    ['paperSize', { paperSize: 'legal' }],
    ['body', {}],
  ] as const)('copies distinct losses on retry when another tab changes %s', async (field, patch) => {
    const local = rec('X', { a: 1 }, 'local');
    local.body = { text: 'local', parts: [{ x: 1, y: 2 }] };
    const fresh = {
      ...local,
      meta: { ...bumpVersion(local.meta, 'a', '2026-12-02T10:00:00.000Z'), ...patch },
      body: { parts: [{ y: 2, x: field === 'body' ? 3 : 1 }], text: 'local' },
    };
    const remote = rec('X', { b: 1 }, 'remote');
    remote.meta.updatedAt = '2026-12-03T10:00:00.000Z'; // Both local versions lose.
    const drive = fakeDrive([{ file: remoteOf(remote, 'f1'), record: remote }]);
    const { store, rows } = fakeStore([local]);
    const replace = store.replaceIf.getMockImplementation()!;
    store.replaceIf.mockImplementation(async (id, expected, next) => {
      const ok = await replace(id, expected, next);
      // The other tab saves after the first copy is durable, before the original can be replaced.
      if (ok && id !== 'X' && rows.get('X') === local) rows.set('X', fresh);
      return ok;
    });
    let seq = 0;
    const report = await syncDrafts(store, drive, mergeDrafts, now, () => `copy-${++seq}`);
    expect(drive.download).toHaveBeenCalledTimes(1);
    expect(store.replaceIf.mock.calls.filter(([id]) => id === 'X').map(([, v]) => v)).toEqual([{ a: 1 }, { a: 2 }]);
    expect(rows.get('X')?.meta.versions).toEqual({ a: 2, b: 1 });
    expect(rows.get('X')?.body).toEqual(remote.body);
    const losses = field === 'no editable field' ? [local] : [local, fresh];
    const copies = [...rows.values()].filter((r) => r.meta.id !== 'X');
    expect(copies).toHaveLength(losses.length);
    expect(report.conflictCopies.sort()).toEqual(copies.map((r) => r.meta.id).sort());
    for (const { meta, body } of losses) {
      expect(copies).toContainEqual(expect.objectContaining({ body, meta: expect.objectContaining({
        title: `${meta.title} (conflict copy)`, status: meta.status, dueDate: meta.dueDate, urgent: meta.urgent,
        nextDate: meta.nextDate, orderNote: meta.orderNote, paperSize: meta.paperSize,
      }) }));
    }
    expect(drive.upload).toHaveBeenCalledTimes(rows.size);
    for (const r of rows.values()) expect(drive.upload).toHaveBeenCalledWith(r);
    expect(drive.remove.mock.calls).toEqual([['f1']]);
  });

  it('a second false replaceIf holds back only that draft: other drafts are still uploaded and cleaned up, and the run says it skipped d1', async () => {
    const r1 = rec('d1', { devA: 1 }, 'one');
    const r1remote = rec('d1', { devA: 1, devB: 1 }, 'one remote');
    const a = rec('d2', { devA: 1 }, 'two a');
    const b = rec('d2', { devB: 1 }, 'two b');
    const merged2 = rec('d2', { devA: 1, devB: 1 }, 'two b');
    const { store, rows } = fakeStore([r1]);
    const base = store.replaceIf.getMockImplementation();
    store.replaceIf.mockImplementation(async (id, expected, next) => {
      if (id === 'd1') return false;
      return (await base?.(id, expected, next)) ?? false;
    });
    const drive = fakeDrive([
      { file: remoteOf(r1remote, 'f1'), record: r1remote },
      { file: remoteOf(a, 'f2a'), record: a },
      { file: remoteOf(b, 'f2b'), record: b },
    ]);
    const merge = vi.fn<MergeDraftsFn>((l, r) => {
      const id = (l ?? r)?.meta.id;
      if (id === 'd2') return { winner: 'remote', record: merged2, conflictCopy: null };
      return { winner: 'remote', record: r1remote, conflictCopy: null };
    });
    await expect(syncDrafts(store, drive, merge, now, newId)).rejects.toThrow(/skipped.*d1/i);
    expect(rows.get('d1')).toEqual(r1);
    expect(rows.get('d2')).toEqual(merged2);
    expect(drive.upload).toHaveBeenCalledWith(merged2);
    expect(drive.remove.mock.calls.map(([f]) => f).sort()).toEqual(['f2a', 'f2b']);
  });

  it('skips a null download (the file is gone)', async () => {
    const live = rec('d1', { devA: 2 }, 'still there');
    const { store, rows } = fakeStore([]);
    const drive = fakeDrive([
      { file: remoteOf(rec('d1', { devA: 1 }, 'gone'), 'f1'), record: rec('d1', { devA: 1 }, 'gone') },
      { file: remoteOf(live, 'f2'), record: live },
      { file: remoteOf(rec('d3', { devA: 1 }, 'gone too'), 'f3'), record: rec('d3', { devA: 1 }, 'gone too') },
    ]);
    const base = drive.download.getMockImplementation();
    drive.download.mockImplementation(async (fileId: string) => (fileId === 'f2' ? ((await base?.(fileId)) ?? null) : null));
    const merge = vi.fn<MergeDraftsFn>((l, r) => ({ winner: l ? 'local' : 'remote', record: l ?? r, conflictCopy: null }));
    const report = await syncDrafts(store, drive, merge, now, newId);
    for (const [l, r] of merge.mock.calls) {
      for (const side of [l, r]) if (side !== null) expect(side.body.text).not.toMatch(/gone/);
    }
    expect(rows.get('d1')).toEqual(live);
    expect(rows.has('d3')).toBe(false);
    expect(report.downloaded).toBe(1);
    expect(drive.remove).not.toHaveBeenCalledWith('f2');
  });

  it('folds distinct vectors starting with local, then in ascending file id order', async () => {
    const tagged = (fileId: string, n: number) => rec('d1', { [`dev${n}`]: 1 }, fileId);
    const files = ['f3', 'f1', 'f4', 'f2'].map((f, i) => ({ file: remoteOf(tagged(f, i), f), record: tagged(f, i) }));
    const { store } = fakeStore([rec('d1', { devL: 1 }, 'local')]);
    const drive = fakeDrive(files);
    const merge = vi.fn<MergeDraftsFn>((l, r) => {
      const text = [l, r].filter((x) => x !== null).map((x) => String(x.body.text)).join('|');
      const base = l ?? r;
      return { winner: 'remote', record: base ? { ...base, body: { text } } : null, conflictCopy: null };
    });
    await syncDrafts(store, drive, merge, now, newId);
    const pairs = merge.mock.calls.filter(([l, r]) => l && r).map(([l, r]) => [l?.body.text, r?.body.text]);
    expect(pairs).toEqual([
      ['local', 'f1'], ['local|f1', 'f2'], ['local|f1|f2', 'f3'], ['local|f1|f2|f3', 'f4'],
    ]);
    expect((await store.get('d1'))?.body.text).toBe('local|f1|f2|f3|f4');
  });

  it('sends a draft Drive does not hold first, then runs in three phases: every local write, every upload, every removal', async () => {
    const make = (id: string) => {
      const local = rec(id, { devA: 2 }, `${id} edit on device A`);
      const remote = rec(id, { devA: 1, devB: 1 }, `${id} edit on device B`);
      const merged = rec(id, { devA: 2, devB: 1 }, `${id} edit on device A`);
      const copy = rec(`copy-${id}`, { [`copy-${id}`]: 1 }, `${id} edit on device B`);
      return { local, remote, merged, copy };
    };
    const one = make('d1');
    const two = make('d2');
    const { store, rows } = fakeStore([one.local, two.local, rec('d3', { devA: 1 }, 'local only')]);
    const drive = fakeDrive([
      { file: remoteOf(one.remote, 'f1'), record: one.remote },
      { file: remoteOf(two.remote, 'f2'), record: two.remote },
    ]);
    const merge = vi.fn<MergeDraftsFn>((l, r) => {
      const id = (l ?? r)?.meta.id ?? '';
      const set = id === 'd1' ? one : id === 'd2' ? two : null;
      if (set && l && r) return { winner: 'local', record: set.merged, conflictCopy: set.copy };
      return { winner: l ? 'local' : 'remote', record: l ?? r, conflictCopy: null };
    });
    await syncDrafts(store, drive, merge, now, newId);
    expect(rows.get('d1')).toEqual(one.merged);
    expect(rows.get('copy-d2')).toEqual(two.copy);
    const writes = store.replaceIf.mock.invocationCallOrder;
    const uploads = drive.upload.mock.invocationCallOrder;
    const removes = drive.remove.mock.invocationCallOrder;
    expect(writes.length).toBeGreaterThanOrEqual(4);
    expect(drive.upload.mock.calls.map(([u]) => u.meta.id).sort()).toEqual(['copy-d1', 'copy-d2', 'd1', 'd2', 'd3']);
    expect(removes.length).toBe(2);
    // d3 is only on this device, so it is the changed draft and goes in the first pass; the rest go in the second.
    expect(drive.upload.mock.calls[0]?.[0].meta.id).toBe('d3');
    expect(Math.max(...writes)).toBeLessThan(Math.min(...uploads.slice(1)));
    expect(Math.max(...uploads)).toBeLessThan(Math.min(...removes));
    // Inside phase 2: conflict copies and records without a file before the merged records.
    const at = (id: string) => uploads[drive.upload.mock.calls.findIndex(([u]) => u.meta.id === id)] ?? Infinity;
    for (const first of ['copy-d1', 'copy-d2', 'd3']) for (const later of ['d1', 'd2']) expect(at(first)).toBeLessThan(at(later));
  });

  it('uploads a local record that has no file on Drive before it removes anything', async () => {
    const { local, remote, merged, copy } = (() => {
      const l = rec('d1', { devA: 2 }, 'edit on device A');
      const r = rec('d1', { devA: 1, devB: 1 }, 'edit on device B');
      return { local: l, remote: r, merged: rec('d1', { devA: 2, devB: 1 }, 'edit on device A'), copy: rec('copy-1', { 'copy-1': 1 }, 'edit on device B') };
    })();
    const lonely = rec('zz-only-local', { devA: 1 }, 'never uploaded');
    const { store } = fakeStore([local, lonely]);
    const drive = fakeDrive([{ file: remoteOf(remote, 'f1'), record: remote }]);
    const merge = vi.fn<MergeDraftsFn>((l, r) =>
      l && r ? { winner: 'local', record: merged, conflictCopy: copy } : { winner: l ? 'local' : 'remote', record: l ?? r, conflictCopy: null });
    await syncDrafts(store, drive, merge, now, newId);
    const i = drive.upload.mock.calls.findIndex(([u]) => u.meta.id === 'zz-only-local');
    expect(i).toBeGreaterThanOrEqual(0);
    expect(drive.remove).toHaveBeenCalledWith('f1');
    expect(drive.upload.mock.invocationCallOrder[i]).toBeLessThan(Math.min(...drive.remove.mock.invocationCallOrder));
  });

  it('removes nothing at all when one upload of the run fails', async () => {
    const a = rec('d1', { devA: 1 }, 'from device A');
    const b = rec('d1', { devB: 1 }, 'from device B');
    const merged = rec('d1', { devA: 1, devB: 1 }, 'from device B');
    const lonely = rec('d2', { devA: 1 }, 'local only');
    const { store } = fakeStore([lonely]);
    const drive = fakeDrive([{ file: remoteOf(a, 'fa'), record: a }, { file: remoteOf(b, 'fb'), record: b }]);
    const base = drive.upload.getMockImplementation();
    drive.upload.mockImplementation(async (r: DraftRecord) => {
      if (r.meta.id === 'd2') throw new Error('upload failed');
      if (!base) throw new Error('no base');
      return base(r);
    });
    const merge = vi.fn<MergeDraftsFn>((l, r) =>
      l && r && l.meta.id === 'd1' ? { winner: 'remote', record: merged, conflictCopy: null } : { winner: l ? 'local' : 'remote', record: l ?? r, conflictCopy: null });
    await syncDrafts(store, drive, merge, now, newId).catch(() => undefined);
    // A failed local-only upload must not be tried again as a merged record.
    expect(drive.upload.mock.calls.filter(([r]) => r.meta.id === 'd2')).toEqual([[lonely]]);
    expect(drive.remove).not.toHaveBeenCalled();
  });

  it('after a run that stopped once the merged record and the conflict copy were stored, the next run puts the copy on Drive before it removes the other file', async () => {
    // Device A's edit won; device B's edit is only in file f1 on Drive and in the local conflict copy.
    const remote = rec('d1', { devA: 1, devB: 1 }, 'edit on device B');
    const merged = rec('d1', { devA: 2, devB: 1 }, 'edit on device A');
    const copy = rec('copy-1', { 'copy-1': 1 }, 'edit on device B');
    const { store } = fakeStore([merged, copy]);
    const drive = fakeDrive([{ file: remoteOf(remote, 'f1'), record: remote }]);
    await syncDrafts(store, drive, mergeDrafts, now, newId);
    expect(drive.upload).toHaveBeenCalledWith(copy);
    expect(drive.upload).toHaveBeenCalledWith(merged);
    expect(drive.remove.mock.calls).toEqual([['f1']]);
    const copyAt = drive.upload.mock.invocationCallOrder[drive.upload.mock.calls.findIndex(([u]) => u.meta.id === 'copy-1')] ?? Infinity;
    expect(copyAt).toBeLessThan(drive.remove.mock.invocationCallOrder[0] ?? -Infinity);
  });

  it('after a stop at any single write, the next run never removes the only Drive file of an edit', async () => {
    const local = rec('d1', { devA: 2 }, 'edit on device A');
    const remote = rec('d1', { devA: 1, devB: 1 }, 'edit on device B');
    const edits = ['edit on device A', 'edit on device B'];
    // Count the writes of an uninterrupted run.
    const probe = { store: fakeStore([local]), drive: fakeDrive([{ file: remoteOf(remote, 'f1'), record: remote }]) };
    await syncDrafts(probe.store.store, probe.drive, mergeDrafts, now, newId);
    const total = probe.store.store.replaceIf.mock.calls.length + probe.drive.upload.mock.calls.length + probe.drive.remove.mock.calls.length;
    expect(total).toBeGreaterThanOrEqual(5);
    for (let k = 1; k <= total; k += 1) {
      const { store, rows } = fakeStore([local]);
      const files = new Map<string, DraftRecord>([['f1', remote]]);
      let seq = 0;
      let writesLeft = k;
      let crashed = false;
      const write = () => {
        writesLeft -= 1;
        if (writesLeft <= 0) crashed = true;
      };
      const guard = () => {
        if (crashed) throw new Error('stopped');
      };
      const onDrive = () => new Set([...files.values()].map((r) => String(r.body.text)));
      const lost: string[] = [];
      const drive: DriveApi = {
        listRemote: async () => { guard(); return [...files].map(([f, r]) => remoteOf(r, f)); },
        download: async (f) => { guard(); const r = files.get(f); return r ? structuredClone(r) : null; },
        upload: async (r) => { guard(); seq += 1; const f = `g${seq}`; files.set(f, structuredClone(r)); write(); return remoteOf(r, f); },
        remove: async (f) => {
          guard();
          const before = onDrive();
          files.delete(f);
          const after = onDrive();
          for (const t of edits) if (before.has(t) && !after.has(t)) lost.push(t);
          write();
        },
        accountEmail: async () => 'advocate@example.com',
      };
      const base = store.replaceIf.getMockImplementation();
      store.replaceIf.mockImplementation(async (id, expected, next) => {
        guard();
        const ok = (await base?.(id, expected, next)) ?? false;
        if (ok) write();
        return ok;
      });
      await syncDrafts(store, drive, mergeDrafts, now, newId).catch(() => undefined);
      crashed = false;
      writesLeft = Number.MAX_SAFE_INTEGER;
      const texts = [...[...rows.values()].map((r) => String(r.body.text)), ...onDrive()];
      for (const t of edits) expect(texts, `stopped after write ${k}`).toContain(t);
      await syncDrafts(store, drive, mergeDrafts, now, () => 'copy-2');
      expect(lost, `stopped after write ${k}`).toEqual([]);
      for (const t of edits) expect(onDrive(), `stopped after write ${k}`).toContain(t);
    }
  });

  it('stops before its next write once aborted', async () => {
    const r1 = rec('d1');
    const r2 = rec('d2');
    const { store } = fakeStore([]);
    const drive = fakeDrive([{ file: remoteOf(r1, 'f1'), record: r1 }, { file: remoteOf(r2, 'f2'), record: r2 }]);
    const controller = new AbortController();
    const base = store.replaceIf.getMockImplementation();
    store.replaceIf.mockImplementation(async (id, expected, next) => {
      const ok = (await base?.(id, expected, next)) ?? false;
      controller.abort();
      return ok;
    });
    const merge = vi.fn<MergeDraftsFn>((l, r) => ({ winner: r ? 'remote' : 'local', record: r ?? l, conflictCopy: null }));
    await syncDrafts(store, drive, merge, now, newId, { signal: controller.signal });
    expect(store.replaceIf).toHaveBeenCalledTimes(1);
    expect(drive.upload).not.toHaveBeenCalled();
    expect(drive.remove).not.toHaveBeenCalled();
  });

  it('writes nothing when the signal is already aborted', async () => {
    const r1 = rec('d1');
    const { store } = fakeStore([rec('d9')]);
    const drive = fakeDrive([{ file: remoteOf(r1, 'f1'), record: r1 }]);
    const merge = vi.fn<MergeDraftsFn>((l, r) => ({ winner: l ? 'local' : 'remote', record: l ?? r, conflictCopy: null }));
    const controller = new AbortController();
    controller.abort();
    await syncDrafts(store, drive, merge, now, newId, { signal: controller.signal });
    expect(store.replaceIf).not.toHaveBeenCalled();
    expect(store.put).not.toHaveBeenCalled();
    expect(drive.upload).not.toHaveBeenCalled();
  });

  it('merges duplicate Drive files for one draft, then removes both downloaded files after the upload', async () => {
    // Two devices created d1 at the same moment and each uploaded its own file.
    const a = rec('d1', { devA: 1 }, 'from device A');
    const b = rec('d1', { devB: 1 }, 'from device B');
    const merged = rec('d1', { devA: 1, devB: 1 }, 'from device B');
    const { store, rows } = fakeStore([]);
    const drive = fakeDrive([{ file: remoteOf(a, 'fa'), record: a }, { file: remoteOf(b, 'fb'), record: b }]);
    const merge = settleOn(merged);
    await syncDrafts(store, drive, merge, now, newId);
    expect(drive.download).toHaveBeenCalledWith('fa');
    expect(drive.download).toHaveBeenCalledWith('fb');
    expect(rows.get('d1')).toEqual(merged);
    expect(drive.upload).toHaveBeenCalledTimes(1);
    expect(drive.upload.mock.calls[0]).toEqual([merged]);
    // Neither downloaded file holds the merged record, so both go, and only after the upload.
    expect(drive.remove.mock.calls.map(([id]) => id).sort()).toEqual(['fa', 'fb']);
    const uploadedAt = drive.upload.mock.invocationCallOrder[0] ?? Infinity;
    for (const at of drive.remove.mock.invocationCallOrder) expect(at).toBeGreaterThan(uploadedAt);
  });

  it('keeps the one downloaded file that already holds the merged record and removes the others', async () => {
    const a = rec('d1', { devA: 1 }, 'older');
    const merged = rec('d1', { devA: 2 }, 'newer');
    const { store, rows } = fakeStore([]);
    const drive = fakeDrive([{ file: remoteOf(a, 'fa'), record: a }, { file: remoteOf(merged, 'fb'), record: merged }]);
    await syncDrafts(store, drive, settleOn(merged), now, newId);
    expect(rows.get('d1')).toEqual(merged);
    expect(drive.upload).not.toHaveBeenCalled();
    expect(drive.remove.mock.calls).toEqual([['fa']]);
  });

  it('among several files that hold the merged record keeps the one with the smallest file id', async () => {
    const merged = rec('d1', { devA: 2 }, 'same');
    const { store } = fakeStore([merged]);
    const drive = fakeDrive([
      { file: remoteOf(merged, 'f3'), record: merged },
      { file: remoteOf(merged, 'f1'), record: merged },
      { file: remoteOf(merged, 'f2'), record: merged },
    ]);
    await syncDrafts(store, drive, settleOn(merged), now, newId);
    expect(drive.upload).not.toHaveBeenCalled();
    expect(drive.remove.mock.calls.map(([id]) => id).sort()).toEqual(['f2', 'f3']);
  });

  it('removes only the files it downloaded, never one that appears later', async () => {
    const local = rec('d1', { devA: 2 }, 'local');
    const remote = rec('d1', { devA: 1 }, 'remote');
    const { store } = fakeStore([local]);
    const files = [{ file: remoteOf(remote, 'f1'), record: remote }];
    const drive = fakeDrive(files);
    // Another device uploads a file for d1 after this sync listed and downloaded.
    drive.download.mockImplementationOnce(async () => {
      files.push({ file: remoteOf(rec('d1', { devB: 1 }, 'late'), 'f0-late'), record: rec('d1', { devB: 1 }, 'late') });
      return remote;
    });
    await syncDrafts(store, drive, settleOn(local), now, newId);
    expect(drive.upload).toHaveBeenCalledWith(local);
    expect(drive.remove.mock.calls).toEqual([['f1']]);
  });

  // The losing edit must exist somewhere durable before the merged record replaces it.
  const conflict = () => {
    const local = rec('d1', { devA: 2 }, 'edit on device A');
    const remote = rec('d1', { devA: 1, devB: 1 }, 'edit on device B');
    const merged = rec('d1', { devA: 2, devB: 1 }, 'edit on device B');
    const copy = rec('copy-1', { 'copy-1': 1 }, 'edit on device A');
    return { local, remote, merged, copy };
  };

  it('stores the conflict copy locally before the merged record replaces the local one', async () => {
    const { local, remote, merged, copy } = conflict();
    const { store } = fakeStore([local]);
    const drive = fakeDrive([{ file: remoteOf(remote, 'f1'), record: remote }]);
    await syncDrafts(store, drive, settleOn(merged, copy), now, newId);
    const order = (id: string) => {
      const i = store.replaceIf.mock.calls.findIndex(([callId]) => callId === id);
      return store.replaceIf.mock.invocationCallOrder[i] ?? Infinity;
    };
    expect(order('copy-1')).toBeLessThan(order('d1'));
  });

  it('keeps the local record and both edits when storing the conflict copy fails', async () => {
    const { local, remote, merged, copy } = conflict();
    const { store, rows } = fakeStore([local]);
    const base = store.replaceIf.getMockImplementation();
    store.replaceIf.mockImplementation(async (id, expected, next) => {
      if (id === 'copy-1') throw new Error('disk full');
      return (await base?.(id, expected, next)) ?? false;
    });
    const drive = fakeDrive([{ file: remoteOf(remote, 'f1'), record: remote }]);
    await syncDrafts(store, drive, settleOn(merged, copy), now, newId).catch(() => undefined);
    expect(rows.get('d1')).toEqual(local);
    expect(drive.upload).not.toHaveBeenCalled();
    expect(drive.remove).not.toHaveBeenCalled();
  });

  it('keeps the local record when the signal is aborted right after the conflict copy is stored', async () => {
    const { local, remote, merged, copy } = conflict();
    const { store, rows } = fakeStore([local]);
    const controller = new AbortController();
    const base = store.replaceIf.getMockImplementation();
    store.replaceIf.mockImplementation(async (id, expected, next) => {
      const ok = (await base?.(id, expected, next)) ?? false;
      if (id === 'copy-1') controller.abort();
      return ok;
    });
    const drive = fakeDrive([{ file: remoteOf(remote, 'f1'), record: remote }]);
    await syncDrafts(store, drive, settleOn(merged, copy), now, newId, { signal: controller.signal });
    expect(rows.get('d1')).toEqual(local);
    expect(rows.get('copy-1')).toEqual(copy);
    expect(drive.upload).not.toHaveBeenCalled();
  });

  it('uploads the conflict copy before the merged record, and removes the file that held the losing edit last', async () => {
    // Device A's edit wins; the losing edit of device B is only in file f1 on Drive.
    const local = rec('d1', { devA: 2 }, 'edit on device A');
    const remote = rec('d1', { devA: 1, devB: 1 }, 'edit on device B');
    const merged = rec('d1', { devA: 2, devB: 1 }, 'edit on device A');
    const copy = rec('copy-1', { 'copy-1': 1 }, 'edit on device B');
    const { store } = fakeStore([local]);
    const drive = fakeDrive([{ file: remoteOf(remote, 'f1'), record: remote }]);
    await syncDrafts(store, drive, settleOn(merged, copy), now, newId);
    const order = (r: DraftRecord) => {
      const i = drive.upload.mock.calls.findIndex(([u]) => u === r);
      return i < 0 ? Infinity : (drive.upload.mock.invocationCallOrder[i] ?? Infinity);
    };
    expect(drive.upload).toHaveBeenCalledWith(merged);
    expect(drive.upload).toHaveBeenCalledWith(copy);
    expect(order(copy)).toBeLessThan(order(merged));
    expect(drive.remove.mock.calls).toEqual([['f1']]);
    expect(drive.remove.mock.invocationCallOrder[0]).toBeGreaterThan(order(merged));
  });

  it('stores the merged record locally before any upload, and uploads nothing when replaceIf is false', async () => {
    const { local, remote, merged, copy } = conflict();
    const { store } = fakeStore([local]);
    const drive = fakeDrive([{ file: remoteOf(remote, 'f1'), record: remote }]);
    await syncDrafts(store, drive, settleOn(merged, copy), now, newId);
    const replacedAt = store.replaceIf.mock.invocationCallOrder[store.replaceIf.mock.calls.findIndex(([id]) => id === 'd1')] ?? Infinity;
    for (const at of drive.upload.mock.invocationCallOrder) expect(at).toBeGreaterThan(replacedAt);
  });

  it('keeps both duplicate files when the merged upload fails', async () => {
    const a = rec('d1', { devA: 1 }, 'from device A');
    const b = rec('d1', { devB: 1 }, 'from device B');
    const merged = rec('d1', { devA: 1, devB: 1 }, 'from device B');
    const { store } = fakeStore([]);
    const drive = fakeDrive([{ file: remoteOf(a, 'fa'), record: a }, { file: remoteOf(b, 'fb'), record: b }]);
    drive.upload.mockRejectedValue(new Error('upload failed'));
    await syncDrafts(store, drive, settleOn(merged), now, newId).catch(() => undefined);
    expect(drive.remove).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Two devices, one shared Drive. Files are immutable: upload creates a file with a new id, remove deletes one.
// A scheduler lets exactly one device take its next store or Drive step at a time, so a pattern of 'A'/'B' picks an
// interleaving. Every edit carries a unique body text; at the end every text must still exist and both stores must
// be equal.

type Dev = 'A' | 'B';
const T0 = '2026-12-01T10:00:00.000Z';

const sharedDrive = () => {
  let seq = 0;
  const files = new Map<string, DraftRecord>();
  // Texts of edits that must never vanish from Drive once a file holds them; `lost` collects violations.
  const tracked: string[] = [];
  const lost: string[] = [];
  const add = (r: DraftRecord) => {
    seq += 1;
    const fileId = `file-${String(seq).padStart(4, '0')}`;
    files.set(fileId, structuredClone(r));
    return remoteOf(r, fileId);
  };
  return { files, add, tracked, lost };
};

const honestStore = (initial: DraftRecord[]) => {
  const rows = new Map(initial.map((r) => [r.meta.id, structuredClone(r)]));
  return { rows };
};

class Crash extends Error {}
// Conflict copy ids stay unique across every sync of a test file.
let copySeq = 0;

/**
 * Wraps a device's store and its view of the shared Drive. Every call first waits for its turn; `writesLeft` (when
 * set) crashes the device after that many writes (the write itself completes).
 */
const device = (
  dev: Dev,
  rows: Map<string, DraftRecord>,
  shared: ReturnType<typeof sharedDrive>,
  gate: (dev: Dev) => Promise<void>,
  limit: { writesLeft: number | null } = { writesLeft: null },
) => {
  let dead = false;
  const step = async () => {
    if (dead) throw new Crash('crashed');
    await gate(dev);
    if (dead) throw new Crash('crashed');
  };
  const wrote = () => {
    if (limit.writesLeft === null) return;
    limit.writesLeft -= 1;
    if (limit.writesLeft <= 0) dead = true;
  };
  const store: DraftStore = {
    list: async () => { await step(); return [...rows.values()].map((r) => structuredClone(r.meta)); },
    get: async (id) => { await step(); const r = rows.get(id); return r ? structuredClone(r) : null; },
    all: async () => { await step(); return [...rows.values()].map((r) => structuredClone(r)); },
    put: async (r) => {
      await step();
      if (rows.has(r.meta.id)) throw new Error('exists');
      rows.set(r.meta.id, structuredClone(r));
      wrote();
    },
    replaceIf: async (id, expected, next) => {
      await step();
      const cur = rows.get(id) ?? null;
      const ok = expected === null ? cur === null : cur !== null && sameVector(cur.meta.versions, expected);
      if (ok) { rows.set(id, structuredClone(next)); wrote(); }
      return ok;
    },
    remove: async () => { throw new Error('sync never removes a local draft'); },
  };
  const drive: DriveApi = {
    listRemote: async () => {
      await step();
      return [...shared.files.entries()].map(([fileId, r]) => remoteOf(r, fileId));
    },
    download: async (fileId) => {
      await step();
      const r = shared.files.get(fileId);
      return r ? structuredClone(r) : null; // a file that is gone downloads as null (404)
    },
    upload: async (r) => { await step(); const f = shared.add(r); wrote(); return f; },
    remove: async (fileId) => {
      await step();
      const onDrive = () => new Set([...shared.files.values()].filter((r) => !r.meta.deleted).map((r) => String(r.body.text)));
      const before = onDrive();
      shared.files.delete(fileId);
      const after = onDrive();
      for (const t of shared.tracked) if (before.has(t) && !after.has(t)) shared.lost.push(`${dev} removed ${fileId}: ${t}`);
      wrote();
    },
    accountEmail: async () => 'advocate@example.com',
  };
  return { store, drive, newId: () => `${dev}-copy-${(copySeq += 1)}` };
};

/** Lets one waiting device go at a time, in the order the pattern names (the other one when only it is waiting). */
const scheduler = (pattern: Dev[]) => {
  const waiting = new Map<Dev, () => void>();
  const running = new Set<Dev>();
  let i = 0;
  const pump = () => {
    if (waiting.size === 0 || ![...running].every((d) => waiting.has(d))) return;
    const want = pattern[i % Math.max(pattern.length, 1)] ?? 'A';
    i += 1;
    const pick: Dev = waiting.has(want) ? want : want === 'A' ? 'B' : 'A';
    const go = waiting.get(pick);
    waiting.delete(pick);
    go?.();
  };
  return {
    start: (d: Dev) => running.add(d),
    gate: (d: Dev) => new Promise<void>((resolve) => { waiting.set(d, resolve); pump(); }),
    finish: (d: Dev) => { running.delete(d); pump(); },
  };
};

const free = async () => undefined;
const clock = () => '2026-12-12T10:00:00.000Z';

const edit = (r: DraftRecord, dev: Dev, text: string, at: string): DraftRecord => ({
  ...r, meta: bumpVersion(r.meta, dev, at), body: { text },
});

/** Both devices synced d1 at {A:1}; then each edits it offline and each creates a new draft. */
const scenario = () => {
  const base = rec('d1', { A: 1 }, 'base');
  const shared = sharedDrive();
  shared.add(base);
  shared.tracked.push('edit on A', 'edit on B', 'new on A', 'new on B');
  const a = honestStore([edit(base, 'A', 'edit on A', '2026-12-02T10:00:00.000Z'), { ...rec('nA', { A: 1 }, 'new on A') }]);
  const b = honestStore([edit(base, 'B', 'edit on B', '2026-12-03T10:00:00.000Z'), { ...rec('nB', { B: 1 }, 'new on B') }]);
  return { shared, a, b, texts: ['edit on A', 'edit on B', 'new on A', 'new on B'] };
};

/** Syncs A then B, sequentially, until a full round changes nothing anywhere. */
const settle = async (s: ReturnType<typeof scenario>) => {
  const snapshot = () => JSON.stringify([[...s.a.rows], [...s.b.rows], [...s.shared.files]]);
  for (let round = 0; round < 10; round += 1) {
    const before = snapshot();
    for (const [dev, rows] of [['A', s.a.rows], ['B', s.b.rows]] as const) {
      const d = device(dev, rows, s.shared, free);
      await syncDrafts(d.store, d.drive, mergeDrafts, clock, d.newId);
    }
    if (snapshot() === before) return;
  }
  throw new Error('sync did not become quiet');
};

const texts = (rows: Map<string, DraftRecord>) =>
  [...rows.values()].filter((r) => !r.meta.deleted).map((r) => String(r.body.text));

const checkNothingLost = (s: ReturnType<typeof scenario>) => {
  // The only Drive copy of an edit never disappeared, at any point of any run.
  expect(s.shared.lost).toEqual([]);
  expect([...s.a.rows.entries()].sort()).toEqual([...s.b.rows.entries()].sort());
  for (const t of s.texts) expect(texts(s.a.rows)).toContain(t);
  // Duplicates are cleaned up: one Drive file per draft, holding exactly the local record.
  const byDraft = new Map<string, DraftRecord[]>();
  for (const r of s.shared.files.values()) byDraft.set(r.meta.id, [...(byDraft.get(r.meta.id) ?? []), r]);
  expect([...byDraft.keys()].sort()).toEqual([...s.a.rows.keys()].sort());
  for (const [id, files] of byDraft) expect(files).toEqual([s.a.rows.get(id)]);
};

// Deterministic pseudo-random interleavings plus the plain ones.
const patterns = (): Dev[][] => {
  const out: Dev[][] = [['A'], ['B'], ['A', 'B'], ['B', 'A'], ['A', 'A', 'B'], ['B', 'B', 'A']];
  for (let k = 1; k < 40; k += 1) out.push([...Array<Dev>(k).fill('A'), 'B']);
  for (let k = 1; k < 40; k += 1) out.push([...Array<Dev>(k).fill('B'), 'A']);
  let x = 12345;
  for (let n = 0; n < 60; n += 1) {
    const p: Dev[] = [];
    for (let j = 0; j < 200; j += 1) {
      x = (x * 1103515245 + 12345) % 2147483648;
      p.push(x % 2 === 0 ? 'A' : 'B');
    }
    out.push(p);
  }
  return out;
};

describe('syncDrafts with two devices and one shared Drive', () => {
  it('keeps v4 when a second device edits the losing r4 before seeing the conflict', async () => {
    const shared = sharedDrive();
    const r4 = rec('X', { d: 4 }, 'r4');
    shared.add(r4);
    shared.tracked.push('v4', 'r4', 'r4 edited');
    const a = honestStore([rec('X', { d: 4 }, 'v4')]);
    const b = honestStore([r4]);
    const first = device('A', a.rows, shared, free);
    await syncDrafts(first.store, first.drive, mergeDrafts, clock, first.newId);
    expect(a.rows.get('X')?.body.text).toBe('v4');
    expect(texts(shared.files).sort()).toEqual(['r4', 'v4']);

    b.rows.set('X', { ...r4, meta: bumpVersion(r4.meta, 'b', clock()), body: { text: 'r4 edited' } });
    const second = device('B', b.rows, shared, free);
    const report = await syncDrafts(second.store, second.drive, mergeDrafts, clock, second.newId);
    expect(report.conflictCopies).toHaveLength(1);
    expect(b.rows.get(report.conflictCopies[0]!)?.body.text).toBe('v4');
    const s = { shared, a, b, texts: shared.tracked };
    await settle(s);
    checkNothingLost(s);
  });

  it('pairs A and B before the intervening C can hide B, with or without A stored locally', async () => {
    for (const local of [false, true]) {
      const shared = sharedDrive();
      const first = rec('X', { a: 1 }, 'A');
      if (!local) shared.add(first);
      shared.add(rec('X', { c: 1 }, 'C'));
      shared.add(rec('X', { a: 1 }, 'B'));
      shared.tracked.push('A', 'B', 'C');
      const s = { shared, a: honestStore(local ? [first] : []), b: honestStore([]), texts: shared.tracked };
      await settle(s);
      checkNothingLost(s);
      expect(texts(shared.files).sort()).toEqual(['A', 'B', 'C']);
      const versions = s.a.rows.get('X')?.meta.versions;
      expect(versions).toMatchObject({ a: 1, c: 1 });
      expect(Object.keys(versions ?? {}).filter((key) => key.startsWith('m:'))).toHaveLength(1);
    }
  });

  it('folds three equal vectors local first, carries both pair entries, and writes nothing on the next sync', async () => {
    const local = rec('X', { a: 1, d: 2 }, 'alpha');
    const first = rec('X', { d: 2, a: 1 }, 'beta');
    const last = rec('X', { a: 1, d: 2 }, 'gamma');
    const shared = sharedDrive();
    shared.add(first);
    shared.add(last);
    shared.tracked.push('alpha', 'beta', 'gamma');
    const s = { shared, a: honestStore([local]), b: honestStore([]), texts: shared.tracked };
    const d = device('A', s.a.rows, shared, free);
    const list = d.drive.listRemote;
    d.drive.listRemote = async () => (await list()).reverse();
    const report = await syncDrafts(d.store, d.drive, mergeDrafts, clock, d.newId);
    expect(report.conflictCopies).toHaveLength(2);
    expect(report.uploaded).toBe(3);
    expect(texts(s.a.rows).sort()).toEqual(s.texts);
    expect(texts(shared.files).sort()).toEqual(s.texts);
    // Beta wins the first pair. Its original vector must face gamma, not the augmented one.
    const ab = mergeDrafts(local, first, clock(), newId).record;
    const bc = mergeDrafts(first, last, clock(), newId).record;
    const merged = s.a.rows.get('X');
    if (!merged || !ab || !bc) throw new Error('missing winner');
    expect(merged.body).toEqual(last.body);
    expect(merged.meta.versions).toEqual({ ...ab.meta.versions, ...bc.meta.versions });
    expect(merged.meta.revision).toBe(5);
    expect(validateMeta(merged.meta)).toEqual([]);
    const replace = vi.spyOn(d.store, 'replaceIf');
    const upload = vi.spyOn(d.drive, 'upload');
    const remove = vi.spyOn(d.drive, 'remove');
    expect(await syncDrafts(d.store, d.drive, mergeDrafts, clock, d.newId))
      .toEqual({ uploaded: 0, downloaded: 0, conflictCopies: [] });
    expect(replace).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    await settle(s);
    checkNothingLost(s);
  });

  it('loses nothing in any interleaving of two concurrent syncs, and both sides end equal', async () => {
    for (const pattern of patterns()) {
      const s = scenario();
      const sched = scheduler(pattern);
      const run = (dev: Dev, rows: Map<string, DraftRecord>) => {
        const d = device(dev, rows, s.shared, sched.gate);
        sched.start(dev);
        return syncDrafts(d.store, d.drive, mergeDrafts, clock, d.newId)
          .catch(() => undefined) // a file removed by the other device is retried by the next sync
          .finally(() => sched.finish(dev));
      };
      await Promise.all([run('A', s.a.rows), run('B', s.b.rows)]);
      // Right after the concurrent run every edit already exists somewhere.
      const everywhere = [...texts(s.a.rows), ...texts(s.b.rows), ...[...s.shared.files.values()].map((r) => String(r.body.text))];
      for (const t of s.texts) expect(everywhere, `pattern ${pattern.join('')}`).toContain(t);
      await settle(s);
      checkNothingLost(s);
    }
  });

  it('loses nothing when a device stops after any single write', async () => {
    // Count the writes of an uninterrupted first sync of device A.
    const probe = scenario();
    const counter = { writesLeft: Number.MAX_SAFE_INTEGER };
    const pd = device('A', probe.a.rows, probe.shared, free, counter);
    await syncDrafts(pd.store, pd.drive, mergeDrafts, clock, pd.newId);
    const total = Number.MAX_SAFE_INTEGER - counter.writesLeft;
    expect(total).toBeGreaterThan(2);
    for (const dev of ['A', 'B'] as const) {
      for (let k = 1; k <= total; k += 1) {
        const s = scenario();
        const rows = dev === 'A' ? s.a.rows : s.b.rows;
        const d = device(dev, rows, s.shared, free, { writesLeft: k });
        await syncDrafts(d.store, d.drive, mergeDrafts, clock, d.newId).catch(() => undefined);
        const everywhere = [...texts(s.a.rows), ...texts(s.b.rows), ...[...s.shared.files.values()].map((r) => String(r.body.text))];
        for (const t of s.texts) expect(everywhere, `${dev} stopped after write ${k}`).toContain(t);
        await settle(s);
        checkNothingLost(s);
      }
    }
  });

  it('loses nothing when a device stops after any single write and the other device syncs next', async () => {
    const probe = scenario();
    const counter = { writesLeft: Number.MAX_SAFE_INTEGER };
    const pd = device('A', probe.a.rows, probe.shared, free, counter);
    await syncDrafts(pd.store, pd.drive, mergeDrafts, clock, pd.newId);
    const total = Number.MAX_SAFE_INTEGER - counter.writesLeft;
    for (const dev of ['A', 'B'] as const) {
      for (let k = 1; k <= total; k += 1) {
        const s = scenario();
        const [stopped, other] = dev === 'A' ? [s.a.rows, s.b.rows] : [s.b.rows, s.a.rows];
        const d = device(dev, stopped, s.shared, free, { writesLeft: k });
        await syncDrafts(d.store, d.drive, mergeDrafts, clock, d.newId).catch(() => undefined);
        const o = device(dev === 'A' ? 'B' : 'A', other, s.shared, free);
        await syncDrafts(o.store, o.drive, mergeDrafts, clock, o.newId);
        // The stopped device runs again before anything else happens.
        const again = device(dev, stopped, s.shared, free);
        await syncDrafts(again.store, again.drive, mergeDrafts, clock, again.newId);
        expect(s.shared.lost, `${dev} stopped after write ${k}`).toEqual([]);
        await settle(s);
        checkNothingLost(s);
      }
    }
  });

  it('a stop after the merged record and the conflict copy are stored, before any upload, loses nothing on Drive', async () => {
    // The sequence that once lost an edit. B's edit is older, so it loses on A and becomes A's conflict copy.
    const setup = () => {
      const s = scenario();
      s.b.rows.set('d1', edit(rec('d1', { A: 1 }, 'base'), 'B', 'edit on B', '2026-12-01T12:00:00.000Z'));
      return s;
    };
    let found = 0;
    for (const otherFirst of [false, true]) {
      for (let k = 1; k <= 8; k += 1) {
        const s = setup();
        const b = device('B', s.b.rows, s.shared, free);
        await syncDrafts(b.store, b.drive, mergeDrafts, clock, b.newId);
        const filesBefore = JSON.stringify([...s.shared.files]);
        const d = device('A', s.a.rows, s.shared, free, { writesLeft: k });
        await syncDrafts(d.store, d.drive, mergeDrafts, clock, d.newId).catch(() => undefined);
        const copies = [...s.a.rows.values()].filter((r) => r.meta.title.endsWith('(conflict copy)'));
        const merged = s.a.rows.get('d1');
        if (copies.length === 0 || merged?.meta.versions.B !== 1 || JSON.stringify([...s.shared.files]) !== filesBefore) continue;
        found += 1;
        // Now B's edit is on Drive only in B's file, and A holds it in a local conflict copy that has no file.
        expect(copies.map((c) => c.body.text)).toContain('edit on B');
        if (otherFirst) {
          const b2 = device('B', s.b.rows, s.shared, free);
          await syncDrafts(b2.store, b2.drive, mergeDrafts, clock, b2.newId);
        }
        const a2 = device('A', s.a.rows, s.shared, free);
        await syncDrafts(a2.store, a2.drive, mergeDrafts, clock, a2.newId);
        const onDrive = [...s.shared.files.values()].map((r) => String(r.body.text));
        expect(onDrive).toContain('edit on B');
        expect(s.shared.lost).toEqual([]);
        await settle(s);
        checkNothingLost(s);
      }
    }
    expect(found).toBeGreaterThanOrEqual(2);
  });

  it('cleans up duplicate files of one draft left by two devices', async () => {
    const shared = sharedDrive();
    const r = rec('d1', { A: 1 }, 'same');
    shared.add(r);
    shared.add(r);
    shared.add(edit(r, 'B', 'later', T0));
    const s = { shared, a: honestStore([]), b: honestStore([]), texts: ['later'] };
    await settle(s);
    checkNothingLost(s);
    expect(shared.files.size).toBe(1);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// One draft, several concurrent records of it, local and downloaded together. A record may be dropped only when one
// ORIGINAL record of the set (as read, not a merge result) holds the same record or is really ahead of it.

const reallyAhead = (a: DraftRecord, b: DraftRecord): boolean =>
  Object.keys({ ...a.meta.versions, ...b.meta.versions }).every((k) => (a.meta.versions[k] ?? 0) >= (b.meta.versions[k] ?? 0)) &&
  !sameVector(a.meta.versions, b.meta.versions);

const identical = (a: DraftRecord, b: DraftRecord): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * The records the rule lets survive: no other original holds the same record, and one is really ahead only of a
 * record that shares its counts with no different text of this set (a possible double copy).
 */
const survivors = (records: DraftRecord[]): DraftRecord[] => {
  const contested = (record: DraftRecord): boolean =>
    records.some(
      (other) => other !== record && sameVector(other.meta.versions, record.meta.versions) && !identical(other, record),
    );
  const kept: DraftRecord[] = [];
  for (const record of records) {
    if (kept.some((earlier) => identical(earlier, record))) continue;
    if (!contested(record) && records.some((other) => other !== record && reallyAhead(other, record))) continue;
    kept.push(record);
  }
  return kept;
};

const liveTexts = (rows: Map<string, DraftRecord>): string[] =>
  [...rows.values()].filter((r) => !r.meta.deleted).map((r) => String(r.body.text)).sort();

/** The texts a fake Drive holds after a run: the files it lists are the ones left, uploads and removals included. */
const driveTexts = (files: { file: RemoteDraftFile; record: DraftRecord }[]): string[] =>
  files.map(({ record }) => String(record.body.text)).sort();

describe('one draft with several concurrent records', () => {
  it('keeps both edits when two versions share the same counts', async () => {
    // After a browser profile is rolled back two texts carry the same {device: 4}, and a third record {device: 5}
    // is numerically ahead of both. Nothing says that third record ever saw either text, so neither may be dropped.
    const all = () => [rec('d1', { device: 4 }, 'note A'), rec('d1', { device: 4 }, 'note B'), rec('d1', { device: 5 }, 'note C')];
    const everyText = ['note A', 'note B', 'note C'];

    for (const localIndex of [0, 1, 2]) {
      for (const reversed of [false, true]) {
        const records = all();
        const local = records[localIndex]!;
        const others = records.filter((_, i) => i !== localIndex);
        if (reversed) others.reverse();
        const files = others.map((record, i) => ({ file: remoteOf(record, `f${i + 1}`), record }));
        const { store, rows } = fakeStore([local]);
        const drive = fakeDrive(files);
        let seq = 0;
        const where = `local ${localIndex}, reversed ${reversed}`;
        const report = await syncDrafts(store, drive, mergeDrafts, now, () => `shared-${(seq += 1)}`);
        // Every text that may not be dropped still exists, locally and on Drive.
        expect(liveTexts(rows), where).toEqual(everyText);
        expect(driveTexts(files), where).toEqual(everyText);
        // The equal pair meets first and makes one copy; the record that was ahead meets the result, which
        // keeps the third text as its own copy.
        expect(report.conflictCopies, where).toHaveLength(2);
        // A second sync over the same files changes nothing.
        const before = JSON.stringify([...rows]);
        const again = await syncDrafts(store, drive, mergeDrafts, now, () => `shared-${(seq += 1)}`);
        expect(again.conflictCopies, where).toEqual([]);
        expect(liveTexts(rows), where).toEqual(everyText);
        expect(JSON.stringify([...rows]), where).toBe(before);
      }
    }

    // Two devices that meet the same set end equal, every text stays on Drive, and a second sync changes nothing.
    for (const localIndex of [0, 1, 2]) {
      const records = all();
      const shared = sharedDrive();
      for (const record of records) shared.add(record);
      shared.tracked.push(...everyText);
      const a = honestStore([records[localIndex]!]);
      const b = honestStore([records[(localIndex + 1) % 3]!]);
      const runOn = async (dev: Dev, rows: Map<string, DraftRecord>) => {
        const d = device(dev, rows, shared, free);
        return syncDrafts(d.store, d.drive, mergeDrafts, clock, d.newId);
      };
      const where = `local ${localIndex}`;
      await runOn('A', a.rows);
      await runOn('B', b.rows);
      await runOn('A', a.rows);
      await runOn('B', b.rows);
      checkNothingLost({ shared, a, b, texts: everyText });
      expect(texts(b.rows).sort(), where).toEqual(everyText);
      for (const [dev, rows] of [['A', a.rows], ['B', b.rows]] as const) {
        const before = JSON.stringify([...rows]);
        const report = await runOn(dev, rows);
        expect(report, `${where}, second sync on ${dev}`).toEqual({ uploaded: 0, downloaded: 0, conflictCopies: [] });
        expect(JSON.stringify([...rows]), `${where}, second sync on ${dev}`).toBe(before);
      }
    }
  });

  it('keeps the local record and two concurrent Drive records in every order', async () => {
    const all = () => [rec('d1', { a: 2 }, 'note A'), rec('d1', { b: 2 }, 'note B'), rec('d1', { a: 1, b: 1 }, 'note C')];
    for (const localIndex of [0, 1, 2]) {
      for (const reversed of [false, true]) {
        const records = all();
        const local = records[localIndex]!;
        const others = records.filter((_, i) => i !== localIndex);
        if (reversed) others.reverse();
        const files = others.map((record, i) => ({ file: remoteOf(record, `f${i + 1}`), record }));
        const { store, rows } = fakeStore([local]);
        const drive = fakeDrive(files);
        let seq = 0;
        const report = await syncDrafts(store, drive, mergeDrafts, now, () => `copy-${(seq += 1)}`);
        const where = `local ${localIndex}, reversed ${reversed}`;
        expect(liveTexts(rows), where).toEqual(['note A', 'note B', 'note C']);
        expect(report.conflictCopies, where).toHaveLength(2);
        // The winner ends level with every device of all three records.
        expect(rows.get('d1')?.meta.versions, where).toEqual({ a: 2, b: 2 });
        const before = JSON.stringify([...rows]);
        const again = await syncDrafts(store, drive, mergeDrafts, now, () => `copy-${(seq += 1)}`);
        expect(again.conflictCopies, where).toEqual([]);
        expect(JSON.stringify([...rows]), where).toBe(before);
      }
    }
  });

  it('keeps every record that no other original is ahead of, for 2 to 6 records on 4 devices, tombstones included', async () => {
    const devices = ['dev1', 'dev2', 'dev3', 'dev4'];
    const times = ['2026-12-02T10:00:00.000Z', '2026-12-03T10:00:00.000Z', '2026-12-04T10:00:00.000Z'];
    let seed = 20261213;
    let sharedCountTrials = 0;
    let liveTrials = 0;
    let multiTrials = 0;
    const nextInt = (n: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    for (let trial = 0; trial < 60; trial += 1) {
      const count = 2 + nextInt(5);
      const records: DraftRecord[] = [];
      for (let i = 0; i < count; i += 1) {
        if (i > 0 && nextInt(6) === 0) {
          // The same file uploaded twice: the same record, not a second version.
          records.push(structuredClone(records[nextInt(i)]!));
          continue;
        }
        if (i > 0 && nextInt(5) === 0) {
          // A rolled-back profile or two writers sharing a device id: the same counts, a different text.
          // Nothing says a record with higher counts ever saw this one, so it may never be dropped.
          const twin = records[nextInt(i)]!;
          const record = rec('X', { ...twin.meta.versions }, `text ${i}`);
          record.meta.deleted = twin.meta.deleted;
          record.meta.updatedAt = times[nextInt(3)]!;
          records.push(record);
          continue;
        }
        const versions: Record<string, number> = {};
        for (const device of devices) {
          const saved = nextInt(3);
          if (saved > 0) versions[device] = saved;
        }
        if (Object.keys(versions).length === 0) versions[devices[nextInt(4)]!] = 1;
        const record = rec('X', versions, `text ${i}`);
        record.meta.deleted = nextInt(3) === 0;
        record.meta.updatedAt = times[nextInt(3)]!;
        records.push(record);
      }
      const survived = survivors(records);
      const expected = survived.filter((r) => !r.meta.deleted).map((r) => String(r.body.text)).sort();
      if (expected.length >= 2) multiTrials += 1;
      // The seeded sets must really exercise the rule: some records share counts without sharing text.
      const sharesCounts = records.some((record) =>
        records.some((other) => other !== record && sameVector(other.meta.versions, record.meta.versions) && !identical(other, record)),
      );
      if (sharesCounts) sharedCountTrials += 1;
      if (records.some((record) => !record.meta.deleted)) liveTrials += 1;

      for (let localIndex = 0; localIndex < count; localIndex += 1) {
        for (const reversed of [false, true]) {
          const local = records[localIndex]!;
          const others = records.filter((_, i) => i !== localIndex);
          if (reversed) others.reverse();
          const files = others.map((record, i) => ({ file: remoteOf(record, `f${String(i).padStart(2, '0')}`), record }));
          const { store, rows } = fakeStore([local]);
          const drive = fakeDrive(files);
          let seq = 0;
          await syncDrafts(store, drive, mergeDrafts, now, () => `trial-${trial}-copy-${(seq += 1)}`);
          expect(liveTexts(rows), `trial ${trial} local ${localIndex} reversed ${reversed}`).toEqual(expected);
        }
      }

      // Two devices that meet the same set end equal, and a further sync changes nothing.
      const shared = sharedDrive();
      for (const record of records) shared.add(record);
      const a = honestStore([records[0]!]);
      const b = honestStore([]);
      const runOn = async (dev: Dev, rows: Map<string, DraftRecord>) => {
        const d = device(dev, rows, shared, free);
        return syncDrafts(d.store, d.drive, mergeDrafts, clock, d.newId);
      };
      await runOn('A', a.rows);
      await runOn('B', b.rows);
      await runOn('A', a.rows);
      await runOn('B', b.rows);
      const quiet = async (dev: Dev, rows: Map<string, DraftRecord>) => {
        const before = JSON.stringify([...rows]);
        const report = await runOn(dev, rows);
        expect(report, `trial ${trial} second sync on ${dev}`).toEqual({ uploaded: 0, downloaded: 0, conflictCopies: [] });
        expect(JSON.stringify([...rows]), `trial ${trial} second sync on ${dev}`).toBe(before);
      };
      await quiet('A', a.rows);
      await quiet('B', b.rows);
      expect([...a.rows.entries()].sort(), `trial ${trial} devices agree`).toEqual([...b.rows.entries()].sort());
      expect(texts(a.rows).sort(), `trial ${trial} on device A`).toEqual(expected);
    }
    // The seeded sets really exercised the rule, so the checks above mean something.
    expect(sharedCountTrials, 'trials whose records share counts but not text').toBeGreaterThan(0);
    expect(liveTrials, 'trials with a live record').toBeGreaterThan(0);
    expect(multiTrials, 'trials keeping two live records').toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// A browser profile that exists twice: one device id, two stores. A device's own counter in Drive is never ahead of
// its own local record, unless the profile was copied or rolled back. When it is, the local record is contested and
// may not be dropped for that alone: it meets the others as a concurrent record and survives as the winner or as a
// conflict copy, also against a tombstone. A normal second tab, whose save the store already holds, never is.

const SHARED = 'shared-device';

/** The record with its own stamp, so a test can order two saves. */
const stamped = (r: DraftRecord, when: string): DraftRecord => ({ ...r, meta: { ...r.meta, updatedAt: when } });

const driveTextsOf = (s: ReturnType<typeof sharedDrive>): string[] =>
  [...s.files.values()].filter((r) => !r.meta.deleted).map((r) => String(r.body.text)).sort();

const syncAs = async (
  dev: Dev,
  rows: Map<string, DraftRecord>,
  shared: ReturnType<typeof sharedDrive>,
  deviceId: string,
  limit: { writesLeft: number | null } = { writesLeft: null },
) => {
  const d = device(dev, rows, shared, free, limit);
  return syncDrafts(d.store, d.drive, mergeDrafts, clock, d.newId, { deviceId });
};

/** One more run of the copy of the profile that is quiet: it changes nothing and copies nothing. */
const quietAs = async (dev: Dev, rows: Map<string, DraftRecord>, shared: ReturnType<typeof sharedDrive>, deviceId: string) => {
  const before = JSON.stringify([...rows]);
  const report = await syncAs(dev, rows, shared, deviceId);
  expect(report).toEqual({ uploaded: 0, downloaded: 0, conflictCopies: [] });
  expect(JSON.stringify([...rows])).toBe(before);
};

describe('a browser profile that exists twice', () => {
  it('keeps the local edit the other copy of the profile saved past', async () => {
    // Both copies of the profile were at {shared-device: 4}. A saved its own note and went on to 5 and synced; B came
    // back with its own 4. Drive holds only A's later record, so B's note must not be dropped as merely behind.
    const shared = sharedDrive();
    const aNote = stamped(rec('D', { [SHARED]: 5 }, 'note from A'), '2026-12-04T10:00:00.000Z');
    shared.add(aNote);
    shared.tracked.push('note from A', 'note from B');
    const a = honestStore([aNote]);
    const b = honestStore([stamped(rec('D', { [SHARED]: 4 }, 'note from B'), '2026-12-02T10:00:00.000Z')]);

    const report = await syncAs('B', b.rows, shared, SHARED);
    // A's note is the later save, so it wins the draft; B's note is kept as one copy, once.
    expect(report.conflictCopies).toHaveLength(1);
    expect(b.rows.get('D')?.body.text).toBe('note from A');
    expect(b.rows.get(report.conflictCopies[0]!)?.body.text).toBe('note from B');
    expect(driveTextsOf(shared)).toEqual(['note from A', 'note from B']);

    // The machine that saved past it ends with the same drafts, and neither changes anything afterwards.
    await syncAs('A', a.rows, shared, SHARED);
    expect([...a.rows.entries()].sort()).toEqual([...b.rows.entries()].sort());
    await quietAs('B', b.rows, shared, SHARED);
    await quietAs('A', a.rows, shared, SHARED);
  });

  it('keeps the local edit the other copy of the profile deleted past', async () => {
    const shared = sharedDrive();
    // A saved its note at 4, deleted the draft at 5 and synced; B's own 4 never reached Drive.
    const aLive = stamped(rec('D', { [SHARED]: 4 }, 'note from A'), '2026-12-02T10:00:00.000Z');
    const aTombstone: DraftRecord = {
      ...aLive,
      meta: { ...aLive.meta, versions: { [SHARED]: 5 }, revision: 5, deleted: true, updatedAt: '2026-12-04T10:00:00.000Z' },
    };
    shared.add(aTombstone);
    shared.tracked.push('note from B');
    const a = honestStore([aTombstone]);
    const b = honestStore([stamped(rec('D', { [SHARED]: 4 }, 'note from B'), '2026-12-03T10:00:00.000Z')]);

    const report = await syncAs('B', b.rows, shared, SHARED);
    // A deletion never beats an edit it has not seen: the note stands, and there is nothing to copy.
    expect(report.conflictCopies).toEqual([]);
    expect(b.rows.get('D')?.meta.deleted).toBe(false);
    expect(texts(b.rows)).toEqual(['note from B']);
    expect(driveTextsOf(shared)).toEqual(['note from B']);
    await quietAs('B', b.rows, shared, SHARED);

    // The machine that deleted it gets the note back and then changes nothing.
    await syncAs('A', a.rows, shared, SHARED);
    expect(texts(a.rows)).toEqual(['note from B']);
    expect([...a.rows.entries()].sort()).toEqual([...b.rows.entries()].sort());
    await quietAs('A', a.rows, shared, SHARED);
  });

  it('keeps the local edit when its own older file is still in Drive beside the later one', async () => {
    // B synced its note at 4. A, at 4 with another text, saved or deleted at 5 and uploaded, but lost its connection
    // before the clean-up, so B's old file is still there. That file is about to be removed: it protects nothing.
    for (const deleted of [false, true]) {
      const where = deleted ? 'deleted on A' : 'edited on A';
      const shared = sharedDrive();
      const bNote = stamped(rec('D', { [SHARED]: 4 }, 'note from B'), '2026-12-02T10:00:00.000Z');
      const later = stamped(rec('D', { [SHARED]: 5 }, 'note from A'), '2026-12-04T10:00:00.000Z');
      const aRecord: DraftRecord = { ...later, meta: { ...later.meta, deleted } };
      shared.add(bNote);
      shared.add(aRecord);
      const a = honestStore([aRecord]);
      const b = honestStore([bNote]);
      const expected = deleted ? ['note from B'] : ['note from A', 'note from B'];

      await syncAs('B', b.rows, shared, SHARED);
      expect(texts(b.rows).sort(), where).toEqual(expected);
      expect(driveTextsOf(shared), where).toEqual(expected);
      await syncAs('A', a.rows, shared, SHARED);
      expect([...a.rows.entries()].sort(), where).toEqual([...b.rows.entries()].sort());
      await quietAs('B', b.rows, shared, SHARED);
      await quietAs('A', a.rows, shared, SHARED);
    }
  });

  it('contests the local record only against a record that is ahead for its own device id', async () => {
    // The record in Drive is ahead for another device only: the local record is behind it, so it is dropped as before
    // and nothing is copied.
    const shared = sharedDrive();
    const otherDevice = stamped(rec('D', { [SHARED]: 4, other: 5 }, 'elsewhere'), '2026-12-04T10:00:00.000Z');
    shared.add(otherDevice);
    const rows = new Map([['D', stamped(rec('D', { [SHARED]: 4 }, 'here'), '2026-12-02T10:00:00.000Z')]]);
    const report = await syncAs('A', rows, shared, SHARED);
    expect(report.conflictCopies).toEqual([]);
    expect(texts(rows)).toEqual(['elsewhere']);
  });

  it('does not copy for a normal second tab: the check runs on the record the retry re-reads', async () => {
    // The other tab saves the same draft after the local record was read, so the replace is refused. The fresh record
    // is not behind its own device's count, so it must not be contested or copied.
    const stale = stamped(rec('D', { [SHARED]: 4 }, 'read before the other tab saved'), '2026-12-02T10:00:00.000Z');
    const fresh = stamped(rec('D', { [SHARED]: 6 }, 'typed in the other tab'), '2026-12-05T10:00:00.000Z');
    const remote = stamped(rec('D', { [SHARED]: 5, other: 2 }, 'saved on the other copy'), '2026-12-03T10:00:00.000Z');
    const merged = stamped(rec('D', { [SHARED]: 6, other: 2 }, 'typed in the other tab'), '2026-12-05T10:00:00.000Z');
    const { store, rows } = fakeStore([stale]);
    const base = store.replaceIf.getMockImplementation()!;
    store.replaceIf.mockImplementationOnce(async (id, expected, next) => {
      rows.set('D', fresh);
      return base(id, expected, next);
    });
    const seen: DraftRecord[] = [];
    const merge = vi.fn<MergeDraftsFn>((l, r) => {
      if (l !== null) seen.push(l);
      return { winner: 'local', record: l ?? r, conflictCopy: null };
    });
    const drive = fakeDrive([{ file: remoteOf(remote, 'f1'), record: remote }]);
    const report = await syncDrafts(store, drive, merge, now, newId, { deviceId: SHARED });
    // The record read first is the stale one; the retry meets the files with the fresh record as it is.
    expect(seen[0]).toEqual(stale);
    expect(Object.keys(seen[0]?.meta.versions ?? {})).toEqual([SHARED]);
    // The retry met the files with the fresh record as it is: its own count is not behind, so nothing contests it.
    expect(seen.at(-1)?.meta.versions).toEqual({ [SHARED]: 6 });
    expect(report.conflictCopies).toEqual([]);
    expect(rows.get('D')).toEqual(merged);
  });

  it('makes no copy in the ordinary one-device flow, with several saves, a deletion and syncs', async () => {
    const shared = sharedDrive();
    const rows = new Map<string, DraftRecord>();
    const run = async () => {
      const report = await syncAs('A', rows, shared, 'A');
      expect(report.conflictCopies).toEqual([]);
      return report;
    };
    const live = () => rows.get('D')!;

    rows.set('D', stamped(rec('D', { A: 1 }, 'first'), '2026-12-01T10:00:00.000Z'));
    expect((await run()).uploaded).toBe(1);
    rows.set('D', edit(live(), 'A', 'second', '2026-12-02T10:00:00.000Z'));
    expect((await run()).uploaded).toBe(1);
    rows.set('D', edit(live(), 'A', 'third', '2026-12-03T10:00:00.000Z'));
    await run();
    rows.set('D', { ...live(), meta: { ...bumpVersion(live().meta, 'A', clock()), deleted: true } });
    await run();
    expect(texts(rows)).toEqual([]);
    expect(await run()).toEqual({ uploaded: 0, downloaded: 0, conflictCopies: [] });
  });

  it('makes the same copies as before in the ordinary two-device flow', async () => {
    const run = async (withId: boolean) => {
      const s = scenario();
      let copies = 0;
      for (let round = 0; round < 4; round += 1) {
        for (const [dev, rows] of [['A', s.a.rows], ['B', s.b.rows]] as const) {
          const d = device(dev, rows, s.shared, free);
          const report = await syncDrafts(d.store, d.drive, mergeDrafts, clock, d.newId, withId ? { deviceId: dev } : undefined);
          copies += report.conflictCopies.length;
        }
      }
      return copies;
    };
    const before = await run(false);
    expect(before).toBeGreaterThan(0); // the two concurrent edits of the scenario really do conflict
    expect(await run(true)).toBe(before);
  });

  it('loses no text of either branch when two stores share one device id, for 2 to 6 records', async () => {
    const times = ['2026-12-02T10:00:00.000Z', '2026-12-03T10:00:00.000Z', '2026-12-04T10:00:00.000Z'];
    // mulberry32: whole numbers that stay exact, so the same trials run on every machine.
    let state = 771113;
    const nextInt = (n: number): number => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), state | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) % n;
    };
    for (let trial = 0; trial < 40; trial += 1) {
      const count = 2 + nextInt(5);
      // The two branches saved at the low counts; Drive holds records the same device id saved after them, so a
      // branch's own count really is behind Drive and its text may never be dropped for that.
      const records: DraftRecord[] = [];
      for (let i = 0; i < count; i += 1) {
        const saved = i < 2 ? 1 + nextInt(2) : 3 + nextInt(4);
        const record = rec('X', { [SHARED]: saved }, `text ${i}`);
        record.meta.deleted = i > 0 && nextInt(4) === 0;
        record.meta.updatedAt = times[nextInt(3)]!;
        records.push(record);
      }
      const where = `trial ${trial}`;
      // A live branch text is behind the other copy of the profile, and a text no record of the set is really ahead
      // of, may never be gone from both stores and Drive.
      const branchTexts = [records[0]!, records[1]!].filter((record) => !record.meta.deleted).map((record) => String(record.body.text));
      const undominated = records
        .filter((record) => !record.meta.deleted && !records.some((other) => other !== record && reallyAhead(other, record)))
        .map((record) => String(record.body.text));
      if (undominated.length === 0 && branchTexts.length === 0) continue;

      const shared = sharedDrive();
      // The two branches' records never reached Drive: each store holds its own, Drive the later ones only.
      for (const record of records.slice(2)) shared.add(record);
      shared.tracked.push(...undominated);
      const a = honestStore([records[0]!]);
      const b = honestStore([records[1]!]);
      for (let round = 0; round < 6; round += 1) {
        await syncAs('A', a.rows, shared, SHARED).catch(() => undefined);
        await syncAs('B', b.rows, shared, SHARED).catch(() => undefined);
      }
      expect(shared.lost, where).toEqual([]);
      expect([...a.rows.entries()].sort(), where).toEqual([...b.rows.entries()].sort());
      const everywhere = [...texts(a.rows), ...texts(b.rows), ...driveTextsOf(shared)];
      for (const text of new Set([...branchTexts, ...undominated])) expect(everywhere, `${where}: ${text}`).toContain(text);
      expect(texts(a.rows).sort(), where).toEqual(driveTextsOf(shared));
      await quietAs('A', a.rows, shared, SHARED);
    }
  });
});
