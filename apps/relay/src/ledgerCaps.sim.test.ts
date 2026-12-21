// PLAN3 3b simulation test: 3000 random steps of claim/settle/release/clock/plan/renew/reset through the real
// periodOnClaim + capsOnClaim and their settle and release functions (as WIRE3B W3 calls them, with the plan
// periodOnClaim returns), beside a small exact model that only keeps a list of calls with time and money.
// After every step the two are compared: allowance money and drafts, paper money, the rolling hour, the India
// day money and day drafts. Seed fixed. Invented advocates, papers and amounts only.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { LimitKind, LimitStop } from '@arzi/core/capCheck'
import { indiaDay, indiaDayOf, nextIndiaMidnight } from '@arzi/core/indiaTime'
import { planOf } from '@arzi/core/period'
import type { PeriodPlan } from '@arzi/core/period'
import { applyRenew, applySetAdvocatePlan } from './ledgerAdminPeriod'
import type { PlanChange } from './ledgerAdvPlan'
import {
  capsOnClaim,
  capsOnRelease,
  capsOnSettle,
  limitHitsKey,
  readPaperCost,
  readThrottle,
  resetCounterWrites,
} from './ledgerCaps'
import { periodKey, periodOnClaim, periodOnRelease, periodOnSettle, readPeriod } from './ledgerPeriod'

const SLOT_MS = 300_000
const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000
const T0 = Date.UTC(2030, 0, 15, 2, 0, 0) // 2030-01-15 07:30 IST
const A = 'sub-0001'
const B = 'sub-0002'
const ACCOUNTS = [A, B] as const
type Account = (typeof ACCOUNTS)[number]

const M = (n: number) => `3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e${String(n).padStart(2, '0')}`

interface PaperDef { paperId: string; matterId: string | null; paperKey: string }
const PAPERS: Record<Account, PaperDef[]> = {
  [A]: [
    { paperId: M(1), matterId: M(1), paperKey: 'petition' },
    { paperId: M(2), matterId: M(2), paperKey: 'petition' },
    { paperId: M(3), matterId: M(3), paperKey: 'petition' },
    { paperId: 'doc-a', matterId: null, paperKey: 'summary' },
  ],
  [B]: [
    { paperId: M(4), matterId: M(4), paperKey: 'petition' },
    { paperId: M(5), matterId: M(5), paperKey: 'petition' },
    { paperId: 'doc-b', matterId: null, paperKey: 'summary' },
  ],
}

const baseLimits: Limits = {
  draftsPerMonth: 50,
  summaryReviewPerMonth: 50,
  pagesPerDocument: 40,
  followUpsPerDocument: 50,
  followUpWarnRemaining: 1,
  modelSpendCeilingMicroUsd: 100_000_000,
  ikSpendCapMicroUsdPerAccount: 100_000_000,
  ikSpendCapMicroUsdTotal: 100_000_000,
}
const settingOf = (rule: 'off' | 'on'): Limits => ({
  ...baseLimits,
  draftPeriod: {
    rule, microUsd: 2500, drafts: 3, days: 2, perDocumentMicroUsd: 900,
    perHourMicroUsd: 700, perDayMicroUsd: 1200, draftsPerDay: 2, autoRenew: false,
  },
})

// ---- the exact model: a list of calls, with time and money ------------------------------------------------------

interface MCall {
  id: number
  account: Account
  paper: PaperDef
  atMs: number
  reserve: number
  state: 'open' | 'settled' | 'failed' | 'released'
  actual: number
  period: number | null
  seq: number
  /** This call took the day-draft place for its matter (so freeing it gives the place back). */
  ownsDayPlace: boolean
}
interface MPeriod { n: number; startMs: number; plan: PeriodPlan }
interface MAdv {
  own: Partial<PeriodPlan>
  period: MPeriod | null
  nextN: number
  hourResetSeq: number
  dayMoneyResetSeq: number
  paperResetSeq: number
  daySetDay: string
  daySet: Set<string>
}
interface MCaps {
  startMs: number
  reservedMicroUsd: number
  settledMicroUsd: number
  drafts: number
  openMatters: string[]
  draftIds: string[]
}
interface MState { adv: Record<Account, MAdv>; calls: MCall[]; seq: number }

