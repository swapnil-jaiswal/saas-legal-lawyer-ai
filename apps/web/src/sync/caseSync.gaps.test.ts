// C2c-2: a sync run of the case records, when Drive refuses, stops or holds a wrong file. On fakes in memory.
import { describe, expect, it, vi } from 'vitest';
import { caseRecordOf, entryOf, versionOf } from '@arzi/core/caseFixtures';
import type { CaseRecord } from '@arzi/core/caseTypes';
import { DriveAccountError } from '../contract';
import type { CaseDriveApi, CaseStore } from '../contractCaseRegister';
import { DamagedCaseFile } from './caseDrive';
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

describe('syncCases: a file that is not this case, or a refused or stopped Drive call', () => {
  it('a Drive refusal to remove one old file is counted as failed, and the other old files are still removed', async () => {
    const store = memory(holding('e1'));
    const { files, drive } = folder(holding('e2'), holding('e3'));
    drive.removeCase.mockRejectedValueOnce(new Error('invented failure'));
    expect(await syncCases(store, drive)).toMatchObject({ uploaded: 1, failed: 1 });
    expect(drive.removeCase).toHaveBeenCalledTimes(2);
    expect(files.has('f0')).toBe(true);
    expect(files.has('f1')).toBe(false);
    expect(idsOf(await store.get('d1'))).toEqual(['e1', 'e2', 'e3']);
  });
  it('an account error while removing a file ends the run with that error', async () => {
    const store = memory(holding('e1'));
    const { drive } = folder(holding('e2'), holding('e3'));
    drive.removeCase.mockRejectedValueOnce(new DriveAccountError('check_failed'));
    await expect(syncCases(store, drive)).rejects.toBeInstanceOf(DriveAccountError);
  });
  it('an abort during the clean-up removes no further old file', async () => {
    const store = memory(holding('e1'));
    const { files, drive } = folder(holding('e2'), holding('e3'));
    const controller = new AbortController();
    drive.removeCase.mockImplementationOnce(async (id: string) => { controller.abort(); files.delete(id); });
    await syncCases(store, drive, { signal: controller.signal });
    expect(drive.removeCase).toHaveBeenCalledTimes(1);
    expect(files.has('f1')).toBe(true);
  });
  it('an account error on upload ends the run and removes no downloaded file', async () => {
    const store = memory(holding('e1'));
    const { files, drive } = folder(holding('e2'));
    drive.uploadCase.mockRejectedValueOnce(new DriveAccountError('check_failed'));
    await expect(syncCases(store, drive)).rejects.toBeInstanceOf(DriveAccountError);
    expect(drive.removeCase).not.toHaveBeenCalled();
    expect(files.has('f0')).toBe(true);
  });
  it('an account error on download ends the run and writes nothing here or on Drive', async () => {
    const store = memory(holding('e1'));
    const { drive } = folder(holding('e2'));
    drive.downloadCase.mockRejectedValueOnce(new DriveAccountError('mismatch'));
    await expect(syncCases(store, drive)).rejects.toBeInstanceOf(DriveAccountError);
    expect(idsOf(await store.get('d1'))).toEqual(['e1']);
    expect(drive.uploadCase).not.toHaveBeenCalled();
    expect(drive.removeCase).not.toHaveBeenCalled();
  });

  it('a damaged Drive file does not stop this device from uploading its own entries', async () => {
    const store = memory(holding('e1'));
    const { drive } = folder(holding('e2'));
    drive.downloadCase.mockRejectedValueOnce(new DamagedCaseFile('Drive file f0 does not hold a case record'));
    expect(await syncCases(store, drive)).toMatchObject({ uploaded: 1, failed: 1 });
    expect(drive.uploadCase).toHaveBeenCalledTimes(1);
  });

  it('a file that could not be read this time still stops the case, so nothing is uploaded over it', async () => {
    const store = memory(holding('e1'));
    const { drive } = folder(holding('e2'));
    drive.downloadCase.mockRejectedValueOnce(new Error('Network'));
    expect(await syncCases(store, drive)).toMatchObject({ uploaded: 0, failed: 1 });
    expect(drive.uploadCase).not.toHaveBeenCalled();
  });
});
