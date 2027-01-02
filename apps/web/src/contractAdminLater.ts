// Admin page LATER items, site side: exact props and the client (contract AL-0). Wire shapes:
// packages/core/src/apiAdminLater.ts. Nothing here renders or calls while the admin is off: admin.html is 404 on the
// relay and /v1/me carries no announcement.
import type { AdminSpendResponse } from '@arzi/core/period';
import type { AdminMeter, AdminMeters, PauseFlags } from '@arzi/core/apiAdmin';
import type {
  AdminAnnounceRequest, AdminAnnounceResponse, AdminErrorsResponse, AdminPauseAllRequest, AdminPauseAllResponse,
  AdminRefusalsRequest, AdminRefusalsResponse, AdminSetNoteRequest, AdminSetNoteResponse,
  AdminSetOverrideRequest, AdminSetOverrideResponse, AdminSetPapersRequest, AdminSetPapersResponse, ErrorDay, LimitOverride, RefusalDay,
} from '@arzi/core/apiAdminLater';
import type {
  AdminSetLimitRequest, AdminSetLimitResponse, SharedLimitName,
} from '@arzi/core/apiAdminLimits';
import type {
  AdminCloseRequest, AdminCloseResponse, AdminModelsListAnswer, AdminModelsListRequest, AdminModelsResponse,
  AdminRenewRequest, AdminRenewResponse, AdminResetCounterRequest, AdminResetCounterResponse, AdminSetPlanRequest,
  AdminSetPlanResponse, MoreRequestsResponse, PeriodHistoryRequest, PeriodHistoryResponse,
} from '@arzi/core/limits';
import type { AdminCall, AdminClientDeps } from './contractAdmin';

// ---- admin/adminLaterClient.ts (AL-4) ---------------------------------------------------------------------------

/** Same rules as AdminClient: POST JSON, Bearer token, credentials omitted, no cache; any 404 is 'gone' and calls
 *  onGone; no token held is 'gone' without a request. */
export interface AdminLaterClient {
  refusals(req: AdminRefusalsRequest): Promise<AdminCall<AdminRefusalsResponse>>;
  errors(): Promise<AdminCall<AdminErrorsResponse>>;
  setOverride(req: AdminSetOverrideRequest): Promise<AdminCall<AdminSetOverrideResponse>>;
  announce(req: AdminAnnounceRequest): Promise<AdminCall<AdminAnnounceResponse>>;
  /** POST /v1/admin/set-limit: one of the three shared limits, or back to the default (value null). Optional so a
   *  client built before this path existed still typechecks; the cards are read-only without it. */
  setLimit?(req: AdminSetLimitRequest): Promise<AdminCall<AdminSetLimitResponse>>;
  /** POST /v1/admin/pause-all and /v1/admin/set-note. Optional as setLimit: without them the controls do not show. */
  pauseAll?(req: AdminPauseAllRequest): Promise<AdminCall<AdminPauseAllResponse>>;
  setNote?(req: AdminSetNoteRequest): Promise<AdminCall<AdminSetNoteResponse>>;
  /** POST /v1/admin/spend: counts and money only. Optional: without it the Spending part does not show. */
  spend?(): Promise<AdminCall<AdminSpendResponse>>;
  /** POST /v1/admin/models: the models read (piece M1). Optional as spend; a 404 answers gone without ending the
   *  admin's session, and the card does not show. */
  models?(): Promise<AdminCall<AdminModelsResponse>>;
  /** POST /v1/admin/models-list: new and ending AI versions (piece M3c). Optional as models: a 404 answers gone
   *  without ending the admin's session and the news part does not show. The answer is checked with the strict
   *  limits.ts parser; an unreadable answer (an unknown warning kind, a wrong type) is a failed check. */
  modelsList?(req: AdminModelsListRequest): Promise<AdminCall<AdminModelsListAnswer>>;
  /** PLAN3 3a: drafting periods, caps, history, requests for more and counter resets. All optional like spend, and a
   *  404 answers gone without ending the admin's session: the part does not show. Each answer is checked with the
   *  limits.ts parser; a damaged answer is 'network' (could not be read). */
  renewPeriod?(req: AdminRenewRequest): Promise<AdminCall<AdminRenewResponse>>;
  setAdvocatePlan?(req: AdminSetPlanRequest): Promise<AdminCall<AdminSetPlanResponse>>;
  periodHistory?(req: PeriodHistoryRequest): Promise<AdminCall<PeriodHistoryResponse>>;
  moreRequests?(): Promise<AdminCall<MoreRequestsResponse>>;
  closeRequest?(req: AdminCloseRequest): Promise<AdminCall<AdminCloseResponse>>;
  resetCounter?(req: AdminResetCounterRequest): Promise<AdminCall<AdminResetCounterResponse>>;
  /** POST /v1/admin/set-reference-papers. A 404 answers gone without calling onGone: a relay without the path must not
   *  end the admin's session. An answer whose before or after is not { on: boolean } is 503 upstream_error, as for the
   *  caps paths. */
  setPapers?(req: AdminSetPapersRequest): Promise<AdminCall<AdminSetPapersResponse>>;
  /** POST /v1/admin/models/test (piece M4c). Optional like the other later paths: without it the switch part does
   *  not show and no request is sent. A 404 answers gone without ending the admin's session. */
  modelsTest?(req: ModelSwitchTestRequest): Promise<AdminCall<ModelSwitchTestAnswer>>;
  /** POST /v1/admin/models/switch (piece M4c). Same rules as modelsTest. */
  modelsSwitch?(req: ModelSwitchSwitchRequest): Promise<AdminCall<ModelSwitchActAnswer>>;
  /** POST /v1/admin/models/back (piece M4c). Same rules as modelsTest. */
  modelsBack?(req: ModelSwitchBackRequest): Promise<AdminCall<ModelSwitchActAnswer>>;
}
export type CreateAdminLaterClient = (d: AdminClientDeps) => AdminLaterClient;

