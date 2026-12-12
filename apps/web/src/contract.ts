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
// put stores the record exactly as given (the caller bumps versions with bumpVersion first).
// replaceIf runs in one IndexedDB transaction: it writes `next` only when the stored record's versions equal
// `expected` (same keys and counts; null means no record is stored) and returns false, writing nothing, otherwise.
// remove writes a tombstone: deleted true, versions bumped on `device`, updatedAt = now; a missing id is a no-op.
export interface DraftStore { list(): Promise<DraftMeta[]>; get(id: string): Promise<DraftRecord | null>; put(r: DraftRecord): Promise<void>;
  replaceIf(id: string, expected: Record<string, number> | null, next: DraftRecord): Promise<boolean>;
  remove(id: string, device: DeviceId, now: IsoDateTime): Promise<void>; all(): Promise<DraftRecord[]> }
// One database per Google account: the name is derived from accountKey (the session's sub), never from the email,
// so two accounts on one browser never see each other's drafts.
export type OpenDraftStore = (accountKey: string) => Promise<DraftStore>;
export type PersistState = 'granted' | 'denied' | 'unsupported' | 'unknown';
export type RequestPersistentStorage = (nav?: Pick<Navigator, 'storage'>) => Promise<PersistState>;
export interface DriveTokenSource { getAccessToken(): Promise<string>; revoke(): void }
// loginHint: the signed-in email, passed to Google so the token is for the same account. default scope drive.appdata
export type CreateDriveTokenSource = (d: { clientId: string; loginHint: string; getGoogle(): unknown; nowMs(): number; scope?: string }) => DriveTokenSource;
export interface RemoteDraftFile { fileId: string; draftId: string; revision: number; updatedAt: IsoDateTime }
// File name draft-<id>.json in appDataFolder. listRemote may return several files for one draftId.
// accountEmail: the Drive user's email from the about endpoint, so the site can refuse a token for another account.
export interface DriveApi { listRemote(): Promise<RemoteDraftFile[]>; download(fileId: string): Promise<DraftRecord>;
  upload(r: DraftRecord, fileId?: string): Promise<RemoteDraftFile>; remove(fileId: string): Promise<void>;
  accountEmail(): Promise<string> }
export type CreateDriveApi = (d: { getAccessToken(): Promise<string>; fetchImpl?: typeof fetch }) => DriveApi;
export interface SyncReport { uploaded: number; downloaded: number; conflictCopies: string[] }
// For each draftId: download every remote file, merge them into one, then merge with the local record.
// Local writes go only through store.replaceIf with the versions read at the start; a false result leaves that
// draft for the next sync. The merged record is uploaded to one file; the other files for that draftId are removed
// only after that upload succeeded. Conflict copies are stored and uploaded like any other draft.
// Once opts.signal is aborted, sync stops before its next write (local or remote) and resolves with the report so far.
export type SyncDrafts = (store: DraftStore, drive: DriveApi, merge: MergeDraftsFn, now: () => IsoDateTime, newId: () => string,
  opts?: { signal?: AbortSignal }) => Promise<SyncReport>;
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
