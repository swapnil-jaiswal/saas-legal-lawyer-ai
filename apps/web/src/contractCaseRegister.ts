// Web contract of the case register. Planner-owned: no piece edits this file. Core contract: @arzi/core/caseTypes.
import type { CaseFlag } from '@arzi/core/caseFlags';
import type { EntryInput, EntryProblem, PaperOffer } from '@arzi/core/caseEntries';
import type { PaperRow } from '@arzi/core/casePapers';
import type { Take, TakeRow } from '@arzi/core/caseTaking';
import type { CaseEntry, CasePaperState, CaseRecord, CaseVersion, FiledMark, FlagChoice, VersionReason } from '@arzi/core/caseTypes';
import type { DraftRecord, IsoDate, IsoDateTime } from '@arzi/core/types';
import type { T } from './contractNext';

// app/caseRegisterSetting.ts: the switch. VITE_CASE_REGISTER, on only for the exact value 'on' (any case, trimmed).
export interface CaseRegisterSetting { enabled: boolean }

// storage/caseStore.ts: a database of its own for each account, `arzi-cases-<accountKey>`, version 1, store 'cases'.
export interface CaseStore {
  get(id: string): Promise<CaseRecord | null>;
  /** Every record, deleted ones included. */
  all(): Promise<CaseRecord[]>;
  /** Reads the stored record, hands it to `change` and writes the answer, in one transaction, so no other tab can write
   *  between. null back from change writes nothing. change is synchronous. Answers what is stored afterwards. */
  update(id: string, change: (stored: CaseRecord | null) => CaseRecord | null): Promise<CaseRecord | null>;
  close(): void;
}
export type OpenCaseStore = (accountKey: string) => Promise<CaseStore>;

// sync/caseDrive.ts: file name `case-<id>.json`, appProperties exactly { caseFile: <id> }; never a draftId, revision or
// updatedAt, so an older build ignores it. The same account check, signal and error rules as sync/drive.ts.
export interface RemoteCaseFile { fileId: string; caseId: string }
export interface CaseDriveApi {
  listCases(): Promise<RemoteCaseFile[]>;
  /** null: the file is gone. */
  downloadCase(fileId: string): Promise<CaseRecord | null>;
  uploadCase(record: CaseRecord): Promise<RemoteCaseFile>;
  removeCase(fileId: string): Promise<void>;
}
export type CreateCaseDriveApi = (d: { getAccessToken(): Promise<string>; expectedEmail: string; fetchImpl?: typeof fetch;
  signal?: AbortSignal }) => CaseDriveApi;
// sync/caseSync.ts: for each case, download all its files, merge them into the store, upload when no single file holds
// the merged record, then remove only files downloaded in this run and only after the upload succeeded.
export interface CaseSyncReport { uploaded: number; downloaded: number; failed: number }
export type SyncCases = (store: CaseStore, drive: CaseDriveApi, opts?: { signal?: AbortSignal }) => Promise<CaseSyncReport>;

// app/restoreCases.ts
export interface CaseRestoreOutcome { restored: number; deleted: number; failed: number }
/** Merges each case of a backup into the store. A value that is no case record counts as failed; nothing throws. */
export type RestoreCases = (cases: readonly unknown[], store: CaseStore, isCurrent: () => boolean) => Promise<CaseRestoreOutcome>;

// features/caseRegister: every component is controlled; none reads a store, a clock or the network.
/** EntryForm.tsx: a typed entry or a new version. `names` are offered for the people list before the save.
 *  onSave: true: saved; false: not saved, the form shows the existing not-saved words. */
export interface EntryFormProps { t: T; kind: 'new' | 'version'; initial: EntryInput | null; problem: EntryProblem | null
  namesIn(texts: readonly string[]): string[];
  onSave(input: EntryInput, reason: VersionReason | null, names: readonly string[]): Promise<boolean>; onCancel(): void }
/** RegisterEntries.tsx: the entries with standing, source, history and withdraw. thisDeviceId: the id of this device,
 *  so a version is shown as "This device" or "Another device". */
export interface RegisterEntriesProps { t: T; entries: readonly CaseEntry[]; lookAlikes: readonly (readonly [string, string])[]
  /** The id of this device, given by the caller. */
  thisDeviceId: string
  onNew(): void; onVersion(entryId: string): void; onWithdraw(entryId: string): void; onSettle(entryId: string): void }
/** EntryConflict.tsx: the versions in force side by side with device and time. thisDeviceId: the id of this device,
 *  so a version is shown as "This device" or "Another device". */
