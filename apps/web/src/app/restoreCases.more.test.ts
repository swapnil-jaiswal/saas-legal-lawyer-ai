// C2d-2: the rules of restoring cases beyond the contract: a merge keeps the newer and loses nothing, a damaged case
// is skipped and reported, and what is stored survives a JSON round trip. Invented data only.
import { describe, expect, it } from 'vitest';
import { AT, LATER, caseRecordOf, entryOf, personOf, versionOf } from '@arzi/core/caseFixtures';
import type { CaseRecord } from '@arzi/core/caseTypes';
import { openCaseStore } from '../storage/caseStore';
import { restoreCases } from './restoreCases';

let count = 0;
const fresh = () => openCaseStore(`invented-restore-more-${Date.now()}-${count++}`);
const holding = (id: string, over: Partial<CaseRecord> = {}): CaseRecord =>
  caseRecordOf({ entries: [entryOf(id, versionOf(`${id}-v`))], ...over });
const hasUndefined = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.some(hasUndefined);
  if (value !== null && typeof value === 'object') {
    return Object.values(value).some(hasUndefined) || Object.keys(value).some((key) => (value as Record<string, unknown>)[key] === undefined);
  }
  return value === undefined;
};

describe('restoreCases, further rules', () => {
  it('merges into the stored register without losing either side', async () => {
    const store = await fresh();
    const stored = holding('e2', {
      name: { value: 'Invented newer name', at: LATER, device: 'dev-a' },
      people: [personOf('p1', 'Invented Alpha')],
    });
    await store.update('d1', () => stored);
    const backup = holding('e1', {
      name: { value: 'Invented older name', at: AT, device: 'dev-b' },
      people: [personOf('p2', 'Invented Beta')],
    });
    expect(await restoreCases([backup], store, () => true)).toEqual({ restored: 1, deleted: 0, failed: 0 });
    const merged = await store.get('d1');
    expect(merged?.entries.map((one) => one.id)).toEqual(['e1', 'e2']);
    expect(merged?.people.map((one) => one.name)).toEqual(['Invented Alpha', 'Invented Beta']);
    expect(merged?.name.value).toBe('Invented newer name');
    store.close();
  });

  it('lets a newer name from the backup win on its stamp and keeps the older stored entries', async () => {
    const store = await fresh();
    await store.update('d1', () => holding('e1', { name: { value: 'Invented old name', at: AT, device: 'dev-a' } }));
    const backup = holding('e2', { name: { value: 'Invented new name', at: LATER, device: 'dev-b' } });
    expect(await restoreCases([backup], store, () => true)).toEqual({ restored: 1, deleted: 0, failed: 0 });
    const merged = await store.get('d1');
    expect(merged?.name).toEqual({ value: 'Invented new name', at: LATER, device: 'dev-b' });
    expect(merged?.entries.map((one) => one.id)).toEqual(['e1', 'e2']);
    store.close();
  });

  it('skips and reports every damaged case without throwing', async () => {
    const store = await fresh();
    const cases: unknown[] = [
      null, 7, 'broken', {}, { ...holding('e1'), schemaVersion: 2 },
      { ...holding('e1'), entries: [{ id: 'e1', versions: 'not a list' }] },
      holding('e2'),
    ];
    expect(await restoreCases(cases, store, () => true)).toEqual({ restored: 1, deleted: 0, failed: 6 });
    expect((await store.all()).map((one) => one.id)).toEqual(['d1']);
    expect((await store.get('d1'))?.entries.map((one) => one.id)).toEqual(['e2']);
    store.close();
  });

  it('never writes over a stored record that cannot be read, and reports the case as failed', async () => {
    const store = await fresh();
    const damaged = { id: 'd1', broken: true } as unknown as CaseRecord;
    await store.update('d1', () => damaged);
    expect(await restoreCases([holding('e1')], store, () => true)).toEqual({ restored: 0, deleted: 0, failed: 1 });
    expect(await store.get('d1')).toEqual(damaged);
    store.close();
  });

  it('does not write when the account changes between the check and the write', async () => {
    const store = await fresh();
    let calls = 0;
    const isCurrent = () => ++calls === 1;
    expect(await restoreCases([holding('e1')], store, isCurrent)).toEqual({ restored: 0, deleted: 0, failed: 1 });
    expect(await store.all()).toEqual([]);
    store.close();
  });

  it('stops restoring the rest once the account has changed', async () => {
    const store = await fresh();
    let calls = 0;
    const isCurrent = () => ++calls <= 2;
    const second = holding('e1', { id: 'd2' });
    expect(await restoreCases([holding('e1'), second], store, isCurrent)).toEqual({ restored: 1, deleted: 0, failed: 1 });
    expect((await store.all()).map((one) => one.id)).toEqual(['d1']);
    store.close();
  });

  it('keeps a deleted case deleted and empty after a merge', async () => {
    const store = await fresh();
    await store.update('d1', () => holding('e1'));
    const gone = caseRecordOf({
      deleted: true,
      name: { value: '', at: LATER, device: 'dev-b' },
    });
    expect(await restoreCases([gone], store, () => true)).toEqual({ restored: 0, deleted: 1, failed: 0 });
    const merged = await store.get('d1');
    expect(merged?.deleted).toBe(true);
    expect(merged?.entries).toEqual([]);
    store.close();
  });

  it('stores only what survives a JSON round trip, with no undefined field', async () => {
    const store = await fresh();
    const damagedVersion = { ...versionOf('e1-v'), extra: undefined } as unknown;
    const backup = caseRecordOf({
      entries: [entryOf('e1', damagedVersion, { odd: true })],
      people: [personOf('p1', 'Invented Alpha', ['Invented A'])],
    });
    expect(await restoreCases([backup], store, () => true)).toEqual({ restored: 1, deleted: 0, failed: 0 });
    const stored = await store.get('d1');
    expect(stored).not.toBeNull();
    expect(hasUndefined(stored)).toBe(false);
    expect(JSON.parse(JSON.stringify(stored))).toEqual(stored);
    const versions = (stored?.entries[0]?.versions ?? []) as unknown[];
    expect(versions).toContainEqual({ odd: true });
    store.close();
  });
});
