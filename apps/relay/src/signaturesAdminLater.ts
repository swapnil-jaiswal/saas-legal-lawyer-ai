// Admin page LATER items, relay side: exact signatures (contract AL-0). Wire shapes: packages/core/src/apiAdminLater.ts.
// Nothing here runs while the admin is off (ADMIN_GOOGLE_CLIENT_ID or ADMIN_NONCE_SECRET unset): no tally write, no
// announcement read, every new path 404.
//
// Stored keys (the one ledger object, ledgerDo.ts):
// `override:<account>`        LimitOverride, non-empty; deleted when cleared                    (ledgerOverride.ts, AL-1)
// `overrideAccounts`          AccountId[], at most the live overrideAccountsMax (default          (ledgerOverride.ts, AL-1)
//                             OVERRIDE_ACCOUNTS_MAX) — stored entries are kept on a lower setting
// `refusals:<day>:<account>`  Partial<Record<RefusalCode, number>>, swept after REFUSAL_KEEP_DAYS (admin/tally.ts, AL-2)
// `errors:<day>`              Partial<Record<ErrorCode, number>>, swept after ERROR_KEEP_DAYS     (admin/tally.ts, AL-2)
// `admin:announcement`        {text, id, until?}; missing = none                                (ledgerAdminLater.ts, AL-3)
// `admin:sharedLimits`        StoredSharedLimits (drafting?, ik?, dictation?); missing = LIMITS_JSON rules
//                             (ledgerShared.ts, S1; written by ledgerAdminLimits.ts, S4)
// `admin:pauseBefore`         PauseFlags as they stood before "Pause all AI"; missing = nothing to put back
//                             (ledgerAdminPauseAll.ts; a single pause switch deletes it, ledgerAdmin.ts)
// `papersOn:<account>`        { v: 1, on: true }; missing or damaged = off         (ledgerAdminPapers.ts, S-1)
// `advocateNote:<email>`      string that passed noteText; missing = none  (ledgerAdminNote.ts; a remove deletes it)
// A stored value of the wrong shape makes a claim or an admin op throw and write nothing (as ledgerBonus.ts); the
// tally op instead overwrites an unreadable counter with a fresh one (a lost count never blocks a request).
import type { Limits, MonthKey, Prices } from '@arzi/core/types'
import type { ErrorCode } from '@arzi/core/api'
import type {
  AdminSpendResponse, DraftPeriodSetting, PeriodPlan, PeriodView,
} from '@arzi/core/period'
import type {
  ModelSwitchLevel, ModelSwitchPrices, MoreRequestsResponse, PeriodHistoryResponse, PlanChange,
  ResetCounter,
} from '@arzi/core/limits'
import type { ModelTestPass } from './modelSwitchRules'
import type { DictationLimits } from '@arzi/core/apiDictation'
import type { AdminRefusalsResponse, AdvocateNote, ErrorDay, LimitOverride, PapersSwitch, RefusalCode, RefusalDay } from '@arzi/core/apiAdminLater'
import type { SharedLimitName, SharedLimitState, StoredSharedLimits } from '@arzi/core/apiAdminLimits'
import type { AccountId } from './signatures'
import type { AdminLimits, AdminRefused, AdminSessionClaim, AdvocateRef, Bonus, KvStep } from './signaturesAdmin'
import type { AdminActResponse, PauseFlags } from '@arzi/core/apiAdmin'
import type { FnSpendRow } from './ledgerFunctionSpend'
import type { ModelConfig } from './signatures'
import type { ModelsConfig, ModelTaskName, ModelUse } from './signaturesProvider'
import type { RecordGroupName, RecordLevel, RecordVersion } from './modelsRecord'
import type { ModelsListStep, ModelsListStepResult } from './ledgerModelsList'

// ---- ledgerOverride.ts (AL-1) -----------------------------------------------------------------------------------

