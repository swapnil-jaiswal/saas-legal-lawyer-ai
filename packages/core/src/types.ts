import type { DefectSettings } from './defectSettings'
import type { DraftPeriodSetting } from './period'

export type IsoDate = string;      // YYYY-MM-DD
export type IsoDateTime = string;  // ISO 8601, UTC, ends in Z
export type MonthKey = string;     // YYYY-MM, UTC
export type PaperSize = typeof import('./template').PAPER_OPTIONS[number]['value'];
export type DraftStatus = 'in_progress' | 'ready' | 'filed' | 'archived';
// Who set a draft's next date: the two words this build writes, and the only two that mean anything to a reader.
export type NextDateFrom = 'diary' | 'advocate';
export type UsageKind = 'draft' | 'summaryReview';
export type DeviceId = string;     // opaque random id chosen once per device and store; never a name, email or hardware id
export interface DraftMeta {
  id: string;                   // opaque random UUID; also the matterId for usage counting; never a title or a name
  title: string; status: DraftStatus;
  dueDate: IsoDate | null; urgent: boolean; nextDate: IsoDate | null;
  orderNote: string;            // max 280 chars
  paperSize: PaperSize;
  // Per-document margin override, entered in inches (0.25 to 3 each), stored beside paperSize with the draft.
  // Absent means the court template's own margins and exports byte for byte as before.
  // Written by builds from before each document had its own margins: one value for every document of the draft.
  // It is still read, as the value of any document that has no entry in marginsByDoc, and is never rewritten.
  margins?: import('./margins').MarginOverride;
  // Margins by document id (petition, stay, ...), each 0.25 to 3 inches. null means that document uses the court default.
  marginsByDoc?: Record<string, import('./margins').MarginOverride | null>;
  // The kind of filing this draft is, and the court it names. Both are optional: a record stored before document
  // types existed holds neither and is a version 1 petition, so it validates, merges, syncs and backs up as before.
  docType?: string;             // a DocTypeId; absent means the version 1 petition
  court?: string;               // the court as the drafts list shows it; absent means not known
  // A new writ petition numbers its grounds (i), (ii), (iii). Kept beside the body so the choice travels with the
  // draft even while its body is still empty; the body's own copy is written only beside typed words. Absent on a
  // draft begun before that rule, which keeps its letters.
  groundsNumbering?: 'letters' | 'roman';
  // The five general applications name their sides Applicant and Opposite party in a draft begun with this build.
  // Absent on a draft saved before that rule, which keeps Petitioner and Respondent; an explicit side-words answer
  // sets it, and adding, editing or removing a party never does. Kept beside the body while the body is empty, like
  // the grounds rule.
  applicationSides?: 'applicant';
  // Set only on the sample case kept in this browser, and on a paper made from it. Absent on every other draft.
  sample?: true;
  // Set on a paper made from the sample (it is a sample, but not the one "Open a sample case" opens).
  sampleCopy?: true;
  nextDateFrom?: NextDateFrom;  // who set nextDate: 'diary' (the case diary fills it and keeps it current) or 'advocate'
  // (the advocate typed it). A draft stored by another build may hold another word, or none: both are read as the
  // advocate's own and are never an error, so a hand-edited backup opens and saves as before (caseDiaryTracker
  // reads the exact word 'diary' alone). This type is what this build writes; the reader takes any string.
  // Which save wrote each entry of the case diary (diaryWriters.ts). Absent in a draft no diary was saved in since.
  diaryBy?: import('./diaryWriters').DiaryMarks;
  createdAt: IsoDateTime; updatedAt: IsoDateTime;
  // Local only: set when a backup restore brings a draft back where this device had no record. The first sync lets
  // the restored draft win once over a deletion made before the restore, then removes the marker. Older builds ignore
  // the field, and sync never uploads it.
  restoredAt?: IsoDateTime;
  versions: Record<DeviceId, number>; // version vector: device id to the number of saves made on that device
  revision: number;             // always equals the sum of versions (+1 on every save); for display and listing only
  deleted: boolean;             // tombstone for sync
  // The small answer the start screen's one card line needs, stored with the draft when it is saved (kind and count,
  // never party names and never the whole draft). Absent on drafts saved before it or with no body read.
  nextSummary?: import('./nextStep').NextSummary;
}
export interface DraftRecord { schemaVersion: 1; meta: DraftMeta; body: Record<string, unknown> } // body: {} before entry, then MatterBodyV1
export interface Limits {
  draftsPerMonth: number; summaryReviewPerMonth: number;
  pagesPerDocument: number; followUpsPerDocument: number; followUpWarnRemaining: number;
  modelSpendCeilingMicroUsd: number;      // global per month
  ikSpendCapMicroUsdPerAccount: number;   // per account per month
  // Indian Kanoon over all accounts together, per month. Optional in the type because a relay started before this
  // field existed holds limits without it: it is then 0, which turns lookups off, never a limit held by nobody. The
  // other limits are read as before, so an old LIMITS_JSON keeps working.
  ikSpendCapMicroUsdTotal?: number;
  // Settings of the admin's per-account overrides (LIMITS_JSON fields overrideMaxFactor and overrideAccountsMax).
  // Optional in the type because a limits object built by hand or kept from before these fields existed falls back
  // to the defaults in apiAdminLater.ts; parseLimits always sets both, with the defaults when the JSON omits them.
  overrideMaxFactor?: number;
  overrideAccountsMax?: number;
  // The highest values the admin page may set for the two shared money limits (apiAdminLimits.ts has the defaults),
  // and how many micro-USD one rupee is worth, for showing rupees. All optional; the rate has no default.
  modelSpendCeilingMaxMicroUsd?: number;
  ikSpendCapMaxMicroUsdTotal?: number;
  microUsdPerRupee?: number;
  // Drafting periods (PLAN3, period.ts). Missing = the field is left out and PERIOD_DEFAULTS apply (rule 'off');
  // parseLimits completes a present object with the defaults. Only PR 3b enforces it.
  draftPeriod?: DraftPeriodSetting;
}
export interface UsageRecord { month: MonthKey; draftMatterIds: string[]; summaryReview: number; ikSpendMicroUsd: number }
export interface UsageCounter { used: number; limit: number; remaining: number }
export interface UsageSnapshot { month: MonthKey; drafts: UsageCounter; summaryReview: UsageCounter }
export type QuotaDenyReason = 'quota_exceeded' | 'spend_ceiling_reached' | 'ik_cap_reached';
export type QuotaDecision = // evaluateQuota only gives quota_exceeded; the relay adds the other reasons
   { ok: true; countsNew: boolean } | { ok: false; reason: QuotaDenyReason };
