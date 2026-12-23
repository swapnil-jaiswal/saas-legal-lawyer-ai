// C2c-2: a sync run of the case records, on fakes in memory.
import { describe, expect, it, vi } from 'vitest';
import { caseRecordOf, entryOf, versionOf } from '@arzi/core/caseFixtures';
import type { CaseRecord } from '@arzi/core/caseTypes';
import type { CaseDriveApi, CaseStore } from '../contractCaseRegister';
import { syncCases } from './caseSync';

const memory = (...records: CaseRecord[]): CaseStore => {
  const rows = new Map(records.map((one) => [one.id, one]));
  return { get: async (id) => rows.get(id) ?? null, all: async () => [...rows.values()], close: () => {},
    update: async (id, change) => { const next = change(rows.get(id) ?? null); if (next !== null) rows.set(id, next); return rows.get(id) ?? null; } };
};
const folder = (...records: CaseRecord[]) => {
  const files = new Map(records.map((one, i) => [`f${i}`, one]));
  let next = files.size;
  const drive = { listCases: vi.fn(async () => [...files].map(([fileId, one]) => ({ fileId, caseId: one.id }))),
    downloadCase: vi.fn(async (id: string) => files.get(id) ?? null),
    uploadCase: vi.fn(async (one: CaseRecord) => { const fileId = `f${next++}`; files.set(fileId, structuredClone(one)); return { fileId, caseId: one.id }; }),
    removeCase: vi.fn(async (id: string) => void files.delete(id)) } satisfies CaseDriveApi;
  return { files, drive };
};
const holding = (...ids: string[]) => caseRecordOf({ entries: ids.map((id) => entryOf(id, versionOf(`${id}-v`))) });
const idsOf = (record: CaseRecord | null | undefined) => record?.entries.map((one) => one.id);

describe('syncCases', () => {
  it('merges both sides, uploads one new file and removes only what it downloaded', async () => {
    const store = memory(holding('e1'));
    const { files, drive } = folder(holding('e2'), holding('e3'));
    drive.uploadCase.mockImplementationOnce(async (one) => { files.set('new', one); files.set('late', holding('e4')); return { fileId: 'new', caseId: 'd1' }; });
    expect(await syncCases(store, drive)).toEqual({ uploaded: 1, downloaded: 2, failed: 0 });
    expect(idsOf(await store.get('d1'))).toEqual(['e1', 'e2', 'e3']);
    expect([...files.keys()]).toEqual(['new', 'late']);
  });
  it('does nothing when both sides hold the same record', async () => {
    const { drive } = folder(holding('e1'));
    expect(await syncCases(memory(holding('e1')), drive)).toEqual({ uploaded: 0, downloaded: 1, failed: 0 });
    expect(drive.uploadCase).not.toHaveBeenCalled();
    expect(drive.removeCase).not.toHaveBeenCalled();
  });
  it('removes no file when the upload fails, and keeps the merged record here', async () => {
    const store = memory(holding('e1'));
    const { files, drive } = folder(holding('e2'));
    drive.uploadCase.mockRejectedValueOnce(new Error('invented failure'));
    expect(await syncCases(store, drive)).toMatchObject({ uploaded: 0, failed: 1 });
    expect(files.size).toBe(1);
    expect(idsOf(await store.get('d1'))).toEqual(['e1', 'e2']);
  });
  it('brings a case back on an empty browser and stops when the session ends', async () => {
    const store = memory();
    await syncCases(store, folder(holding('e1')).drive);
    expect(idsOf(await store.get('d1'))).toEqual(['e1']);
    const { drive } = folder(holding('e1'));
    await syncCases(memory(holding('e2')), drive, { signal: AbortSignal.abort() }).catch(() => undefined);
    expect(drive.uploadCase).not.toHaveBeenCalled();
  });
});
