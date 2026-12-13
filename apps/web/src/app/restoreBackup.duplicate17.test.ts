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
  it('is refused by the same rule as the file, because the two records cannot be told apart', async () => {
    // Input: the older save (1 save) first and the newer save (2 saves) second, which is the order an export
    //   writes when it lists the newest last.
    // Corrected by F152B point 5: the file refuses any id that carries two different records (a later save counts
    //   as different: backup.duplicateId.test.ts holds that), and the restore now refuses the same list by the same
    //   rule instead of merging it. Nothing is written, so nothing is lost, and the two doors agree.
    const { store, rows } = fakeStore();
    const older: DraftRecord = record(
      { id: 'd1', title: 'Invented plea', versions: { [DEVICE]: 1 }, revision: 1 },
      { note: 'invented older text' },
    );
    const newer: DraftRecord = record(
      { id: 'd1', title: 'Invented plea', versions: { [DEVICE]: 2 }, revision: 2 },
      { note: 'invented newer text' },
    );

    await expect(restore(store, [older, newer])).rejects.toMatchObject({ code: 'bad_format' });
    expect(rows.size, 'nothing is written before the refusal').toBe(0);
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