/** Reads `override:<account>`. Missing: {}. Unreadable (not a record, unknown field, negative, not a safe integer):
 *  throws `usage ledger storage is unreadable: <key>`. Pure. */
export type ReadOverride = (values: ReadonlyMap<string, unknown>, account: AccountId) => LimitOverride
/** Reads `overrideAccounts` (the accounts that hold an override). Missing: []. Unreadable: throws. Pure. */
export type ReadOverrideAccounts = (values: ReadonlyMap<string, unknown>) => string[]
/** The base limits with the override's fields replacing the per-account ones; ceilings and totals unchanged. Run
 *  BEFORE effectiveLimits (bonus): effective = (override ?? base) + bonus. Each field is clamped to
 *  overrideMaxFactor x its base at read time too (fix round AF-3, Opus M3), so a stored override cannot outlive a
 *  lower base limit. overrideMaxFactor is the request's parsed LIMITS_JSON setting (default OVERRIDE_MAX_FACTOR);
 *  the month fields take it from `limits`, the dictation field from `dictationLimits`, the same objects the claims
 *  use. While the admin is off (ADMIN_GOOGLE_CLIENT_ID or ADMIN_NONCE_SECRET unset) the router flags the parsed
 *  limits `overridesOff` and this returns them unchanged, so no stored override applies. Pure. */
export interface ApplyOverride {
  (limits: Limits, override: LimitOverride): Limits
  (limits: DictationLimits, override: LimitOverride): DictationLimits
}
/** null when the override is allowed against these base limits; otherwise why not. 'too_high': a field above the
 *  overrideMaxFactor of its own parsed limits object × its base (month fields: `limits`; the dictation field:
 *  `dictationLimits`, default OVERRIDE_MAX_FACTOR when absent); 'bad_value': not a non-negative safe integer, an
 *  unknown field, or a dictation field while dictationLimits is null. Pure. */
export type CheckOverride = (override: LimitOverride, limits: Limits, dictationLimits: DictationLimits | null)
  => null | 'too_high' | 'bad_value'
// Claims (ledger.ts claim/claimIk, ledgerDoc.ts claimDoc, ledgerDictation.ts claimDictation/dictationLeft) add
// overrideKey(account) to their key lists and use effectiveLimits(applyOverride(limits, readOverride(...)), bonus).
// Each claim skips the readOverride while overridesIgnored(limits) (admin off). Settle and release do not change.
// getBonus is unchanged.

// ---- admin/tally.ts (AL-2) --------------------------------------------------------------------------------------

/** One answered error, as the router sees it. account: the signed-in account when the router knew it, else null. */
export interface TallyEvent { day: string; code: ErrorCode; account: AccountId | null }
/** The keys noteOutcome reads: `errors:<day>` always, `refusals:<day>:<account>` when account is set and the code is
 *  a RefusalCode. */
export type TallyKeys = (event: TallyEvent) => string[]
/** Adds one to the code in `errors:<day>` and, for a refusal of a known account, in `refusals:<day>:<account>`.
 *  Never throws: an unreadable counter restarts at this one. Pure. */
export type ApplyTally = (values: ReadonlyMap<string, unknown>, event: TallyEvent) => Map<string, unknown>
/** The deletes for tally keys older than their keep days, from the stored keys the sweep listed. Pure. */
export type SweepTally = (keys: readonly string[], nowMs: number) => Map<string, null>
/** Reads the history of one account from the values of refusalDayKeys(account, nowMs): newest first, empty days out. */
export type ReadRefusalDays = (values: ReadonlyMap<string, unknown>, account: AccountId, nowMs: number) => RefusalDay[]
export type ReadErrorDays = (values: ReadonlyMap<string, unknown>, nowMs: number) => ErrorDay[]
/** The error code of a relay answer: the JSON body's error.code when the status is >= 400 and the body is an ErrorBody
 *  with a known code, else null. Reads a clone; never throws. */