// ---- M4c: trying, switching and taking back an AI version (wire types, M4a joins them into core/limits.ts) ------
/** The function group a switch acts on. 'draft' is the group the server keeps locked until a comparison is done. */
export type ModelSwitchGroup = 'draft' | 'facts' | 'change' | 'support' | 'read';
/** null = Standard. */
export type ModelSwitchLevel = null | 'low' | 'medium' | 'high';
export interface ModelSwitchPrices {
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
  cacheReadPerMillionUsd: number | null;
  cacheWritePerMillionUsd: number | null;
}
export type ModelSwitchRefusal =
  | 'needs_test' | 'needs_reason' | 'needs_verdict' | 'drafting_locked' | 'bad_price' | 'check_price'
  | 'not_usable' | 'nothing_before' | 'stopped' | 'changed' | 'not_offered' | 'test_limit';
export type ModelSwitchFailReason = 'format' | 'cut_off' | 'refused' | 'request' | 'no_answer';
/** POST /v1/admin/models/test body. */
export interface ModelSwitchTestRequest {
  group: ModelSwitchGroup;
  model: string;
  level: ModelSwitchLevel;
  prices: ModelSwitchPrices;
  priceSeen?: true;
}
/** POST /v1/admin/models/test answer: a test verdict or a refusal. */
export type ModelSwitchTestAnswer =
  | { passed: boolean; reason: null | ModelSwitchFailReason; costUsd: number; testedAtMs: number }
  | { refused: ModelSwitchRefusal };
/** POST /v1/admin/models/switch body. */
export interface ModelSwitchSwitchRequest {
  group: ModelSwitchGroup;
  model: string;
  level: ModelSwitchLevel;
  prices: ModelSwitchPrices;
  priceSeen?: true;
  reason: string;
  rev: number;
}
/** POST /v1/admin/models/back body. */
export interface ModelSwitchBackRequest {
  group: ModelSwitchGroup;
  rev: number;
}
/** The answer of /switch and /back: applied with the new revision, or a refusal. */
export type ModelSwitchActAnswer = { applied: true; rev: number } | { refused: ModelSwitchRefusal };

/** S7/S8: the "Change limit" form, rendered under the meter cards while a card's button is open. onSave gets the new
 *  value in the meter's own unit (micro-USD, or seconds for dictation) or null for the default; aboveOwnerAmount is
 *  the Indian Kanoon second confirmation; retry true repeats the failed change with the same idempotencyId. */
export interface LimitFormProps {
  name: SharedLimitName;
  meter: AdminMeter;
  onSave(value: number | null, aboveOwnerAmount: boolean, retry?: boolean): Promise<{ ok: true } | { ok: false; message: string }>;
  onClose(): void;
}

/** One line per service at the highest step crossed of 90, 75 and 50 percent, or the "reached" line at 100 or more.
 *  Pure from the meters; renders nothing below 50 percent or when a ceiling is 0. */
export interface AlertBannerProps { meters: AdminMeters }
/** "Pause all AI", or "Resume as before" while pausedAll. Asks to confirm; Retry calls again with retry true. */
export interface PauseAllProps {
  paused: PauseFlags;
  pausedAll: boolean;
  onPauseAll(paused: boolean, retry?: boolean): Promise<{ ok: true } | { ok: false; message: string }>;
}
/** The note field in the advocate drawer. onSave gets the text noteText returned ('' removes the note). */
export interface NoteFieldProps {
  note: string;
  onSave(text: string, retry?: boolean): Promise<{ ok: true } | { ok: false; message: string }>;
}