const newModel = (): MState => ({
  adv: Object.fromEntries(ACCOUNTS.map((a) => [a, {
    own: {}, period: null, nextN: 1, hourResetSeq: -1, dayMoneyResetSeq: -1, paperResetSeq: -1,
    daySetDay: '', daySet: new Set<string>(),
  }])) as Record<Account, MAdv>,
  calls: [],
  seq: 0,
})

const moneyOf = (c: MCall): number =>
  c.state === 'open' ? c.reserve : c.state === 'released' ? 0 : c.actual

const slotOf = (atMs: number): number => Math.floor(atMs / SLOT_MS) * SLOT_MS

function periodCaps(m: MState, account: Account, n: number): MCaps {
  const adv = m.adv[account]
  let reserved = 0
  let settled = 0
  const draftIds = new Set<string>()
  for (const c of m.calls) {
    if (c.account !== account || c.period !== n) continue
    if (c.state === 'open') reserved += c.reserve
    else if (c.state === 'settled' || c.state === 'failed') {
      settled += c.actual
      if (c.state === 'settled' && c.paper.matterId !== null) draftIds.add(c.paper.matterId)
    }
  }
  const openMatters = new Set<string>()
  for (const c of m.calls) {
    if (c.account !== account || c.period !== n || c.state !== 'open') continue
    if (c.paper.matterId !== null && !draftIds.has(c.paper.matterId)) openMatters.add(c.paper.matterId)
  }
  const p = adv.period !== null && adv.period.n === n ? adv.period : null
  return {
    startMs: p === null ? 0 : p.startMs, reservedMicroUsd: reserved, settledMicroUsd: settled,
    drafts: draftIds.size, openMatters: [...openMatters], draftIds: [...draftIds],
  }
}

function freshCaps(startMs: number): MCaps {
  return { startMs, reservedMicroUsd: 0, settledMicroUsd: 0, drafts: 0, openMatters: [], draftIds: [] }
}

const paperMoney = (m: MState, account: Account, paperId: string): number => {
  let sum = 0
  const reset = m.adv[account].paperResetSeq
  for (const c of m.calls) {
    if (c.account !== account || c.paper.paperId !== paperId || c.seq <= reset) continue
    sum += moneyOf(c)
  }
  return sum
}

const hourSlots = (m: MState, account: Account, nowMs: number): { atMs: number; microUsd: number }[] => {
  const reset = m.adv[account].hourResetSeq
  const slots = new Map<number, number>()
  for (const c of m.calls) {
    if (c.account !== account || c.seq <= reset) continue
    const money = moneyOf(c)
    if (money === 0) continue
    const at = slotOf(c.atMs)
    slots.set(at, (slots.get(at) ?? 0) + money)
  }
  return [...slots.entries()]
    .filter(([atMs]) => atMs > nowMs - HOUR_MS)
    .sort((a, b) => a[0] - b[0])
    .map(([atMs, microUsd]) => ({ atMs, microUsd }))
}

const hourCallTime = (m: MState, account: Account, nowMs: number): number => {
  const floor = nowMs - HOUR_MS
  const reset = m.adv[account].hourResetSeq
  let sum = 0
  for (const c of m.calls) {
    if (c.account !== account || c.atMs <= floor || c.seq <= reset) continue
    sum += moneyOf(c)
  }
  return sum
}

const dayMoney = (m: MState, account: Account, nowMs: number): number => {
  const today = indiaDayOf(nowMs)
  const reset = m.adv[account].dayMoneyResetSeq
  let sum = 0
  for (const c of m.calls) {
    if (c.account !== account || c.seq <= reset || indiaDayOf(c.atMs) !== today) continue
    sum += moneyOf(c)
  }
  return sum
}

const dayDrafts = (m: MState, account: Account, nowMs: number): number => {
  const adv = m.adv[account]
  return adv.daySetDay === indiaDayOf(nowMs) ? adv.daySet.size : 0
}

