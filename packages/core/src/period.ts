// Drafting periods and spend figures (PLAN3, PR 3a contract, piece A0). Types, the settings reader and the paper key.
//
// A period is a per-advocate drafting window (`period:<account>`): it starts at the advocate's first draft claim and
// counts money, drafts and days. In 3a it only COUNTS (never refuses); 3b enforces it behind `draftPeriod.rule`.
// Every amount is a safe whole number >= 0 in micro-USD. Days are India (IST) calendar days.

import type { IsoDate } from './types'
import type { LimitKind } from './limits'
import { ALL_DEFINITIONS } from './doctypes/index'

// ---- paper keys -------------------------------------------------------------------------------------------------

/** What a model call was for: a registry doc type id, 'petition' (v1 draft, no docType), or a document task. */
export type PaperKey = string
/** Fixed paper keys beside the registry doc type ids. */
export const FIXED_PAPER_KEYS = ['petition', 'summary', 'review', 'reading', 'followup', 'other'] as const
/** At most this many paper keys in one record; any further one is counted under 'other'. */
export const PAPER_KEYS_MAX = 40
/** Paper keys of document work (not drafting). Money under them is not "draft money". */
export const DOC_PAPER_KEYS: readonly PaperKey[] = ['summary', 'review', 'reading', 'followup']

const REGISTRY_IDS: ReadonlySet<string> = new Set(ALL_DEFINITIONS.map((definition) => definition.id))

export type PaperInput =
  | { kind: 'draft'; docType?: string }
  | { kind: 'doc'; purpose: 'read' | 'followup'; task: 'summary' | 'review' }

/** The paper a call is counted under. A draft with no docType is the v1 petition; an unknown doc type is 'other'.
 *  A document follow-up is 'followup'; a document read is its task ('summary' or 'review'). */
export const paperKeyOf = (input: PaperInput): PaperKey => {
  if (input.kind === 'doc') {
    if (input.purpose === 'followup') return 'followup'
    return input.task === 'review' ? 'review' : 'summary'
  }
  if (input.docType === undefined) return 'petition'
  return REGISTRY_IDS.has(input.docType) ? input.docType : 'other'
}

// ---- settings ---------------------------------------------------------------------------------------------------

/** Why a period ended, or why 3b refuses a draft. */
export type PeriodEndReason = 'dollars' | 'drafts' | 'days' | 'document' | 'hour' | 'day' | 'dayDrafts'
/** endedBy of a closed record: an end reason, or an act. */
export type PeriodEndedBy = PeriodEndReason | 'renewed' | 'removed' | 'switch'

/** The allowance of one period (defaults from settings, each field may be set per advocate). */
export interface PeriodPlan {
  microUsd: number; drafts: number; days: number;
  perDocumentMicroUsd: number; perHourMicroUsd: number; perDayMicroUsd: number; draftsPerDay: number;
  autoRenew: boolean;
}
/** `periodPlan:<account>`: per-advocate values; a missing field takes the setting. */
export type PeriodPlanOverride = Partial<PeriodPlan>

/** LIMITS_JSON `draftPeriod`. Every field optional; missing fields take PERIOD_DEFAULTS. */
export interface DraftPeriodSetting extends Partial<PeriodPlan> { rule?: 'off' | 'on' }

/** Defaults when LIMITS_JSON omits `draftPeriod` or one of its fields. THE switch `rule` is off by default. */
export const PERIOD_DEFAULTS: Readonly<Required<DraftPeriodSetting>> = {
  rule: 'off',
  microUsd: 25_000_000,
  drafts: 100,
  days: 30,
  perDocumentMicroUsd: 3_000_000,
  perHourMicroUsd: 2_000_000,
  perDayMicroUsd: 6_000_000,
  draftsPerDay: 10,
  autoRenew: false,
}

/** Bounds of each whole-number field: [min, max]. */
export const PERIOD_BOUNDS: Readonly<Record<Exclude<keyof PeriodPlan, 'autoRenew'>, readonly [number, number]>> = {
  microUsd: [1, Number.MAX_SAFE_INTEGER],
  drafts: [1, 1000],
  days: [1, 366],
  perDocumentMicroUsd: [1, Number.MAX_SAFE_INTEGER],
  perHourMicroUsd: [1, Number.MAX_SAFE_INTEGER],
  perDayMicroUsd: [1, Number.MAX_SAFE_INTEGER],
  draftsPerDay: [1, 1000],
}

