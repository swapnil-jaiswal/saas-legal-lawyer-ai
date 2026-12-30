// A backup can hold a later deletion of a draft this device still shows. The restore writes the deletion, and the
// outcome names the live draft it removed, once per draft and only from the round whose write landed. Made-up names only.
import { describe, expect, it } from 'vitest';
import { mergeDrafts } from '@arzi/core/drafts';
import type { DraftRecord } from '@arzi/core/types';
import { restoreBackup } from './restoreBackup';
import { DEVICE, NOW, fakeStore, record } from './appFakes';

const restore = (store: ReturnType<typeof fakeStore>['store'], drafts: DraftRecord[], isCurrent: () => boolean = () => true) => {
  let n = 0;
  return restoreBackup(drafts, {
    store,
    merge: mergeDrafts,
    now: () => NOW,
    newId: () => `copy-${(n += 1)}`,
    isCurrent,
    deviceId: DEVICE,
  });
};

const live = (id: string, title: string): DraftRecord =>
  record({ id, title, versions: { [DEVICE]: 1 }, revision: 1 }, { note: 'invented note' });

const tombstone = (id: string, title: string, save: number): DraftRecord =>
  record({ id, title, versions: { [DEVICE]: save }, revision: save, deleted: true }, {});

describe('the removed drafts of a restore', () => {
  it('reports a live draft that a newer tombstone in the backup removes, by its title', async () => {
    const { store, rows } = fakeStore([live('d-live', 'Invented live draft')]);

    expect(await restore(store, [tombstone('d-live', 'Invented live draft', 2)])).toEqual({
      imported: 0, conflictCopies: 0, failed: 0, removedTitles: ['Invented live draft'],
    });
    expect(rows.get('d-live')?.meta.deleted).toBe(true);
  });

  it('reports nothing for a tombstone of a draft this device does not hold', async () => {
    const { store, rows } = fakeStore([]);

    const outcome = await restore(store, [tombstone('d-unknown', 'Invented unknown draft', 2)]);

    expect(outcome).toEqual({ imported: 0, conflictCopies: 0, failed: 0, deletedStored: 1 });
    expect(rows.get('d-unknown')?.meta.deleted).toBe(true);
  });

  it('reports nothing for a tombstone of a draft this device already deleted', async () => {
    const { store } = fakeStore([tombstone('d-gone', 'Invented gone draft', 2)]);

    expect(await restore(store, [tombstone('d-gone', 'Invented gone draft', 3)])).toEqual({
      imported: 0, conflictCopies: 0, failed: 0, deletedStored: 1,
    });
  });

  it('reports the removal once when the first write is refused and the second round lands', async () => {
    const { store, rows } = fakeStore([live('d-live', 'Invented live draft')]);
    const real = store.replaceIf.getMockImplementation();
    if (!real) throw new Error('fake store has no replaceIf');

    // Another tab saves first: the first compare-and-write is refused and nothing is written.
    let refusals = 1;
    store.replaceIf.mockImplementation(async (id, expected, next) => {
      if (refusals > 0) {
        refusals -= 1;
        return false;
      }
      return real(id, expected, next);
    });

    expect(await restore(store, [tombstone('d-live', 'Invented live draft', 2)])).toEqual({
      imported: 0, conflictCopies: 0, failed: 0, removedTitles: ['Invented live draft'],
    });
    expect(rows.get('d-live')?.meta.deleted).toBe(true);
  });

  it('reports a write that always fails as failed and not as removed', async () => {
    const { store, rows } = fakeStore([live('d-live', 'Invented live draft')]);
    store.replaceIf.mockImplementation(async () => false);

    const outcome = await restore(store, [tombstone('d-live', 'Invented live draft', 2)]);

    expect(outcome).toEqual({ imported: 0, conflictCopies: 0, failed: 1 });
    expect(outcome).not.toHaveProperty('removedTitles');
    expect(rows.get('d-live')?.meta.deleted).toBe(false);
  });

  it('lists two drafts with the same title as two removals', async () => {
    const { store } = fakeStore([live('d-a', 'Invented same title'), live('d-b', 'Invented same title')]);

    expect(await restore(store, [tombstone('d-a', 'Invented same title', 2), tombstone('d-b', 'Invented same title', 2)])).toEqual({
      imported: 0, conflictCopies: 0, failed: 0, removedTitles: ['Invented same title', 'Invented same title'],
    });
  });

  it('reports nothing when the account was left before the restore', async () => {
    const { store, rows } = fakeStore([live('d-live', 'Invented live draft')]);

    const outcome = await restore(store, [tombstone('d-live', 'Invented live draft', 2)], () => false);

    expect(outcome).toEqual({ imported: 0, conflictCopies: 0, failed: 0 });
    expect(rows.get('d-live')?.meta.deleted).toBe(false);
  });

  it('keeps the conflict copy in the count when the same restore also removes a draft', async () => {
    // The backup's d-two is a live edit this device has not seen, and the device's own edit of it is a conflict.
    const backupTwo = record(
      { id: 'd-two', title: 'Invented backup edit', versions: { [DEVICE]: 1, 'device-other': 1 }, revision: 2, updatedAt: '2026-12-11T10:00:00.000Z' },
      {},
    );
    const localTwo = record({ id: 'd-two', title: 'Invented local edit', versions: { [DEVICE]: 2 }, revision: 2 }, { note: 'invented note' });
    const { store } = fakeStore([localTwo, live('d-live', 'Invented live draft')]);

    const outcome = await restore(store, [backupTwo, tombstone('d-live', 'Invented live draft', 2)]);

    expect(outcome).toMatchObject({ conflictCopies: 1, failed: 0, removedTitles: ['Invented live draft'] });
  });
});