export type ErrorCodeOf = (response: Response) => Promise<ErrorCode | null>
/** The router's hook: when the admin is on and the answer is an error, sends one noteOutcome to the ledger through
 *  ctx.waitUntil and returns at once. Off, or no ledger: does nothing. A rejected send is swallowed. */
export type NoteOutcome = (input: {
  adminOn: boolean; ledger: AdminLaterLedger | null; response: Response; account: AccountId | null; nowMs: number
  waitUntil(promise: Promise<unknown>): void
}) => void
export type IsRefusalCode = (code: ErrorCode) => code is RefusalCode

// ---- ledgerAdminLater.ts (AL-3): the new ops of the one ledger object -------------------------------------------

export type AdminLaterRead =
  | ({ view: 'refusals'; advocate: AdvocateRef } & AdminLimits)
  | { view: 'errors' }
  /** PLAN3 3a spend read (ledgerAdminSpend.ts): the month's counts and dollars for every advocate on the list.
   *  PLAN3 3b: `setting` is the request's LIMITS_JSON draftPeriod; its rule ON/OFF is the answer's `ruleOn`. Older
   *  callers leave it out (rule off). `largestCallMicroUsd` is the largest reserve of one model call, computed by
   *  the route from its configured prices, input ceiling, output limit and measured-request bound; absent when the
   *  settings it needs are missing or damaged, and the answer then leaves the field out. */
  | { view: 'spend'; month: MonthKey; advocates: AdvocateRef[]; setting?: DraftPeriodSetting;
    largestCallMicroUsd?: number | null }
  /** PLAN3 3b period-history read: the account's closed periods, newest first (ledgerAdminPeriod.ts). */
  | { view: 'periodHistory'; email: string; account: AccountId }
  /** PLAN3 3c more-requests read: the open requests, oldest first, with the advocate's email (not the account). */
  | { view: 'moreRequests'; advocates: AdvocateRef[] }
  /** Piece M1 models read: one month's fnSpend counter rows (ledgerFunctionSpend.ts). rows null: no counter yet or
   *  the stored counter is damaged (never a throw; the answer then shows calls null everywhere). */
  | { view: 'models'; month: MonthKey }
  /** Piece M3b: the AI versions check's own stored result (ledgerModelsList.ts). reserve says whether a call may
   *  be made now and records the try in the same step; store writes the outcome of that call. */
  | { view: 'modelsList'; step: ModelsListStep }
/** The value of the 'models' read: the counter's rows (null when missing or damaged) and, in the same call, the
 *  raw stored models record text (null when none or damaged) for the routes later. */
export interface ModelsRead { rows: FnSpendRow[] | null; modelsRecord?: string | null
  /** M4b: the stored test passes, today's test spend (micro-USD) and the stored version list, in the same call. */
  testPasses?: ModelTestPass[]; testSpendMicroUsd?: number; listEntries?: import('./upstream/modelsList').ModelEntry[] | null }

/** set-model-group (piece M2b, ledgerModelsRecord.ts): the next choice of one group. null: the group goes back to
 *  the settings file. The version entry's model name is its id in the record's versions. */
