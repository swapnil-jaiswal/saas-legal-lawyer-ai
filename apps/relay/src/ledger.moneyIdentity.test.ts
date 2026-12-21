// PLAN3 3b: the money identity over random steps. Fixed seeds, 300 steps, draftPeriod.rule off and on: draft and
// document claims, settles (also failed), releases, rolls, an admin renewal, a removal and coming back.
// After every step:
//   - for the current period record and every history row, sum(papers[*].microUsd) === settledMicroUsd;
//   - spend:<month> (the month total) === the sum over advocates of spendBy:<month>:<account>.microUsd;
//   - outsideMicroUsd of every advocate and month === the money of that advocate's calls with no period.
// Through the real ledger ops (ledger.ts applyLedgerOp) and the real period, spendBy and admin-renewal functions.
// Invented accounts, ids, papers and amounts only.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import { monthKey } from '@arzi/core/quota'
import type { PeriodRecord } from '@arzi/core/period'
import type { LedgerOp, Reservation } from './signatures'
import { applyLedgerOp, ledgerExtraKeys, ledgerKeys, readSpend } from './ledger'
import { applyRenew } from './ledgerAdminPeriod'
import { periodKey, readPeriod, readPeriodHist } from './ledgerPeriod'
import { readSpendBy } from './ledgerSpendBy'

const ACCOUNTS = ['sub-0001', 'sub-0002'] as const
type Account = (typeof ACCOUNTS)[number]
const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000
const T0 = Date.UTC(2030, 0, 10, 0, 0, 0)
const matterOf = (n: number): string => `4b1d0c0a-0000-4000-8000-${String(n).padStart(12, '0')}`
const MATTERS: Record<Account, string[]> = {
  'sub-0001': [1, 2, 3, 4].map(matterOf),
  'sub-0002': [5, 6, 7, 8].map(matterOf),
}

const BASE_LIMITS: Omit<Limits, 'draftPeriod'> = {
  draftsPerMonth: 100_000, summaryReviewPerMonth: 100_000, pagesPerDocument: 40, followUpsPerDocument: 100_000,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 1_000_000_000_000,
  ikSpendCapMicroUsdPerAccount: 0, ikSpendCapMicroUsdTotal: 0,
}

/** Wide money and draft limits, two-day periods (so a roll happens), autoRenew on under the rule. */
const limitsFor = (rule: 'off' | 'on'): Limits => ({
  ...BASE_LIMITS,
  draftPeriod: {
    rule, microUsd: 1_000_000_000, drafts: 1000, days: 2, perDocumentMicroUsd: 1_000_000_000,
    perHourMicroUsd: 1_000_000_000, perDayMicroUsd: 1_000_000_000, draftsPerDay: 1000, autoRenew: rule === 'on',
  },
})

