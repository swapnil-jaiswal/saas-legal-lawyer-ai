// A case that is deleted after the merge is held as deleted and counted as deleted, never as restored.
import { describe, expect, it } from 'vitest';
import type { CaseRecord } from '@arzi/core/caseTypes';
import { restoreCases } from './restoreCases';

const at = '2026-12-01T10:00:00.000Z';
const live: CaseRecord = { schemaVersion: 1, id: 'c1', name: { value: 'Ram v. Shyam', at, device: 'd' }, people: [], entries: [], papers: [], deleted: false };
const gone: CaseRecord = { ...live, name: { value: '', at, device: 'd' }, deleted: true };
const storeWith = (first: CaseRecord | null) => {
  let held = first;
  return { held: () => held, store: { update: async (_id: string, change: (s: CaseRecord | null) => CaseRecord | null) => { held = change(held) ?? held; return held; } } as never };
};

describe('the count of restored case registers', () => {
  it('does not count a case that stays deleted after the restore', async () => {
    const s = storeWith(gone);
    const out = await restoreCases([live], s.store, () => true);
    expect(s.held()?.deleted).toBe(true);
    expect(out.restored).toBe(0);
    expect(out.deleted).toBe(1);
  });
  it('does not count a deleted record held in the file', async () => {
    const s = storeWith(null);
    const out = await restoreCases([gone], s.store, () => true);
    expect(out.restored).toBe(0);
    expect(out.deleted).toBe(1);
  });
  it('still counts a live case as restored', async () => {
    const s = storeWith(null);
    const out = await restoreCases([live], s.store, () => true);
    expect(out).toEqual({ restored: 1, deleted: 0, failed: 0 });
  });
});