export interface ModelGroupNext { version: RecordVersion; level: RecordLevel }
/** The settings file as the route parsed it, laid under the next record before it is stored. */
export interface ModelGroupSettings { models: ModelsConfig | null; legacy: ModelConfig | null; prices: Prices | null }
/** One live prompt record of the group (or of any group the record holds), only the fields resolveModel reads. */
export interface ModelGroupPrompt { task: ModelTaskName; tier: ModelUse; maxOutputTokens: number }
/** The choice of one group as the answer and the done record carry it: version null = the settings file. */
export interface ModelGroupChoiceState { version: string | null; level: RecordLevel }
export type AdminLaterAct =
  | ({ act: 'setOverride'; advocate: AdvocateRef & { account: AccountId }; override: LimitOverride } & AdminLimits)
  /** until: the end instant of the announcement (epoch ms, 23:59:59.999 IST of an allowed day); absent: until removed. */
  | { act: 'announce'; text: string; until?: number }
  /** set-limit (piece S4, ledgerAdminLimits.ts): value in micro-USD (drafting, ik) or seconds (dictation); value
   *  null = back to the default. aboveOwnerAmount: only for ik, only `true`: the second confirmation. The month and
   *  day for the used amount are read from the op's nowMs, not from these AdminLimits. */
  | ({ act: 'setSharedLimit'; limit: SharedLimitName; value: number | null; aboveOwnerAmount: boolean } & AdminLimits)
  /** pause-all (ledgerAdminPauseAll.ts): true pauses all three services, false puts them back as they stood. */
  | { act: 'pauseAll'; paused: boolean }
  /** set-note (ledgerAdminNote.ts): text already passed noteText; '' removes the note. */
  | { act: 'setNote'; email: string; text: string }
  /** renew-period (ledgerAdminPeriod.ts, PLAN3 3b): ends the running period and starts the next one. seenN: the n
   *  of the allowance the page showed (0 when none); refused allowance_changed (409) when it is not the stored n. */
  | { act: 'renewPeriod'; advocate: AdvocateRef & { account: AccountId }; seenN: number; plan?: Partial<PeriodPlan>;
    save?: true; setting: DraftPeriodSetting | undefined }
  /** set-advocate-plan (ledgerAdminPeriod.ts): change of the advocate's own plan values. */
  | { act: 'setAdvocatePlan'; email: string; account: AccountId; change: PlanChange; setting: DraftPeriodSetting | undefined }
  /** close-request (PLAN3 3c): closes an open request for more; account null: an address with no bound account. */
  | { act: 'closeRequest'; email: string; account: AccountId | null }
  /** reset-counter (PLAN3 3c): sets one of the rolling counters back to zero. */
  | { act: 'resetCounter'; email: string; account: AccountId; counter: ResetCounter }
  /** set-reference-papers (ledgerAdminPapers.ts): the reference papers switch of one advocate. */
  | { act: 'setPapers'; email: string; account: AccountId; on: boolean }
  /** set-model-group (piece M2b, ledgerModelsRecord.ts): store one group's next choice (null: back to the settings
   *  file) in `admin:modelsRecord` when the stored rev is the expected `rev` and resolveModel accepts the next record
   *  for every given live prompt record of every group the next record holds. promptsUnreadable: a live prompt record
   *  of another group the record holds could not be read. Refused changed / not_usable. */
  | { act: 'setModelGroup'; group: RecordGroupName; next: ModelGroupNext | null; rev: number;
    settings: ModelGroupSettings; prompts: ModelGroupPrompt[]; promptsUnreadable?: true }
  /** record-model-test (piece M4a, ledgerModelsRecord.ts): keeps one test pass in `admin:modelsTests`, newest first,
   *  at most MODEL_TEST_MAX_PASSES. The pass's shape is checked here (bad_request). */
  | { act: 'recordModelTest'; pass: ModelTestPass }
  /** M4b: adds one test's real cost to its UTC day's spend (micro-USD); counted under Arzi's own, never an advocate. */
  | { act: 'recordModelTestSpend'; day: string; microUsd: number; dayMaxMicroUsd: number }
  /** switch-model-group (piece M4a, ledgerModelsRecord.ts): the rules of modelSwitchRules.checkModelSwitch, then the
   *  same write as setModelGroup in the same step (one write: record text, audit row with the reason, done record).
   *  presentPrices and promptMarks come from the route: the price list in use and the fingerprints of the live prompt
   *  records of the group (null when any live prompt record could not be read). version is the wanted model's entry. */
  | { act: 'switchModelGroup'; group: RecordGroupName; model: string; level: ModelSwitchLevel;
    prices: ModelSwitchPrices; priceSeen?: true; reason: string; version: RecordVersion; rev: number;
    settings: ModelGroupSettings; prompts: ModelGroupPrompt[]; promptsUnreadable?: true;
    presentPrices: ModelSwitchPrices | null; promptMarks: string[] | null }
  /** back-model-group (piece M4a, ledgerModelsRecord.ts): restores the group's previous choice (or the settings
   *  file), no test and no reason; the present choice becomes previous. The stored version list is read from
   *  `admin:modelsList` in the same ledger step. */
  | { act: 'backModelGroup'; group: RecordGroupName; rev: number; settings: ModelGroupSettings;
    prompts: ModelGroupPrompt[]; promptsUnreadable?: true }
