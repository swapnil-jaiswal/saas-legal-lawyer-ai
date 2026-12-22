// A backup that already holds a mistyped year in a date restores: the good draft keeps its date, the bad date is
// cleared, both drafts come in, and the result names the draft whose date was cleared. Made-up names only.
import { describe, expect, it } from 'vitest';
import { mergeDrafts } from '@arzi/core/drafts';
import { badStoredDate } from '@arzi/core/backup';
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

describe('restoreBackup with a bad date in the file', () => {
  it('restores the good and the bad-date draft, clears only the bad date and names that draft', async () => {
    const good = record({ id: 'd1', title: 'Invented good draft', dueDate: '2026-12-20' }, { note: 'invented good' });
    const bad = record(
      { id: 'd2', title: 'Invented bad date draft', dueDate: '20266-01-05' as never, nextDate: '2027-01-05' },
      { note: 'invented bad' },
    );
    const { store, rows } = fakeStore([]);
    const outcome = await restore(store, [good, bad]);

    expect(outcome.imported).toBe(2);
    expect(outcome.failed).toBe(0);
    expect(outcome.clearedDateTitles).toEqual(['Invented bad date draft']);
    expect(rows.get('d1')?.meta.dueDate).toBe('2026-12-20');
    expect(rows.get('d2')?.meta.dueDate).toBeNull();
    expect(rows.get('d2')?.meta.nextDate).toBe('2027-01-05');
    expect(rows.get('d2')?.body.note).toBe('invented bad');
  });
});

describe('restoreBackup with an old draft that has no date keys', () => {
  it('fills both missing dates as null, restores the draft and names it', async () => {
    const old = record({ id: 'd9', title: 'Invented keyless draft' }, { note: 'invented old' });
    const meta = old.meta as unknown as Record<string, unknown>;
    delete meta.dueDate;
    delete meta.nextDate;
    const { store, rows } = fakeStore([]);
    const outcome = await restore(store, [old]);

    expect(outcome.imported).toBe(1);
    expect(outcome.failed).toBe(0);
    expect(outcome.clearedDateTitles).toEqual(['Invented keyless draft']);
    expect(rows.get('d9')?.meta.dueDate).toBeNull();
    expect(rows.get('d9')?.meta.nextDate).toBeNull();
    expect(rows.get('d9')?.body.note).toBe('invented old');
  });
});

describe('restoreBackup with a bad date already on this device', () => {
  it('clears the bad date of the newer draft on this device and names that draft', async () => {
    const local = record(
      { id: 'd1', title: 'Invented kept draft', nextDate: '20266-01-05' as never, versions: { [DEVICE]: 2 }, revision: 2,
        updatedAt: '2026-12-10T10:00:00.000Z' },
      { note: 'invented local' },
    );
    const remote = record({ id: 'd1', title: 'Invented kept draft', nextDate: '2027-01-05', versions: { [DEVICE]: 1 }, revision: 1 });
    const { store, rows } = fakeStore([local]);

    const outcome = await restore(store, [remote]);

    expect(outcome.imported).toBe(1);
    expect(outcome.failed).toBe(0);
    expect(outcome.clearedDateTitles).toEqual(['Invented kept draft']);
    expect(rows.get('d1')?.meta.nextDate).toBeNull();
    expect(rows.get('d1')?.body.note).toBe('invented local');
  });

  it('lets the newer clean date in the backup win and reports the date cleared', async () => {
    const local = record(
      { id: 'd1', title: 'Invented kept draft', dueDate: '2026-02-31' as never, versions: { [DEVICE]: 1 }, revision: 1 },
      { note: 'invented local' },
    );
    const remote = record({ id: 'd1', title: 'Invented kept draft', dueDate: '2027-03-03', versions: { [DEVICE]: 2 }, revision: 2 });
    const { store, rows } = fakeStore([local]);

    const outcome = await restore(store, [remote]);

    expect(outcome.clearedDateTitles).toEqual(['Invented kept draft']);
    expect(rows.get('d1')?.meta.dueDate).toBe('2027-03-03');
  });

  it('never copies a bad date into the conflict copy kept from this device', async () => {
    const local = record(
      { id: 'd1', title: 'Invented shared draft', nextDate: '20266-01-05' as never, versions: { devOld: 1 },
        updatedAt: '2026-12-10T10:00:00.000Z' },
      { note: 'invented local' },
    );
    const remote = record(
      { id: 'd1', title: 'Invented shared draft', nextDate: '2027-04-04', versions: { devNew: 1 },
        updatedAt: '2026-12-11T10:00:00.000Z' },
      { note: 'invented remote' },
    );
    const { store, rows } = fakeStore([local]);

    const outcome = await restore(store, [remote]);

    expect(outcome.conflictCopies).toBe(1);
    expect(rows.size).toBe(2);
    for (const row of rows.values()) {
      expect(badStoredDate(row.meta.dueDate)).toBe(false);
      expect(badStoredDate(row.meta.nextDate)).toBe(false);
    }
    expect(rows.get('d1')?.meta.nextDate).toBe('2027-04-04');
    expect(rows.get('copy-1')?.meta.nextDate).toBeNull();
    expect(outcome.clearedDateTitles).toEqual(['Invented shared draft']);
  });
});
