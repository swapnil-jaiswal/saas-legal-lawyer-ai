// Restoring a backup that holds a draft with no paperSize must not replace the size the draft
// already has on this device. The device size wins when the backup says nothing; only a draft
// with no size on either side gets the A4 default, and only those titles appear in the note.
// Made-up drafts only; the password is assembled at runtime.
import { describe, expect, it } from 'vitest';
import { decryptBackup, encryptBackup } from '@arzi/core/backup';
import { mergeDrafts } from '@arzi/core/drafts';
import type { BackupPayload, DraftRecord } from '@arzi/core/types';
import { restoreBackup } from './restoreBackup';
import { DEVICE, NOW, fakeStore, record } from './appFakes';

const PASSWORD = 'correct ' + 'horse 1';
const OLDER = '2026-12-10T10:00:00.000Z';
const NEWER = '2026-12-13T10:00:00.000Z';

const paperless = (one: DraftRecord): DraftRecord => {
  delete (one.meta as unknown as Record<string, unknown>).paperSize;
  return one;
};

const withSize = (one: DraftRecord, paperSize: 'A4' | 'legal'): DraftRecord => {
  one.meta = { ...one.meta, paperSize };
  return one;
};

const backupDraft = (
  id: string,
  title: string,
  size: 'A4' | 'legal' | null,
  over: Partial<DraftRecord['meta']> = {},
): DraftRecord => {
  const one = record({ id, title, updatedAt: NOW, ...over });
  return size === null ? paperless(one) : withSize(one, size);
};

const openBackup = async (drafts: DraftRecord[]): Promise<DraftRecord[]> => {
  const payload: BackupPayload = { schemaVersion: 1, exportedAt: NOW, drafts };
  const file = await encryptBackup(payload, PASSWORD, { iterations: 1000 });
  return (await decryptBackup(file, PASSWORD)).drafts;
};

const restore = (store: Parameters<typeof restoreBackup>[1]['store'], drafts: DraftRecord[]) => {
  let n = 0;
  return restoreBackup(drafts, {
    store,
    merge: mergeDrafts,
    now: () => NOW,
    newId: () => `copy-${(n += 1)}`,
    isCurrent: () => true,
    deviceId: DEVICE,
  });
};