export interface EntryConflictProps { t: T; versions: readonly CaseVersion[]
  /** The id of this device, given by the caller. */
  thisDeviceId: string
  onPick(version: CaseVersion): void; onType(): void; onClose(): void }
/** DeleteCase.tsx: one confirmation that names the case and counts what goes.
 *  onDelete: true: deleted; false: not deleted, the screen shows the existing not-saved words. */
export interface DeleteCaseProps { t: T; name: string; entries: number; papers: number; onDelete(): Promise<boolean>; onCancel(): void }
/** AddToRegister.tsx: the offers of a paper, none ticked, the standing visible beside each and 'ours' at the start.
 *  onAdd: true: saved; false: not saved, the screen shows the existing not-saved words. */
export interface AddToRegisterProps { t: T; offers: readonly PaperOffer[]; lookAlikesOf(offer: PaperOffer): readonly CaseEntry[]
  onAdd(items: readonly AddItem[]): Promise<boolean>; onCancel(): void }
export interface AddItem { offer: PaperOffer; standing: EntryInput['standing']; by: EntryInput['by']
  /** new: a different item. same and version name the entry that is already there. */
  as: { kind: 'new' } | { kind: 'same' | 'version'; entryId: string } }
/** JoinCase.tsx: "Add to a case". Names both sides before the link is made.
 *  onJoin and onStart: true: done; false: not done, the screen shows the existing not-saved words. */
export interface JoinCaseProps { t: T; paperTitle: string; cases: readonly { id: string; name: string; papers: number }[]
  onJoin(caseId: string): Promise<boolean>; onStart(name: string): Promise<boolean>; onCancel(): void }
/** TakeList.tsx: "From the case register", used by the start screen and by an open paper. */
export interface TakeListProps { t: T; rows: readonly TakeRow[]; value: readonly Take[]; lastSyncedAt: IsoDateTime | null
  /** The order the paper already holds, shown beside the new one. */
  heldOrder: string | null
  /** The open paper's confirmed items that are not in the register yet. */
  notYet: readonly PaperOffer[]; onChange(next: readonly Take[]): void; onAddAndTake(offer: PaperOffer): Promise<boolean>
  /** Entry ids whose words changed after the list was drawn. */
  changed: readonly string[] }
/** FlagList.tsx: every flag of a paper on one screen. */
export interface FlagListProps { t: T; flags: readonly CaseFlag[]; filed: boolean; onChoose(flag: CaseFlag, choice: FlagChoice): void
  onOpenRegister(entryId: string): void; onOwnWords(flag: CaseFlag, reason: 'corrected' | 'later' | null): void }
/** PaperList.tsx: the papers of the case. */
export interface PaperListProps { t: T; rows: readonly PaperRow[]; onOpen(draftId: string): void; onPurpose(draftId: string, purpose: string): void
  onFiled(draftId: string, mark: FiledMark): void; onTakeOut(draftId: string): void; onUndo(draftId: string): void }
/** CasePage.tsx: puts the parts above on one page. missing: the case record is not on this device. */
export interface CasePageProps { t: T; today: IsoDate; state: CaseRegisterState
  /** The ISO time to stamp a change; the caller gives it, the page never reads a clock. */
  now(): string
  /** The id of this device, given by the caller. */
  deviceId: string
  /** A fresh id for a new entry, version or person; the page never makes one itself. */
  newId(): string
  /** Opens the paper with this draft id. */
  onOpenPaper(draftId: string): void
  /** Writes a paper's caseRegister state. true: stored; false: not stored, the page shows its not-saved words. */
  onWritePaperState(draftId: string, next: CasePaperState): Promise<boolean> }

// app/useCaseRegister.ts: the one hook that owns the store, the sync and every write. App.tsx calls it once.
export interface CaseRegisterDeps { openStore: OpenCaseStore; openDrive?(email: string): { drive: CaseDriveApi; revoke(): void } }
export interface CaseRegisterState {
  /** The record of the open case; 'missing' when a paper names a case that is not on this device. */
  record: CaseRecord | 'missing' | null
  papers: readonly DraftRecord[]
  lastSyncedAt: IsoDateTime | null
  busy: boolean
  /** A sentence already in the interface language, or null. */
  error: string | null
  /** Runs one change of the record and answers false when it was not stored. */
  change(next: (record: CaseRecord) => CaseRecord): Promise<boolean>
}
/** App's optional prop. Absent: the switch is off and nothing of the register is drawn, opened, synced or written. */
export interface AppCaseRegisterProps { caseRegister?: CaseRegisterDeps }