/** Reads the plan fields of a settings or per-advocate object. Missing = left out; damaged or unknown throws
 *  `invalid limits: draftPeriod.<field>`. `allowRule` is false for a per-advocate plan. */
export function readPeriodFields(raw: unknown, allowRule: boolean): DraftPeriodSetting {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error('invalid limits: draftPeriod')
  const source = raw as Record<string, unknown>
  const out: DraftPeriodSetting = {}
  for (const [field, value] of Object.entries(source)) {
    if (field === 'rule' && allowRule) {
      if (value !== 'off' && value !== 'on') throw new Error('invalid limits: draftPeriod.rule')
      out.rule = value
    } else if (field === 'autoRenew') {
      if (typeof value !== 'boolean') throw new Error('invalid limits: draftPeriod.autoRenew')
      out.autoRenew = value
    } else if (Object.hasOwn(PERIOD_BOUNDS, field)) {
      const [min, max] = PERIOD_BOUNDS[field as keyof typeof PERIOD_BOUNDS]
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
        throw new Error(`invalid limits: draftPeriod.${field}`)
      }
      out[field as keyof typeof PERIOD_BOUNDS] = value
    } else {
      throw new Error(`invalid limits: draftPeriod.${field}`)
    }
  }
  return out
}

/** LIMITS_JSON `draftPeriod`: missing returns undefined (the limits object stays as before); present is completed
 *  with PERIOD_DEFAULTS. Damaged throws, which refuses the whole LIMITS_JSON. */
export function parseDraftPeriod(raw: unknown): Required<DraftPeriodSetting> | undefined {
  if (raw === undefined) return undefined
  return { ...PERIOD_DEFAULTS, ...readPeriodFields(raw, true) }
}

/** The plan in force: per-advocate values over the setting over the defaults. */
export const planOf = (setting: DraftPeriodSetting | undefined, own?: PeriodPlanOverride): PeriodPlan => {
  const pick = <K extends keyof PeriodPlan>(field: K): PeriodPlan[K] =>
    own?.[field] ?? setting?.[field] ?? PERIOD_DEFAULTS[field]
  return {
    microUsd: pick('microUsd'), drafts: pick('drafts'), days: pick('days'),
    perDocumentMicroUsd: pick('perDocumentMicroUsd'), perHourMicroUsd: pick('perHourMicroUsd'),
    perDayMicroUsd: pick('perDayMicroUsd'), draftsPerDay: pick('draftsPerDay'), autoRenew: pick('autoRenew'),
  }
}

// ---- stored record ----------------------------------------------------------------------------------------------

/** Hard bounds of the stored record (DO value limit 128 KiB). */
export const PERIOD_DRAFT_IDS_MAX = 1000
export const PERIOD_DOCS_MAX = 1000
export const PERIOD_OPEN_MAX = 50
export const PERIOD_HISTORY_MAX = 120

export interface PaperTally { calls: number; microUsd: number; drafts: number }

/** Who renewed a closed record (PLAN3 K1). Absent on records written before 3b and on rolls and switches. */
export type PeriodRenewedBy = 'admin' | 'auto'
/** One field of a plan: the seven whole numbers and autoRenew. */
export type PlanField = keyof PeriodPlan

/** `period:<account>` and `periodHist:<account>:<n>`. Readers rebuild it field by field; damaged throws. */
export interface PeriodRecord {
  v: 1;
  n: number;                        // 1, 2, ...
  startMs: number;
  enforced: boolean;
  plan: PeriodPlan;
  reservedMicroUsd: number;
  settledMicroUsd: number;
  calls: number;                    // settled calls
  drafts: number;                   // counted drafts
  draftIds: string[];               // <= min(plan.drafts, PERIOD_DRAFT_IDS_MAX)
  open: Record<string, number>;     // matterId -> open claims, <= PERIOD_OPEN_MAX keys
  docs: Record<string, number>;     // matterId -> money of that document, bounded like draftIds
  hour: { startMs: number; microUsd: number };
  day: { day: IsoDate; microUsd: number; drafts: number };
  papers: Record<PaperKey, PaperTally>; // <= PAPER_KEYS_MAX keys, overflow -> 'other'
  usedDays: number;
  lastUsedDay: IsoDate | null;      // IST
  endedMs: number | null;
  endedBy: PeriodEndedBy | null;
  renewedBy?: PeriodRenewedBy | null; // optional: older records have none
}

