import type { ReactNode } from 'react';
import type { DeviceId, DraftMeta, DraftRecord, DraftStatus, IsoDate, IsoDateTime, PaperSize, UsageSnapshot } from '@arzi/core/types';
import type { ErrorCode, HealthResponse, MeResponse } from '@arzi/core/api';
import type { MergeDraftsFn } from '@arzi/core/signatures';
export type RelayResult<T> = { ok: true; data: T } | { ok: false; status: number; code: ErrorCode | 'network'; message: string };
export interface RelayClient { health(): Promise<RelayResult<HealthResponse>>; me(): Promise<RelayResult<MeResponse>> }
export type CreateRelayClient = (o: { baseUrl: string; getIdToken(): string | null; fetchImpl?: typeof fetch }) => RelayClient;
export interface GoogleSession { idToken: string; email: string; sub: string; expiresAtMs: number } // sub: Google's stable account id
export interface GoogleAuth { init(clientId: string): Promise<void>; renderButton(el: HTMLElement): void;
  current(): GoogleSession | null; onChange(cb: (s: GoogleSession | null) => void): () => void; signOut(): void }
export type CreateGoogleAuth = (d: { loadScript(src: string): Promise<void>; nowMs(): number; getGoogle(): unknown }) => GoogleAuth;
// put CREATES only: it stores the record exactly as given and rejects (writing nothing) when a record with that id
// is already stored, tombstones included. Every later change goes through replaceIf with the versions the editor
// loaded (the caller bumps versions with bumpVersion first), so two tabs on one device can never lose an edit: of two
// replaceIf calls with the same expected versions, the second returns false. The caller then re-reads: a change of
// single fields (MetaPatch) is applied to the fresh record; an edited body is never written over the fresh one, it is
// stored as a conflict copy under a new id (shaped like the copy mergeDrafts makes) unless it equals the stored body,
// and the editor goes on with the fresh record and its versions.
// replaceIf runs in one IndexedDB transaction: it writes `next` only when the stored record's versions equal
// `expected` (same keys and counts; null means no record is stored) and returns false, writing nothing, otherwise.
// remove, in one transaction too, writes a tombstone (deleted true, versions bumped on `device`, updatedAt = now) only
// when the stored versions equal `expected`, the versions the advocate saw, and returns true. It returns false and
// writes nothing otherwise, so an edit made elsewhere is never deleted unseen. A missing id or a tombstone: true, no write.
export interface DraftStore { list(): Promise<DraftMeta[]>; get(id: string): Promise<DraftRecord | null>; put(r: DraftRecord): Promise<void>;
  replaceIf(id: string, expected: Record<string, number> | null, next: DraftRecord): Promise<boolean>;
  remove(id: string, expected: Record<string, number>, device: DeviceId, now: IsoDateTime): Promise<boolean>; all(): Promise<DraftRecord[]> }
// One database per Google account: the name is derived from accountKey (the session's sub), never from the email,
// so two accounts on one browser never see each other's drafts.
export type OpenDraftStore = (accountKey: string) => Promise<DraftStore>;
export type PersistState = 'granted' | 'denied' | 'unsupported' | 'unknown';
export type RequestPersistentStorage = (nav?: Pick<Navigator, 'storage'>) => Promise<PersistState>;
// Created per signed-in session (in openDrive) and revoked on sign-out; never shared between sessions.
export interface DriveTokenSource { getAccessToken(): Promise<string>; revoke(): void }
// loginHint: the signed-in email, passed to Google so the token is for the same account. default scope drive.appdata
export type CreateDriveTokenSource = (d: { clientId: string; loginHint: string; getGoogle(): unknown; nowMs(): number; scope?: string }) => DriveTokenSource;
export interface RemoteDraftFile { fileId: string; draftId: string; revision: number; updatedAt: IsoDateTime }
// File name draft-<id>.json in appDataFolder. listRemote may return several files for one draftId.
// Drive files never change: upload always creates a NEW file (POST, never PATCH, no fileId parameter); a file is
// only ever created or removed.
// accountEmail: the Drive user's email from the about endpoint.
// Account check: before an access token is used for anything else, the API reads the account email with THAT token
// (about endpoint) and compares it with expectedEmail without regard to case. Each new token (a different string from
// getAccessToken, also after a refresh) is checked once; a token already checked is not checked again. On a mismatch,
// or when the check itself fails (network, non-2xx, no email in the answer), the call rejects with DriveAccountError
// and sends no other request with that token: nothing is listed, downloaded, uploaded or removed.
// accountEmail() itself only reads and returns the email for the current token; it neither compares it nor marks the
// token as checked. Accepted risk: an address that moves to another Google account within one session is not noticed.
// Draft files hold real client names. That is the owner's decision for the advocate's own Drive; text that goes to the
// relay or a model is masked first, without exception.
// A file that is gone (404): download resolves with null, remove counts as done.
// signal: the sync session's abort signal (sign-out or an account change aborts it). It is checked after every wait
// for a token or an account check, right before each request is sent, and given to every fetch, so nothing is listed,
// downloaded, uploaded or removed once the session has stopped.
export interface DriveApi { listRemote(): Promise<RemoteDraftFile[]>; download(fileId: string): Promise<DraftRecord | null>;
  upload(r: DraftRecord): Promise<RemoteDraftFile>; remove(fileId: string): Promise<void>;
  accountEmail(): Promise<string> }
