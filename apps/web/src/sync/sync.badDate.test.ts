// A five-digit or otherwise invalid year can reach a draft from Drive or already sit on this device: sync clears that
// one date on both sides before merging, stores the repaired draft, replaces the Drive file that held it, and never
// copies the bad date into a conflict copy. Made-up names only.
import { describe, expect, it, vi } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { mergeDrafts } from '@arzi/core/drafts';
import { badStoredDate } from '@arzi/core/backup';
import type { RemoteDraftFile } from '../contract';
import { syncDrafts } from './sync';

const NOW = '2026-12-12T10:00:00.000Z';

const rec = (over: Partial<DraftRecord['meta']> = {}, body: Record<string, unknown> = { text: 'invented body' }): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id: 'd1',
    title: 'Invented draft',
    status: 'in_progress',
    dueDate: null,
    urgent: false,
    nextDate: null,
    orderNote: '',
    paperSize: 'A4',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    versions: { devA: 1 },
    revision: 1,
    deleted: false,
    ...over,
  },
  body,
});

const remoteOf = (r: DraftRecord, fileId: string): RemoteDraftFile => ({
  fileId, draftId: r.meta.id, revision: r.meta.revision, updatedAt: r.meta.updatedAt,
});

const fakeStore = (initial: DraftRecord[]) => {
  const rows = new Map(initial.map((r) => [r.meta.id, r]));
  const same = (a: Record<string, number>, b: Record<string, number>) =>
    Object.keys({ ...a, ...b }).every((k) => a[k] === b[k]);
  return {
    rows,
    store: {
      list: vi.fn(async () => [...rows.values()].map((r) => r.meta)),
      get: vi.fn(async (id: string) => rows.get(id) ?? null),
      put: vi.fn(async (r: DraftRecord) => { rows.set(r.meta.id, r); }),
      replaceIf: vi.fn(async (id: string, expected: Record<string, number> | null, next: DraftRecord) => {
        const cur = rows.get(id) ?? null;
        const ok = expected === null ? cur === null : cur !== null && same(cur.meta.versions, expected);
        if (ok) rows.set(id, next);
        return ok;
      }),
      remove: vi.fn(async () => true),
      all: vi.fn(async () => [...rows.values()]),
    },
  };
};

const fakeDrive = (initial: { file: RemoteDraftFile; record: DraftRecord }[]) => {
  const files = [...initial];
  let uploads = 0;
  return {
    files,
    drive: {
      listRemote: vi.fn(async () => files.map((x) => x.file)),
      download: vi.fn(async (fileId: string) => files.find((x) => x.file.fileId === fileId)?.record ?? null),
      upload: vi.fn(async (r: DraftRecord) => {
        uploads += 1;
        const file = remoteOf(r, `f-new-${uploads}`);
        files.push({ file, record: r });
        return file;
      }),
      remove: vi.fn(async (fileId: string) => {
        const index = files.findIndex((x) => x.file.fileId === fileId);
        if (index >= 0) files.splice(index, 1);
      }),
      accountEmail: vi.fn(async () => 'advocate@example.com'),
    },
  };
};

const run = (store: ReturnType<typeof fakeStore>['store'], drive: ReturnType<typeof fakeDrive>['drive']) =>
  syncDrafts(store as never, drive as never, mergeDrafts, () => NOW, () => 'copy-1', { deviceId: 'devA' } as never);

const hasBadDate = (r: DraftRecord): boolean => badStoredDate(r.meta.dueDate) || badStoredDate(r.meta.nextDate);