// ---- views ------------------------------------------------------------------------------------------------------

/** One period as the screens show it. Counts and dollars only, never a matter id. */
export interface PeriodView {
  n: number; startMs: number; endsMs: number; enforced: boolean; plan: PeriodPlan;
  spentMicroUsd: number;            // reserved + settled
  settledMicroUsd: number; calls: number; drafts: number;
  /** Drafting places held open by a running call on a matter not counted yet (admin answers only, optional). A new
   *  draft on a new matter would add one more; the draft check counts them with `drafts`. */
  openDrafts?: number;
  usedDays: number; endedMs: number | null; endedBy: PeriodEndedBy | null;
  /** Optional: who renewed this closed period ('admin' | 'auto'); null when it was not renewed or is still
   *  running, absent on an older relay's answer. */
  renewedBy?: PeriodRenewedBy | null;
  /** Optional, admin answers only: the plan fields the advocate's own `advPlan` record sets (not a guess from
   *  values that merely differ from the defaults); the rest of `plan` comes from the setting or the defaults. */
  own?: PlanField[];
}

export type DraftsPer = { tooEarly: true; drafts: number } | { tooEarly: false; drafts: number; value: number }

/** One advocate's period line on the Spending section. */
export interface AdvocatePeriod {
  email: string;
  period: PeriodView | null;        // null: no period yet
  outsideMicroUsd: number;          // money of this month outside any period
  averagePerDraftMicroUsd: number | null;
  draftsPer25: DraftsPer;
  daysSince: number;
  papers: { paper: PaperKey; calls: number; microUsd: number; drafts: number }[];
  /** Optional (3b admin answers): the values the advocate's own `advPlan:<account>` record sets, as stored (never the
   *  running period's snapshot and never a guess from values that differ from the defaults). Absent on an older relay,
   *  and absent when `advPlan` was damaged (the advocate is named in `unreadable`). */
  ownPlan?: Partial<PeriodPlan>;
}

/** One limit reached by one advocate, from `limitHits:<account>` (K10; PLAN3 3b). `dry`: counted under rule 'off',
 *  nobody was stopped. */
export interface AdvocateLimitHit {
  email: string;
  limit: LimitKind;
  count: number;
  lastMs: number;
  dry: boolean;
}

/** `POST /v1/admin/spend` (read) `{}` answer (PLAN2 C + periods). */
export interface AdminSpendResponse {
  month: string;
  fromMs: number | null;
  byAdvocate: { email: string; calls: number; microUsd: number; ikMicroUsd: number }[];
  byPaper: { paper: PaperKey; calls: number; microUsd: number }[];
  notSplitMicroUsd: number;
  days: { day: IsoDate; microUsd: number }[];
  periods: AdvocatePeriod[];
  /** PLAN3 3b: the limits reached by the listed advocates, newest first, then by email and limit. Optional: an older
   *  relay's answer does not have it. */
  limitHits?: AdvocateLimitHit[];
  /** PLAN3 3b: `draftPeriod.rule` of the request's LIMITS_JSON (true = limits enforced, false = trial count only).
   *  Optional: absent from an older relay (read as false). */
  ruleOn?: boolean;
  /** PLAN3 3b: the plan in force without any advocate's own value (LIMITS_JSON `draftPeriod` over the built-in
   *  defaults; `planOf(limits.draftPeriod, undefined)`). Optional: absent from an older relay, and then the screen
   *  claims nothing about defaults. */
  defaults?: PeriodPlan;
  /** Optional: the largest reserve of one model call in micro-USD, from the configured prices, input ceiling,
   *  output limit and the measured-request bound (the same sum the reserve uses). Absent on an older relay, and
   *  absent when a setting it needs is missing or damaged. */
  largestCallMicroUsd?: number;
  /** Optional: the smallest reserve a real draft claim can send in micro-USD (the least input the route reserves at
   *  its smallest output limit, across the configured uses). Absent on an older relay or when a setting it needs is
   *  missing or damaged. */
  smallestDraftCallMicroUsd?: number;
  /** Counters that could not be read: the advocates concerned, and whether the split by paper and day is one. They
   *  read as zero in the rest of the answer. */
  unreadable: { emails: string[]; split: boolean };
}