/** The same check as core capCheck, from the model's figures. */
function modelCapEval(m: MState, account: Account, caps: MCaps | null, plan: PeriodPlan, paperId: string,
  matterId: string | null, max: number, nowMs: number): { stops: LimitStop[]; first: LimitStop | null } {
  const stops: LimitStop[] = []
  // The same cutoff as capCheck: a window freeing the call at or after the period's days end never frees it
  // (M2: with autoRenew ON the period renews there, so the window's own time stands).
  const daysEndMs = !plan.autoRenew && plan.days !== 0 && caps !== null ? caps.startMs + plan.days * DAY_MS : null
  const freedUntil = (t: number | null): number | null =>
    t !== null && daysEndMs !== null && t >= daysEndMs ? null : t
  // L3: a document call (matterId null) with no period is outside every period and never refused by its dollars.
  if (plan.microUsd !== 0 && !(caps === null && matterId === null)) {
    const used = caps === null ? 0 : caps.reservedMicroUsd + caps.settledMicroUsd
    if (used + max > plan.microUsd) stops.push({ limit: 'period_dollars', untilMs: null })
  }
  if (plan.drafts !== 0 && matterId !== null) {
    const draftIds = caps === null ? [] : caps.draftIds
    const open = caps === null ? [] : caps.openMatters
    if (!draftIds.includes(matterId) && !open.includes(matterId)) {
      const used = caps === null ? 0 : caps.drafts + caps.openMatters.length
      if (used + 1 > plan.drafts) stops.push({ limit: 'period_drafts', untilMs: null })
    }
  }
  if (plan.days !== 0 && caps !== null && nowMs >= caps.startMs + plan.days * DAY_MS) {
    stops.push({ limit: 'period_days', untilMs: null })
  }
  if (plan.perDocumentMicroUsd !== 0) {
    if (paperMoney(m, account, paperId) + max > plan.perDocumentMicroUsd) {
      stops.push({ limit: 'paper_dollars', untilMs: null })
    }
  }
  if (plan.perHourMicroUsd !== 0) {
    const active = hourSlots(m, account, nowMs)
    const sum = active.reduce((s, x) => s + x.microUsd, 0)
    if (sum + max > plan.perHourMicroUsd) {
      let untilMs: number | null = null
      if (max <= plan.perHourMicroUsd) {
        let remaining = sum
        for (const slot of active) {
          remaining -= slot.microUsd
          if (remaining + max <= plan.perHourMicroUsd) {
            untilMs = slot.atMs + HOUR_MS
            break
          }
        }
      }
      stops.push({ limit: 'hour_dollars', untilMs: freedUntil(untilMs) })
    }
  }
  const today = indiaDayOf(nowMs)
  if (plan.perDayMicroUsd !== 0) {
    if (dayMoney(m, account, nowMs) + max > plan.perDayMicroUsd) {
      stops.push({ limit: 'day_dollars', untilMs: max > plan.perDayMicroUsd ? null : freedUntil(nextIndiaMidnight(nowMs)) })
    }
  }
  if (plan.draftsPerDay !== 0 && matterId !== null) {
    const adv = m.adv[account]
    const ids = adv.daySetDay === today ? adv.daySet : new Set<string>()
    if (!ids.has(matterId) && ids.size + 1 > plan.draftsPerDay) {
      stops.push({ limit: 'day_drafts', untilMs: 1 > plan.draftsPerDay ? null : freedUntil(nextIndiaMidnight(nowMs)) })
    }
  }
  let first: LimitStop | null = null
  for (const stop of stops) {
    if (first === null) first = stop
    else if (first.untilMs !== null && (stop.untilMs === null || stop.untilMs > first.untilMs)) first = stop
  }
  return { stops, first }
}

const endsOnly = (plan: PeriodPlan): PeriodPlan =>
  ({ ...plan, perDocumentMicroUsd: 0, perHourMicroUsd: 0, perDayMicroUsd: 0, draftsPerDay: 0 })

const PERIOD_ENDS: Partial<Record<LimitKind, string>> = {
  period_dollars: 'dollars', period_drafts: 'drafts', period_days: 'days',
}

function windowEnded(m: MState, account: Account, caps: MCaps, curPlan: PeriodPlan, matterId: string | null,
  max: number, nowMs: number): boolean {
  const ends = endsOnly(curPlan)
  const { stops } = modelCapEval(m, account, caps, ends, '', matterId, max, nowMs)
  return stops.some((s) => PERIOD_ENDS[s.limit] !== undefined)
}

interface ClaimExpect {
  stop: LimitStop | null
  periodN: number | null
  newPeriod: MPeriod | null
}

