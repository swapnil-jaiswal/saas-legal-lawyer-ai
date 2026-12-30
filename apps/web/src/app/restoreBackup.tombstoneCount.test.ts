// A deleted draft in a backup is written so the deletion carries over, but it is not on screen. It is not counted
// as imported, it is not counted as failed and the A4 note names only the drafts the advocate can see.
// Made-up names only.
import { describe, expect, it } from 'vitest';
import { mergeDrafts } from '@arzi/core/drafts';
import type { DraftRecord } from '@arzi/core/types';
import { restoreBackup } from './restoreBackup';
import { DEVICE, NOW, fakeStore, record } from './appFakes';

const restore = (store: ReturnType<typeof fakeStore>['store'], drafts: DraftRecord[]) => {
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

const deleted = (id: string, title: string): DraftRecord =>
  record({ id, title, versions: { [DEVICE]: 2 }, revision: 2, deleted: true }, {});

const paperless = (id: string, title: string, gone: boolean): DraftRecord => {
  const one = record({ id, title, versions: { [DEVICE]: 1 }, revision: 1, deleted: gone }, { note: 'invented note' });
  delete (one.meta as unknown as Record<string, unknown>).paperSize;
  return one;
};

describe('the count of a restore that holds deleted drafts', () => {
  it('counts one live draft as imported when the backup also holds two deleted ones and stores all three', async () => {
    const live = record({ id: 'd-live', title: 'Invented live draft', versions: { [DEVICE]: 1 }, revision: 1 }, { note: 'invented note' });
    const { store, rows } = fakeStore();

    expect(await restore(store, [live, deleted('d-gone-1', 'Invented gone one'), deleted('d-gone-2', 'Invented gone two')]))
      .toEqual({ imported: 1, conflictCopies: 0, failed: 0, deletedStored: 2 });

    expect(rows.size).toBe(3);
    expect(rows.get('d-live')?.meta.deleted).toBe(false);
    expect(rows.get('d-gone-1')?.meta.deleted).toBe(true);
    expect(rows.get('d-gone-2')?.meta.deleted).toBe(true);
  });

  it('says 0 without a failure when the file holds only deleted drafts and still stores them', async () => {
    const { store, rows } = fakeStore();

    expect(await restore(store, [deleted('d-gone-1', 'Invented gone one'), deleted('d-gone-2', 'Invented gone two')]))
      .toEqual({ imported: 0, conflictCopies: 0, failed: 0, deletedStored: 2 });

    expect(rows.size).toBe(2);
    expect([...rows.values()].every((row) => row.meta.deleted)).toBe(true);
  });

  it('names only the live draft in the A4 note when a deleted draft also had no paper size', async () => {
    const { store } = fakeStore();

    const outcome = await restore(store, [paperless('d-old', 'Invented old petition', false), paperless('d-gone', 'Invented gone petition', true)]);

    expect(outcome).toMatchObject({ imported: 1, conflictCopies: 0, failed: 0 });
    expect(outcome.defaultPaperTitles).toEqual(['Invented old petition']);
  });
});
