// A backup that already holds a mistyped year in a date restores: the good draft keeps its date, the bad date is
// cleared, both drafts come in, and the result names the draft whose date was cleared. Made-up names only.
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