export type CreateDriveApi = (d: { getAccessToken(): Promise<string>; expectedEmail: string; fetchImpl?: typeof fetch; signal?: AbortSignal }) => DriveApi;
// Thrown by DriveApi when the token belongs to another account or the account check fails. Defined here (contract-
// owned) so App and the sync session can tell it apart from other errors with instanceof.
export class DriveAccountError extends Error {
  readonly reason: 'mismatch' | 'check_failed'
  constructor(reason: 'mismatch' | 'check_failed', message?: string) {
    super(message ?? (reason === 'mismatch' ? 'Drive belongs to a different account' : 'Drive account check failed'))
    this.name = 'DriveAccountError'
    this.reason = reason
  }
}
export interface SyncReport { uploaded: number; downloaded: number; conflictCopies: string[] }
// A run has three phases. Phase 1, for each draftId in this order:
// 0. A device's own counter in Drive is never ahead of its own local record, unless the browser profile was copied or
//    rolled back and saves under one device id on two machines. When any downloaded record of the draft holds a
//    higher count for opts.deviceId than the local record as read, the local record is contested as in the rule for
//    equal counts: it is not dropped because another record is ahead of it, it meets the others as a concurrent
//    record (both sides carrying the highest count of every device, so the merge cannot tell which is ahead) and
//    survives as the winner or as a conflict copy, also against a tombstone - a possible extra copy, never a loss.
//    When a record that is ahead holds the same text, nothing is kept and no copy is made. The check is made on the
//    local record each attempt reads, so a save by a second tab on this device causes no copy.
// 1. read the local record (its versions are `expected`); download EVERY remote file of the draft (a null download is
//    skipped); then fold the local record and all downloaded ones with merge into one merged record. One record of
//    this set is dropped only when another record OF THE SET, as read (never a merge result), holds the same record
//    or is really ahead of it (every count at least as high, one higher); every other record survives, as the winner
//    or as a conflict copy. Records with equal counts and the same content are one record. Records with equal counts
//    and DIFFERENT content are never dropped because another record is ahead of them: they stay in the fold, meet
//    each other first (the order below) and survive as the winner or as a conflict copy - a possible double copy,
//    never a loss. Order: first those with equal versions among each other (local first, then ascending
//    fileId), because an equal pair has to meet before either side is merged with something that is ahead of it;
//    then the results and the rest in the same order. Each record meets the winner so far carrying the winner's
//    ORIGINAL versions, never the counts an earlier step added, so no member is hidden; the winner finally takes the
//    highest count of every device of every folded record plus the entries the merges added ("m:"). Conflict copies
//    from every merge are kept.
// 2. store each conflict copy locally (store.replaceIf(copy id, null, copy); it has a fresh id).
// 3. store.replaceIf(id, expected, merged) when merged differs from the local copy. On a false result steps
//    1 to 3 are done once more for that draft, with the files already downloaded and a fresh local read, without
//    storing a second copy of a losing record that this run already copied (same title, body and every other field
//    the advocate can edit; a difference in any of them makes a new copy); a second
//    false leaves it for the next sync: no upload or removal of its files in this run.
// Phase 2, uploads: first every conflict copy of this run and every local record that has no file on Drive (so also a
//    conflict copy left by an interrupted earlier run), then each merged record, unless a downloaded file already holds
//    exactly it (equal content, versions included). No record is uploaded twice in a run.
// Phase 3, clean-up, only when EVERY upload of phase 2 succeeded: for each draft finished in phase 1 remove exactly the
//    files it downloaded (never a file listed or created later), except one kept file that already holds the merged
//    record; among equal files the one with the smallest fileId is kept.
// `record` of a MergeResult is written wherever it differs from that side's copy, whatever `winner` says.
// Because Drive files are never changed and only downloaded files are removed, two devices that sync at the same
// time can never overwrite or delete each other's edit: each edit always exists in some file or local store.
// Accepted: two devices that meet the same conflict at the same moment may each make a conflict copy (a harmless
// double, never a loss).
// Once opts.signal is aborted, sync stops before its next write (local or remote) and resolves with the report so far.
// The same signal is the Drive client's own (CreateDriveApi): after it is aborted the client sends no request at all.
export type SyncDrafts = (store: DraftStore, drive: DriveApi, merge: MergeDraftsFn, now: () => IsoDateTime, newId: () => string,
  // deviceId: this browser's own device id for this account (see GetDeviceId), so a local record its own counter in
  // Drive is ahead of can be told apart (step 0). Without it every record is treated by its counts alone.
  opts?: { signal?: AbortSignal; deviceId?: DeviceId }) => Promise<SyncReport>;
