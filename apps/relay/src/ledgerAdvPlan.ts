// Admin page: one advocate's own drafting-period values (`advPlan:<account>`), stored as `{ v: 1 } & Partial<PeriodPlan>`.
// Missing field takes the setting (or PERIOD_DEFAULTS); a damaged value or an unknown field throws, as readOverride
// does, so a damaged limit never lifts a limit. Pure: stored values in, writes out. No clock, no I/O.
import { PERIOD_BOUNDS, PERIOD_DEFAULTS } from '@arzi/core/period'
import type { PeriodPlan } from '@arzi/core/period'
import type { AccountId } from './signatures'

/** A change of one advocate's own values: null takes the field back to the default, 0 is no limit of that kind. */
export type PlanChange = { [K in keyof PeriodPlan]?: PeriodPlan[K] | null }

export type SetAdvPlanResult =
  | { ok: true; plan: Partial<PeriodPlan>; writes: Map<string, unknown> }
  | { ok: false; reason: 'bad_request' }

export const advPlanKey = (account: AccountId): string => `advPlan:${account}`

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** A stored value that does not read back as this file wrote it (same wording as ledgerOverride unreadable). */
const unreadable = (key: string): Error => new Error(`usage ledger storage is unreadable: ${key}`)

const PLAN_FIELDS = ['microUsd', 'drafts', 'days', 'perDocumentMicroUsd', 'perHourMicroUsd', 'perDayMicroUsd',
  'draftsPerDay', 'autoRenew'] as const

type NumberField = Exclude<keyof PeriodPlan, 'autoRenew'>

const isNumberField = (field: string): field is NumberField => Object.hasOwn(PERIOD_BOUNDS, field)

/** 0 is no limit of this kind; any other number must be a safe whole number inside PERIOD_BOUNDS. */
function isPlanNumber(field: NumberField, value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) return false
  if (value === 0) return true
  const [min, max] = PERIOD_BOUNDS[field]
  return value >= min && value <= max
}

/**
 * The advocate's own values under `advPlan:<account>`, or {} when none were ever stored.
 * A value that is not `{ v: 1 } & Partial<PeriodPlan>` with valid fields throws, never reads as none.
 */
export function readAdvPlan(values: ReadonlyMap<string, unknown>, account: AccountId): Partial<PeriodPlan> {
  const key = advPlanKey(account)
  const raw = values.get(key)
  if (raw === undefined) return {}
  if (!isRecord(raw) || raw.v !== 1) throw unreadable(key)
  const plan: Partial<PeriodPlan> = {}
  for (const [field, value] of Object.entries(raw)) {
    if (field === 'v') continue
    if (field === 'autoRenew') {
      if (typeof value !== 'boolean') throw unreadable(key)
      plan.autoRenew = value
    } else if (isNumberField(field)) {
      if (!isPlanNumber(field, value)) throw unreadable(key)
      plan[field] = value
    } else {
      throw unreadable(key)
    }
  }
  return plan
}

const samePlan = (a: Partial<PeriodPlan>, b: Partial<PeriodPlan>): boolean =>
  PLAN_FIELDS.every((field) => a[field] === b[field])

/**
 * Applies one change to the advocate's own values. null removes a field (back to the default); 0 means no limit of
 * that kind; an unknown field, a bad value, or a non-object change is bad_request and writes nothing.
 * Refused when microUsd, drafts and days would all be 0 at once after the defaults are filled in.
 * A change that leaves the own values as they were writes nothing; when nothing own is left the stored value
 * becomes `{ v: 1 }`.
 */
export function setAdvPlan(
  values: ReadonlyMap<string, unknown>,
  account: AccountId,
  change: PlanChange,
  defaults: Partial<PeriodPlan>,
): SetAdvPlanResult {
  const refused: SetAdvPlanResult = { ok: false, reason: 'bad_request' }
  if (!isRecord(change)) return refused
  const entries = Object.entries(change)
  for (const [field, value] of entries) {
    if (value === null) {
      if (!PLAN_FIELDS.includes(field as keyof PeriodPlan)) return refused
      continue
    }
    if (field === 'autoRenew') {
      if (typeof value !== 'boolean') return refused
    } else if (isNumberField(field)) {
      if (!isPlanNumber(field, value)) return refused
    } else {
      return refused
    }
  }
  const before = readAdvPlan(values, account)
  if (entries.length === 0) return { ok: true, plan: before, writes: new Map() }
  const next: Partial<PeriodPlan> = { ...before }
  for (const [field, value] of entries) {
    const name = field as keyof PeriodPlan
    if (value === null) delete next[name]
    else (next as Record<string, unknown>)[name] = value
  }
  const fallback = <K extends 'microUsd' | 'drafts' | 'days'>(field: K): number =>
    next[field] ?? defaults[field] ?? PERIOD_DEFAULTS[field]
  if (fallback('microUsd') === 0 && fallback('drafts') === 0 && fallback('days') === 0) return refused
  if (samePlan(before, next)) return { ok: true, plan: before, writes: new Map() }
  const key = advPlanKey(account)
  const stored: { v: 1 } & Partial<PeriodPlan> = { v: 1, ...next }
  const writes = new Map<string, unknown>([[key, stored]])
  return { ok: true, plan: next, writes }
}