// cachedInputTokens (PROV): the part of inputTokens the provider read from its cache, when the reply says so. Thinking
// tokens are always inside outputTokens. cacheWrite5mInputTokens and cacheWrite1hInputTokens are the parts of
// inputTokens written to the cache with a 5-minute or 1-hour lifetime, when the reply says which.
export interface TokenUsage { inputTokens: number; outputTokens: number; cachedInputTokens?: number;
  cacheWrite5mInputTokens?: number; cacheWrite1hInputTokens?: number }
// cachedInputUsdPerMTok (PROV): optional and never guessed; without it cached input is charged at inputUsdPerMTok.
// cacheWrite5mUsdPerMTok and cacheWrite1hUsdPerMTok: each write kind's own optional price, never guessed from another
// price; either may be above the input price.
export interface ModelPrice { inputUsdPerMTok: number; outputUsdPerMTok: number; cachedInputUsdPerMTok?: number;
  cacheWrite5mUsdPerMTok?: number; cacheWrite1hUsdPerMTok?: number } // values only in relay config, never in repo
// record: the merged record both sides must end up holding. It is written wherever it differs from that side's copy,
// whatever `winner` says (winner only names whose edit won; 'none' means the two sides were already equal). conflictCopy: the losing
// concurrent edit saved under a new id (null when there is none).
export type MergeResult = { winner: 'local' | 'remote' | 'none'; record: DraftRecord | null; conflictCopy: DraftRecord | null };
export interface BackupSettings { reportOrder?: string[] }   // optional: an older file holds no settings
export interface BackupPayload { schemaVersion: 1; exportedAt: IsoDateTime; drafts: DraftRecord[];
  // The advocate's own defect checks and the built-in ones switched off. Absent in files made before they existed.
  defectChecks?: DefectSettings
  settings?: BackupSettings }
export interface BackupFileV1 {
  format: 'arzi-backup'; version: 1 | 2;   // 2 when the file holds cases (caseTypes.ts BACKUP_VERSION_WITH_CASES)
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };  // base64
  cipher: { name: 'AES-GCM'; iv: string };                                      // base64
  data: string;                                                                 // base64 ciphertext
}
export type BackupErrorCode = 'bad_format' | 'unsupported_version' | 'wrong_password' | 'weak_password';
export type BackupError = Error & { code: BackupErrorCode };

export interface IkPrices { searchMicroUsd: number; docMicroUsd: number; fragmentMicroUsd: number; metaMicroUsd: number }
export interface Prices { models: Record<string, ModelPrice>; ik: IkPrices }  // from PRICES_JSON; owner converts INR to micro-USD; never in repo