/** Audit rows for the new acts use AuditRow with action 'set-override' (email set, amount null), 'announce'
 *  (email, service, kind and paused null: the text itself is not copied into the audit; amount holds the end instant
 *  when an end date was set, else null) or 'set-limit' (email, kind and paused null; service = the limit name;
 *  amount = the new effective value). */
// NOTE (M4a): the switch acts refuse with ModelSwitchRefusal names (needs_test, needs_reason, ...) that AdminRefused
// (signaturesAdmin.ts, not owned by M4a) does not name yet; the value is carried in the same { ok: false, reason } shape.
export type AdminLaterAuditAction = 'set-override' | 'announce' | 'set-limit' | 'pause-all' | 'set-note'
  | 'renew-period' | 'set-advocate-plan' | 'close-request' | 'reset-counter' | 'papers-on' | 'papers-off'
  | 'set-model-group' | 'record-model-test' | 'switch-model-group' | 'back-model-group'

/** ledgerModelsRecord.ts (M2b): the checks and the writes of the setModelGroup act; same rules as ApplySetSharedLimit. */
export type ApplySetModelGroup = (values: ReadonlyMap<string, unknown>,
  act: Extract<AdminLaterAct, { act: 'setModelGroup' }>, op: Extract<AdminLaterOp, { op: 'adminLaterAct' }>,
  writes: Map<string, unknown>) => { result: AdminLaterResults['adminLaterAct']; writes: Map<string, unknown> }

/** The value of the recordModelTest act and its done record: when the newest kept pass was made and how many are kept. */
export interface ModelTestStoredState { atMs: number; kept: number }
/** ledgerModelsRecord.ts (M4a): the three acts beside setModelGroup; same rules as ApplySetModelGroup. Refusals of the
 *  switch (ModelSwitchRefusal, packages/core/src/limits.ts) are returned in the same { ok: false, reason } shape. */
export type ApplyRecordModelTest = (values: ReadonlyMap<string, unknown>,
  act: Extract<AdminLaterAct, { act: 'recordModelTest' }>, op: Extract<AdminLaterOp, { op: 'adminLaterAct' }>,
  writes: Map<string, unknown>) => { result: AdminLaterResults['adminLaterAct']; writes: Map<string, unknown> }
export type ApplySwitchModelGroup = (values: ReadonlyMap<string, unknown>,
  act: Extract<AdminLaterAct, { act: 'switchModelGroup' }>, op: Extract<AdminLaterOp, { op: 'adminLaterAct' }>,
  writes: Map<string, unknown>) => { result: AdminLaterResults['adminLaterAct']; writes: Map<string, unknown> }
export type ApplyBackModelGroup = (values: ReadonlyMap<string, unknown>,
  act: Extract<AdminLaterAct, { act: 'backModelGroup' }>, op: Extract<AdminLaterOp, { op: 'adminLaterAct' }>,
  writes: Map<string, unknown>) => { result: AdminLaterResults['adminLaterAct']; writes: Map<string, unknown> }
/** ledgerAdminLimits.ts (S4): the value checks and the writes of the setSharedLimit act. `writes` already holds the
 *  gate's and the rate check's writes; a refusal returns an empty writes map (nothing stored, not even a rate count). */