/** A small deterministic generator (Mulberry32-style LCG). */
function rngOf(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

interface MCall {
  id: string
  account: Account
  month: string
  kind: 'draft' | 'doc'
  reserve: number
  period: number | null
  state: 'open' | 'settled' | 'failed' | 'released'
  actual: number
  reservation: Reservation
}

const moneyOf = (c: MCall): number => (c.state === 'open' ? c.reserve : c.state === 'released' ? 0 : c.actual)

function runScenario(rule: 'off' | 'on', seed: number): { calls: MCall[]; data: Map<string, unknown> } {
  const limits = limitsFor(rule)
  const data = new Map<string, unknown>()
  const calls: MCall[] = []
  const rand = rngOf(seed)
  const pick = <T>(items: readonly T[]): T => items[Math.floor(rand() * items.length)] as T
  const clone = (value: unknown): unknown => JSON.parse(JSON.stringify(value)) as unknown
  let clock = T0
  let seq = 0

  const run = <O extends LedgerOp>(op: O) => {
    const values = new Map<string, unknown>()
    for (const key of ledgerKeys(op)) if (data.has(key)) values.set(key, clone(data.get(key)))
    for (const key of ledgerExtraKeys(values, op)) if (!values.has(key) && data.has(key)) values.set(key, clone(data.get(key)))
    const applied = applyLedgerOp(values, op)
    for (const [key, value] of applied.writes) {
      if (value === null) data.delete(key)
      else data.set(key, clone(value))
    }
    return applied
  }

  const reserveOf = (): number => 50_000 + Math.floor(rand() * 450_000)

  const claim = (account: Account, kind: 'draft' | 'doc'): MCall | null => {
    const month = monthKey(new Date(clock))
    const max = reserveOf()
    const paper = kind === 'draft' ? pick(['petition', 'extract'] as const) : pick(['summary', 'review'] as const)
    const need = kind === 'draft'
      ? { kind: 'draft' as const, matterId: pick(MATTERS[account]), maxCostMicroUsd: max, paper }
      : { kind: 'summaryReview' as const, maxCostMicroUsd: max, paper }
    const applied = run({ op: 'claim', account, month, need, limits, reservationId: 'res-' + String(++seq), nowMs: clock })
    if (!applied.result.ok) return null
    const reservation = applied.result.reservation
    const call: MCall = {
      id: reservation.id, account, month, kind, reserve: max, period: reservation.period ?? null,
      state: 'open', actual: max, reservation,
    }
    calls.push(call)
    return call
  }

  const settle = (call: MCall, failed: boolean): void => {
    const actual = Math.floor(rand() * (call.reserve * 2 + 1))
    run({
      op: 'settle', reservation: call.reservation, actualMicroUsd: actual,
      ...(failed ? { failed: 'failed' as const } : {}), nowMs: clock,
    })
    call.state = failed ? 'failed' : 'settled'
    call.actual = actual
  }

  const release = (call: MCall): void => {
    run({ op: 'release', reservation: call.reservation, nowMs: clock })
    call.state = 'released'
    call.actual = 0
  }

  const renew = (account: Account): void => {
    const out = applyRenew(data, account, { seenN: readPeriod(data, account)?.n ?? 0 }, limits.draftPeriod, clock)
    if (!out.ok) return
    for (const [key, value] of out.writes) data.set(key, clone(value))
    for (const key of out.deletes) data.delete(key)
  }

  /** Access removed, as ledgerAdmin.ts writes it: the current record stays under period:<account>, ended 'removed'. */
  const removeAccess = (account: Account): void => {
    const current = readPeriod(data, account)
    if (current !== null && current.endedMs === null) {
      data.set(periodKey(account), clone({ ...current, endedMs: clock, endedBy: 'removed' }))
    }
  }

  const verify = (where: string): void => {
    for (const account of ACCOUNTS) {
      const rows: PeriodRecord[] = []
      const current = readPeriod(data, account)
      if (current !== null) rows.push(current)
      const prefix = `periodHist:${account}:`
      for (const key of [...data.keys()]) {
        if (!key.startsWith(prefix)) continue
        const n = Number(key.slice(prefix.length))
        if (!Number.isSafeInteger(n) || n < 1) continue
        const row = readPeriodHist(data, account, n)
        if (row !== null) rows.push(row)
      }
      for (const row of rows) {
        const sum = Object.values(row.papers).reduce((total, tally) => total + tally.microUsd, 0)
        expect(sum, `${where}: papers sum of ${account} period ${row.n} (${row.endedBy ?? 'running'})`)
          .toBe(row.settledMicroUsd)
      }
    }
    const months = new Set<string>()
    for (const key of data.keys()) {
      if (key.startsWith('spend:')) months.add(key.slice('spend:'.length))
      if (key.startsWith('spendBy:')) months.add(key.split(':')[1] as string)
    }
    for (const call of calls) months.add(call.month)
    for (const month of months) {
      const total = readSpend(data, month)
      const sum = ACCOUNTS.reduce((acc, account) => acc + readSpendBy(data, month, account).microUsd, 0)
      expect(total, `${where}: month ${month} spend is the sum over advocates`).toBe(sum)
      for (const account of ACCOUNTS) {
        const outside = readSpendBy(data, month, account).outsideMicroUsd
        const model = calls
          .filter((c) => c.account === account && c.month === month && c.period === null)
          .reduce((acc, c) => acc + moneyOf(c), 0)
        expect(outside, `${where}: outside money of ${account} in ${month}`).toBe(model)
      }
    }
  }

  const forceDraft = (account: Account): void => {
    const call = claim(account, 'draft')
    expect(call, 'a forced draft claim is allowed').not.toBeNull()
  }

  for (let step = 0; step < 300; step += 1) {
    if (step > 0) {
      clock += Math.floor(rand() * 3 * HOUR_MS)
      if (rand() < 0.12) clock += 18 * HOUR_MS
    }
    const account = pick(ACCOUNTS)
    if (step === 0) {
      // A document call before any period exists: its money is outside.
      claim('sub-0001', 'doc')
    } else if (step === 1) {
      forceDraft('sub-0001')
    } else if (step === 2) {
      forceDraft('sub-0002')
    } else if (step === 60 || step === 190) {
      // A roll: long after the two-day window of this account started, a draft claim rolls it into history.
      const target: Account = step === 60 ? 'sub-0001' : 'sub-0002'
      const current = readPeriod(data, target)
      if (current !== null) clock = Math.max(clock, current.startMs + 2 * DAY_MS + 1)
      forceDraft(target)
    } else if (step === 110 || step === 230) {
      renew(step === 110 ? 'sub-0002' : 'sub-0001')
    } else if (step === 150 || step === 250) {
      removeAccess(step === 150 ? 'sub-0001' : 'sub-0002')
    } else if (step === 152 || step === 252) {
      // Coming back after a removal: the next draft claim moves the removed record to history and starts n + 1.
      forceDraft(step === 152 ? 'sub-0001' : 'sub-0002')
    } else {
      const open = calls.filter((c) => c.state === 'open')
      if (open.length >= 8 || (open.length > 0 && rand() < 0.5)) {
        const call = pick(open)
        if (rand() < 0.25) release(call)
        else settle(call, rand() < 0.15)
      } else if (rand() < 0.35) {
        claim(account, 'doc')
      } else {
        claim(account, 'draft')
      }
    }
    verify(`rule ${rule} seed ${seed} step ${step}`)
  }
  return { calls, data }
}

describe('money identity over random steps', () => {
  for (const rule of ['off', 'on'] as const) {
    for (const seed of [11, 29]) {
      it(`rule ${rule}, seed ${seed}: papers sum, month total and outside money hold after every step`, () => {
        const { calls, data } = runScenario(rule, seed)
        expect(calls.length).toBeGreaterThan(20)
        expect(calls.some((c) => c.kind === 'draft')).toBe(true)
        expect(calls.some((c) => c.kind === 'doc')).toBe(true)
        expect(calls.some((c) => c.state === 'settled')).toBe(true)
        expect(calls.some((c) => c.state === 'failed')).toBe(true)
        expect(calls.some((c) => c.state === 'released')).toBe(true)
        const endedBy: string[] = []
        const renewedBy: string[] = []
        for (const account of ACCOUNTS) {
          const prefix = `periodHist:${account}:`
          for (const key of data.keys()) {
            if (!key.startsWith(prefix)) continue
            const n = Number(key.slice(prefix.length))
            const row = readPeriodHist(data, account, n)
            if (row === null) continue
            if (row.endedBy !== null) endedBy.push(row.endedBy)
            if (row.renewedBy !== undefined && row.renewedBy !== null) renewedBy.push(row.renewedBy)
          }
        }
        expect(endedBy).toContain('days') // a roll
        expect(endedBy).toContain('removed') // removal, moved to history when the advocate came back
        expect(endedBy).toContain('renewed') // an admin renewal
        expect(renewedBy).toContain('admin')
        if (rule === 'on') expect(renewedBy).toContain('auto')
      })
    }
  }
})
