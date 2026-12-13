/**
 * Model-based test: a tiny model of the money rules runs beside the real ledger object.
 *
 * The real code is the whole path the relay uses: createDoLedger -> UsageLedgerDO -> applyLedgerOp. Nothing of the
 * ledger is mocked. The only fake is the Durable Object's storage, because vitest has no Cloudflare runtime, and it
 * is deliberately hostile: it is asynchronous, it can fail one write, and it is thrown away and rebuilt between any
 * two steps. No clock is read anywhere: a month is a key the caller supplies, so a month change costs nothing and
 * can never be raced.
 *
 * The model below is written from the rules in docs/BUILD_PLAN.md section 5 and decisions.md E4/E6 alone, in a few
 * dozen lines, and shares no code with ledger.ts or quota.ts: ten drafts for each account in a month (a matter
 * already counted costs no new unit), one allowance of fifteen shared by summaries and reviews, one model spend
 * ceiling for all accounts, one Indian Kanoon cap for each account, and every reservation settled or released once.
 *
 * Each step: predict the answer from the model, make the call, compare the answer and the stored totals with the
 * model, and check the invariants (never past the ceiling at admission, never negative, a draft counted once for
 * each matter). The first few disagreements are printed as a short list and then fail the test.
 *
 * Made-up data only.
 */
import { describe, expect, it } from 'vitest'
import type { Limits, UsageRecord } from '@arzi/core/types'
import type { ClaimResult, IkClaimResult, Reservation, UsageLedger, UsageNeed } from './signatures'
import { LEDGER_OBJECT_NAME, UsageLedgerDO, createDoLedger } from './ledgerDo'

// ---------------------------------------------------------------------------------------------------------------
// Made-up data only. Matter ids are opaque: never a title, a party or an address.

const ACCOUNTS = ['sub-' + '9101', 'sub-' + '9102', 'sub-' + '9103'] as const
const MONTHS = ['2030-01', '2030-02', '2030-03'] as const

const matter = (n: number): string => 'aaaaaaaa-0000-4000-8000-' + String(n).padStart(12, '0')
const MATTERS = [matter(1), matter(2), matter(3), matter(4), matter(5), matter(6)]

const draft = (matterId: string, maxCostMicroUsd: number): UsageNeed => ({ kind: 'draft', matterId, maxCostMicroUsd })
const summary = (maxCostMicroUsd: number): UsageNeed => ({ kind: 'summaryReview', maxCostMicroUsd })

/** The limits the relay starts a month with, before any owner lowers them. */
const START: Limits = {
  draftsPerMonth: 10,
  summaryReviewPerMonth: 15,
  pagesPerDocument: 40,
  followUpsPerDocument: 10,
  followUpWarnRemaining: 2,
  modelSpendCeilingMicroUsd: 2_000_000,
  ikSpendCapMicroUsdPerAccount: 300_000,
}

const DRAFT_AMOUNTS = [0, 1_000, 5_000, 50_000, 100_000] as const
const SUMMARY_AMOUNTS = [0, 1_000, 10_000] as const
const IK_AMOUNTS = [0, 100, 4_000, 20_000] as const

const shortAccount = (account: string): string => 'acct' + account.slice('sub-'.length)
const shortMatter = (id: string): string => 'm' + id.slice(-2)

/** xorshift32 over whole 32-bit values: one seed gives one sequence, in every run and on every machine. */
function makeRandom(seed: number): (n: number) => number {
  let state = seed
  return (n: number): number => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    state |= 0
    return Math.abs(state) % n
  }
}

const pick = <T>(items: readonly T[], rnd: (n: number) => number): T => {
  const value = items[rnd(items.length)]
  if (value === undefined) throw new Error('a choice was needed from an empty list')
  return value
}

/** The failing steps are printed as they are found, so a run reads as a short list, not a diff. */
function writeLine(text: string): void {
  const host = globalThis as unknown as { process?: { stdout?: { write?: (text: string) => void } } }
  host.process?.stdout?.write?.(text + '\n')
}

// ---------------------------------------------------------------------------------------------------------------
// Fake DurableObjectState: asynchronous storage with NO input or output gates (as in ledgerDo.test.ts), plus one
// extra cruelty: an armed write fails once, throws, and writes nothing, the way a single atomic put fails.

