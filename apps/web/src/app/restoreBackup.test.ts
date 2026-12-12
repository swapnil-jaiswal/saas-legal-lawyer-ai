// Restoring a backup next to a tab that keeps saving. A conflict copy already stored
// counts only when it holds the same body and the same editable fields: two copies that
// share a title but hold different notes are two different edits.
import { describe, expect, it } from 'vitest';
import { mergeDrafts } from '@arzi/core/drafts';
import type { DraftRecord } from '@arzi/core/types';
import { restoreBackup } from './restoreBackup';
import { DEVICE, NOW, fakeStore, record } from './appFakes';

const LATER = '2026-12-11T10:00:00.000Z';

/** The backup's copy of d2: it saw one save on this device, and its save is the later one. */
const backupD2: DraftRecord = record(
  { id: 'd2', title: 'Invented backup edit', versions: { [DEVICE]: 1, 'device-other': 1 }, revision: 2, updatedAt: LATER },
  {},
);

const localD2 = (note: string, save: number): DraftRecord =>
  record({ id: 'd2', title: 'Invented local edit', versions: { [DEVICE]: save }, revision: save }, { note });

const restore = (store: ReturnType<typeof fakeStore>['store'], drafts: DraftRecord[]) => {
  let n = 0;
  return restoreBackup(drafts, {
    store,
    merge: mergeDrafts,
    now: () => NOW,
    newId: () => `copy-${(n += 1)}`,
    isCurrent: () => true,
  });
};

describe('restoreBackup', () => {
  it('keeps a conflict copy for an edit that landed after an earlier copy of that draft was stored', async () => {
    const first = localD2('invented first note', 2);
    // The other tab changes only the note: the title stays as it was.
    const second = localD2('invented second note', 3);
    const { store, rows } = fakeStore([first]);
    const real = store.replaceIf.getMockImplementation();
    if (!real) throw new Error('fake store has no replaceIf');

    let savedElsewhere = false;
    store.replaceIf.mockImplementation(async (id, expected, next) => {
      if (id === 'd2' && !savedElsewhere) {
        // The other tab saves between the restore's read and its compare-and-write.
        savedElsewhere = true;
        rows.set('d2', second);
        return false;
      }
      return real(id, expected, next);
    });

    const outcome = await restore(store, [backupD2]);

    const notes = [...rows.values()].map((row) => row.body.note).filter((note): note is string => typeof note === 'string');
    expect(notes).toContain('invented first note');
    // The newer note was never reported as saved by accident: it is kept as its own draft.
    expect(notes).toContain('invented second note');
    expect(outcome.conflictCopies).toBe(2);
    expect(outcome.imported).toBe(1);
    expect(outcome.failed).toBe(0);
  });

  it('does not store the same conflict copy twice when the merged write is refused', async () => {
    const { store, rows } = fakeStore([localD2('invented local note', 2)]);
    const real = store.replaceIf.getMockImplementation();
    if (!real) throw new Error('fake store has no replaceIf');

    let refused = false;
    store.replaceIf.mockImplementation(async (id, expected, next) => {
      if (id === 'd2' && !refused) {
        refused = true;
        return false;
      }
      return real(id, expected, next);
    });

    const outcome = await restore(store, [backupD2]);

    expect(outcome.conflictCopies).toBe(1);
    expect(outcome.imported).toBe(1);
    expect(rows.size).toBe(2);
    expect([...rows.values()].filter((row) => row.body.note === 'invented local note')).toHaveLength(1);
  });
});