export type ApplySetSharedLimit = (values: ReadonlyMap<string, unknown>,
  act: Extract<AdminLaterAct, { act: 'setSharedLimit' }>, op: Extract<AdminLaterOp, { op: 'adminLaterAct' }>,
  writes: Map<string, unknown>) => { result: AdminLaterResults['adminLaterAct']; writes: Map<string, unknown> }
/** ledgerAdminPauseAll.ts and ledgerAdminNote.ts: same rules as ApplySetSharedLimit. */
export type ApplyPauseAll = (values: ReadonlyMap<string, unknown>, act: Extract<AdminLaterAct, { act: 'pauseAll' }>,
  op: Extract<AdminLaterOp, { op: 'adminLaterAct' }>, writes: Map<string, unknown>) =>
  { result: AdminLaterResults['adminLaterAct']; writes: Map<string, unknown> }
export type ApplySetNote = (values: ReadonlyMap<string, unknown>, act: Extract<AdminLaterAct, { act: 'setNote' }>,
  op: Extract<AdminLaterOp, { op: 'adminLaterAct' }>, writes: Map<string, unknown>) =>
  { result: AdminLaterResults['adminLaterAct']; writes: Map<string, unknown> }
/** ledgerAdminPapers.ts (S-1). True only for exactly { v: 1, on: true }. Never throws: a damaged value is off, so it can
 *  neither turn the feature on nor take /v1/me or the drawer down with it. */
export type ReadPapersOn = (values: ReadonlyMap<string, unknown>, account: AccountId) => boolean
/** Same rules as ApplySetSharedLimit. On stores { v: 1, on: true }, off deletes the key. before and after are
 *  { on } objects, never bare booleans: a v1 done record holds bare booleans and could be mistaken for this one.
 *  Every applied act writes one audit row, 'papers-on' or 'papers-off', with the email.
 *  Turning on is bad_request while an allow-list change of this address runs (a lock younger than ALLOW_BUSY_MS) and
 *  while its latest completed change is a removal, as in applySetNote. Turning off always goes through. */
export type ApplySetPapers = (values: ReadonlyMap<string, unknown>, act: Extract<AdminLaterAct, { act: 'setPapers' }>,
  op: Extract<AdminLaterOp, { op: 'adminLaterAct' }>, writes: Map<string, unknown>) =>
  { result: AdminLaterResults['adminLaterAct']; writes: Map<string, unknown> }
/** The keys the act reads besides the gate's, the done key and auditSeq: the switch and, for the two checks above,
 *  adminAllowBusy:<email> and adminAllowLatest:<email>. */
export type PapersActKeys = (act: Extract<AdminLaterAct, { act: 'setPapers' }>) => string[]
// S-2 joins them: the act and its keys; adminLaterRead 'refusals' answers referencePapers (always a boolean); getMeAdmin
// answers referencePapers: true only while on; and a removal that ends ok deletes papersOn:<account> in the same step
// that clears the override (ledgerAdmin.applyAllowFinish), so an advocate who is added again starts with it off.
//
// RULE FOR EVERY LATER CALL THAT SENDS PAPERS (nothing sends them yet; the part that does builds this):
// 1. The relay decides. What the page believes about the switch is never enough.
// 2. The switch is read inside the ledger step that reserves the money, so a change can't slip in between. Off,
//    damaged, or the admin off (overridesIgnored(limits)): refused, nothing reserved or counted, no model call.
// 3. The answer is a 403 with an error code of its own, reference_papers_off, added to api.ts by that part. It is never
//    not_allowed, which would tell the page that the whole account is closed.
// 4. The page never sends the same request again without the papers by itself. It says that papers are off, reads
//    /v1/me again, and the advocate decides.
// 5. A request without papers never reads the switch and works as today.
// 6. The spending limits apply unchanged. This adds none.