/** What the product must do for this claim, from the model. */
function expectClaim(m: MState, account: Account, paper: PaperDef, max: number, nowMs: number,
  inForce: PeriodPlan, rule: 'off' | 'on'): ClaimExpect {
  const adv = m.adv[account]
  const cur = adv.period
  if (rule === 'on') {
    if (cur === null) {
      if (paper.matterId === null) {
        return { stop: modelCapEval(m, account, null, inForce, paper.paperId, paper.matterId, max, nowMs).first, periodN: null, newPeriod: null }
      }
      const fresh: MPeriod = { n: adv.nextN, startMs: nowMs, plan: inForce }
      const caps = freshCaps(nowMs)
      return {
        stop: modelCapEval(m, account, caps, inForce, paper.paperId, paper.matterId, max, nowMs).first,
        periodN: fresh.n, newPeriod: fresh,
      }
    }
    const caps = periodCaps(m, account, cur.n)
    if (windowEnded(m, account, caps, cur.plan, paper.matterId, max, nowMs) && inForce.autoRenew) {
      const fresh: MPeriod = { n: cur.n + 1, startMs: nowMs, plan: inForce }
      return {
        stop: modelCapEval(m, account, freshCaps(nowMs), inForce, paper.paperId, paper.matterId, max, nowMs).first,
        periodN: fresh.n, newPeriod: fresh,
      }
    }
    const plan: PeriodPlan = { ...inForce, microUsd: cur.plan.microUsd, drafts: cur.plan.drafts, days: cur.plan.days }
    return {
      stop: modelCapEval(m, account, caps, plan, paper.paperId, paper.matterId, max, nowMs).first,
      periodN: cur.n, newPeriod: null,
    }
  }
  // rule off: the dry check sees the record as found (before a roll); the call always goes on.
  if (cur === null) {
    if (paper.matterId === null) {
      return { stop: modelCapEval(m, account, null, inForce, paper.paperId, paper.matterId, max, nowMs).first, periodN: null, newPeriod: null }
    }
    const fresh: MPeriod = { n: adv.nextN, startMs: nowMs, plan: inForce }
    return {
      stop: modelCapEval(m, account, freshCaps(nowMs), inForce, paper.paperId, paper.matterId, max, nowMs).first,
      periodN: fresh.n, newPeriod: fresh,
    }
  }
  const caps = periodCaps(m, account, cur.n)
  const plan: PeriodPlan = { ...inForce, microUsd: cur.plan.microUsd, drafts: cur.plan.drafts, days: cur.plan.days }
  let newPeriod: MPeriod | null = null
  let periodN = cur.n
  if (paper.matterId !== null && windowEnded(m, account, caps, cur.plan, paper.matterId, max, nowMs)) {
    newPeriod = { n: cur.n + 1, startMs: nowMs, plan: inForce }
    periodN = newPeriod.n
  }
  return {
    stop: modelCapEval(m, account, caps, plan, paper.paperId, paper.matterId, max, nowMs).first,
    periodN, newPeriod,
  }
}

// ---- random ----------------------------------------------------------------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const pick = <T>(rnd: () => number, list: readonly T[]): T => list[Math.floor(rnd() * list.length)]!

const RESERVES = [50, 120, 200, 300, 450] as const

// ---- one run ---------------------------------------------------------------------------------------------------