describe('restoring a backup draft with no paperSize next to a draft on this device', () => {
  it('keeps the device Legal size when a newer backup copy has no paperSize', async () => {
    const local = backupDraft('d1', 'Invented bail petition', 'legal', {
      versions: { [DEVICE]: 1 }, revision: 1, updatedAt: OLDER,
    });
    const remote = backupDraft('d1', 'Invented bail petition', null, {
      versions: { [DEVICE]: 1, 'dev-other': 1 }, revision: 2, updatedAt: NEWER,
    });
    const { store, rows } = fakeStore([local]);

    const outcome = await restore(store, await openBackup([remote]));

    expect(outcome).toMatchObject({ imported: 1, conflictCopies: 0, failed: 0 });
    expect(outcome.defaultPaperTitles ?? []).toEqual([]);
    expect(rows.get('d1')?.meta.paperSize).toBe('legal');
    expect(rows.get('d1')?.meta.versions).toEqual({ [DEVICE]: 1, 'dev-other': 1 });
  });

  it('keeps the device Legal size when an older backup copy has no paperSize', async () => {
    const local = backupDraft('d1', 'Invented bail petition', 'legal', {
      versions: { [DEVICE]: 2 }, revision: 2, updatedAt: NEWER,
    });
    const remote = backupDraft('d1', 'Invented bail petition', null, {
      versions: { [DEVICE]: 1 }, revision: 1, updatedAt: OLDER,
    });
    const { store, rows } = fakeStore([local]);

    const outcome = await restore(store, await openBackup([remote]));

    expect(outcome).toMatchObject({ imported: 0, conflictCopies: 0, failed: 0 });
    expect(outcome.defaultPaperTitles ?? []).toEqual([]);
    expect(rows.get('d1')?.meta.paperSize).toBe('legal');
    expect(rows.get('d1')?.meta.versions).toEqual({ [DEVICE]: 2 });
  });

  it('follows the existing merge rule when the backup itself says A4', async () => {
    // Concurrent saves: the backup has the later save, so its A4 wins on the device.
    const local = backupDraft('d1', 'Invented bail petition', 'legal', {
      versions: { [DEVICE]: 1 }, revision: 1, updatedAt: OLDER,
    });
    const remote = backupDraft('d1', 'Invented bail petition', 'A4', {
      versions: { [DEVICE]: 1, 'dev-other': 1 }, revision: 2, updatedAt: NEWER,
    });
    const { store, rows } = fakeStore([local]);

    const outcome = await restore(store, await openBackup([remote]));

    expect(outcome).toMatchObject({ imported: 1, conflictCopies: 0, failed: 0 });
    expect(outcome.defaultPaperTitles ?? []).toEqual([]);
    expect(rows.get('d1')?.meta.paperSize).toBe('A4');
  });

  it('keeps device Legal when the backup explicitly says A4 but the device is newer', async () => {
    const local = backupDraft('d1', 'Invented bail petition', 'legal', {
      versions: { [DEVICE]: 2 }, revision: 2, updatedAt: NEWER,
    });
    const remote = backupDraft('d1', 'Invented bail petition', 'A4', {
      versions: { [DEVICE]: 1 }, revision: 1, updatedAt: OLDER,
    });
    const { store, rows } = fakeStore([local]);

    const outcome = await restore(store, await openBackup([remote]));

    expect(outcome).toMatchObject({ imported: 0, conflictCopies: 0, failed: 0 });
    expect(outcome.defaultPaperTitles ?? []).toEqual([]);
    expect(rows.get('d1')?.meta.paperSize).toBe('legal');
  });

  it('gives A4 and names the draft when there is no copy on the device', async () => {
    const remote = backupDraft('d1', 'Invented old petition', null);
    const { store, rows } = fakeStore();

    const outcome = await restore(store, await openBackup([remote]));

    expect(outcome).toMatchObject({ imported: 1, conflictCopies: 0, failed: 0 });
    expect(outcome.defaultPaperTitles).toEqual(['Invented old petition']);
    expect(rows.get('d1')?.meta.paperSize).toBe('A4');
  });

  it('gives A4 and names the draft when neither side has a paper size', async () => {
    const local = backupDraft('d1', 'Invented old petition', null, {
      versions: { [DEVICE]: 1 }, revision: 1, updatedAt: OLDER,
    });
    const remote = backupDraft('d1', 'Invented old petition', null, {
      versions: { [DEVICE]: 1, 'dev-other': 1 }, revision: 2, updatedAt: NEWER,
    });
    const { store, rows } = fakeStore([local]);

    const outcome = await restore(store, await openBackup([remote]));

    expect(outcome).toMatchObject({ imported: 1, conflictCopies: 0, failed: 0 });
    expect(outcome.defaultPaperTitles).toEqual(['Invented old petition']);
    expect(rows.get('d1')?.meta.paperSize).toBe('A4');
  });

  it('uses the backup size when only the device draft has no paper size', async () => {
    const local = backupDraft('d1', 'Invented old petition', null, {
      versions: { [DEVICE]: 1 }, revision: 1, updatedAt: OLDER,
    });
    const remote = backupDraft('d1', 'Invented old petition', 'legal', {
      versions: { [DEVICE]: 1, 'dev-other': 1 }, revision: 2, updatedAt: NEWER,
    });
    const { store, rows } = fakeStore([local]);

    const outcome = await restore(store, await openBackup([remote]));

    expect(outcome).toMatchObject({ imported: 1, conflictCopies: 0, failed: 0 });
    expect(outcome.defaultPaperTitles ?? []).toEqual([]);
    expect(rows.get('d1')?.meta.paperSize).toBe('legal');
  });

  it('names only the draft that really got A4 when two drafts are restored at once', async () => {
    const keptLegal = backupDraft('d1', 'Invented kept stay', 'legal', {
      versions: { [DEVICE]: 1 }, revision: 1, updatedAt: OLDER,
    });
    const oldFromBackup = backupDraft('d1', 'Invented kept stay', null, {
      versions: { [DEVICE]: 1, 'dev-other': 1 }, revision: 2, updatedAt: NEWER,
    });
    const freshOld = backupDraft('d2', 'Invented old notice', null);
    const { store, rows } = fakeStore([keptLegal]);

    const outcome = await restore(store, await openBackup([oldFromBackup, freshOld]));

    expect(outcome).toMatchObject({ imported: 2, conflictCopies: 0, failed: 0 });
    expect(outcome.defaultPaperTitles).toEqual(['Invented old notice']);
    expect(rows.get('d1')?.meta.paperSize).toBe('legal');
    expect(rows.get('d2')?.meta.paperSize).toBe('A4');
  });

  it('does not call two copies different only because one had no paperSize', async () => {
    const without = backupDraft('d1', 'Invented old petition', null);
    const explicit = backupDraft('d1', 'Invented old petition', 'A4');
    const { store, rows } = fakeStore();

    const outcome = await restore(store, await openBackup([without, explicit]));

    expect(outcome).toMatchObject({ imported: 1, conflictCopies: 0, failed: 0 });
    expect(rows.size).toBe(1);
    expect(rows.get('d1')?.meta.paperSize).toBe('A4');
  });
});
