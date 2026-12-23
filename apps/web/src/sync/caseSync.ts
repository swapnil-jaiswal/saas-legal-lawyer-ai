// C2c-2: one sync run of the case records. Contract: ../contractCaseRegister.ts.
// For each case: download every file this run lists for it, merge them with the local record in one store transaction,
// upload one new file when no single downloaded file already holds the merged record, then remove only the files
// downloaded in this run and only after the upload succeeded. A file is never changed in place, and sync makes no new
// name, title or purpose value or stamp: the merge keeps the value together with its own stamp.
import { mergeCaseRecords, sameCaseRecord } from '@arzi/core/caseMerge';
import { isNewCaseId } from '@arzi/core/caseState';
import { asStored } from '@arzi/core/caseStored';
import type { CaseRecord } from '@arzi/core/caseTypes';
import { DriveAccountError } from '../contract';
import { DamagedCaseFile } from './caseDrive';
import type { CaseSyncReport, CaseDriveApi, CaseStore, RemoteCaseFile, SyncCases } from '../contractCaseRegister';

/** A Drive file and the record it held when this run downloaded it. */
interface DownloadedCaseFile {
  file: RemoteCaseFile;
  record: CaseRecord;
}

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

// A stored copy that already has the stored shape is left untouched when the merge changes nothing.
const hasUndefined = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.some((item) => item === undefined || hasUndefined(item));
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return Object.keys(record).some((key) => record[key] === undefined) || Object.values(record).some(hasUndefined);
  }
  return value === undefined;
};

// Every file of one case in file id order, so every device keeps the same file in the clean-up.
const groupByCase = (files: readonly RemoteCaseFile[]): Map<string, RemoteCaseFile[]> => {
  const groups = new Map<string, RemoteCaseFile[]>();
  for (const file of files) {
    const group = groups.get(file.caseId);
    if (group) group.push(file);
    else groups.set(file.caseId, [file]);
  }
  for (const group of groups.values()) group.sort((a, b) => byText(a.fileId, b.fileId));
  return groups;
};

/** Phase 3: remove only the files downloaded in this run, keeping one that already holds the merged record. */
const cleanUp = async (
  planned: readonly DownloadedCaseFile[],
  stored: CaseRecord,
  drive: CaseDriveApi,
  aborted: () => boolean,
  report: CaseSyncReport,
): Promise<void> => {
  // Keep the smallest file id among the downloaded files that already hold the merged record.
  let kept: string | null = null;
  for (const { file, record } of planned) {
    if (!sameCaseRecord(record, stored)) continue;
    if (kept === null || file.fileId < kept) kept = file.fileId;
  }
  for (const { file } of planned) {
    if (file.fileId === kept) continue;
    if (aborted()) return;
    try {
      await drive.removeCase(file.fileId);
    } catch (error) {
      if (error instanceof DriveAccountError) throw error;
      // The file stays; removing it again is harmless in the next run.
      report.failed += 1;
    }
  }
};

export const syncCases: SyncCases = async (store: CaseStore, drive: CaseDriveApi, opts) => {
  const report: CaseSyncReport = { uploaded: 0, downloaded: 0, failed: 0 };
  const aborted = (): boolean => opts?.signal?.aborted === true;
  if (aborted()) return report;

  const remoteGroups = groupByCase(await drive.listCases());
  // A record or Drive file written by an earlier build with an empty or whitespace id is left exactly as it is:
  // new writes refuse such an id, so it cannot be uploaded, and counting it as failed on every run would hide
  // real failures. It is skipped here, so the run reports no failure and its data stays on the device.
  const localIds = (await store.all()).map((record) => record.id).filter(isNewCaseId);
  const caseIds = [...new Set([...localIds, ...remoteGroups.keys()])].filter(isNewCaseId).sort(byText);

  for (const id of caseIds) {
    if (aborted()) break;

    // Phase 1: download every file of this case and merge it with the stored record in one transaction.
    let stored: CaseRecord | null = null;
    const downloaded: DownloadedCaseFile[] = [];
    try {
      for (const file of remoteGroups.get(id) ?? []) {
        if (aborted()) break;
        let record: CaseRecord | null;
        try {
          record = await drive.downloadCase(file.fileId);
        } catch (error) {
          if (!(error instanceof DamagedCaseFile)) throw error;
          // Damaged for good: it is counted and left where it is, and must not keep this device's entries from going up.
          report.failed += 1;
          continue;
        }
        // null: another device removed the file meanwhile, so it holds nothing to keep.
        if (record === null) continue;
        // The file id only: the words of the file are never quoted in an error.
        if (record.id !== id) throw new Error(`Drive file ${file.fileId} holds another case`);
        report.downloaded += 1;
        // Normalised as stored, so a compared, merged or uploaded record holds no undefined value.
        downloaded.push({ file, record: asStored(record) });
      }
      if (aborted()) break;

      const incoming = downloaded.map(({ record }) => record);
      const written = await store.update(id, (current) => {
        // Normalise both sides before the merge, so a stored copy holding an undefined value equals its clean copy.
        const parts: CaseRecord[] = [...(current === null ? [] : [asStored(current)]), ...incoming.map(asStored)];
        if (parts.length === 0) return null;
        let merged = parts[0] as CaseRecord;
        for (const record of parts.slice(1)) merged = mergeCaseRecords(merged, record);
        const next = asStored(merged);
        // Nothing new: write nothing back, so an unchanged record already in the stored shape is not touched.
        const unchanged = current !== null && !hasUndefined(current) && sameCaseRecord(current, next);
        return unchanged ? null : next;
      });
      stored = written === null ? null : asStored(written);
    } catch (error) {
      // A token of another account stops the whole run: the session revokes it.
      if (error instanceof DriveAccountError) throw error;
      if (aborted()) break;
      report.failed += 1;
      continue;
    }
    if (stored === null) continue;

    // Phase 2: upload one new file unless a single downloaded file already holds the merged record.
    const heldByFile = downloaded.some(({ record }) => sameCaseRecord(record, stored));
    if (!heldByFile) {
      if (aborted()) break;
      try {
        await drive.uploadCase(stored);
        report.uploaded += 1;
      } catch (error) {
        if (error instanceof DriveAccountError) throw error;
        if (aborted()) break;
        report.failed += 1;
        // No clean-up: the files this run downloaded are the only copy of what was merged.
        continue;
      }
    }
    if (aborted()) break;

    // Phase 3: remove exactly the files downloaded in this run, keeping one that already holds the merged record.
    await cleanUp(downloaded, stored, drive, aborted, report);
  }

  return report;
};
