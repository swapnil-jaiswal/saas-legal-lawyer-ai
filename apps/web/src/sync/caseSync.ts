// C2c-2: one sync run of the case records. Contract: ../contractCaseRegister.ts.
// For each case: download every file this run lists for it, merge them with the local record in one store transaction,
// upload one new file when no single downloaded file already holds the merged record, then remove only the files
// downloaded in this run and only after the upload succeeded. A file is never changed in place, and sync makes no new
// name, title or purpose value or stamp: the merge keeps the value together with its own stamp.
import { mergeCaseRecords, sameCaseRecord } from '@arzi/core/caseMerge';
import type { CaseRecord } from '@arzi/core/caseTypes';
import { DriveAccountError } from '../contract';
import type { CaseSyncReport, CaseDriveApi, CaseStore, RemoteCaseFile, SyncCases } from '../contractCaseRegister';

/** A Drive file and the record it held when this run downloaded it. */
interface DownloadedCaseFile {
  file: RemoteCaseFile;
  record: CaseRecord;
}

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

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
  const localIds = (await store.all()).map((record) => record.id);
  const caseIds = [...new Set([...localIds, ...remoteGroups.keys()])].sort(byText);

  for (const id of caseIds) {
    if (aborted()) break;

    // Phase 1: download every file of this case and merge it with the stored record in one transaction.
    let stored: CaseRecord | null = null;
    const downloaded: DownloadedCaseFile[] = [];
    try {
      for (const file of remoteGroups.get(id) ?? []) {
        if (aborted()) break;
        const record = await drive.downloadCase(file.fileId);
        // null: another device removed the file meanwhile, so it holds nothing to keep.
        if (record === null) continue;
        // The file id only: the words of the file are never quoted in an error.
        if (record.id !== id) throw new Error(`Drive file ${file.fileId} holds another case`);
        report.downloaded += 1;
        downloaded.push({ file, record });
      }
      if (aborted()) break;

      const incoming = downloaded.map(({ record }) => record);
      stored = await store.update(id, (current) => {
        const parts: CaseRecord[] = [...(current === null ? [] : [current]), ...incoming];
        if (parts.length === 0) return null;
        let merged = parts[0] as CaseRecord;
        for (const record of parts.slice(1)) merged = mergeCaseRecords(merged, record);
        // Nothing new: write nothing back, so an unchanged record is not touched.
        return current !== null && sameCaseRecord(current, merged) ? null : merged;
      });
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
