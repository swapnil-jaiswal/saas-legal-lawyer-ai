// Piece XF2: restore of a list that names one id twice, where the two records are the same draft saved
// again, not two different drafts. No copy is made and no text is invented. Invented drafts only.
import { describe, expect, it } from 'vitest';
import { mergeDrafts } from '@arzi/core/drafts';
import type { DraftRecord } from '@arzi/core/types';
import { restoreBackup } from './restoreBackup';
import { DEVICE, NOW, fakeStore, record } from './appFakes';

const restore = (store: Parameters<typeof restoreBackup>[1]['store'], drafts: DraftRecord[]) => {
  let n = 0;
  return restoreBackup(drafts, {
    store,
    merge: mergeDrafts,
    now: () => NOW,
    newId: () => `copy-${(n += 1)}`,
    isCurrent: () => true,
  });
};

describe('restoreBackup, one id twice where the later record is the newer save', () => {
  it('brings the draft up to date instead of keeping a copy of it', async () => {
    // Input: the older save (1 save) first and the newer save (2 saves) second, which is the order an
    //   export writes when it lists the newest last.
    // Expected: one draft, holding the newer text, and no copy: nothing was lost, so nothing is kept twice.
    //   (The copy is only for a record whose text the merge would otherwise never write.)
    const { store, rows } = fakeStore();
    const older: DraftRecord = record(
      { id: 'd1', title: 'Invented plea', versions: { [DEVICE]: 1 }, revision: 1 },
      { note: 'invented older text' },
    );
    const newer: DraftRecord = record(
      { id: 'd1', title: 'Invented plea', versions: { [DEVICE]: 2 }, revision: 2 },
      { note: 'invented newer text' },
    );

    const outcome = await restore(store, [older, newer]);

    // Two writes to the same draft (the older save, then the newer one), so imported counts two records
    // written; what matters is one row holding the newer text and no copy.
    expect(outcome).toMatchObject({ imported: 2, conflictCopies: 0, failed: 0 });
    expect(rows.size).toBe(1);
    expect(rows.get('d1')?.body.note).toBe('invented newer text');
  });

  it('writes nothing extra when the same draft is listed twice', async () => {
    const { store, rows } = fakeStore();
    const one: DraftRecord = record({ id: 'd1', versions: { [DEVICE]: 1 }, revision: 1 }, { note: 'invented text' });

    const outcome = await restore(store, [one, one]);

    expect(outcome).toMatchObject({ imported: 1, conflictCopies: 0, failed: 0 });
    expect(rows.size).toBe(1);
    expect(rows.get('d1')?.body.note).toBe('invented text');
  });
});