function runSim(rule: 'off' | 'on', seed: number): { claims: number; accepted: number; refused: number } {
  const rnd = mulberry32(seed)
  const limits = settingOf(rule)
  const values = new Map<string, unknown>()
  const model = newModel()
  const steps: string[] = []
  const open: MCall[] = []
  let now = T0
  let nextCallId = 1
  let claims = 0
  let accepted = 0
  let refused = 0

  const fail = (msg: string): never => {
    throw new Error(`SIM mismatch (rule ${rule}, step ${steps.length}): ${msg}\n--- last steps ---\n${steps.slice(-40).join('\n')}`)
  }
  const check = (ok: boolean, msg: string): void => {
    if (!ok) fail(msg)
  }
  const apply = (writes: Map<string, unknown>): void => {
    // As ledgerDo.ts applyWrites: a null value deletes the key (the auto-renew history prune writes null).
    for (const [key, value] of writes) if (value === null) values.delete(key)
      else values.set(key, structuredClone(value))
  }
  const inForceOf = (account: Account): PeriodPlan => planOf(limits.draftPeriod, model.adv[account].own)

  const compare = (): void => {
    for (const account of ACCOUNTS) {
      const adv = model.adv[account]
      const today = indiaDay(now)
      // allowance money and drafts
      const rec = values.get(periodKey(account)) as Record<string, unknown> | undefined
      if (adv.period === null) {
        check(rec === undefined, `${account}: a period record exists but the model has none`)
      } else {
        check(rec !== undefined && rec.n === adv.period.n, `${account}: period number product ${String(rec?.n)} model ${adv.period.n}`)
        const caps = periodCaps(model, account, adv.period.n)
        check(rec!.reservedMicroUsd === caps.reservedMicroUsd,
          `${account}: allowance reserved product ${String(rec!.reservedMicroUsd)} model ${caps.reservedMicroUsd}`)
        check(rec!.settledMicroUsd === caps.settledMicroUsd,
          `${account}: allowance settled product ${String(rec!.settledMicroUsd)} model ${caps.settledMicroUsd}`)
        check(rec!.drafts === caps.drafts, `${account}: allowance drafts product ${String(rec!.drafts)} model ${caps.drafts}`)
      }
      // paper money
      for (const paper of PAPERS[account]) {
        const stored = readPaperCost(values, account, paper.paperId)
        const got = stored === null ? 0 : stored.reservedMicroUsd + stored.settledMicroUsd
        const want = paperMoney(model, account, paper.paperId)
        check(got === want, `${account} paper ${paper.paperId}: money product ${got} model ${want}`)
      }
      // the hour: the stored slots are the slot-exact model; the call-time model may count one 5-minute slot more
      const throttle = readThrottle(values, account)
      const ledgerHour = (throttle?.slots ?? []).filter((s) => s.atMs > now - HOUR_MS)
        .reduce((sum, s) => sum + s.microUsd, 0)
      const slotHour = hourSlots(model, account, now).reduce((sum, s) => sum + s.microUsd, 0)
      check(ledgerHour === slotHour, `${account} hour: product ${ledgerHour} model ${slotHour}`)
      const callHour = hourCallTime(model, account, now)
      check(callHour >= ledgerHour, `${account} hour: model ${callHour} counts less than the product ${ledgerHour}`)
      const boundary = Math.floor((now - HOUR_MS) / SLOT_MS) * SLOT_MS
      let boundaryMoney = 0
      for (const c of model.calls) {
        if (c.account !== account || c.atMs <= now - HOUR_MS || c.seq <= adv.hourResetSeq) continue
        if (slotOf(c.atMs) === boundary) boundaryMoney += moneyOf(c)
      }
      check(callHour - ledgerHour <= boundaryMoney,
        `${account} hour: model ${callHour} exceeds the product ${ledgerHour} by more than one slot (${boundaryMoney})`)
      // the India day: money and drafts
      const ledgerDay = throttle !== null && throttle.day === today ? throttle.dayMicroUsd : 0
      const wantDay = dayMoney(model, account, now)
      check(ledgerDay === wantDay, `${account} day money: product ${ledgerDay} model ${wantDay}`)
      const ledgerDayDrafts = throttle !== null && throttle.day === today ? throttle.dayDrafts : 0
      const ledgerDayIds = throttle !== null && throttle.day === today ? throttle.dayDraftIds.length : 0
      const wantDayDrafts = dayDrafts(model, account, now)
      check(ledgerDayDrafts === wantDayDrafts, `${account} day drafts: product ${ledgerDayDrafts} model ${wantDayDrafts} (model day ${adv.daySetDay} ids ${JSON.stringify([...adv.daySet])}, product ${JSON.stringify(throttle ?? null)})`)
      check(ledgerDayIds === wantDayDrafts, `${account} day draft ids: product ${ledgerDayIds} model ${wantDayDrafts}`)
    }
  }

  const doClaim = (account: Account, paper: PaperDef): void => {
    const max = pick(rnd, RESERVES)
    const ruleNow = limits.draftPeriod?.rule ?? 'off'
    const inForce = inForceOf(account)
    const expectOut = expectClaim(model, account, paper, max, now, inForce, rule)
    const periodOut = periodOnClaim(values, account, { matterId: paper.matterId, paper: paper.paperKey, max }, limits, now)
    const need = { maxMicroUsd: max, matterId: paper.matterId, paperId: paper.paperId }
    const capsOut = capsOnClaim(values, account, need, periodOut.plan, ruleNow, periodOut.caps, now)
    if (rule === 'on') {
      // Would-have-stopped under the rule off, on the very same state: must agree with rule on.
      const offOut = capsOnClaim(values, account, need, periodOut.plan, 'off', periodOut.caps, now)
      check(offOut.stop === null, 'rule off dry call returned a stop')
      const offHit = offOut.writes.get(limitHitsKey(account)) as Record<string, { dry: boolean }> | undefined
      const offWould = offHit !== undefined && Object.keys(offHit).length > 0
      check(offWould === (capsOut.stop !== null), `would-have-stopped disagrees with rule on: stop ${JSON.stringify(capsOut.stop)}, dry ${JSON.stringify(offHit ?? null)}`)
      if (capsOut.stop !== null) {
        check(offHit?.[capsOut.stop.limit]?.dry === true, `dry hit missing for ${capsOut.stop.limit}`)
      }
    }

    claims += 1
    if (rule === 'on') {
      check(JSON.stringify(capsOut.stop) === JSON.stringify(expectOut.stop),
        `stop product ${JSON.stringify(capsOut.stop)} model ${JSON.stringify(expectOut.stop)}`)
      if (capsOut.stop === null) {
        // Accepted: the model guarantees no cap is passed (used + max <= cap for every cap above 0).
        accepted += 1
        const caps = expectOut.newPeriod !== null ? freshCaps(now) : (model.adv[account].period === null ? null : periodCaps(model, account, model.adv[account].period!.n))
        const curPlan = expectOut.newPeriod !== null ? inForce : (model.adv[account].period === null ? inForce : { ...inForce, microUsd: model.adv[account].period!.plan.microUsd, drafts: model.adv[account].period!.plan.drafts, days: model.adv[account].period!.plan.days })
        const atNow = modelCapEval(model, account, caps, curPlan, paper.paperId, paper.matterId, max, now)
        check(atNow.first === null, `accepted call passes a cap by the model: ${JSON.stringify(atNow.first)}`)
      } else {
        refused += 1
        for (const key of capsOut.writes.keys()) {
          check(key === limitHitsKey(account), `refused claim wrote ${key}`)
        }
        if (capsOut.stop.untilMs !== null) {
          const t = capsOut.stop.untilMs
          check(t > now, `untilMs ${t} is not after now ${now}`)
          const atUntil = expectClaim(model, account, paper, max, t, inForce, rule).stop
          check(atUntil === null, `at untilMs ${t} the same call is not accepted (model stop ${JSON.stringify(atUntil)})`)
          if (t - 1 > now) {
            const before = expectClaim(model, account, paper, max, t - 1, inForce, rule).stop
            check(before !== null, `the same call is already accepted at untilMs - 1 (${t - 1})`)
          }
        }
      }
    } else {
      check(capsOut.stop === null, 'rule off refused a call')
      accepted += 1
      const hit = capsOut.writes.get(limitHitsKey(account)) as Record<string, { dry: boolean }> | undefined
      if (expectOut.stop === null) {
        check(hit === undefined, `rule off dry-stop present though the model expects none: ${JSON.stringify(hit)}`)
      } else {
        check(hit?.[expectOut.stop.limit]?.dry === true,
          `rule off dry-stop ${JSON.stringify(hit ?? null)} model expects ${expectOut.stop.limit}`)
      }
    }

    if (rule === 'on' && capsOut.stop !== null) {
      // Refused: only the limit hit is written; period and caps writes are dropped.
      apply(capsOut.writes)
      return
    }
    for (const key of periodOut.writes.keys()) {
      check(!capsOut.writes.has(key), `periodOnClaim and capsOnClaim both wrote ${key}`)
    }
    apply(periodOut.writes)
    apply(capsOut.writes)

    // The model commits the accepted call.
    if (expectOut.newPeriod !== null) {
      model.adv[account].period = expectOut.newPeriod
      model.adv[account].nextN = Math.max(model.adv[account].nextN, expectOut.newPeriod.n + 1)
    }
    const today = indiaDay(now)
    const adv = model.adv[account]
    if (adv.daySetDay !== today) {
      adv.daySetDay = today
      adv.daySet = new Set()
    }
    let ownsDayPlace = false
    if (paper.matterId !== null && !adv.daySet.has(paper.matterId)) {
      adv.daySet.add(paper.matterId)
      ownsDayPlace = true
    }
    const call: MCall = {
      id: nextCallId++, account, paper, atMs: now, reserve: max, state: 'open', actual: 0,
      period: expectOut.periodN, seq: model.seq++, ownsDayPlace,
    }
    model.calls.push(call)
    open.push(call)
  }

  const doSettle = (): void => {
    const index = Math.floor(rnd() * open.length)
    const call = open[index]!
    open.splice(index, 1)
    const mode = rnd()
    const actual = mode < 0.25 ? 0 : mode < 0.5 ? Math.floor(call.reserve / 2) : mode < 0.78 ? call.reserve
      : call.reserve + Math.floor(rnd() * 120) + 1
    const failed = rnd() < 0.3
    const pRes = {
      account: call.account, microUsd: call.reserve, matterId: call.paper.matterId, paper: call.paper.paperKey,
      ...(call.period === null ? {} : { period: call.period }),
    }
    const cRes = {
      account: call.account, microUsd: call.reserve, paperId: call.paper.paperId, atMs: call.atMs,
      matterId: call.paper.matterId,
    }
    const pWrites = periodOnSettle(values, pRes, actual, failed, now)
    const cWrites = capsOnSettle(values, cRes, actual, failed, now)
    for (const key of pWrites.keys()) check(!cWrites.has(key), `periodOnSettle and capsOnSettle both wrote ${key}`)
    apply(pWrites)
    apply(cWrites)

    call.state = failed ? 'failed' : 'settled'
    call.actual = actual
    if (failed) {
      if (call.ownsDayPlace && model.adv[call.account].daySetDay === indiaDayOf(call.atMs)) {
        model.adv[call.account].daySet.delete(call.paper.matterId!)
        call.ownsDayPlace = false
      }
    } else {
      call.ownsDayPlace = false
    }
  }

  const doRelease = (): void => {
    const index = Math.floor(rnd() * open.length)
    const call = open[index]!
    open.splice(index, 1)
    const pRes = {
      account: call.account, microUsd: call.reserve, matterId: call.paper.matterId, paper: call.paper.paperKey,
      ...(call.period === null ? {} : { period: call.period }),
    }
    const cRes = {
      account: call.account, microUsd: call.reserve, paperId: call.paper.paperId, atMs: call.atMs,
      matterId: call.paper.matterId,
    }
    const pWrites = periodOnRelease(values, pRes, now)
    const cWrites = capsOnRelease(values, cRes, now)
    for (const key of pWrites.keys()) check(!cWrites.has(key), `periodOnRelease and capsOnRelease both wrote ${key}`)
    apply(pWrites)
    apply(cWrites)
    call.state = 'released'
    if (call.ownsDayPlace && model.adv[call.account].daySetDay === indiaDayOf(call.atMs)) {
      model.adv[call.account].daySet.delete(call.paper.matterId!)
      call.ownsDayPlace = false
    }
  }

  const doPlanChange = (account: Account): void => {
    const fields: (keyof PeriodPlan)[] = ['microUsd', 'drafts', 'days', 'perDocumentMicroUsd', 'perHourMicroUsd',
      'perDayMicroUsd', 'draftsPerDay', 'autoRenew']
    const change: Record<string, number | boolean | null> = {}
    const count = rnd() < 0.6 ? 1 : 2
    for (let i = 0; i < count; i++) {
      const field = pick(rnd, fields)
      if (field === 'autoRenew') change[field] = rnd() < 0.5
      else if (rnd() < 0.25) change[field] = null
      else {
        const options: Record<string, number[]> = {
          microUsd: [0, 1000, 2500, 4000, 6000], drafts: [0, 1, 2, 3, 5], days: [1, 2, 3, 4],
          perDocumentMicroUsd: [0, 300, 600, 900, 1500], perHourMicroUsd: [0, 300, 600, 900],
          perDayMicroUsd: [0, 500, 900, 1500], draftsPerDay: [0, 1, 2, 3],
        }
        change[field] = pick(rnd, options[field]!)
      }
    }
    const result = applySetAdvocatePlan(values, account, change as PlanChange, limits.draftPeriod)
    if (!result.ok) return
    apply(result.writes)
    const own = model.adv[account].own
    for (const [field, value] of Object.entries(change)) {
      if (value === null) delete own[field as keyof PeriodPlan]
      else (own as Record<string, unknown>)[field] = value
    }
  }

  const doRenew = (account: Account): void => {
    const withPlan = rnd() < 0.5
    const plan = withPlan
      ? { microUsd: pick(rnd, [0, 1500, 3000, 5000]), drafts: pick(rnd, [0, 2, 4]), days: pick(rnd, [1, 2, 3]) }
      : undefined
    const stored = readPeriod(values, account)
    const req: { seenN: number; plan?: Partial<PeriodPlan>; save?: true } = {
      seenN: stored === null ? 0 : stored.n, ...(plan === undefined ? {} : { plan }),
    }
    if (plan !== undefined && rnd() < 0.4) req.save = true
    if (plan !== undefined && plan.microUsd === 0 && plan.drafts === 0 && plan.days === 0) return
    const result = applyRenew(values, account, req, limits.draftPeriod, now)
    if (!result.ok) return
    apply(result.writes)
    for (const key of result.deletes) values.delete(key)
    if (req.save === true && plan !== undefined) {
      const own = model.adv[account].own
      for (const [field, value] of Object.entries(plan)) (own as Record<string, unknown>)[field] = value
    }
    model.adv[account].period = { n: result.after.n, startMs: result.after.startMs, plan: result.after.plan }
    model.adv[account].nextN = Math.max(model.adv[account].nextN, result.after.n + 1)
  }

  const doReset = (account: Account): void => {
    const counter = pick(rnd, ['hour_dollars', 'day_dollars', 'day_drafts', 'paper_dollars'] as const)
    const out = resetCounterWrites(values, account, counter, now)
    apply(out.writes)
    const adv = model.adv[account]
    if (counter === 'hour_dollars') adv.hourResetSeq = model.seq++
    else if (counter === 'day_dollars') adv.dayMoneyResetSeq = model.seq++
    else if (counter === 'day_drafts') adv.daySet = new Set()
    else adv.paperResetSeq = model.seq++
  }

  for (let step = 0; step < 3000; step++) {
    const r = rnd()
    const account = pick(rnd, ACCOUNTS)
    const paperIdle = PAPERS[account].filter((p) => !open.some((c) => c.account === account && c.paper.paperId === p.paperId))
    if (r < 0.24 && paperIdle.length > 0) {
      const paper = pick(rnd, paperIdle)
      steps.push(`${step + 1} claim ${account} ${paper.paperId} at ${now}`)
      doClaim(account, paper)
    } else if (r < 0.50 && open.length > 0) {
      steps.push(`${step + 1} settle ${account} open=${open.length} at ${now}`)
      doSettle()
    } else if (r < 0.62 && open.length > 0) {
      steps.push(`${step + 1} release ${account} at ${now}`)
      doRelease()
    } else if (r < 0.76) {
      const kind = rnd()
      const delta = kind < 0.5 ? Math.floor(rnd() * 600) + 1 : kind < 0.8 ? Math.floor(rnd() * 10_800) + 1
        : kind < 0.94 ? Math.floor(rnd() * 86_400) + 1 : Math.floor(rnd() * 1.5 * DAY_MS) + 1
      now += delta
      steps.push(`${step + 1} clock +${delta}s -> ${now}`)
    } else if (r < 0.84) {
      steps.push(`${step + 1} plan change ${account} at ${now}`)
      doPlanChange(account)
    } else if (r < 0.90) {
      steps.push(`${step + 1} renew ${account} at ${now}`)
      doRenew(account)
    } else if (r < 0.95) {
      const quiet = ACCOUNTS.find((a) => !open.some((c) => c.account === a))
      if (quiet !== undefined) {
        steps.push(`${step + 1} reset counter ${quiet} at ${now}`)
        doReset(quiet)
      } else {
        now += 1
        steps.push(`${step + 1} clock +1s -> ${now}`)
      }
    } else if (paperIdle.length > 0) {
      const paper = pick(rnd, paperIdle)
      steps.push(`${step + 1} claim ${account} ${paper.paperId} at ${now}`)
      doClaim(account, paper)
    } else {
      now += 60_000
      steps.push(`${step + 1} clock +60s -> ${now}`)
    }
    compare()
  }
  return { claims, accepted, refused }
}

describe('ledgerCaps simulation (3000 random steps, fixed seeds)', () => {
  it('rule on: every refusal and untilMs is right by the exact model, every accepted call holds every cap', () => {
    for (const seed of [0x51a7c0de, 1, 2, 3, 4]) {
      const out = runSim('on', seed)
      expect(out.claims).toBeGreaterThan(300)
      expect(out.refused).toBeGreaterThan(0)
      expect(out.accepted).toBeGreaterThan(0)
    }
  }, 60_000)

  it('rule off: nothing is refused and the figures and would-have-stopped agree with the model', () => {
    for (const seed of [0x51a7c0de, 1, 2, 3, 4]) {
      const out = runSim('off', seed)
      expect(out.claims).toBeGreaterThan(300)
      expect(out.refused).toBe(0)
    }
  }, 60_000)
})