/** The keys the setSharedLimit act reads besides the gate's, the done key and auditSeq: `admin:sharedLimits` and
 *  the month's spend / ikSpend + ikAccounts / the day's dictation total. */
export type SharedLimitActKeys = (act: Extract<AdminLaterAct, { act: 'setSharedLimit' }>, nowMs: number) => string[]
export type AdminLaterOp =
  | { op: 'adminLaterRead'; session: AdminSessionClaim; nowMs: number; read: AdminLaterRead }
  | { op: 'adminLaterAct'; session: AdminSessionClaim; nowMs: number; idempotencyId: string; bodyHash: string; act: AdminLaterAct }
  /** No session: the router's tally. */
  | { op: 'noteOutcome'; event: TallyEvent }
  /** No session: /v1/me's one call, replacing getBonus there (no extra request). announcement null when none. */
  | { op: 'getMeAdmin'; account: AccountId; month: MonthKey; day: string }
export interface AdminLaterResults {
  /** pinnedNow (fix round AF-3, DeepSeek LOW 1): true only on the ok answer of the call where the DO itself wrote
   *  adminOwner:<email> (same rule as v1's stampPinned); absent on every other answer. */
  adminLaterRead: { ok: true; value: AdminRefusalsResponse | { days: ErrorDay[] } | AdminSpendResponse
    | PeriodHistoryResponse | MoreRequestsResponse | ModelsRead | ModelsListStepResult; pinnedNow?: boolean } | AdminRefused
  /** value: for set-limit, the SharedLimitState objects { value, stored } (never a bare number, risk R1). */
  adminLaterAct: {
    ok: true; value: AdminActResponse<LimitOverride | string | SharedLimitState | PauseFlags | AdvocateNote
      | PeriodView | Partial<PeriodPlan> | PapersSwitch | number | ModelGroupChoiceState | ModelTestStoredState
      | null>; kvStep: KvStep;
    pinnedNow?: boolean
  } | AdminRefused
  noteOutcome: null
  /** override: the account's stored override ({} for none), read in the same call (fix round AF-3, Opus M1). shared:
   *  the stored shared limits ({} for none) read in the same call (piece S4), so /v1/me sees the effective shared
   *  limits. Both optional on the type so a fake written before the field still typechecks; the real op always
   *  returns them. until: present only when an end date was stored with the announcement; the router hides it from
   *  /v1/me at or after it. */
  getMeAdmin: { bonus: Bonus; announcement: { id: string; text: string; until?: number } | null
    override?: LimitOverride; shared?: StoredSharedLimits
    /** Only while the reference papers switch of this account is on. */
    referencePapers?: true }
}
export type AdminLaterKeys = (op: AdminLaterOp, first?: ReadonlyMap<string, unknown>) => string[]
/** Pure, like applyAdminOp: the session gate, rate check, done lookup and audit of v1 apply to adminLaterAct; reads
 *  use the gate only. A refusal or a throw writes nothing. */
export type ApplyAdminLaterOp = <O extends AdminLaterOp>(values: ReadonlyMap<string, unknown>, op: O)
  => { result: AdminLaterResults[O['op']]; writes: Map<string, unknown> }

/** The client (ledgerDo.ts, AL-3). A rejected promise: the route answers 503 and nothing changed. */
export interface AdminLaterLedger {
  read(session: AdminSessionClaim, nowMs: number, read: AdminLaterRead): Promise<AdminLaterResults['adminLaterRead']>
  act(session: AdminSessionClaim, nowMs: number, idempotencyId: string, act: AdminLaterAct, bodyHash: string)
    : Promise<AdminLaterResults['adminLaterAct']>
  noteOutcome(event: TallyEvent): Promise<void>
  getMeAdmin(account: AccountId, month: MonthKey, day: string): Promise<AdminLaterResults['getMeAdmin']>
}
export type CreateAdminLaterLedger = (ns: DurableObjectNamespace) => AdminLaterLedger
