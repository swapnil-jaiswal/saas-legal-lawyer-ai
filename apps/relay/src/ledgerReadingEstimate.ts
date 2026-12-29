// PLAN3 3c: the read-only ledger op behind POST /v1/reading/estimate.
//
// It reads the three keys of a new reading: the period (allowance money), the advocate's own plan values and the
// throttle (India day money). It never writes a key: the answer is the rooms the route hands to leftOf.
// Rule 'on': a damaged key throws (the route answers 503, a damaged limit never lifts a limit). Rule 'off': a
// damaged counting key is ignored, exactly as the ledger does today.
import { indiaDay } from '@arzi/core/indiaTime'
import { planOf } from '@arzi/core/period'
import type { PeriodPlan } from '@arzi/core/period'
import type { LimitRoom } from '@arzi/core/readingEstimate'
import type { Limits } from '@arzi/core/types'
import type { AccountId } from './signatures'
import { advPlanKey, readAdvPlan } from './ledgerAdvPlan'
import { readThrottle, throttleKey } from './ledgerCaps'
import type { Throttle } from './ledgerCaps'
import { periodDollarRoom, periodInForce, periodKey, readPeriod } from './ledgerPeriod'
import type { StoredPeriodRecord } from './ledgerPeriod'

export const READING_ESTIMATE_OP = 'reading-estimate' as const
export interface ReadingEstimateReadOp {
  op: typeof READING_ESTIMATE_OP
  account: AccountId
  limits: Limits
  nowMs: number
}
export const isReadingEstimateOp = (raw: unknown): raw is ReadingEstimateReadOp =>
  typeof raw === 'object' && raw !== null && (raw as { op?: unknown }).op === READING_ESTIMATE_OP

/** The keys one estimate read needs: the allowance, the advocate's own values and the day throttle. */
export const readingEstimateReadKeys = (account: AccountId): string[] =>
  [periodKey(account), advPlanKey(account), throttleKey(account)]

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isTime = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

/**
 * The rooms left for a new reading: the allowance (period dollars), the day (day dollars) and the document (a new
 * document has no paperCost yet, so its whole cap). Null when the rule is off (no limit is enforced, so the cost
 * notice must not warn of one), or when no dollar limit of these three is set. The running period's own ends sit
 * over the plan in force, as in the claims.
 */
export function readingEstimateRooms(values: ReadonlyMap<string, unknown>, account: AccountId, limits: Limits,
  nowMs: number): LimitRoom[] | null {
  const rule = limits.draftPeriod?.rule ?? 'off'
  if (rule === 'off') return null
  let period: StoredPeriodRecord | null = null
  try {
    period = readPeriod(values, account)
  } catch (error) {
    if (rule === 'on') throw error
  }
  let inForce: PeriodPlan
  try {
    inForce = planOf(limits.draftPeriod, readAdvPlan(values, account))
  } catch (error) {
    if (rule === 'on') throw error
    inForce = planOf(limits.draftPeriod, undefined)
  }
  let throttle: Throttle | null = null
  try {
    throttle = readThrottle(values, account)
  } catch (error) {
    if (rule === 'on') throw error
  }

  // A record not in force is ignored: an unenforced window is closed by the next claim (a document call starts a
  // fresh enforced period), a document call after an ended (removed) period stays outside every period, and an
  // enforced window that has ended while the plan in force has autoRenew is renewed by the next claim into a fresh
  // period with the in-force plan, which the document call is charged to.
  const inForcePeriod = periodInForce(period, rule, nowMs, { matterId: null, paper: 'other', max: 1 }, inForce)
  const plan: PeriodPlan = inForcePeriod === null
    ? inForce
    : { ...inForce, microUsd: inForcePeriod.plan.microUsd, drafts: inForcePeriod.plan.drafts, days: inForcePeriod.plan.days }
  const today = indiaDay(nowMs)
  const rooms: LimitRoom[] = []
  // A document call is outside every period when none has started or the stored one was removed (ended): capCheck
  // skips period dollars for a document call with no period (core capCheck.ts:44), so neither leaves an allowance
  // room entry to weigh. An unenforced or auto-renewed window becomes a fresh period at the next claim, so its
  // room is the in-force plan's full allowance.
  if (plan.microUsd > 0 && period !== null && period.endedMs === null) {
    const dollarRoom = periodDollarRoom(inForcePeriod, inForce)
    if (dollarRoom !== null) {
      if (plan.autoRenew) rooms.push({ limit: dollarRoom, used: 0 })
      else {
        const spent = inForcePeriod === null
          ? 0
          : inForcePeriod.reservedMicroUsd + inForcePeriod.settledMicroUsd
        rooms.push({ limit: plan.microUsd, used: spent })
      }
    }
  }
  if (plan.perDayMicroUsd > 0) {
    const used = throttle !== null && throttle.day === today ? throttle.dayMicroUsd : 0
    rooms.push({ limit: plan.perDayMicroUsd, used })
  }
  if (plan.perDocumentMicroUsd > 0) rooms.push({ limit: plan.perDocumentMicroUsd, used: 0 })
  return rooms
}

/** One estimate read over the stored values: validates the op, reads nothing else and writes nothing. */
export function applyReadingEstimateOp(values: ReadonlyMap<string, unknown>, op: ReadingEstimateReadOp):
  { result: LimitRoom[] | null; writes: Map<string, unknown> } {
  if (typeof op.account !== 'string' || op.account === '' || !isRecord(op.limits) || !isTime(op.nowMs)) {
    throw new RangeError('bad reading estimate op')
  }
  return { result: readingEstimateRooms(values, op.account, op.limits, op.nowMs), writes: new Map() }
}

const LEDGER_OBJECT_NAME = 'usage-ledger'
const LEDGER_URL = 'https://ledger.invalid/'

/** The client the route uses: one instance and one queue as every other ledger op. */
export interface ReadingEstimateLedger {
  rooms(account: AccountId, limits: Limits, nowMs: number): Promise<LimitRoom[] | null>
}

export const createReadingEstimateLedger = (ns: DurableObjectNamespace): ReadingEstimateLedger => ({
  async rooms(account, limits, nowMs) {
    const op: ReadingEstimateReadOp = { op: READING_ESTIMATE_OP, account, limits, nowMs }
    const res = await ns.get(ns.idFromName(LEDGER_OBJECT_NAME)).fetch(LEDGER_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(op),
    })
    if (res.status === 400) throw new RangeError('usage ledger refused the request')
    if (res.status !== 200) throw new Error('usage ledger failed with status ' + String(res.status))
    const body = (await res.json()) as { result: LimitRoom[] | null }
    return body.result
  },
})
