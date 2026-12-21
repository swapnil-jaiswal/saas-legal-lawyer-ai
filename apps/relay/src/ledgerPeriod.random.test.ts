// PLAN3 3b random model test for ledgerPeriod.ts (with the real ledger ops, caps, renewal and reset).
// Fixed, printed seeds; every run is 200 acts against a plain model: a list of calls, simple sums and an open-place map.
// After every act: money equals the sum of the calls, no accepted reserve passes a limit and no call within all limits
// is refused, no place is left behind when calls end, one matter holds one place and the stored record stays bounded.
// Invented account, matter ids, papers and amounts only.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import {
  PAPER_KEYS_MAX,
  PERIOD_DOCS_MAX,
  PERIOD_DRAFT_IDS_MAX,
  PERIOD_HISTORY_MAX,
  PERIOD_OPEN_MAX,
  planOf,
} from '@arzi/core/period'
import type { PeriodPlan, PeriodRecord } from '@arzi/core/period'
import { indiaDay, nextIndiaMidnight } from '@arzi/core/indiaTime'
import { monthKey } from '@arzi/core/quota'
import type { LedgerOp, Reservation, UsageNeed } from './signatures'
import { applyLedgerOp, ledgerExtraKeys, ledgerKeys } from './ledger'
import { applyRenew } from './ledgerAdminPeriod'
import { resetCounterWrites } from './ledgerCaps'
import { periodKey, periodOnClaim, periodOnSettle, readPeriod, readPeriodHist } from './ledgerPeriod'

const ACCOUNT = 'sub-0001'
const T0 = Date.UTC(2030, 0, 5, 2, 0, 0) // 2030-01-05 07:30 IST
const HOUR = 3_600_000
const DAY = 86_400_000
const SLOT = 300_000
const ACTS = 200
const RUNS_DEFAULT = 500
const RUNS = (() => {
  const raw = process.env.RANDOM_RUNS
  const n = raw === undefined ? RUNS_DEFAULT : Number(raw)
  return Number.isSafeInteger(n) && n > 0 ? n : RUNS_DEFAULT
})()
const SEEDS = Array.from({ length: RUNS }, (_, i) => 1000 + i * 7919)

const matterOf = (n: number): string => `5c2d1e0f-0000-4000-8000-${String(n).padStart(12, '0')}`
const slotStart = (atMs: number): number => Math.floor(atMs / SLOT) * SLOT