interface FakeLedger {
  ns: DurableObjectNamespace
  restart: () => void
  /** The next storage write throws once and stores nothing. */
  failNextPut: () => void
  /** How many writes have been made to fail. */
  failures: () => number
  /** The stored JSON of one key, exactly as the object wrote it. */
  raw: (key: string) => string | undefined
}

function fakeNamespace(): FakeLedger {
  const storages = new Map<string, Map<string, string>>()
  const instances = new Map<string, UsageLedgerDO>()
  let armed = false
  let failures = 0
  const copy = (v: unknown): unknown => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)) as unknown)

  const stateOf = (data: Map<string, string>): DurableObjectState => {
    const storage = {
      async get(key: string | string[]): Promise<unknown> {
        await Promise.resolve()
        if (Array.isArray(key)) {
          const out = new Map<string, unknown>()
          for (const k of key) {
            const raw = data.get(k)
            if (raw !== undefined) out.set(k, JSON.parse(raw))
          }
          return out
        }
        const raw = data.get(key)
        return raw === undefined ? undefined : JSON.parse(raw)
      },
      async put(key: string | Record<string, unknown>, value?: unknown): Promise<void> {
        await Promise.resolve()
        if (armed) {
          // One atomic put, failed: nothing of it is stored.
          armed = false
          failures += 1
          throw new Error('storage write failed once')
        }
        if (typeof key === 'string') data.set(key, JSON.stringify(copy(value)))
        else for (const [k, v] of Object.entries(key)) data.set(k, JSON.stringify(copy(v)))
      },
      async delete(key: string | string[]): Promise<number | boolean> {
        await Promise.resolve()
        const keys = Array.isArray(key) ? key : [key]
        let removed = 0
        for (const k of keys) if (data.delete(k)) removed += 1
        return Array.isArray(key) ? removed : removed > 0
      },
    }
    const state = {
      id: { toString: () => 'fake-id', name: LEDGER_OBJECT_NAME },
      storage,
      waitUntil: () => undefined,
      blockConcurrencyWhile: async <T>(fn: () => Promise<T>): Promise<T> => fn(),
    }
    return state as unknown as DurableObjectState
  }

  const instance = (name: string): UsageLedgerDO => {
    let inst = instances.get(name)
    if (!inst) {
      let data = storages.get(name)
      if (!data) storages.set(name, (data = new Map<string, string>()))
      inst = new UsageLedgerDO(stateOf(data), {})
      instances.set(name, inst)
    }
    return inst
  }

  const ns = {
    idFromName(name: string) {
      return { name, toString: () => 'id-' + name, equals: (other: { name?: string }) => other.name === name }
    },
    get(id: { name: string }) {
      return {
        id,
        async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
          const req = input instanceof Request ? input : new Request(input, init)
          return instance(id.name).fetch(req)
        },
      }
    },
  }

  return {
    ns: ns as unknown as DurableObjectNamespace,
    restart: () => instances.clear(),
    failNextPut: () => {
      armed = true
    },
    failures: () => failures,
    raw: (key: string) => storages.get(LEDGER_OBJECT_NAME)?.get(key),
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The model: the rules, as plainly as they can be written, with no help from the code under test.

interface ModelRecord {
  /** Matters counted this month, in the order they were first counted. */
  ids: string[]
  review: number
  ik: number
  /** Claims for a matter that are still unreleased. A settled claim keeps its place. */
  open: Map<string, number>
}

interface StoredModel {
  state: 'reserved' | 'settled' | 'released'
  kind: 'model' | 'ik'
  account: string
  month: string
  microUsd: number
  matterId: string | null
  countedUnit: boolean
}

type Prediction =
  | { ok: true; countsNew: boolean }
  | { ok: false; reason: 'quota_exceeded' | 'spend_ceiling_reached' }

/** An Indian Kanoon claim counts no unit of the allowance: it only ever spends against its own cap. */
type IkPrediction = { ok: true } | { ok: false; reason: 'ik_cap_reached' }

function newModel() {
  const records = new Map<string, ModelRecord>()
  const spend = new Map<string, number>()
  const reservations = new Map<string, StoredModel>()
  const key = (account: string, month: string): string => account + '\u0000' + month
  const empty = (): ModelRecord => ({ ids: [], review: 0, ik: 0, open: new Map<string, number>() })
  const peek = (account: string, month: string): ModelRecord => records.get(key(account, month)) ?? empty()
  const rec = (account: string, month: string): ModelRecord => {
    let found = records.get(key(account, month))
    if (found === undefined) {
      found = empty()
      records.set(key(account, month), found)
    }
    return found
  }
  const spent = (month: string): number => spend.get(month) ?? 0
  const same = (stored: StoredModel | undefined, res: Reservation): stored is StoredModel =>
    stored !== undefined && stored.state === 'reserved' && stored.kind === res.kind &&
    stored.account === res.account && stored.month === res.month && stored.microUsd === res.microUsd

  return {
    totalSpend: spent,
    usage: (account: string, month: string): UsageRecord => {
      const found = peek(account, month)
      return { month, draftMatterIds: [...found.ids], summaryReview: found.review, ikSpendMicroUsd: found.ik }
    },
    openCounts: (account: string, month: string): Record<string, number> => {
      const out: Record<string, number> = {}
      for (const [matterId, count] of peek(account, month).open) out[matterId] = count
      return out
    },
    entries: (): [string, StoredModel][] => [...reservations],
    liveIds: (): string[] => [...reservations].filter(([, r]) => r.state === 'reserved').map(([id]) => id),
    stored: (id: string): StoredModel | undefined => reservations.get(id),

    predictClaim: (account: string, month: string, need: UsageNeed, limits: Limits): Prediction => {
      const found = peek(account, month)
      if (need.kind === 'draft') {
        const known = found.ids.includes(need.matterId)
        // A re-draft of a matter already counted this month costs no new unit of the allowance.
        if (!known && new Set(found.ids).size >= limits.draftsPerMonth) return { ok: false, reason: 'quota_exceeded' }
      } else if (found.review >= limits.summaryReviewPerMonth) {
        return { ok: false, reason: 'quota_exceeded' }
      }
      // Quota first, then the one ceiling that all accounts share.
      if (spent(month) + need.maxCostMicroUsd > limits.modelSpendCeilingMicroUsd) {
        return { ok: false, reason: 'spend_ceiling_reached' }
      }
      return { ok: true, countsNew: need.kind === 'draft' ? !found.ids.includes(need.matterId) : true }
    },
    applyClaim: (id: string, account: string, month: string, need: UsageNeed, countedUnit: boolean): void => {
      const found = rec(account, month)
      spend.set(month, spent(month) + need.maxCostMicroUsd)
      if (need.kind === 'draft') {
        if (countedUnit) found.ids.push(need.matterId)
        found.open.set(need.matterId, (found.open.get(need.matterId) ?? 0) + 1)
        reservations.set(id, { state: 'reserved', kind: 'model', account, month, microUsd: need.maxCostMicroUsd,
          matterId: need.matterId, countedUnit })
      } else {
        found.review += 1
        reservations.set(id, { state: 'reserved', kind: 'model', account, month, microUsd: need.maxCostMicroUsd,
          matterId: null, countedUnit: true })
      }
    },

    predictIk: (account: string, month: string, amount: number, limits: Limits): IkPrediction => {
      if (limits.ikSpendCapMicroUsdPerAccount === 0) return { ok: false, reason: 'ik_cap_reached' }
      if (peek(account, month).ik + amount > limits.ikSpendCapMicroUsdPerAccount) {
        return { ok: false, reason: 'ik_cap_reached' }
      }
      return { ok: true }
    },
    applyIk: (id: string, account: string, month: string, amount: number): void => {
      rec(account, month).ik += amount
      reservations.set(id, { state: 'reserved', kind: 'ik', account, month, microUsd: amount, matterId: null,
        countedUnit: false })
    },

    settle: (res: Reservation, actual: number): void => {
      const stored = reservations.get(res.id)
      if (!same(stored, res)) return
      if (stored.kind === 'ik') rec(stored.account, stored.month).ik += actual - stored.microUsd
      else spend.set(stored.month, spent(stored.month) + actual - stored.microUsd)
      stored.state = 'settled'
    },
    release: (res: Reservation): void => {
      const stored = reservations.get(res.id)
      if (!same(stored, res)) return
      if (stored.kind === 'ik') {
        rec(stored.account, stored.month).ik -= stored.microUsd
      } else {
        spend.set(stored.month, spent(stored.month) - stored.microUsd)
        const found = rec(stored.account, stored.month)
        if (stored.matterId !== null) {
          // The matter stays counted while any claim for it in this month is still unreleased.
          const open = found.open.get(stored.matterId) ?? 0
          if (open > 1) found.open.set(stored.matterId, open - 1)
          else {
            found.open.delete(stored.matterId)
            found.ids = found.ids.filter((id) => id !== stored.matterId)
          }
        } else if (stored.countedUnit) {
          found.review -= 1
        }
      }
      stored.state = 'released'
    },
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The walk.

type Attempt<T> = { ok: true; value: T } | { ok: false }

interface Stats {
  claims: number
  admitted: number
  refused: number
  refusedByQuota: number
  refusedByCeiling: number
  refusedByIkCap: number
  settled: number
  released: number
  failedWrites: number
  restarts: number
  lowered: number
  atCeiling: number
}

/** One answer, in words, so a printed failing step says what both sides thought. */
const answer = (r: { ok: boolean; countsNew?: boolean; reason?: string }): string => {
  if (!r.ok) return 'refused (' + String(r.reason) + ')'
  return r.countsNew === undefined ? 'admitted' : r.countsNew ? 'admitted, a new draft' : 'admitted, a known matter'
}

const agrees = (want: Prediction, got: { ok: boolean; countsNew?: boolean; reason?: string }): boolean => {
  if (want.ok !== got.ok) return false
  if (want.ok) return want.countsNew === got.countsNew
  return want.reason === got.reason
}

const agreesIk = (want: IkPrediction, got: { ok: boolean; reason?: string }): boolean => {
  if (want.ok !== got.ok) return false
  return want.ok || want.reason === got.reason
}

/** The same record with the matter list in a fixed order: order of counting is not a rule. */
const normalize = (record: UsageRecord): string => JSON.stringify({
  month: record.month,
  ids: [...record.draftMatterIds].sort(),
  review: record.summaryReview,
  ik: record.ikSpendMicroUsd,
})

const openSignature = (open: Record<string, number>): string =>
  JSON.stringify(Object.keys(open).sort().map((matterId) => [matterId, open[matterId]]))

async function walk(seed: number, steps: number): Promise<{ failures: string[]; stats: Stats }> {
  const fake = fakeNamespace()
  const ledger = createDoLedger(fake.ns)
  const m = newModel()
  const rnd = makeRandom(seed)
  const failures: string[] = []
  const stats: Stats = { claims: 0, admitted: 0, refused: 0, refusedByQuota: 0, refusedByCeiling: 0,
    refusedByIkCap: 0, settled: 0, released: 0, failedWrites: 0, restarts: 0, lowered: 0, atCeiling: 0 }
  let limits: Limits = { ...START }
  let stop = false
  /** The record a step changed, if any. It is read back at every step; every account and month, every tenth. */
  const touchedRef: { record: { account: string; month: string } | null } = { record: null }
  const touch = (account: string, month: string): void => {
    touchedRef.record = { account, month }
  }
  const takeTouched = (): { account: string; month: string } | null => touchedRef.record

  const note = (step: number, text: string): void => {
    if (failures.length < 8) failures.push('seed ' + String(seed) + ', step ' + String(step) + ': ' + text)
    if (failures.length >= 8) stop = true
  }

  const attempt = async <T>(run: () => Promise<T>): Promise<Attempt<T>> => {
    try {
      return { ok: true, value: await run() }
    } catch {
      return { ok: false }
    }
  }

  // ---- the steps ---------------------------------------------------------------------------------------------

  async function claimStep(step: number, account: string, month: string, need: UsageNeed, label: string): Promise<void> {
    stats.claims += 1
    const want = m.predictClaim(account, month, need, limits)
    const called = await attempt(() => ledger.claim(account, month, need, limits))
    if (!called.ok) {
      // A failed storage write: the claim changed nothing and the caller heard about it.
      stats.failedWrites += 1
      return
    }
    const got: ClaimResult = called.value
    const tag = 'claim(' + label + ', ' + shortAccount(account) + ', ' + month + ')'
    if (!agrees(want, got)) {
      note(step, tag + ' wanted ' + answer(want) + ', got ' + answer(got))
      if (got.ok) {
        m.applyClaim(got.reservation.id, account, month, need, got.countsNew)
        touch(account, month)
      }
      return
    }
    if (got.ok) {
      stats.admitted += 1
      // The invariant of admission: the money this claim holds never sits past the ceiling it was admitted under.
      if (m.totalSpend(month) + need.maxCostMicroUsd > limits.modelSpendCeilingMicroUsd) {
        note(step, tag + ' was admitted past the ceiling of ' + String(limits.modelSpendCeilingMicroUsd))
      }
      // The answer and the model agree here, so the unit counted is the one the model predicted.
      m.applyClaim(got.reservation.id, account, month, need, want.ok ? want.countsNew : got.countsNew)
      touch(account, month)
    } else {
      stats.refused += 1
      if (got.reason === 'quota_exceeded') stats.refusedByQuota += 1
      else stats.refusedByCeiling += 1
    }
    const shown = normalize(got.record)
    const wanted = normalize(m.usage(account, month))
    if (shown !== wanted) note(step, tag + ' answered with the record ' + shown + ', the model has ' + wanted)
  }

  async function claimDraft(step: number, account: string, month: string): Promise<void> {
    const matterId = pick(MATTERS, rnd)
    const maxCostMicroUsd = pick(DRAFT_AMOUNTS, rnd)
    await claimStep(step, account, month, draft(matterId, maxCostMicroUsd),
      'draft ' + shortMatter(matterId) + ' ' + String(maxCostMicroUsd))
  }

  async function claimSummary(step: number, account: string, month: string): Promise<void> {
    const maxCostMicroUsd = pick(SUMMARY_AMOUNTS, rnd)
    await claimStep(step, account, month, summary(maxCostMicroUsd), 'summary ' + String(maxCostMicroUsd))
  }

  async function claimIk(step: number, account: string, month: string): Promise<void> {
    stats.claims += 1
    const amount = pick(IK_AMOUNTS, rnd)
    const want = m.predictIk(account, month, amount, limits)
    const called = await attempt(() => ledger.claimIk(account, month, amount, limits))
    if (!called.ok) {
      stats.failedWrites += 1
      return
    }
    const got: IkClaimResult = called.value
    const tag = 'claimIk(' + String(amount) + ', ' + shortAccount(account) + ', ' + month + ')'
    if (!agreesIk(want, got)) {
      note(step, tag + ' wanted ' + answer(want) + ', got ' + answer(got))
      if (got.ok) {
        m.applyIk(got.reservation.id, account, month, amount)
        touch(account, month)
      }
      return
    }
    if (!got.ok) {
      stats.refused += 1
      stats.refusedByIkCap += 1
      return
    }
    stats.admitted += 1
    m.applyIk(got.reservation.id, account, month, amount)
    touch(account, month)
    const shown = normalize(got.record)
    const wanted = normalize(m.usage(account, month))
    if (shown !== wanted) note(step, tag + ' answered with the record ' + shown + ', the model has ' + wanted)
  }

  async function settleStep(step: number, account: string, month: string): Promise<void> {
    const ids = m.liveIds()
    if (ids.length === 0) {
      await claimDraft(step, account, month)
      return
    }
    const id = pick(ids, rnd)
    const stored = m.stored(id)
    if (stored === undefined) return
    const half = Math.floor(stored.microUsd / 2)
    const actual = pick([0, half, stored.microUsd, stored.microUsd + 1_000, stored.microUsd * 2], rnd)
    const res: Reservation = { id, kind: stored.kind, account: stored.account, month: stored.month,
      microUsd: stored.microUsd }
    stats.settled += 1
    const applied = await attempt(() => ledger.settle(res, actual))
    if (!applied.ok) {
      stats.failedWrites += 1
      return
    }
    m.settle(res, actual)
    touch(res.account, res.month)
    // A long-lost retry of the same settlement: one settlement, charged once.
    const again = await attempt(() => ledger.settle(res, actual + 1))
    if (again.ok) m.settle(res, actual + 1)
  }

  async function releaseStep(): Promise<void> {
    const ids = m.liveIds()
    if (ids.length === 0) return
    const id = pick(ids, rnd)
    const stored = m.stored(id)
    if (stored === undefined) return
    const res: Reservation = { id, kind: stored.kind, account: stored.account, month: stored.month,
      microUsd: stored.microUsd }
    stats.released += 1
    const applied = await attempt(() => ledger.release(res))
    if (!applied.ok) {
      stats.failedWrites += 1
      return
    }
    m.release(res)
    touch(res.account, res.month)
    const again = await attempt(() => ledger.release(res))
    if (again.ok) m.release(res)
  }

  /** A repeated, unknown or tampered reservation: the stored one is the only one a settle or release may touch. */
  async function repeatStep(step: number, account: string, month: string): Promise<void> {
    const all = m.entries()
    if (all.length === 0) {
      await claimDraft(step, account, month)
      return
    }
    const [id, stored] = pick(all, rnd)
    const res: Reservation = { id, kind: stored.kind, account: stored.account, month: stored.month,
      microUsd: stored.microUsd }
    const otherAccount = pick(ACCOUNTS.filter((a) => a !== stored.account), rnd)
    const otherMonth = pick(MONTHS.filter((mon) => mon !== stored.month), rnd)
    const variant = rnd(5)
    const target: Reservation = variant === 0
      ? { id: 'res-unknown-' + String(rnd(9_000) + 1_000), kind: 'model', account, month, microUsd: 1_000 }
      : variant === 1 ? { ...res, microUsd: res.microUsd + 1 }
        : variant === 2 ? { ...res, account: otherAccount }
          : variant === 3 ? { ...res, month: otherMonth }
            : { ...res, kind: res.kind === 'model' ? 'ik' : 'model' }
    if (rnd(2) === 0) {
      const applied = await attempt(() => ledger.settle(target, 1_000))
      if (applied.ok) {
        m.settle(target, 1_000)
        touch(target.account, target.month)
      }
    } else {
      const applied = await attempt(() => ledger.release(target))
      if (applied.ok) {
        m.release(target)
        touch(target.account, target.month)
      }
    }
  }

  /** A claim of exactly the room left under the ceiling, and one of a single micro-USD more. */
  async function boundaryStep(step: number, account: string, month: string): Promise<void> {
    const counted = m.usage(account, month).draftMatterIds
    const matterId = counted.length > 0 ? pick(counted, rnd) : pick(MATTERS, rnd)
    const room = limits.modelSpendCeilingMicroUsd - m.totalSpend(month)
    const max = room >= 0 ? (rnd(2) === 0 ? room : room + 1) : 0
    if (room === max) stats.atCeiling += 1
    await claimStep(step, account, month, draft(matterId, max),
      'draft ' + shortMatter(matterId) + ' at the room left ' + String(max))
  }

  // ---- the comparison after every step ------------------------------------------------------------------------

  /** The month totals at every step: model money is one ceiling for all accounts, reserved plus settled. */
  async function verifyTotals(step: number): Promise<void> {
    for (const month of MONTHS) {
      const want = m.totalSpend(month)
      const got = await ledger.totalSpend(month)
      if (got !== want) note(step, 'totalSpend(' + month + ') wanted ' + String(want) + ', got ' + String(got))
      if (want < 0) note(step, 'the model itself went negative on ' + month + ': ' + String(want))
      if (got < 0) note(step, 'totalSpend(' + month + ') is negative: ' + String(got))
    }
  }

  /** One account's record for one month, and the claim bookkeeping the object stores beside it. */
  async function verifyRecord(step: number, account: string, month: string): Promise<void> {
    const where = shortAccount(account) + ' ' + month
    const got = await ledger.getUsage(account, month)
    const want = m.usage(account, month)
    if (normalize(got) !== normalize(want)) {
      note(step, 'usage(' + where + ') wanted ' + normalize(want) + ', got ' + normalize(got))
    }
    if (new Set(got.draftMatterIds).size !== got.draftMatterIds.length) {
      note(step, 'a matter is counted twice on ' + where + ': ' + JSON.stringify(got.draftMatterIds))
    }
    if (got.summaryReview < 0) note(step, 'summaryReview on ' + where + ' is negative: ' + String(got.summaryReview))
    if (got.ikSpendMicroUsd < 0) note(step, 'ikSpend is negative on ' + where + ': ' + String(got.ikSpendMicroUsd))

    // The claim bookkeeping behind a draft count, read from the object's own storage: one open claim at least for
    // every counted matter, and no count for a matter that is not counted.
    const raw = fake.raw('usage:' + month + ':' + account)
    const wantOpen = openSignature(m.openCounts(account, month))
    if (raw === undefined) {
      if (wantOpen !== '[]') note(step, 'nothing is stored for ' + where + ' though the model holds open claims')
      return
    }
    const entry = JSON.parse(raw) as { draftMatterIds?: unknown; openClaims?: unknown }
    const ids = Array.isArray(entry.draftMatterIds) ? entry.draftMatterIds : []
    const open = (entry.openClaims ?? {}) as Record<string, number>
    if (openSignature(open) !== wantOpen) {
      note(step, 'the stored claims on ' + where + ' are ' + openSignature(open) + ', the model has ' + wantOpen)
    }
    const countedSignature = openSignature(Object.fromEntries(ids
      .filter((id): id is string => typeof id === 'string').map((id) => [id, 1])))
    if (countedSignature !== openSignature(Object.fromEntries(Object.keys(open).map((id) => [id, 1])))) {
      note(step, 'the counted matters on ' + where + ' and the open claims name different matters')
    }
    for (const [matterId, count] of Object.entries(open)) {
      if (!Number.isInteger(count) || count < 1) {
        note(step, 'the open claim count for ' + shortMatter(matterId) + ' on ' + where + ' is ' + String(count))
      }
    }
  }

  /** Every account and month: the step functions name what they touched, and this sweep catches anything else. */
  async function verifyAll(step: number): Promise<void> {
    for (const account of ACCOUNTS) for (const month of MONTHS) await verifyRecord(step, account, month)
  }

  // ---- the walk ----------------------------------------------------------------------------------------------

  for (let step = 1; step <= steps && !stop; step += 1) {
    if (rnd(20) === 0) {
      fake.restart()
      stats.restarts += 1
    }
    if (rnd(40) === 0) {
      // The owner lowers a limit in the middle of the month: money already held stays held, and nothing that was
      // counted is given back. The floors keep the walk alive; a cap of 0 is covered on its own below.
      const next: Limits = { ...limits }
      switch (rnd(4)) {
        case 0: next.draftsPerMonth = Math.max(1, limits.draftsPerMonth - 1 - rnd(2)); break
        case 1: next.summaryReviewPerMonth = Math.max(1, limits.summaryReviewPerMonth - 1 - rnd(3)); break
        case 2: next.modelSpendCeilingMicroUsd = Math.max(300_000, limits.modelSpendCeilingMicroUsd - 50_000 - rnd(4) * 25_000); break
        default: next.ikSpendCapMicroUsdPerAccount = Math.max(20_000, limits.ikSpendCapMicroUsdPerAccount - 20_000 - rnd(4) * 10_000)
      }
      limits = next
      stats.lowered += 1
    }
    if (rnd(20) === 0) fake.failNextPut()

    touchedRef.record = null
    const account = pick(ACCOUNTS, rnd)
    const month = pick(MONTHS, rnd)
    const kind = rnd(100)
    if (kind < 30) await claimDraft(step, account, month)
    else if (kind < 40) await claimSummary(step, account, month)
    else if (kind < 50) await claimIk(step, account, month)
    else if (kind < 72) await settleStep(step, account, month)
    else if (kind < 82) await releaseStep()
    else if (kind < 88) await repeatStep(step, account, month)
    else if (kind < 96) await boundaryStep(step, account, month)
    else await settleStep(step, account, month)

    await verifyTotals(step)
    const whereTouched = takeTouched()
    if (whereTouched !== null) await verifyRecord(step, whereTouched.account, whereTouched.month)
    if (step % 10 === 0) await verifyAll(step)
  }

  return { failures, stats }
}

// ---------------------------------------------------------------------------------------------------------------

describe('the real ledger against a model of itself', () => {
  it.each([20_301, 20_302, 20_303])(
    'two thousand random steps with seed %i agree step by step, and the invariants hold',
    // Two thousand steps are the point; the budget is wide so a busy machine never calls it a failure.
    { timeout: 60_000 },
    async (seed) => {
      const { failures, stats } = await walk(seed, 2_000)
      if (failures.length > 0) writeLine('[failing steps] ' + failures.join('\n[failing steps] '))
      // The walk really did exercise the rules, in both directions.
      expect(stats.claims).toBeGreaterThan(0)
      expect(stats.admitted).toBeGreaterThan(0)
      expect(stats.refused).toBeGreaterThan(0)
      expect(stats.refusedByQuota).toBeGreaterThan(0)
      expect(stats.refusedByCeiling).toBeGreaterThan(0)
      expect(stats.refusedByIkCap).toBeGreaterThan(0)
      expect(stats.settled).toBeGreaterThan(0)
      expect(stats.released).toBeGreaterThan(0)
      expect(stats.restarts).toBeGreaterThan(0)
      expect(stats.lowered).toBeGreaterThan(0)
      expect(stats.failedWrites).toBeGreaterThan(0)
      expect(stats.atCeiling).toBeGreaterThan(0)
      expect(failures).toEqual([])
    },
  )

  it('a storage write that fails once changes nothing, and the same call works straight after', async () => {
    const fake = fakeNamespace()
    const ledger: UsageLedger = createDoLedger(fake.ns)
    const locked = 'aaaaaaaa-0000-4000-8000-000000000001'
    const second = 'aaaaaaaa-0000-4000-8000-000000000002'

    const first = await ledger.claim(ACCOUNTS[0], MONTHS[0], draft(locked, 100_000), START)
    expect(first.ok).toBe(true)
    if (!first.ok) return

    // The claim is refused by the storage, not by a rule: the money is not held and nothing is counted.
    fake.failNextPut()
    await expect(ledger.claim(ACCOUNTS[0], MONTHS[0], draft(second, 100_000), START)).rejects.toThrow()
    expect(fake.failures()).toBe(1)
    expect(await ledger.totalSpend(MONTHS[0])).toBe(100_000)
    expect(await ledger.getUsage(ACCOUNTS[0], MONTHS[0])).toEqual({
      month: MONTHS[0], draftMatterIds: [locked], summaryReview: 0, ikSpendMicroUsd: 0,
    })

    // The same call then goes through, and the first reservation is untouched by all of it.
    const retried = await ledger.claim(ACCOUNTS[0], MONTHS[0], draft(second, 100_000), START)
    expect(retried.ok).toBe(true)
    if (!retried.ok) return
    await ledger.settle(first.reservation, 40_000)
    expect(await ledger.totalSpend(MONTHS[0])).toBe(140_000)
    const record = await ledger.getUsage(ACCOUNTS[0], MONTHS[0])
    expect([...record.draftMatterIds].sort()).toEqual([locked, second].sort())

    // A settle whose write fails leaves the reservation counted at its full amount, and a retry applies once.
    fake.failNextPut()
    await expect(ledger.settle(retried.reservation, 10_000)).rejects.toThrow()
    expect(fake.failures()).toBe(2)
    expect(await ledger.totalSpend(MONTHS[0])).toBe(140_000)
    await ledger.settle(retried.reservation, 10_000)
    expect(await ledger.totalSpend(MONTHS[0])).toBe(50_000)
  })

  it('limits lowered during a month: money already held stays held, a counted matter still costs no new unit', async () => {
    const fake = fakeNamespace()
    const ledger: UsageLedger = createDoLedger(fake.ns)
    const account = ACCOUNTS[1]
    const month = MONTHS[1]
    const one = 'aaaaaaaa-0000-4000-8000-000000000011'
    const two = 'aaaaaaaa-0000-4000-8000-000000000012'
    const three = 'aaaaaaaa-0000-4000-8000-000000000013'

    const held = await ledger.claim(account, month, draft(one, 400_000), START)
    expect(held.ok).toBe(true)
    if (!held.ok) return
    expect((await ledger.claim(account, month, draft(two, 0), START)).ok).toBe(true)
    expect(await ledger.totalSpend(month)).toBe(400_000)

    // The owner lowers the draft allowance to the two already counted, and the ceiling below what is held.
    const tightened: Limits = { ...START, draftsPerMonth: 2, modelSpendCeilingMicroUsd: 300_000 }
    expect(await ledger.claim(account, month, draft(three, 0), tightened)).toMatchObject({
      ok: false, reason: 'quota_exceeded',
    })
    // A matter already counted is allowed by the quota, and refused by the ceiling it is now past.
    expect(await ledger.claim(account, month, draft(one, 0), tightened)).toMatchObject({
      ok: false, reason: 'spend_ceiling_reached',
    })

    // Releasing the held money makes room again, and the allowance is not reset by the release.
    await ledger.release(held.reservation)
    expect(await ledger.totalSpend(month)).toBe(0)
    expect(await ledger.claim(account, month, draft(three, 300_000), tightened)).toMatchObject({ ok: true, countsNew: true })
    expect(await ledger.claim(account, month, draft(two, 1), tightened)).toMatchObject({
      ok: false, reason: 'spend_ceiling_reached',
    })
    const record = await ledger.getUsage(account, month)
    expect(new Set(record.draftMatterIds).size).toBe(record.draftMatterIds.length)
  })
})