describe('sync clears a bad draft date on the way in', () => {
  it('downloads a Drive draft with a five-digit year with that date cleared and replaces the bad Drive file', async () => {
    const remote = rec({ dueDate: '20266-01-05' as never, nextDate: '2027-01-05' });
    const fake = fakeStore([]);
    const { drive } = fakeDrive([{ file: remoteOf(remote, 'f1'), record: remote }]);

    const report = await run(fake.store, drive);

    const stored = fake.rows.get('d1');
    expect(stored?.meta.dueDate).toBeNull();
    expect(stored?.meta.nextDate).toBe('2027-01-05');
    expect(stored?.body).toEqual({ text: 'invented body' });
    expect(drive.upload).toHaveBeenCalledTimes(1);
    expect(hasBadDate(drive.upload.mock.calls[0]![0])).toBe(false);
    expect(drive.remove).toHaveBeenCalledWith('f1');
    expect(report.downloaded).toBe(1);
    expect(report.uploaded).toBe(1);
    expect(report.conflictCopies).toEqual([]);
  });

  it('uploads a draft that could not be stored clean without its bad date or restore marker', async () => {
    const local = rec({ dueDate: '20266-01-05' as never, restoredAt: NOW });
    const fake = fakeStore([local]);
    fake.store.replaceIf.mockImplementation(async () => false);
    const { drive } = fakeDrive([]);

    await expect(run(fake.store, drive)).rejects.toThrow(/skipped.*d1/i);

    expect(drive.upload).toHaveBeenCalledTimes(1);
    const sent = drive.upload.mock.calls[0]![0];
    expect(hasBadDate(sent)).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(sent.meta, 'restoredAt')).toBe(false);
  });

  it('repairs a bad date already stored on this device and uploads the clean draft', async () => {
    const local = rec({ nextDate: '0999-12-31' as never });
    const fake = fakeStore([local]);
    const { drive } = fakeDrive([]);

    const report = await run(fake.store, drive);

    expect(fake.rows.get('d1')?.meta.nextDate).toBeNull();
    expect(drive.upload).toHaveBeenCalledTimes(1);
    expect(hasBadDate(drive.upload.mock.calls[0]![0])).toBe(false);
    // Clearing a bad date already stored here is not a download.
    expect(report.downloaded).toBe(0);
    expect(report.uploaded).toBe(1);
  });

  it('keeps the newer local draft and still replaces an older Drive file holding a bad date', async () => {
    const local = rec({ versions: { devA: 2 }, revision: 2, nextDate: '2027-02-02' });
    const remote = rec({ versions: { devA: 1 }, revision: 1, nextDate: '2026-02-31' as never });
    const fake = fakeStore([local]);
    const { drive, files } = fakeDrive([{ file: remoteOf(remote, 'f1'), record: remote }]);

    await run(fake.store, drive);

    expect(fake.rows.get('d1')?.meta.nextDate).toBe('2027-02-02');
    expect(drive.remove).toHaveBeenCalledWith('f1');
    expect(files.every((x) => !hasBadDate(x.record))).toBe(true);
  });

  it('repairs an old draft stored on this device with no dueDate or nextDate key and uploads both as null', async () => {
    const keyless = rec({ nextDate: '2027-01-05' });
    const meta = keyless.meta as unknown as Record<string, unknown>;
    delete meta.dueDate;
    delete meta.nextDate;
    const fake = fakeStore([keyless]);
    const { drive } = fakeDrive([]);

    const report = await run(fake.store, drive);

    const stored = fake.rows.get('d1');
    expect(stored?.meta.dueDate).toBeNull();
    expect(stored?.meta.nextDate).toBeNull();
    expect(Object.prototype.hasOwnProperty.call(stored?.meta, 'nextDate')).toBe(true);
    expect(drive.upload).toHaveBeenCalledTimes(1);
    expect(hasBadDate(drive.upload.mock.calls[0]![0])).toBe(false);
    expect(report.uploaded).toBe(1);
  });

  it('downloads an old Drive draft with no date keys, stores both as null and replaces that Drive file', async () => {
    const remote = rec();
    const meta = remote.meta as unknown as Record<string, unknown>;
    delete meta.dueDate;
    delete meta.nextDate;
    const fake = fakeStore([]);
    const { drive } = fakeDrive([{ file: remoteOf(remote, 'f1'), record: remote }]);

    const report = await run(fake.store, drive);

    expect(fake.rows.get('d1')?.meta.dueDate).toBeNull();
    expect(fake.rows.get('d1')?.meta.nextDate).toBeNull();
    expect(drive.remove).toHaveBeenCalledWith('f1');
    expect(hasBadDate(drive.upload.mock.calls[0]![0])).toBe(false);
    expect(report.downloaded).toBe(1);
  });

  it('never copies a bad date into the conflict copy when the device holding it loses the merge', async () => {
    const local = rec({
      versions: { devA: 1 }, updatedAt: '2026-12-10T10:00:00.000Z', dueDate: '20266-01-05' as never,
    }, { text: 'invented local text' });
    const remote = rec({
      versions: { devB: 1 }, updatedAt: '2026-12-11T10:00:00.000Z',
    }, { text: 'invented remote text' });
    const fake = fakeStore([local]);
    const { drive } = fakeDrive([{ file: remoteOf(remote, 'f1'), record: remote }]);

    const report = await run(fake.store, drive);

    expect(report.conflictCopies).toEqual(['copy-1']);
    expect(fake.rows.size).toBe(2);
    for (const row of fake.rows.values()) expect(hasBadDate(row)).toBe(false);
    expect(fake.rows.get('copy-1')?.meta.dueDate).toBeNull();
  });
});