function rngOf(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

interface PState {
  n: number
  startMs: number
  ends: { microUsd: number; drafts: number; days: number }
  draftIds: string[]
  openMap: Map<string, number>
  // Wait: openMap is the admitted open-place map of the stored record (at most 50 keys).
}

interface MCall {
  seq: number
  id: string
  matterId: string | null
  paper: string
  paperId: string
  month: string
  reserve: number
  actual: number
  state: 'open' | 'settled' | 'failed' | 'released'
  atMs: number
  period: number | null
  reservation: Reservation
}

const moneyOf = (c: MCall): number =>
  c.state === 'open' ? c.reserve : c.state === 'released' ? 0 : c.actual

interface Stats {
  runs: number
  acts: number
  accepted: number
  refused: number
  refusedBy: Record<string, number>
  settled: number
  failed: number
  released: number
  repeatSettle: number
  repeatRelease: number
  renewals: number
  resets: Record<string, number>
  limitChanges: number
  hourJumps: number
  dayJumps: number
  periodJumps: number
  manyOnOneMatter: number
  h1Forced: number
  zeroOpenChecks: number
  maxOpenDistinct: number
  maxDistinctMatters: number
  maxOpenMapKeys: number
  crossingsUp: Record<number, number>
  crossingsDown: Record<number, number>
}

function newStats(): Stats {
  return {
    runs: 0, acts: 0, accepted: 0, refused: 0, refusedBy: {}, settled: 0, failed: 0, released: 0,
    repeatSettle: 0, repeatRelease: 0, renewals: 0,
    resets: { hour_dollars: 0, day_dollars: 0, day_drafts: 0, paper_dollars: 0 },
    limitChanges: 0, hourJumps: 0, dayJumps: 0, periodJumps: 0, manyOnOneMatter: 0, h1Forced: 0,
    zeroOpenChecks: 0, maxOpenDistinct: 0, maxDistinctMatters: 0, maxOpenMapKeys: 0,
    crossingsUp: { 49: 0, 50: 0, 51: 0, 52: 0 },
    crossingsDown: { 49: 0, 50: 0, 51: 0, 52: 0 },
  }
}

const BASE: Omit<Limits, 'draftPeriod'> = {
  draftsPerMonth: 200, summaryReviewPerMonth: 100_000, pagesPerDocument: 40, followUpsPerDocument: 100_000,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 1_000_000_000_000,
  ikSpendCapMicroUsdPerAccount: 0, ikSpendCapMicroUsdTotal: 0,
}

const pick = <T>(rand: () => number, items: readonly T[]): T =>
  items[Math.floor(rand() * items.length)] as T

function limitsFor(rand: () => number, wide: boolean): Limits {
  const settingDrafts = wide ? 200 : pick(rand, [60, 80, 100] as const)
  const draftsPerDay = wide ? 1000 : pick(rand, [65, 100, 200] as const)
  return {
    ...BASE,
    draftsPerMonth: wide ? 300 : 200,
    draftPeriod: {
      rule: 'on',
      microUsd: wide ? 2_000_000 : pick(rand, [2_200, 30_000, 200_000] as const),
      drafts: settingDrafts,
      days: 1 + Math.floor(rand() * 3),
      perDocumentMicroUsd: wide ? 50_000 : pick(rand, [80, 300, 5_000] as const),
      perHourMicroUsd: wide ? 1_000_000 : pick(rand, [1_200, 5_000, 50_000] as const),
      perDayMicroUsd: wide ? 2_000_000 : pick(rand, [2_500, 20_000, 100_000] as const),
      draftsPerDay,
      autoRenew: rand() < 0.5,
    },
  }
}

function runScenario(seed: number, runIndex: number, stats: Stats): void {
  const wide = runIndex % 4 === 0
  const rand = rngOf(seed)
  let limits = limitsFor(rand, wide)
  const data = new Map<string, unknown>()
  const calls: MCall[] = []
  const periods = new Map<number, PState>()
  let currentN: number | null = null
  let clock = T0 + Math.floor(rand() * 60_000)
  let claimSeq = 0
  let resSeq = 0
  let nextMatter = 0
  const resetSeq = { hourSeq: 0, daySeq: 0, dayDraftsSeq: 0, paperSeq: 0 }
  const acceptedMatterIds = new Set<string>()
  const failed = (step: number, message: string): never => {
    throw new Error(`seed ${seed} (run ${runIndex}) act ${step}: ${message}`)
  }

  const run = <O extends LedgerOp>(op: O) => {
    const values = new Map<string, unknown>()
    for (const key of ledgerKeys(op)) if (data.has(key)) values.set(key, data.get(key))
    for (const key of ledgerExtraKeys(values, op)) if (!values.has(key) && data.has(key)) values.set(key, data.get(key))
    const applied = applyLedgerOp(values, op)
    for (const [key, value] of applied.writes) {
      if (value === null) data.delete(key)
      else data.set(key, value)
    }
    return applied
  }

  const openCalls = (): MCall[] => calls.filter((c) => c.state === 'open')
  const openByMatter = (): Map<string, number> => {
    const out = new Map<string, number>()
    for (const c of calls) {
      if (c.state !== 'open' || c.matterId === null) continue
      out.set(c.matterId, (out.get(c.matterId) ?? 0) + 1)
    }
    return out
  }

  const periodMoney = (n: number): number =>
    calls.filter((c) => c.period === n).reduce((sum, c) => sum + moneyOf(c), 0)

  const openMattersOf = (ps: PState): string[] =>
    [...ps.openMap.keys()].filter((m) => (ps.openMap.get(m) ?? 0) > 0 && !ps.draftIds.includes(m))

  const maxPeriodN = (): number => {
    let max = 0
    for (const n of periods.keys()) if (n > max) max = n
    return max
  }

  const switchPlan = (inForce: PeriodPlan, now: number): PeriodPlan => {
    if (inForce.drafts === 0) return inForce
    const month = monthKey(new Date(now))
    const drafted = new Set(
      calls.filter((c) => c.month === month && c.state === 'settled' && c.matterId !== null)
        .map((c) => c.matterId as string),
    ).size
    const left = Math.max(0, limits.draftsPerMonth - drafted)
    return { ...inForce, drafts: Math.min(PERIOD_DRAFT_IDS_MAX, Math.max(inForce.drafts, left)) }
  }

  const windowEnd = (ps: PState, max: number, matterId: string | null, now: number):
    'dollars' | 'drafts' | 'days' | null => {
    if (ps.ends.microUsd !== 0 && periodMoney(ps.n) + max > ps.ends.microUsd) return 'dollars'
    if (ps.ends.drafts !== 0 && matterId !== null) {
      const openMatters = openMattersOf(ps)
      if (!ps.draftIds.includes(matterId) && !openMatters.includes(matterId)) {
        if (ps.draftIds.length + openMatters.length + 1 > ps.ends.drafts) return 'drafts'
      }
    }
    if (ps.ends.days !== 0 && now >= ps.startMs + ps.ends.days * DAY) return 'days'
    return null
  }

  const freshP = (n: number, startMs: number, plan: PeriodPlan): PState => ({
    n, startMs,
    ends: { microUsd: plan.microUsd, drafts: plan.drafts, days: plan.days },
    draftIds: [], openMap: new Map(),
  })

  interface Decision {
    ok: boolean
    limit?: string
    targetN: number | null
    newPeriod: { n: number; startMs: number; plan: PeriodPlan } | null
  }

  const decideClaim = (matterId: string | null, max: number, paperId: string, now: number): Decision => {
    const inForce = planOf(limits.draftPeriod, {})
    const draft = matterId !== null
    let target: PState | null
    let newPeriod: { n: number; startMs: number; plan: PeriodPlan } | null = null
    if (currentN === null) {
      if (!draft) {
        target = null
      } else {
        const n = maxPeriodN() + 1
        const plan = switchPlan(inForce, now)
        target = freshP(n, now, plan)
        newPeriod = { n, startMs: now, plan }
      }
    } else {
      const cur = periods.get(currentN) as PState
      const ended = windowEnd(cur, max, matterId, now)
      if (ended !== null) {
        if (inForce.autoRenew) {
          const n = cur.n + 1
          target = freshP(n, now, inForce)
          newPeriod = { n, startMs: now, plan: inForce }
        } else {
          const limit = ended === 'dollars' ? 'period_dollars' : ended === 'drafts' ? 'period_drafts' : 'period_days'
          return { ok: false, limit, targetN: cur.n, newPeriod: null }
        }
      } else {
        target = cur
      }
    }
    if (target !== null) {
      if (target.ends.microUsd !== 0 && periodMoney(target.n) + max > target.ends.microUsd) {
        return { ok: false, limit: 'period_dollars', targetN: target.n, newPeriod }
      }
      if (draft && target.ends.drafts !== 0) {
        const openMatters = openMattersOf(target)
        if (!target.draftIds.includes(matterId) && !openMatters.includes(matterId)) {
          if (target.draftIds.length + openMatters.length + 1 > target.ends.drafts) {
            return { ok: false, limit: 'period_drafts', targetN: target.n, newPeriod }
          }
        }
      }
    }
    if (inForce.perDocumentMicroUsd !== 0) {
      const used = calls.filter((c) => c.paperId === paperId && c.seq > resetSeq.paperSeq)
        .reduce((sum, c) => sum + moneyOf(c), 0)
      if (used + max > inForce.perDocumentMicroUsd) {
        return { ok: false, limit: 'paper_dollars', targetN: target?.n ?? null, newPeriod }
      }
    }
    if (inForce.perHourMicroUsd !== 0) {
      const used = calls.filter((c) => c.seq > resetSeq.hourSeq && slotStart(c.atMs) > now - HOUR)
        .reduce((sum, c) => sum + moneyOf(c), 0)
      if (used + max > inForce.perHourMicroUsd) {
        return { ok: false, limit: 'hour_dollars', targetN: target?.n ?? null, newPeriod }
      }
    }
    const today = indiaDay(now)
    if (inForce.perDayMicroUsd !== 0) {
      const used = calls.filter((c) => c.seq > resetSeq.daySeq && indiaDay(c.atMs) === today)
        .reduce((sum, c) => sum + moneyOf(c), 0)
      if (used + max > inForce.perDayMicroUsd) {
        return { ok: false, limit: 'day_dollars', targetN: target?.n ?? null, newPeriod }
      }
    }
    if (draft && inForce.draftsPerDay !== 0) {
      const daySet = new Set<string>()
      for (const c of calls) {
        if (c.matterId === null || c.seq <= resetSeq.dayDraftsSeq) continue
        if (indiaDay(c.atMs) !== today) continue
        if (c.state === 'open' || c.state === 'settled') daySet.add(c.matterId)
      }
      if (!daySet.has(matterId) && daySet.size + 1 > inForce.draftsPerDay) {
        return { ok: false, limit: 'day_drafts', targetN: target?.n ?? null, newPeriod }
      }
    }
    return { ok: true, targetN: target === null ? null : target.n, newPeriod }
  }

  const noteAcceptedMatter = (matterId: string): void => {
    acceptedMatterIds.add(matterId)
    stats.maxDistinctMatters = Math.max(stats.maxDistinctMatters, acceptedMatterIds.size)
  }

  const claimDraft = (matterIndex: number, step: number): MCall | null => {
    const matterId = matterOf(matterIndex)
    const max = 10 + Math.floor(rand() * 11) // 10..20 micro-USD
    const paper = pick(rand, ['petition', 'extract'] as const)
    const month = monthKey(new Date(clock))
    const reservationId = 'res-' + String(++resSeq)
    const need: UsageNeed = { kind: 'draft', matterId, maxCostMicroUsd: max, paper }
    const decision = decideClaim(matterId, max, matterId, clock)
    const applied = run({ op: 'claim', account: ACCOUNT, month, need, limits, reservationId, nowMs: clock })
    const ok = applied.result.ok
    if (ok !== decision.ok) {
      const why = ok ? 'accepted' : `refused (${applied.result.reason === 'limit_reached' ? applied.result.stop.limit : applied.result.reason})`
      failed(step, `draft claim on ${matterId} max ${max} was ${why}, model expected ${decision.ok ? 'accepted' : `refused (${decision.limit})`}; now ${clock}`)
    }
    if (!applied.result.ok) {
      stats.refused += 1
      const key = applied.result.reason === 'limit_reached' ? applied.result.stop.limit : applied.result.reason
      stats.refusedBy[key] = (stats.refusedBy[key] ?? 0) + 1
      return null
    }
    stats.accepted += 1
    const reservation = applied.result.reservation
    const expectedPeriod = decision.newPeriod !== null ? decision.newPeriod.n : decision.targetN
    if ((reservation.period ?? null) !== expectedPeriod) {
      failed(step, `reservation period ${String(reservation.period)} != model ${String(expectedPeriod)}`)
    }
    if (decision.newPeriod !== null && !periods.has(decision.newPeriod.n)) {
      periods.set(decision.newPeriod.n, freshP(decision.newPeriod.n, decision.newPeriod.startMs, decision.newPeriod.plan))
      currentN = decision.newPeriod.n
    }
    const call: MCall = {
      seq: ++claimSeq, id: reservationId, matterId, paper, paperId: matterId, month, reserve: max, actual: max,
      state: 'open', atMs: clock, period: expectedPeriod, reservation,
    }
    calls.push(call)
    noteAcceptedMatter(matterId)
    const ps = expectedPeriod === null ? null : periods.get(expectedPeriod)
    if (ps !== null && ps !== undefined) {
      const held = ps.openMap.get(matterId)
      if (held !== undefined && held > 0) ps.openMap.set(matterId, held + 1)
      else if (ps.openMap.size < PERIOD_OPEN_MAX) ps.openMap.set(matterId, 1)
      else if (!ps.draftIds.includes(matterId) && ps.draftIds.length < PERIOD_DRAFT_IDS_MAX) {
        ps.draftIds.push(matterId)
        stats.h1Forced += 1
      }
      stats.maxOpenMapKeys = Math.max(stats.maxOpenMapKeys, ps.openMap.size)
    }
    return call
  }

  const claimDoc = (step: number): MCall | null => {
    const max = 10 + Math.floor(rand() * 11)
    const paper = pick(rand, ['summary', 'review'] as const)
    const month = monthKey(new Date(clock))
    const reservationId = 'res-' + String(++resSeq)
    const need: UsageNeed = { kind: 'summaryReview', maxCostMicroUsd: max, paper }
    const decision = decideClaim(null, max, reservationId, clock)
    const applied = run({ op: 'claim', account: ACCOUNT, month, need, limits, reservationId, nowMs: clock })
    const ok = applied.result.ok
    if (ok !== decision.ok) {
      const why = ok ? 'accepted' : `refused (${applied.result.reason === 'limit_reached' ? applied.result.stop.limit : applied.result.reason})`
      failed(step, `doc claim max ${max} was ${why}, model expected ${decision.ok ? 'accepted' : `refused (${decision.limit})`}`)
    }
    if (!applied.result.ok) {
      stats.refused += 1
      const key = applied.result.reason === 'limit_reached' ? applied.result.stop.limit : applied.result.reason
      stats.refusedBy[key] = (stats.refusedBy[key] ?? 0) + 1
      return null
    }
    stats.accepted += 1
    const reservation = applied.result.reservation
    const expectedPeriod = decision.newPeriod !== null ? decision.newPeriod.n : decision.targetN
    if ((reservation.period ?? null) !== expectedPeriod) {
      failed(step, `doc reservation period ${String(reservation.period)} != model ${String(expectedPeriod)}`)
    }
    if (decision.newPeriod !== null && !periods.has(decision.newPeriod.n)) {
      periods.set(decision.newPeriod.n, freshP(decision.newPeriod.n, decision.newPeriod.startMs, decision.newPeriod.plan))
      currentN = decision.newPeriod.n
    }
    const call: MCall = {
      seq: ++claimSeq, id: reservationId, matterId: null, paper, paperId: reservationId, month, reserve: max,
      actual: max, state: 'open', atMs: clock, period: expectedPeriod, reservation,
    }
    calls.push(call)
    return call
  }

  const settleCall = (call: MCall, step: number, repeated = false, forceFailed?: boolean): void => {
    if (!repeated && call.state !== 'open') failed(step, 'internal: settle of closed call')
    const actual = Math.floor(rand() * (call.reserve * 3 + 1))
    const isFailed = forceFailed ?? rand() < 0.15
    const applied = run({
      op: 'settle', reservation: call.reservation, actualMicroUsd: actual,
      ...(isFailed ? { failed: 'failed' as const } : {}), nowMs: clock,
    })
    if (repeated) {
      stats.repeatSettle += 1
      if (applied.writes.size !== 0) failed(step, `repeated settle wrote ${applied.writes.size} keys`)
      return
    }
    if (call.state !== 'open') failed(step, 'internal: settle state')
    call.state = isFailed ? 'failed' : 'settled'
    call.actual = actual
    if (isFailed) stats.failed += 1
    else stats.settled += 1
    if (call.period !== null && call.matterId !== null) {
      const ps = periods.get(call.period)
      if (ps === undefined) failed(step, `model period ${call.period} missing on settle`)
      else {
        const held = ps.openMap.get(call.matterId)
        if (held !== undefined) {
          if (held <= 1) ps.openMap.delete(call.matterId)
          else ps.openMap.set(call.matterId, held - 1)
        }
        if (!isFailed && !ps.draftIds.includes(call.matterId) && ps.draftIds.length < PERIOD_DRAFT_IDS_MAX) {
          ps.draftIds.push(call.matterId)
        }
      }
    }
  }

  const releaseCall = (call: MCall, step: number, repeated = false): void => {
    if (!repeated && call.state !== 'open') failed(step, 'internal: release of closed call')
    const applied = run({ op: 'release', reservation: call.reservation, nowMs: clock })
    if (repeated) {
      stats.repeatRelease += 1
      if (applied.writes.size !== 0) failed(step, `repeated release wrote ${applied.writes.size} keys`)
      return
    }
    if (call.state !== 'open') failed(step, 'internal: release state')
    call.state = 'released'
    call.actual = 0
    stats.released += 1
    if (call.period !== null && call.matterId !== null) {
      const ps = periods.get(call.period)
      if (ps !== undefined) {
        const held = ps.openMap.get(call.matterId)
        if (held !== undefined) {
          if (held <= 1) ps.openMap.delete(call.matterId)
          else ps.openMap.set(call.matterId, held - 1)
        }
      }
    }
  }

  const closeOpen = (step: number, chosen?: MCall): void => {
    const open = openCalls()
    if (open.length === 0) {
      claimDoc(step)
      return
    }
    const call = chosen ?? pick(rand, open)
    const r = rand()
    const idx = calls.indexOf(call)
    if (r < 0.2) releaseCall(call, step)
    else if (r < 0.55) settleCall(call, step, false, true)
    else settleCall(call, step, false, idx % 3 === 0)
  }

  const adminRenew = (step: number): void => {
    const seenN = currentN ?? 0
    const out = applyRenew(data, ACCOUNT, { seenN }, limits.draftPeriod, clock)
    if (!out.ok) return failed(step, `admin renew refused: ${out.reason}`)
    for (const [key, value] of out.writes) data.set(key, value)
    for (const key of out.deletes) data.delete(key)
    // PeriodView carries n and plan.
    const view = out.after
    if (!periods.has(view.n)) {
      periods.set(view.n, freshP(view.n, view.startMs, view.plan))
    }
    currentN = view.n
    stats.renewals += 1
  }

  const changeLimit = (step: number): void => {
    const fields = ['microUsd', 'drafts', 'days', 'perDocumentMicroUsd', 'perHourMicroUsd', 'perDayMicroUsd',
      'draftsPerDay', 'autoRenew'] as const
    const chosen = pick(rand, fields)
    const field = wide ? ('perDayMicroUsd' as const) : chosen
    const dp = limits.draftPeriod as NonNullable<Limits['draftPeriod']>
    const next = { ...dp }
    if (field === 'autoRenew') next.autoRenew = !next.autoRenew
    else if (field === 'drafts') next.drafts = wide ? pick(rand, [200, 300] as const) : pick(rand, [1, 2, 5] as const)
    else if (field === 'days') next.days = pick(rand, [1, 2, 3] as const)
    else if (field === 'microUsd') next.microUsd = wide ? 2_000_000 : pick(rand, [40, 300, 2_200] as const)
    else if (field === 'perDocumentMicroUsd') next.perDocumentMicroUsd = wide ? 50_000 : pick(rand, [35, 80, 300] as const)
    else if (field === 'perHourMicroUsd') next.perHourMicroUsd = wide ? 1_000_000 : pick(rand, [80, 500, 1_200] as const)
    else if (field === 'perDayMicroUsd') next.perDayMicroUsd = wide ? pick(rand, [1_500_000, 3_000_000] as const) : pick(rand, [100, 500, 2_500] as const)
    else next.draftsPerDay = wide ? 1000 : pick(rand, [5, 30, 65] as const)
    limits = { ...limits, draftPeriod: next }
    stats.limitChanges += 1
    void step
  }

  const resetCounter = (step: number): void => {
    if (openCalls().length !== 0) failed(step, 'internal: reset with open calls')
    const counters = ['hour_dollars', 'day_dollars', 'day_drafts', 'paper_dollars'] as const
    const counter = counters[step % 4] as (typeof counters)[number]
    const out = resetCounterWrites(data, ACCOUNT, counter, clock)
    for (const [key, value] of out.writes) data.set(key, value)
    if (counter === 'hour_dollars') resetSeq.hourSeq = claimSeq
    else if (counter === 'day_dollars') resetSeq.daySeq = claimSeq
    else if (counter === 'day_drafts') resetSeq.dayDraftsSeq = claimSeq
    else resetSeq.paperSeq = claimSeq
    stats.resets[counter] = (stats.resets[counter] ?? 0) + 1
  }

  const jumpHour = (step: number): void => {
    clock += HOUR + 5 * 60_000
    stats.hourJumps += 1
    void step
  }

  const jumpDay = (step: number): void => {
    clock = nextIndiaMidnight(clock) + 2 * HOUR
    stats.dayJumps += 1
    void step
  }

  const jumpPastPeriod = (step: number): void => {
    const cur = currentN === null ? null : periods.get(currentN)
    if (cur === null || cur === undefined) {
      clock += DAY
    } else {
      const days = cur.ends.days === 0 ? 1 : cur.ends.days
      clock = Math.max(clock, cur.startMs + days * DAY + 3 * HOUR)
    }
    stats.periodJumps += 1
    void step
  }

  const verify = (step: number): void => {
    const current = readPeriod(data, ACCOUNT)
    if (currentN === null) {
      if (current !== null) failed(step, 'stored period exists with no model period')
    } else {
      if (current === null) failed(step, 'stored current period missing')
      else if (current.n !== currentN) failed(step, `current n ${current.n} != model ${currentN}`)
    }
    const rows: { n: number; row: PeriodRecord; key: string }[] = []
    if (current !== null) rows.push({ n: current.n, row: current, key: `period:${ACCOUNT}` })
    const prefix = `periodHist:${ACCOUNT}:`
    let histCount = 0
    for (const key of [...data.keys()]) {
      if (!key.startsWith(prefix)) continue
      histCount += 1
      const suffix = key.slice(prefix.length)
      if (!/^\d+$/.test(suffix)) continue
      const n = Number(suffix)
      const row = readPeriodHist(data, ACCOUNT, n)
      if (row !== null) rows.push({ n, row, key })
    }
    if (histCount > PERIOD_HISTORY_MAX) failed(step, `history keys ${histCount} > ${PERIOD_HISTORY_MAX}`)
    for (const { n, row } of rows) {
      const ps = periods.get(n)
      if (ps === undefined) return failed(step, `stored period ${n} has no model period`)
      const ofPeriod = calls.filter((c) => c.period === n)
      const reserved = ofPeriod.filter((c) => c.state === 'open').reduce((s, c) => s + c.reserve, 0)
      const settled = ofPeriod.filter((c) => c.state === 'settled' || c.state === 'failed')
        .reduce((s, c) => s + c.actual, 0)
      if (row.reservedMicroUsd !== reserved) {
        failed(step, `period ${n} reserved ${row.reservedMicroUsd} != sum of open calls ${reserved}`)
      }
      if (row.settledMicroUsd !== settled) {
        failed(step, `period ${n} settled ${row.settledMicroUsd} != sum of settled calls ${settled}`)
      }
      const total = reserved + settled
      if (row.reservedMicroUsd + row.settledMicroUsd !== total) failed(step, `period ${n} total mismatch`)
      const papers = Object.values(row.papers)
      const paperMicro = papers.reduce((s, t) => s + t.microUsd, 0)
      const paperCalls = papers.reduce((s, t) => s + t.calls, 0)
      const settledCalls = ofPeriod.filter((c) => c.state === 'settled' || c.state === 'failed').length
      if (paperMicro !== row.settledMicroUsd) failed(step, `period ${n} papers sum ${paperMicro} != settled ${row.settledMicroUsd}`)
      if (paperCalls !== row.calls) failed(step, `period ${n} paper calls ${paperCalls} != calls ${row.calls}`)
      if (row.calls !== settledCalls) failed(step, `period ${n} calls ${row.calls} != model ${settledCalls}`)
      if (row.drafts !== ps.draftIds.length) failed(step, `period ${n} drafts ${row.drafts} != model ${ps.draftIds.length}`)
      if (row.draftIds.length !== new Set(row.draftIds).size) failed(step, `period ${n} duplicate draftIds`)
      if (JSON.stringify([...row.draftIds].sort()) !== JSON.stringify([...ps.draftIds].sort())) {
        failed(step, `period ${n} draftIds differ from model`)
      }
      const storedOpen = Object.entries(row.open).filter(([, v]) => v !== 0).sort(([a], [b]) => a.localeCompare(b))
      const modelOpen = [...ps.openMap.entries()].filter(([, v]) => v > 0).sort(([a], [b]) => a.localeCompare(b))
      if (JSON.stringify(storedOpen) !== JSON.stringify(modelOpen)) {
        failed(step, `period ${n} open ${JSON.stringify(storedOpen)} != model ${JSON.stringify(modelOpen)}`)
      }
      if (row.plan.microUsd !== ps.ends.microUsd || row.plan.drafts !== ps.ends.drafts || row.plan.days !== ps.ends.days) {
        failed(step, `period ${n} plan ends differ from model`)
      }
      for (const [matterId, count] of Object.entries(row.open)) {
        const realOpen = ofPeriod.filter((c) => c.matterId === matterId && c.state === 'open').length
        if (count !== realOpen) failed(step, `period ${n} open count of ${matterId} ${count} != its open calls ${realOpen}`)
        if (count <= 0) failed(step, `period ${n} open place with count ${count}`)
      }
      if (row.draftIds.length > PERIOD_DRAFT_IDS_MAX) failed(step, 'draftIds past bound')
      if (Object.keys(row.open).length > PERIOD_OPEN_MAX) failed(step, 'open past bound')
      if (Object.keys(row.docs).length > PERIOD_DOCS_MAX) failed(step, 'docs past bound')
      if (Object.keys(row.papers).length > PAPER_KEYS_MAX) failed(step, 'papers past bound')
      if (JSON.stringify(row).length > 128 * 1024) failed(step, 'record past 128 KiB')
    }
    if (openCalls().length === 0) {
      stats.zeroOpenChecks += 1
      for (const { n, row } of rows) {
        if (Object.keys(row.open).length !== 0) failed(step, `period ${n} left open places after all calls closed`)
        if (row.reservedMicroUsd !== 0) failed(step, `period ${n} left reserved ${row.reservedMicroUsd} after all calls closed`)
      }
      for (const ps of periods.values()) {
        if (ps.openMap.size !== 0) failed(step, `model period ${ps.n} left open map after all calls closed`)
      }
    }
    const openDistinct = openByMatter().size
    stats.maxOpenDistinct = Math.max(stats.maxOpenDistinct, openDistinct)
    return
  }

  let lastOpenDistinct = 0
  const noteCrossings = (step: number): void => {
    const nowOpen = openByMatter().size
    for (const t of [49, 50, 51, 52]) {
      if (lastOpenDistinct < t && nowOpen >= t) stats.crossingsUp[t] = (stats.crossingsUp[t] ?? 0) + 1
      if (lastOpenDistinct > t && nowOpen <= t) stats.crossingsDown[t] = (stats.crossingsDown[t] ?? 0) + 1
    }
    lastOpenDistinct = nowOpen
    void step
  }

  const claimNew = (step: number): MCall | null => {
    const call = claimDraft(nextMatter, step)
    if (call !== null) nextMatter += 1
    return call
  }

  const initialCalls: MCall[] = []
  let specialMatterIndex = -1
  for (let step = 0; step < ACTS; step += 1) {
    if (step > 0) clock += Math.floor(rand() * 30_000)
    if (step < 20) {
      const call = claimNew(step)
      if (call !== null) initialCalls.push(call)
    } else if (step < 40) {
      const call = initialCalls[step - 20]
      if (call !== undefined && call.state === 'open') {
        const idx = step - 20
        if (idx % 4 === 0) settleCall(call, step, false, true)
        else if (idx % 4 === 1) releaseCall(call, step)
        else settleCall(call, step)
      } else {
        closeOpen(step)
      }
    } else if (step < 44) {
      resetCounter(step)
    } else if (step === 44) {
      // Move past the hour so the safety hour starts fresh before the many-matters climb.
      jumpHour(step)
      claimNew(step)
    } else if (step < 100) {
      claimNew(step)
    } else if (step < 102) {
      // Repeated calls on a matter already counted above the full open map (H1: one draft, not several).
      claimDraft(70, step)
    } else if (step < 110) {
      const open = openCalls()
      if (open.length === 0) claimNew(step)
      else closeOpen(step, open[(step - 102) % open.length])
    } else if (step === 110) {
      adminRenew(step)
    } else if (step === 111) {
      changeLimit(step)
    } else if (step === 112 || step === 113) {
      claimNew(step)
    } else if (step === 114) {
      jumpPastPeriod(step)
    } else if (step === 115) {
      claimNew(step)
    } else if (step === 116) {
      adminRenew(step)
    } else if (step === 117) {
      const settled = calls.find((c) => c.state === 'settled')
      if (settled !== undefined) settleCall(settled, step, true)
      else claimDoc(step)
    } else if (step === 118) {
      const released = calls.find((c) => c.state === 'released')
      if (released !== undefined) releaseCall(released, step, true)
      else claimDoc(step)
    } else if (step >= 119 && step < 127) {
      if (step === 119) specialMatterIndex = nextMatter++
      claimDraft(specialMatterIndex, step)
    } else if (step >= 127 && step < 131) {
      const same = calls.filter((c) => c.matterId === matterOf(specialMatterIndex) && c.state === 'open')
      if (same.length === 0) claimDoc(step)
      else closeOpen(step, same[0])
    } else if (step === 131) {
      jumpHour(step)
      claimDoc(step)
    } else if (step === 132) {
      const open = openCalls()
      if (open.length > 0) closeOpen(step)
      else claimDoc(step)
    } else if (step === 133) {
      jumpDay(step)
      claimNew(step)
    } else if (step === 134) {
      const open = openCalls()
      if (open.length > 0) closeOpen(step)
      else claimNew(step)
    } else {
      const remaining = ACTS - step
      const open = openCalls()
      if (!wide) {
        if (open.length === 0) {
          if (remaining > 2) claimDoc(step)
          else closeOpen(step)
        } else if (open.length >= remaining - 2) {
          closeOpen(step)
        } else if (nextMatter < 80 && open.length < 45) {
          claimNew(step)
        } else if (rand() < 0.7) {
          closeOpen(step)
        } else {
          claimDoc(step)
        }
      } else {
        if (nextMatter < 120) {
          claimNew(step)
        } else if (open.length > 0) {
          closeOpen(step)
        } else {
          claimDoc(step)
        }
      }
    }
    // Many calls on one matter: count claims made while the matter already has an open call.
    if (step >= 119 && step < 127) {
      const mine = calls.filter((c) => c.matterId === matterOf(specialMatterIndex) && c.state === 'open').length
      if (mine > 1) stats.manyOnOneMatter += 1
    }
    verify(step)
    noteCrossings(step)
    stats.acts += 1
  }
  stats.runs += 1
}

describe('ledgerPeriod random model test', () => {
  it(`${RUNS} runs of ${ACTS} acts hold the five checks under fixed seeds`, () => {
    process.stdout.write(`ledgerPeriod random seeds (${RUNS}): ${SEEDS.join(',')}\n`)
    const stats = newStats()
    for (let i = 0; i < RUNS; i += 1) runScenario(SEEDS[i] as number, i, stats)
    process.stdout.write(`ledgerPeriod random stats: ${JSON.stringify(stats)}\n`)
    expect(stats.runs).toBe(RUNS)
    expect(stats.acts).toBe(RUNS * ACTS)
    expect(stats.maxDistinctMatters).toBeGreaterThanOrEqual(120)
    expect(stats.maxOpenDistinct).toBeGreaterThanOrEqual(52)
    expect(stats.maxOpenMapKeys).toBeGreaterThanOrEqual(PERIOD_OPEN_MAX)
    expect(stats.accepted).toBeGreaterThan(0)
    expect(stats.refused).toBeGreaterThan(0)
    expect(stats.settled).toBeGreaterThan(0)
    expect(stats.failed).toBeGreaterThan(0)
    expect(stats.released).toBeGreaterThan(0)
    expect(stats.repeatSettle).toBeGreaterThan(0)
    expect(stats.repeatRelease).toBeGreaterThan(0)
    expect(stats.renewals).toBeGreaterThan(0)
    expect(stats.resets.hour_dollars).toBeGreaterThan(0)
    expect(stats.resets.day_dollars).toBeGreaterThan(0)
    expect(stats.resets.day_drafts).toBeGreaterThan(0)
    expect(stats.resets.paper_dollars).toBeGreaterThan(0)
    expect(stats.limitChanges).toBeGreaterThan(0)
    expect(stats.hourJumps).toBeGreaterThan(0)
    expect(stats.dayJumps).toBeGreaterThan(0)
    expect(stats.periodJumps).toBeGreaterThan(0)
    expect(stats.manyOnOneMatter).toBeGreaterThan(0)
    expect(stats.h1Forced).toBeGreaterThan(0)
    expect(stats.zeroOpenChecks).toBeGreaterThan(0)
    for (const t of [49, 50, 51, 52]) {
      expect(stats.crossingsUp[t]).toBeGreaterThan(0)
      expect(stats.crossingsDown[t]).toBeGreaterThan(0)
    }
    // At least the tight-limit profiles must refuse across several limit kinds.
    expect(Object.keys(stats.refusedBy).length).toBeGreaterThanOrEqual(RUNS >= 40 ? 4 : 1)
  }, 120_000)

  it.fails('LOW: an H1 matter counted at claim never reaches papers[paper].drafts or day.drafts (ledgerPeriod.ts:597,619)', () => {
    const open: Record<string, number> = {}
    for (let i = 0; i < PERIOD_OPEN_MAX; i += 1) open[matterOf(i)] = 1
    const rec: PeriodRecord = {
      v: 1, n: 1, startMs: T0, enforced: true,
      plan: planOf(undefined, undefined),
      reservedMicroUsd: 0, settledMicroUsd: 0, calls: 0, drafts: 0, draftIds: [], open, docs: {},
      hour: { startMs: T0, microUsd: 0 }, day: { day: indiaDay(T0), microUsd: 0, drafts: 0 },
      papers: {}, usedDays: 0, lastUsedDay: null, endedMs: null, endedBy: null,
    }
    const values = new Map<string, unknown>([[periodKey(ACCOUNT), rec]])
    const limits: Limits = { ...BASE, draftPeriod: { rule: 'on', drafts: 100 } }
    const matterId = matterOf(999)
    const claim = periodOnClaim(values, ACCOUNT, { matterId, paper: 'petition', max: 100 }, limits, T0)
    for (const [key, value] of claim.writes) values.set(key, value)
    const settled = periodOnSettle(values,
      { account: ACCOUNT, period: 1, paper: 'petition', microUsd: 100, matterId, atMs: T0 }, 50, false, T0 + 1000)
    const r = settled.get(periodKey(ACCOUNT)) as PeriodRecord
    expect(r.drafts).toBe(1)
    expect(r.papers.petition).toEqual({ calls: 1, microUsd: 50, drafts: 1 })
    expect(r.day.drafts).toBe(1)
  })
})
