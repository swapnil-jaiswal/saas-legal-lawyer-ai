// Break-the-code pass (piece X2): restoring a file whose own contents are damaged, and
// restoring into a store that is full or will not answer. Real mergeDrafts, real restore.
// Invented drafts only.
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

describe('restoreBackup, a damaged backup file', () => {
  it('refuses a list that names two different drafts under one id, and keeps every text by writing nothing', async () => {
    // Input: a decrypted backup whose drafts list holds two different drafts with the same meta.id, the later
    //   save (versions {devA: 2}) first and the older one (versions {devA: 1}) second.
    // Result today: the first is written. For the second, mergeDrafts sees the local record already ahead of it
    //   (2 saves against 1), so nothing is written and no conflict copy is made. outcome says imported: 1,
    //   conflictCopies: 0, failed: 0 and the panel says "Imported 1 draft": the second draft's text is gone
    //   and the screen reports a clean import.
    // Corrected by F152B point 5: the file is refused whole on the way in, and this list — reached only by a caller
    //   that hands records over already read — is refused by the same rule, with the same error and the two titles.
    //   The test above said "Either the file is refused (bad_format, as every other damaged part is) or the second
    //   draft is kept as its own copy"; refusing is the branch that is now used, so no text is lost either way and
    //   nothing at all is written.
    const first: DraftRecord = record(
      { id: 'd1', title: 'Invented eviction plea', versions: { [DEVICE]: 2 }, revision: 2 },
      { note: 'invented first text' },
    );
    const second: DraftRecord = record(
      { id: 'd1', title: 'Invented eviction plea', versions: { [DEVICE]: 1 }, revision: 1 },
      { note: 'invented second text' },
    );
    const { store, rows } = fakeStore();

    await expect(restore(store, [first, second])).rejects.toMatchObject({ code: 'bad_format' });
    expect(rows.size, 'nothing is written before the refusal').toBe(0);
  });
});

describe('restoreBackup, a store that is full or blocked', () => {
  it('a full store leaves the draft already on this device exactly as it was', async () => {
    // Input: a device holding an invented local edit of d2 that the backup does not have (the backup's copy is
    //   older), and a store whose write for d2 fails with QuotaExceededError because the browser store is full.
    // Expected: the local text is untouched, the draft is counted as failed, and the run says so.
    const localNote = 'invented local note kept through a full store';
    const { store, rows } = fakeStore([
      record({ id: 'd2', title: 'Invented local edit', versions: { [DEVICE]: 2 }, revision: 2 }, { note: localNote }),
    ]);
    const backupD2: DraftRecord = record(
      { id: 'd2', title: 'Invented backup edit', versions: { [DEVICE]: 1, 'device-other': 1 }, revision: 2, updatedAt: '2026-12-11T10:00:00.000Z' },
      { note: 'invented backup text' },
    );
    const real = store.replaceIf.getMockImplementation();
    if (!real) throw new Error('fake store has no replaceIf');
    store.replaceIf.mockImplementation(async (id, expected, next) => {
      if (id === 'd2') throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      return real(id, expected, next);
    });

    const outcome = await restore(store, [backupD2]);

    expect(rows.get('d2')?.body.note).toBe(localNote);
    expect(outcome.failed).toBe(1);
    expect(outcome.imported).toBe(0);
  });

  it('a store that will not answer for one draft is reported as failed and writes nothing', async () => {
    // Input: a browser store that throws on get() (blocked, or closed by the browser).
    // Expected: the draft is counted as failed, nothing is written and the run does not throw,
    //   so the rest of the backup is still attempted.
    const { store, rows } = fakeStore();
    const backupD1: DraftRecord = record({ id: 'd1', versions: { [DEVICE]: 1 }, revision: 1 }, { note: 'invented text' });
    store.get.mockImplementation(async () => {
      throw new DOMException('The store is not available.', 'InvalidStateError');
    });

    const outcome = await restore(store, [backupD1]);

    expect(outcome).toMatchObject({ imported: 0, conflictCopies: 0, failed: 1 });
    expect(rows.size).toBe(0);
  });
});

describe('restoreBackup, the same backup twice', () => {
  it('a second import of the same file writes nothing and keeps no copy', async () => {
    // Input: the same invented backup imported twice into the same store, with no other writer.
    // Expected (guide 13: "A draft that is the same on both sides is left alone"): the second run imports 0,
    //   keeps 0 copies and leaves the store as the first run left it.
    const backupD1: DraftRecord = record({ id: 'd1', versions: { [DEVICE]: 1 }, revision: 1 }, { note: 'invented text' });
    const { store, rows } = fakeStore();

    const first = await restore(store, [backupD1]);
    expect(first).toMatchObject({ imported: 1, conflictCopies: 0, failed: 0 });
    const afterFirst = new Map(rows);

    const second = await restore(store, [backupD1]);

    expect(second).toMatchObject({ imported: 0, conflictCopies: 0, failed: 0 });
    expect([...rows.entries()]).toEqual([...afterFirst.entries()]);
  });
});
