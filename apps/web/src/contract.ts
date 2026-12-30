import type { ReactNode } from 'react';
import type { DeviceId, DraftMeta, DraftRecord, DraftStatus, IsoDate, IsoDateTime, PaperSize, UsageSnapshot } from '@arzi/core/types';
import type { ErrorCode, HealthResponse, MeResponse, ModelRequest } from '@arzi/core/api';
import type { CourtTemplate } from '@arzi/core/template';
import type { DocTypeId } from '@arzi/core/doctype';
import type { PaperChoice } from '@arzi/core/pageFormat';
import type { CourtTemplateId } from '@arzi/core/templateData';
import type { MergeDraftsFn, EnforceGroundingFn, GroundExtractionFn, AppendRevisionFn, BuildSectionRequestFn,
  IdentityFromMetaFn, CiteOccurrencesFn, PropositionForFn } from '@arzi/core/signatures';
import type { OutgoingBodies, ModelResponse, ModelUsage, IkSearchResponse, IkMetaResponse, IkDocResponse,
  IkFragmentResponse, IkSearchHit, IkAttribution } from '@arzi/core/api';
import type * as M from '@arzi/core/matter';
import type * as C from '@arzi/core/citations';
import type { SectionSpec } from '@arzi/core/matter';
import type { extractQuotations } from '@arzi/core/quotation';
import type * as K from '@arzi/core/masking';
import type { HideProblem } from '@arzi/core/hiddenWords';
import type { CasePerson } from '@arzi/core/caseTypes';
import type { ManualConfirmationEntry } from '@arzi/core/manualCitation';
import type { LimitStop } from '@arzi/core/limits';
import type { DocTypeChoice, T } from './contractNext';
import type { CaseNameChoices } from '@arzi/core/nameChoices';
import type { PaperLeaves } from '@arzi/core/caseNameDecisions';
import type { NameGate } from './app/useNameQuestions';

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
// A body that carries kind 'matter' is MatterBodyV1; unknown extension fields are kept, unsupported versions refused unread.
// Stage 2 refines the refused-save rule with three bodies: base (what this editor last loaded OR last wrote itself),
// edited (the editor now) and fresh (re-read). After every successful replaceIf, base becomes the written record, so
// the editor's own saves never refuse each other. On refusal: edited equal to base or to fresh → adopt fresh, no
// copy; fresh body equal to base body (only meta or versions moved) → write edited onto fresh's versions, no copy;
// otherwise exactly one conflict copy (new id, as mergeDrafts makes it) of edited, and the editor continues on fresh.
// replaceIf runs in one IndexedDB transaction: it writes `next` only when the stored record's versions equal
// `expected` (same keys and counts; null means no record is stored) and returns false, writing nothing, otherwise.
// remove, in one transaction too, writes a tombstone (deleted true, versions bumped on `device`, updatedAt = now) only
// when the stored versions equal `expected`, the versions the advocate saw, and returns true. It returns false and
// writes nothing otherwise, so an edit made elsewhere is never deleted unseen. A missing id or a tombstone: true, no write.
// list and all leave out a stored record whose details cannot be read (no meta, or no id in it), so the other drafts
// open; get throws UnreadableDraftError for it, and no write replaces or removes it.
// unreadable names the stored records that cannot be read, set-aside ones included, until markUnreadableKept moves one
// to kept:<key> (or the next free one), bytes unchanged, after the advocate has its file. Nothing is deleted and
// kept: and unreadable: records are never drafts. setAsideUnreadable moves the unreadable record under id to a
// key no read sees (unreadable:${id}, or the next free one), bytes unchanged and answers true; any other record, or
// none, stays where it is and answers false.
export class UnreadableDraftError extends Error {
  constructor() {
    super('This stored draft cannot be read');
    this.name = 'UnreadableDraftError';
  }
}
export interface UnreadableDraft { key: string; title: string | null; updatedAt: string | null; record: unknown }
export interface DraftStore { list(): Promise<DraftMeta[]>; get(id: string): Promise<DraftRecord | null>; put(r: DraftRecord): Promise<void>;
  replaceIf(id: string, expected: Record<string, number> | null, next: DraftRecord): Promise<boolean>;
  remove(id: string, expected: Record<string, number>, device: DeviceId, now: IsoDateTime): Promise<boolean>; all(): Promise<DraftRecord[]>;
  unreadable?(): Promise<UnreadableDraft[]>; markUnreadableKept?(key: string): Promise<boolean>;
  setAsideUnreadable?(id: string): Promise<boolean>;
  // The body exactly as stored: get() gives a missing or null body an empty one, and sync has to know that damage.
  storedBody?(id: string): Promise<unknown> }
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
// on a 401 (Google refused the token), or when the check itself fails for another reason (network, another non-2xx
// answer, no email in the answer), the call rejects with DriveAccountError and sends no other request with that
// token: nothing is listed, downloaded, uploaded or removed.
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
// requestTimeoutMs: the limit for one request, its response and its body read (tests shorten it).
export type CreateDriveApi = (d: { getAccessToken(): Promise<string>; expectedEmail: string; fetchImpl?: typeof fetch; signal?: AbortSignal; requestTimeoutMs?: number }) => DriveApi;
// Thrown by DriveApi when the token belongs to another account ('mismatch'), when Google refused the token (a 401,
// 'unauthorized'), or when the account check could not run for another reason ('check_failed'). Defined here
// (contract-owned) so App and the sync session can tell it apart from other errors with instanceof.
// The sync session forgets the token only for 'mismatch' and 'unauthorized': after 'check_failed' the token may
// still be good, so it is kept for the next check.
export class DriveAccountError extends Error {
  readonly reason: 'mismatch' | 'unauthorized' | 'check_failed'
  constructor(reason: 'mismatch' | 'unauthorized' | 'check_failed', message?: string) {
    super(
      message ??
        (reason === 'mismatch'
          ? 'Drive belongs to a different account'
          : reason === 'unauthorized'
            ? 'Drive refused the access token'
            : 'Drive account check failed'),
    )
    this.name = 'DriveAccountError'
    this.reason = reason
  }
}
/** A 403 for missing Drive permission: handled as a refused token, and connecting again has to ask for Drive. */
export class DrivePermissionError extends DriveAccountError {
  constructor() {
    super('unauthorized', 'Drive permission is missing')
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
//    When the merge result already holds the same text, no copy is made. The check is made on the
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
export type MetaPatch = Partial<Pick<DraftMeta, 'status' | 'dueDate' | 'urgent' | 'nextDate' | 'nextDateFrom' | 'orderNote'>>;
export interface SignInScreenProps { status: 'loading' | 'signed_out' | 'not_allowed' | 'error'; message?: string; renderGoogleButton(el: HTMLElement): void }
export interface NavItem { id: string; label: string }
export interface AppLayoutProps { email: string | null; nav: NavItem[]; current: string; onNavigate(id: string): void; onSignOut(): void; banner?: ReactNode; children: ReactNode }
// The meter holds the month's drafts and summary reviews only; the dictation minutes left today are shown beside the Dictate button.
export interface UsageMeterProps { usage: UsageSnapshot | null; loading: boolean; error?: string }
export interface SyncStatusProps { state: 'not_connected' | 'idle' | 'syncing' | 'error' | 'offline'; lastSyncedAt: IsoDateTime | null; onSyncNow(): void; onConnect(): void }
export interface DueListProps { items: DraftMeta[]; today: IsoDate; onOpen(id: string): void }
// `t` binds the catalogue. Without it the list reads in English, exactly as version 1 did.
export interface DraftsListProps { drafts: DraftMeta[]; today: IsoDate; onOpen(id: string): void; onUpdateMeta(id: string, patch: MetaPatch): Promise<boolean>; statuses: DraftStatus[];
  t?: T }
// The paper the default page set of a document type prints on, as the form needs it: the size the set names (or the
// set's own size), and the set's name, which the form says in words beside the list when the set prints on a size the
// list does not hold. Null: this type has no default set. A set that names no paper leaves the standard paper.
export interface NewDraftSetPaper { paper?: PaperChoice; setName: string }
// docTypeChoices: the definitions the new-draft form offers, in the order given (petition first). Absent or empty: the
// version 1 form, with no picker and no docType in what onCreate receives. defaultDocType: chosen to begin with; the
// first choice when absent. setPaperFor: asked again whenever the type or court template changes; a paper picked by
// the advocate wins over it, and travels in ownPaper so the draft can keep it beside the copy of the set.
export interface NewDraftFormProps { onCreate(input: { title: string; paperSize: PaperSize; docType?: DocTypeId; ownPaper?: PaperSize; draftLanguage?: 'en' | 'hi'; templateId?: CourtTemplateId }): void;
  defaultPaperSize?: PaperSize; docTypeChoices?: DocTypeChoice[]; defaultDocType?: DocTypeId; t?: T;
  setPaperFor?(docType: DocTypeId | undefined, templateId?: CourtTemplateId): NewDraftSetPaper | null }
export interface BackupPanelProps { onExport(password: string): Promise<Blob>; unreadableInFile?: number | null; unreadableTitles?: (string | null)[]; onImport(file: File, password: string): Promise<{ imported: number; conflictCopies: number; failed?: number; defaultPaperTitles?: string[]; clearedDateTitles?: string[]; removedTitles?: string[] }>;
  persistence: PersistState; onRequestPersistence(): void }
// Drive sync for one signed-in account: apps/web/src/app/syncSession.ts exports createSyncSession: CreateSyncSession.
// message: why the last connect or sync did not happen (e.g. Drive belongs to a different account), else null.
export interface SyncSnapshot { state: SyncStatusProps['state']; lastSyncedAt: IsoDateTime | null; message: string | null }
// connect() is called only from the advocate's click: it calls openDrive and drive.accountEmail() before its first
// await, so Google's pop-up opens inside that click. A Drive email other than `email` (case-insensitive) is refused:
// revoke(), state stays 'not_connected', message set, syncDrafts never called. On a match it runs one sync.
// A DriveAccountError with reason 'mismatch' or 'unauthorized' from any later Drive call (another account, or a 401
// from Google) is treated the same way: revoke(), state 'not_connected', message set.
// A DriveAccountError with reason 'check_failed', or any other failure of the account check, drops that Drive
// client without revoke(): the token may still be good, so it is kept, the state is 'not_connected' with a message
// and the check is tried again by itself (with autoDrive) or on the next connect().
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

// Client errors add local codes. A code the relay never sends is a client-side refusal.
// apps/web/src/drafting/outgoing.ts: buildOutgoing is the ONLY producer of a relay body, for /v1/model and all four
// /v1/ik routes. Order: reject unknown fields, maskDeep with the map of the WHOLE register, JSON.stringify, then the
// last guard: findUnmasked(serialised, map) non-empty → { ok: false, code: 'unmasked_name' }, no body is returned.
// An empty register with free text to send (extract, instruction, answers, queries) is also unmasked_name. Clients
// accept only an OutgoingBody and send its `json` byte for byte; nothing is added after the guard.
export type ClientErrorCode = ErrorCode | 'network' | 'unmasked_name' | 'invalid_output';
export type CallResult<T> = { ok: true; data: T } | { ok: false; status: number; code: ClientErrorCode; message: string; retryable: boolean; stop?: LimitStop };
declare const outgoingBrand: unique symbol;
export interface OutgoingBody<Op extends keyof OutgoingBodies = keyof OutgoingBodies> { readonly op: Op; readonly json: string;
  readonly [outgoingBrand]: true }   // the brand makes buildOutgoing the only way to get one
export type BuildOutgoing = <Op extends keyof OutgoingBodies>(op: Op, req: OutgoingBodies[Op], map: K.MaskMap)
  => { ok: true; body: OutgoingBody<Op> } | { ok: false; code: 'unmasked_name' | 'bad_request'; message: string };
  // message never quotes the name it found
export interface ModelClient { call(body: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> }
export type CreateModelClient = (o: { baseUrl: string; getIdToken(): string | null; fetchImpl?: typeof fetch }) => ModelClient;
export interface IkClient { search(body: OutgoingBody<'search'>): Promise<CallResult<IkSearchResponse>>;
  meta(body: OutgoingBody<'meta'>): Promise<CallResult<IkMetaResponse>>; doc(body: OutgoingBody<'doc'>): Promise<CallResult<IkDocResponse>>;
  fragment(body: OutgoingBody<'fragment'>): Promise<CallResult<IkFragmentResponse>> }
export type CreateIkClient = (o: { baseUrl: string; getIdToken(): string | null; fetchImpl?: typeof fetch }) => IkClient;
// Memory only. Judgment text must never reach IndexedDB, localStorage, Drive or a backup.
export interface JudgmentCache { get(docId: string): { meta: unknown; text: string } | undefined;
  set(docId: string, v: { meta: unknown; text: string }): void; clear(): void }
export type CreateJudgmentCache = (o: { maxEntries: number }) => JudgmentCache;
export interface DraftingCore { buildMaskMapFromParties: typeof K.buildMaskMapFromParties; maskDeep: typeof K.maskDeep;
  unmaskDeep: typeof K.unmaskDeep; findUnmasked: typeof K.findUnmasked; buildSectionRequest: BuildSectionRequestFn;
  parseSectionOutput: (raw: unknown) => M.SectionOutput | null; parseExtractOutput: (raw: unknown) => M.ExtractOutput | null;
  enforceGrounding: EnforceGroundingFn; groundExtraction: GroundExtractionFn; validateCiteMarkers: typeof C.validateCiteMarkers;
  stripUnlisted: typeof C.stripUnlisted; appendRevision: AppendRevisionFn; catalogue: readonly SectionSpec[] }
// signal: the workspace's own AbortController signal (one per workspace). It is checked before a request is built
// and after every wait; once aborted, no request is sent and nothing is returned for the caller to apply.
export interface DraftingDeps { client: ModelClient; build: BuildOutgoing; core: DraftingCore; now(): IsoDateTime; newId(): string; signal?: AbortSignal }
export type DraftingResult = { ok: true; matter: M.MatterBodyV1; usage: ModelUsage; addedQuestions: number }
  | { ok: false; code: ClientErrorCode; message: string; retryable: boolean; stop?: LimitStop };
// Empty register → unmasked_name before any call. Grounding runs on the masked output; ungrounded text becomes a
// question. Save real names only after unmaskDeep. A new revision holds the whole section.
// body: the guarded body the advocate already saw in the preview. When it is given, this is the body that is sent
// byte for byte and no second body is built; when it is absent the runner builds its own (nothing is sent before the
// preview in the workspace anyway). The result still holds the whole matter built from input.matter; the workspace
// applies only the part that is new (drafting/answerDelta.ts).
export type RunSection = (i: { matterId: string; matter: M.MatterBodyV1; sectionId: M.ModelSectionId; instruction: string | null;
  template: CourtTemplate; passageText(authorityId: string, passageId: string): string | null;
  // The type of the open draft, as DraftMeta names it. It decides which dates the advocate entered stand behind a
  // paragraph, so the grounding check sees them; absent falls back on the matter's own type.
  docType?: DocTypeId; body?: OutgoingBody<'model'>; request?: ModelRequest;
  // People of the open case register. Null or absent: the request is byte for byte as before.
  people?: readonly CasePerson[] | null;
  // The case's saved name choices and this paper's leaves. Absent or empty: every word is asked about.
  names?: { choices: CaseNameChoices | null; leaves: PaperLeaves };
  // Holds the request while a word is open and opens the card; absent: no card is opened here.
  nameGate?: NameGate;
  // Runs the action again, afresh from the present draft, once the card is answered.
  retry?: () => void }, d: DraftingDeps) => Promise<DraftingResult>;
export type RunExtract = (i: { matterId: string; matter: M.MatterBodyV1;
  // People of the open case register. Null or absent: the request is byte for byte as before.
  people?: readonly CasePerson[] | null;
  names?: { choices: CaseNameChoices | null; leaves: PaperLeaves };
  nameGate?: NameGate;
  retry?: () => void }, d: DraftingDeps) => Promise<DraftingResult>;
// Why a marked passage is not in a request, and how many passages answer to it. Reasons and counts, never words: the
// send preview puts them into the language the advocate is reading, from the catalogue, when it shows them.
export type OmissionKind = 'changed' | 'unreadable' | 'unread' | 'not_permitted';
export interface Omission { kind: OmissionKind; count: number }
export interface ChecksCore { citeOccurrences: CiteOccurrencesFn; propositionFor: PropositionForFn;
  identityFromMeta: IdentityFromMetaFn; compareQuotation: typeof C.compareQuotation; extractQuotations: typeof extractQuotations;
  parseSupportOutput: (raw: unknown) => M.SupportOutput | null; maskDeep: typeof K.maskDeep;
  buildMaskMapFromParties: typeof K.buildMaskMapFromParties; findUnmasked: typeof K.findUnmasked }
// Treatment is never checked. A lookup error is lookup_failed, never not_found or unsupported. Never write text or
// cache to storage. Support check uses the proven single-claim path on the light tier.
// Support runs only when the caller asks for it (support !== false: the tab's own checks are local); only limits the
// run to the named occurrence keys, so a row-level recheck repeats no other billable work. signal is the workspace's
// own: it is checked after every wait and before every follow-on request, and no result is written once it is aborted.
export type RunChecks = (i: { matterId: string; matter: M.MatterBodyV1; only?: readonly string[]; support?: boolean;
  people?: readonly CasePerson[] | null;
  names?: { choices: CaseNameChoices | null; leaves: PaperLeaves };
  nameGate?: NameGate;
  retry?: () => void;
  /** Saves hidden parties the guard added to the paper; false: they were not saved and the check is not sent. */
  applyGuardedMatter?(guarded: M.MatterBodyV1, base: M.MatterBodyV1): boolean;
  /** Told the names the guard added, so the lawyer is told like on the other roads. */
  onGuardedNames?(names: readonly string[]): void;
  /** Told when the added names could not be saved, so the lawyer is told and nothing is sent. */
  onGuardFailed?(): void },
  d: { ik: IkClient; cache: JudgmentCache; model: ModelClient; build: BuildOutgoing; core: ChecksCore; now(): IsoDateTime;
    signal?: AbortSignal; newId?(): string; applyGuardedMatter?(guarded: M.MatterBodyV1, base: M.MatterBodyV1): boolean;
    onGuardedNames?(names: readonly string[]): void; onGuardFailed?(): void }) => Promise<C.CitationCheck[]>;
// Workspace props. The store holds MatterBodyV1. Autosave: debounce edits (idle ~1 s, at most every ~5 s), skip a
// write whose body equals base, else replaceIf(edited, base versions) and on success make the written record the new
// base (refused saves follow the three-body rule at DraftStore, so at most one conflict copy per divergence, never one
// per keystroke). Flush on blur, tab hide and leaving the workspace. A background sync is never interrupted; when it
// writes a newer record the workspace treats it as fresh under the same rule, so typed text is never dropped: it is
// either rebased onto fresh or kept as the one conflict copy. Relay bodies only via buildOutgoing. Judgment cache is
// memory-only. The CourtTemplate comes from the draft's templateId via the template data, never a component constant.
export interface PasteEntryProps { orderText: string; bareFacts: string; suggestedNames: string[]; registerHasParty: boolean;
  changedSinceSnapshot: boolean; stalePreview: boolean; onChange(p: { orderText?: string; bareFacts?: string }): void;
  onAddName(name: string): void; onSubmit(): void; onRefreshPreview(): void; busy: boolean }
export interface InterviewProps { answers: M.InterviewAnswer[]; mode: 'interview' | 'full_form'; onModeChange(m: 'interview' | 'full_form'): void;
  onAnswer(a: M.InterviewAnswer): void; stay: M.MatterBodyV1['stay']; onStayChange(s: M.MatterBodyV1['stay']): void;
  /** What this type of paper asks under a topic, in the interface language; absent, the topic's own question is asked. */
  asks?: Partial<Record<M.InterviewKey, string>> }
export interface PartyRegisterProps { parties: M.Party[]; onChange(p: M.Party[]): void; onSheetClose?(): void }
export interface AnnexureListProps { annexures: M.Annexure[]; onChange(a: M.Annexure[]): void; template: CourtTemplate }
export interface FactsAndDatesProps { facts: M.Fact[]; chronology: M.ChronologyEntry[]; contradictions: M.Contradiction[];
  onChange(p: { facts?: M.Fact[]; chronology?: M.ChronologyEntry[] }): void }
export interface MaskPreviewProps { preview: K.MaskPreview; suggestedNotInRegister: string[]; onConfirm(): void; onCancel(): void;
  onAddName(n: string): void; onRefresh(): void;
  /** The paper whose sides the party chips name (an appeal's Appellant, a notice's Sender); absent keeps the register's words. */
  docType?: string;
  // A word or phrase the advocate hides is kept in the register with hidden: true and masked like a name, but it is
  // never a party. These four are what the preview needs for that: the places the text offers, the words hidden so
  // far, the way to hide one (null when it is hidden, else why it cannot be) and the way to show one again.
  suggestedPlaces?: string[]; hiddenWords?: readonly HiddenWord[];
  onHideWord?(text: string): HideProblem | null; onShowWord?(id: string): void;
  // whether the advocate's own text holds the word, also where a name already stands as a token
  holdsWord?(text: string): boolean }
/** A word the advocate hid, as the list of them names it. */
export interface HiddenWord { id: string; name: string }
export interface SectionsScreenProps { catalogue: readonly SectionSpec[]; document: M.DocumentId; onDocument(d: M.DocumentId): void;
  sections: Partial<Record<M.SectionId, M.SectionDraft>>; labels: ReadonlyMap<string, string>; render(text: string): string;
  baseParagraphs(a: C.CiteOccurrence): string[]; busy: M.SectionId | null; error: string | null; onGenerate(id: M.ModelSectionId): void;
  onRevise(id: M.ModelSectionId, instruction: string): void; onSelectRevision(id: M.SectionId, rev: number): void;
  onApprove(id: M.SectionId): void; onAnalyzeContradictions(): void;
  onSetBasis(sectionId: M.SectionId, paragraphId: string | null, b: M.Basis | null): void;   // null paragraph: every paragraph with no basis yet; null basis: not set
  // False when the matter holds no confirmed fact, so a section that needs one cannot be generated yet.
  hasConfirmedFact?: boolean; onOpenEntry?(): void }
export interface QuestionsPanelProps { questions: M.Question[]; contradictions: M.Contradiction[]; limit: { total: number; warnRemaining: number } | null;
  onAnswer(id: string, answer: string): void; onDismiss(id: string): void; onRestore?(id: string): void }
export type ManualConfirmResult = { ok: true } | { ok: false; code: 'ik_listed' | 'failed' }
export interface AuthoritiesPanelProps { entries: C.AuthorityEntry[]; attribution: IkAttribution | null;
  // The rule the body builder refuses a search with, so the screen can say it instead: false means the register holds
  // no party name, so no query could be masked and no search is offered. Absent: the search box is shown as before.
  registerHasParty?: boolean;
  onSearch(q: string, page: number): Promise<CallResult<IkSearchResponse>>; onAddHit(h: IkSearchHit): Promise<void>;
  onAddLink(url: string): Promise<{ ok: boolean; message: string; code?: ClientErrorCode }>; onRemove(authorityId: string): void; onOpen(authorityId: string): void;
  // Q5: confirm a judgment that is not on Indian Kanoon by hand. Absent: the manual section is not shown.
  onManualConfirm?(citation: string, entry: ManualConfirmationEntry): Promise<ManualConfirmResult> | void }
export interface JudgmentViewerProps { authority: C.Authority; text: string | null;
  status: 'loading' | 'ready' | 'lookup_failed' | 'not_found' | 'not_permitted';
  passages: C.AuthorityPassage[]; attribution: IkAttribution | null; onMark(start: number, end: number): void;
  onRemovePassage(id: string): void; onRetry(): void }
export interface CitationCheckPanelProps { checks: C.CitationCheck[]; status(c: C.CitationCheck): C.CitationStatus;
  states: ReadonlyMap<string, C.ConfirmationState>; passageText(key: string): string | null; gate: C.DownloadGate;
  hasLocatableText(key: string): boolean; onConfirm(key: string): void; onRecheck(key: string): void; busy: boolean;
  /** The keys of citations that pass only because the advocate confirmed the judgment by hand. */
  manualCoveredKeys?: readonly string[] }
