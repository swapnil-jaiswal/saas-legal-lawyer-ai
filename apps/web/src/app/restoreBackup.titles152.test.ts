// F152B point 5: a list that names one id twice with two different drafts is refused whole at the restore too, with
// the same error and the same titles the file gets on the way in, and nothing is written before that refusal. The
// draft that is merely listed twice is still restored as one draft. Invented drafts only.
import { describe, expect, it } from 'vitest';
import { DUPLICATE_DRAFT_ID } from '@arzi/core/backup';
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

describe('restoreBackup, one id twice with two different drafts', () => {
  it('is refused whole, names both drafts and writes nothing at all', async () => {
    // Input: a list that reached the restore already read, holding two different drafts under one id. The file is
    //   checked for this before a record is handed over, so this is the second door to the same rule.
    // Expected: the same refusal, naming both titles, and a store that is exactly as it was: no draft of the file
    //   was written before the refusal, so no half restore is left behind.
    const { store, rows } = fakeStore();
    const first: DraftRecord = record(
      { id: 'd1', title: 'Invented eviction plea', versions: { [DEVICE]: 2 }, revision: 2 },
      { note: 'invented first text' },
    );
    const second: DraftRecord = record(
      { id: 'd1', title: 'Invented licence plea', versions: { [DEVICE]: 1 }, revision: 1 },
      { note: 'invented second text' },
    );
    const other: DraftRecord = record(
      { id: 'd2', title: 'Invented bail plea', versions: { [DEVICE]: 1 }, revision: 1 },
      { note: 'invented other text' },
    );

    const failed = await restore(store, [other, first, second]).then(
      (outcome) => ({ outcome, error: null as unknown }),
      (error: unknown) => ({ outcome: null, error }),
    );

    expect(failed.outcome).toBeNull();
    expect(failed.error).toMatchObject({ code: 'bad_format', reason: DUPLICATE_DRAFT_ID });
    expect((failed.error as { titles?: string[] }).titles)
      .toEqual(['Invented eviction plea', 'Invented licence plea']);
    expect(rows.size, 'nothing was written before the refusal').toBe(0);
  });

  it('still restores the same draft listed twice as one draft', async () => {
    const { store, rows } = fakeStore();
    const one: DraftRecord = record({ id: 'd1', versions: { [DEVICE]: 1 }, revision: 1 }, { note: 'invented text' });

    const outcome = await restore(store, [one, one]);

    expect(outcome).toMatchObject({ imported: 1, conflictCopies: 0, failed: 0 });
    expect(rows.size).toBe(1);
    expect(rows.get('d1')?.body.note).toBe('invented text');
  });
});