/** The reference papers switch in the advocate drawer (admin/PapersSwitch.tsx, S-5). Drawn only when the relay sent
 *  referencePapers and the client has setPapers. A change asks to confirm first. After a failure the switch still shows
 *  `on` as the relay last sent it. Retry sends the same change with retry true and shows only while `retry` is true. */
export interface PapersSwitchProps {
  email: string;
  on: boolean;
  /** False: the advocate has not signed in yet, so there is no account to hold the switch and the button is disabled. */
  bound: boolean;
  onSet(on: boolean, retry?: boolean): Promise<{ ok: true } | { ok: false; message: string; retry: boolean }>;
}

// ---- admin components (AL-5) ------------------------------------------------------------------------------------

/** (9) The admin page's error table: one row per day (IST date label of the UTC day), codes with counts. Empty:
 *  "No errors recorded." */
export interface ErrorCountsProps { days: ErrorDay[] }
/** (15) In the advocate drawer: "Refusals" with one line per day, e.g. `quota_exceeded × 3`, each code followed by its
 *  plain cause. Empty: "No refusals in the last 14 days." */
export interface RefusalHistoryProps { days: RefusalDay[] }
/** (3) In the advocate drawer: four number fields (blank = base limit), Save after a confirm that lists the changes,
 *  Clear all. One idempotencyId per confirmed change, kept for a retry of the same change. */
export interface OverrideFormProps {
  email: string;
  current: LimitOverride;
  /** The base limits, shown as the placeholder of each field. */
  base: Partial<Readonly<Record<keyof Required<LimitOverride>, number>>>;
  onSave(req: AdminSetOverrideRequest): Promise<AdminCall<AdminSetOverrideResponse>>;
  /** Called after an applied or repeat answer. */
  onSaved(): void;
  /** Called with the applied answer's `after` snapshot just before onSaved, so the drawer can show it at once. */
  onWrote?(after: import('@arzi/core/apiAdminLater').LimitOverride): void;
  newId?(): string;
  /** The shared sender (busy lock and kept id) when the drawer also raises the monthly limit from CapsForm. */
  sender?: import('./admin/OverrideForm').OverrideSender;
  /** True while the daily limit rule is on: beside "Drafts a month" a note says it stops nothing. */
  ruleOn?: boolean;
  /** True while another question in the drawer is open: this form's controls are inert. */
  locked?: boolean;
  /** Tells the drawer while this form's own confirmation is open. */
  onModalChange?(open: boolean): void;
}
/** (12) On the admin page: one text field (maxLength ANNOUNCEMENT_MAX_CHARS), an optional date field "Show until"
 *  (type date, an IST calendar day; empty = shown until removed), Set and Clear. The text is checked with
 *  announcementText before sending; an invalid text shows "Plain text on one line, no links." and sends nothing.
 *  A chosen day is checked against today through ANNOUNCEMENT_UNTIL_MAX_DAYS_AHEAD days ahead (IST) before sending.
 *  currentUntil: the stored end instant of the current announcement (epoch ms) shown beside it, or undefined for
 *  "No end date". now: the clock for that window check; Date.now by default. */
export interface AnnouncementFormProps {
  current: string;
  currentUntil?: number;
  onAnnounce(req: AdminAnnounceRequest): Promise<AdminCall<AdminAnnounceResponse>>;
  newId?(): string;
  now?(): number;
}

/** Extra optional props AL-5 adds to AdminApp (ErrorCounts and AnnouncementForm sections) and AdvocateDrawer
 *  (RefusalHistory and OverrideForm, filled from laterClient.refusals). Absent: those sections do not render, so v1's
 *  tests stand unchanged. main.tsx creates the later client next to the v1 client and passes it to both. AdminApp
 *  opens the announcement editor with the stored {text, until} its errors read already carries (no extra request). */
export interface AdminAppLaterProps { laterClient?: AdminLaterClient }
export interface AdvocateDrawerLaterProps { laterClient?: AdminLaterClient }

// ---- the main site (AL-2) ---------------------------------------------------------------------------------------

/** (12) One dismissible line for a signed-in user. Renders nothing when announcement is undefined, when its text
 *  fails announcementText, or when its id was dismissed for this account (localStorage key prefix
 *  ANNOUNCEMENT_DISMISS_PREFIX + encodeURIComponent(accountKey)). The text renders as a text node only, never as
 *  HTML and never as a link. Makes no request of its own. */
export interface AnnouncementLineProps {
  announcement: { id: string; text: string } | undefined;
  accountKey: string;
  dismissLabel: string;
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
}
export const ANNOUNCEMENT_DISMISS_PREFIX = 'arzi.announcementDismissed.';
