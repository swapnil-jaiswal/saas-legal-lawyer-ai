import type { ReactNode } from 'react';
import type { DraftMeta, DraftRecord, DraftStatus, IsoDate, IsoDateTime, PaperSize, UsageSnapshot } from '@arzi/core/types';
import type { ErrorCode, HealthResponse, MeResponse } from '@arzi/core/api';
import type { MergeDraftsFn } from '@arzi/core/signatures';
export type RelayResult<T> = { ok: true; data: T } | { ok: false; status: number; code: ErrorCode | 'network'; message: string };
export interface RelayClient { health(): Promise<RelayResult<HealthResponse>>; me(): Promise<RelayResult<MeResponse>> }
export type CreateRelayClient = (o: { baseUrl: string; getIdToken(): string | null; fetchImpl?: typeof fetch }) => RelayClient;
export interface GoogleSession { idToken: string; email: string; expiresAtMs: number }
export interface GoogleAuth { init(clientId: string): Promise<void>; renderButton(el: HTMLElement): void;
  current(): GoogleSession | null; onChange(cb: (s: GoogleSession | null) => void): () => void; signOut(): void }
export type CreateGoogleAuth = (d: { loadScript(src: string): Promise<void>; nowMs(): number; getGoogle(): unknown }) => GoogleAuth;
export interface DraftStore { list(): Promise<DraftMeta[]>; get(id: string): Promise<DraftRecord | null>; put(r: DraftRecord): Promise<void>;
  remove(id: string): Promise<void>; all(): Promise<DraftRecord[]> }   // remove = tombstone (deleted: true, revision + 1)
export type OpenDraftStore = (dbName?: string) => Promise<DraftStore>;  // default 'arzi'
export type PersistState = 'granted' | 'denied' | 'unsupported' | 'unknown';
export type RequestPersistentStorage = (nav?: Pick<Navigator, 'storage'>) => Promise<PersistState>;
export interface DriveTokenSource { getAccessToken(): Promise<string>; revoke(): void }
export type CreateDriveTokenSource = (d: { clientId: string; getGoogle(): unknown; nowMs(): number; scope?: string }) => DriveTokenSource; // default scope drive.appdata
export interface RemoteDraftFile { fileId: string; draftId: string; revision: number; updatedAt: IsoDateTime }
export interface DriveApi { listRemote(): Promise<RemoteDraftFile[]>; download(fileId: string): Promise<DraftRecord>;
  upload(r: DraftRecord, fileId?: string): Promise<RemoteDraftFile> }   // file name draft-<id>.json in appDataFolder
export type CreateDriveApi = (d: { getAccessToken(): Promise<string>; fetchImpl?: typeof fetch }) => DriveApi;
export interface SyncReport { uploaded: number; downloaded: number; conflictCopies: string[] }
export type SyncDrafts = (store: DraftStore, drive: DriveApi, merge: MergeDraftsFn, now: () => IsoDateTime, newId: () => string) => Promise<SyncReport>;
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