export type MetaPatch = Partial<Pick<DraftMeta, 'status' | 'dueDate' | 'urgent' | 'nextDate' | 'orderNote'>>;
export interface SignInScreenProps { status: 'loading' | 'signed_out' | 'not_allowed' | 'error'; message?: string; renderGoogleButton(el: HTMLElement): void }
export interface NavItem { id: string; label: string }
export interface AppLayoutProps { email: string | null; nav: NavItem[]; current: string; onNavigate(id: string): void; onSignOut(): void; banner?: ReactNode; children: ReactNode }
export interface UsageMeterProps { usage: UsageSnapshot | null; loading: boolean; error?: string }
export interface SyncStatusProps { state: 'not_connected' | 'idle' | 'syncing' | 'error' | 'offline'; lastSyncedAt: IsoDateTime | null; onSyncNow(): void; onConnect(): void }
export interface DueListProps { items: DraftMeta[]; today: IsoDate; onOpen(id: string): void }
export interface DraftsListProps { drafts: DraftMeta[]; today: IsoDate; onOpen(id: string): void; onUpdateMeta(id: string, patch: MetaPatch): void; statuses: DraftStatus[] }
export interface NewDraftFormProps { onCreate(input: { title: string; paperSize: PaperSize }): void; defaultPaperSize?: PaperSize }
export interface BackupPanelProps { onExport(password: string): Promise<Blob>; onImport(file: File, password: string): Promise<{ imported: number; conflictCopies: number }>;
  persistence: PersistState; onRequestPersistence(): void }
// Drive sync for one signed-in account: apps/web/src/app/syncSession.ts exports createSyncSession: CreateSyncSession.
// message: why the last connect or sync did not happen (e.g. Drive belongs to a different account), else null.
export interface SyncSnapshot { state: SyncStatusProps['state']; lastSyncedAt: IsoDateTime | null; message: string | null }
// connect() is called only from the advocate's click: it calls openDrive and drive.accountEmail() before its first
// await, so Google's pop-up opens inside that click. A Drive email other than `email` (case-insensitive) is refused:
// revoke(), state stays 'not_connected', message set, syncDrafts never called. On a match it runs one sync.
// A DriveAccountError from any later Drive call (for example a refreshed token of another account) is treated the
// same way: revoke(), state 'not_connected', message set.
// syncNow() while a sync runs returns that run and starts no second one. stop() (sign-out or account change) aborts
// the signal given to syncDrafts and revokes the token; after stop() no callback fires and nothing new starts.
// A failed sync sets state 'error' and never writes or deletes a local draft itself.
export interface SyncSession { connect(): Promise<void>; syncNow(): Promise<void>; stop(): void; snapshot(): SyncSnapshot }
export interface SyncSessionDeps {
  store: DraftStore;                 // the signed-in account's store
  email: string;                     // the signed-in email; Drive's accountEmail() must equal it
  // createDriveTokenSource (per session) + createDriveApi with expectedEmail = loginHint; no network until used
  openDrive(loginHint: string): { drive: DriveApi; revoke(): void };
  syncDrafts: SyncDrafts;            // sync/sync.ts
  merge: MergeDraftsFn;              // mergeDrafts from @arzi/core/drafts
  now(): IsoDateTime;
  newId(): string;                   // ids for conflict copies: a v4 UUID (crypto.randomUUID())
  deviceId: DeviceId;                // this account's device id, handed to syncDrafts (opts.deviceId)
  onChange(s: SyncSnapshot): void;   // drives SyncStatus
  onSynced(): void;                  // after every finished run (success or failure): reload the drafts list
}
export type CreateSyncSession = (d: SyncSessionDeps) => SyncSession;
// What App gets: createSyncSession with openDrive, syncDrafts, merge, now and newId already bound (main.tsx).
export type StartSync = (o: Pick<SyncSessionDeps, 'store' | 'email' | 'deviceId' | 'onChange' | 'onSynced'>) => SyncSession;
// apps/web/src/app/deviceId.ts exports getDeviceId: GetDeviceId. Returns the id stored for this account (key derived from
// accountKey, the session's sub); creates it with randomId() the first time and whenever storeIsEmpty is true (the
// account's store holds no record at all, tombstones included), so a store that was cleared and restored from a backup
// never counts again under a device id that Drive already knows. Never the email. App calls it exactly once per
// sign-in, right after the store is open and before any save, import or sync, and keeps the id for that session.
// Accepted: a browser profile rolled back as a whole (store and device id together) can't be told from a normal one.
export type GetDeviceId = (storage: Pick<Storage, 'getItem' | 'setItem'>, accountKey: string, randomId: () => string, storeIsEmpty: boolean) => DeviceId;
