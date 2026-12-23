// Edge cases of reading allowance period history (readPeriodHist in ledgerPeriod.ts, readPeriodHistory in
// ledgerAdminPeriod.ts and the period-history read through the real Durable Object). Setup copied from
// ledgerPeriod.test.ts, ledgerAdminPeriod.test.ts and ledgerAdminPeriod.do.test.ts. Sample address
// advocate@example.com only; invented ids and amounts.
import { describe, expect, it } from 'vitest'
import { PERIOD_HISTORY_MAX, planOf } from '@arzi/core/period'
import type { DraftPeriodSetting, PeriodRecord, PeriodView } from '@arzi/core/period'
import type { AdminSessionClaim } from './signaturesAdmin'
import { UsageLedgerDO } from './ledgerDo'
import { periodHistKey, periodKey, readPeriodHist } from './ledgerPeriod'
import { readPeriodHistory } from './ledgerAdminPeriod'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const ACC = 'sub-1001'
const EMAIL = 'advocate@example.com'
const ADMIN_EMAIL = 'admin' + '@' + 'example.com'
const DAY = '2030-01-15'

const setting: DraftPeriodSetting = {
  rule: 'on', microUsd: 2_000_000, drafts: 5, days: 30, autoRenew: false,
  perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 6_000_000, draftsPerDay: 10,
}

function rec(n: number, over: Partial<PeriodRecord> = {}): PeriodRecord {
  return {
    v: 1, n, startMs: NOW - 10_000, enforced: true, plan: planOf(setting, undefined),
    reservedMicroUsd: 0, settledMicroUsd: 0, calls: 0, drafts: 0, draftIds: [], open: {}, docs: {},
    hour: { startMs: NOW - 10_000, microUsd: 0 }, day: { day: DAY, microUsd: 0, drafts: 0 },
    papers: {}, usedDays: 0, lastUsedDay: null, endedMs: null, endedBy: null, ...over,
  }
}

const hist = (n: number, over: Partial<PeriodRecord> = {}): PeriodRecord =>
  rec(n, { endedMs: NOW - 1000 * (100 - n), endedBy: 'renewed', renewedBy: 'admin', ...over })

describe('readPeriodHist on a damaged history record', () => {
  it('bad JSON (a raw string or an array with no field shape) throws unreadable naming the key', () => {
    const key = periodHistKey(ACC, 1)
    for (const bad of ['{"v":1,', [], null, 'not json']) {
      const values = new Map<string, unknown>([[key, bad]])
      expect(() => readPeriodHist(values, ACC, 1), String(bad)).toThrow(`usage ledger storage is unreadable: ${key}`)
    }
  })

  it('negative or non-integer counts throw unreadable, including inside a paper tally', () => {
    const key = periodHistKey(ACC, 1)
    const damaged: Partial<PeriodRecord>[] = [
      { drafts: -1 },
      { drafts: 1.5 },
      { calls: -2 },
      { calls: 2.5 },
      { usedDays: 0.5 },
      { settledMicroUsd: -1 },
      { reservedMicroUsd: 3.5 },
      { papers: { petition: { calls: 1, microUsd: 10, drafts: -1 } } },
      { papers: { petition: { calls: 1.5, microUsd: 10, drafts: 1 } } },
      { day: { day: DAY, microUsd: 0, drafts: -1 } },
    ]
    for (const over of damaged) {
      const values = new Map<string, unknown>([[key, rec(1, over)]])
      expect(() => readPeriodHist(values, ACC, 1), JSON.stringify(over)).toThrow(/unreadable/)
    }
  })

  it('paper totals above drafts are returned unchanged: the repair runs only when it is safe', () => {
    // readRecord checks every paper tally field is a non-negative safe integer. The repair guard runs only when
    // it is safe: papers fall short of record.drafts, the sums are safe, record.drafts equals the distinct draft
    // id count and settledMicroUsd equals the paper tallies. A record whose papers exceed drafts fails that guard
    // and is returned unchanged as stored, so the reader echoes the stored figures and never invents or
    // recomputes counts from the papers.
    const record = rec(1, {
      drafts: 1,
      settledMicroUsd: 150,
      papers: { petition: { calls: 2, microUsd: 150, drafts: 5 } },
      endedMs: NOW - 1000, endedBy: 'renewed',
    })
    const values = new Map<string, unknown>([[periodHistKey(ACC, 1), record]])
    const read = readPeriodHist(values, ACC, 1)
    expect(read).not.toBeNull()
    expect(read).toMatchObject({ drafts: 1, settledMicroUsd: 150, papers: { petition: { calls: 2, microUsd: 150, drafts: 5 } } })
    const view = readPeriodHistory([[periodHistKey(ACC, 1), record]], ACC)[0] as PeriodView
    expect(view).toMatchObject({ n: 1, drafts: 1, settledMicroUsd: 150, spentMicroUsd: 150 })
  })
})

describe('readPeriodHistory edge cases', () => {
  it('skips damaged month records and reports the readable ones with their stored figures', () => {
    const entries: [string, unknown][] = [
      [periodHistKey(ACC, 1), hist(1, { drafts: 2, settledMicroUsd: 200 })],
      [periodHistKey(ACC, 2), '{bad json'],
      [periodHistKey(ACC, 3), hist(3, { drafts: -1 })],
      [periodHistKey(ACC, 4), hist(4, { calls: 1.5 })],
      [periodHistKey(ACC, 5), hist(5, { papers: { petition: { calls: 1, microUsd: 10, drafts: 2.5 } } })],
      [periodHistKey(ACC, 6), hist(6, { drafts: 4, settledMicroUsd: 400 })],
    ]
    // The same damaged rows throw unreadable when read by key.
    expect(() => readPeriodHist(new Map([[periodHistKey(ACC, 2), '{bad json']]), ACC, 2)).toThrow(/unreadable/)
    expect(() => readPeriodHist(new Map([[periodHistKey(ACC, 3), hist(3, { drafts: -1 })]]), ACC, 3)).toThrow(/unreadable/)
    expect(() => readPeriodHist(new Map([[periodHistKey(ACC, 4), hist(4, { calls: 1.5 })]]), ACC, 4)).toThrow(/unreadable/)
    // The list skips them, never throws and never invents counts for the skipped rows.
    const periods = readPeriodHistory(entries, ACC)
    expect(periods.map((p) => p.n)).toEqual([6, 1])
    expect(periods[0]).toMatchObject({ n: 6, drafts: 4, settledMicroUsd: 400, spentMicroUsd: 400 })
    expect(periods[1]).toMatchObject({ n: 1, drafts: 2, settledMicroUsd: 200, spentMicroUsd: 200 })
  })

  it('an empty history is an empty list, with or without a current period and other accounts', () => {
    expect(readPeriodHistory([], ACC)).toEqual([])
    expect(readPeriodHistory([[periodKey(ACC), rec(1)]], ACC)).toEqual([])
    expect(readPeriodHistory([[periodHistKey('other', 1), hist(1)]], ACC)).toEqual([])
  })

  it('orders the months newest first by period number', () => {
    const entries: [string, unknown][] = [2, 5, 1, 4, 3].map((n): [string, unknown] => [periodHistKey(ACC, n), hist(n)])
    expect(readPeriodHistory(entries, ACC).map((p) => p.n)).toEqual([5, 4, 3, 2, 1])
  })

  it('returns at most PERIOD_HISTORY_MAX rows, the newest ones', () => {
    expect(PERIOD_HISTORY_MAX).toBe(120)
    const entries: [string, unknown][] = []
    for (let n = 1; n <= PERIOD_HISTORY_MAX + 10; n += 1) entries.push([periodHistKey(ACC, n), hist(n)])
    const periods = readPeriodHistory(entries, ACC)
    expect(periods).toHaveLength(PERIOD_HISTORY_MAX)
    expect(periods[0]?.n).toBe(PERIOD_HISTORY_MAX + 10)
    expect(periods[periods.length - 1]?.n).toBe(11)
    expect(periods.map((p) => p.n)).toEqual(
      Array.from({ length: PERIOD_HISTORY_MAX }, (_, i) => PERIOD_HISTORY_MAX + 10 - i),
    )
    // Exactly the maximum is kept as it is.
    const exact = entries.slice(0, PERIOD_HISTORY_MAX)
    expect(readPeriodHistory(exact, ACC)).toHaveLength(PERIOD_HISTORY_MAX)
  })

  it('two months with the same id are both reported with the stored id (no suffix cross-check, no dedupe)', () => {
    // A record stored under :2 whose own n is 3 reads back with n 3 (readRecord never compares raw.n with the
    // key suffix), so two rows can carry the same displayed id. Nothing is recomputed or dropped.
    const sameRecordId: [string, unknown][] = [
      [periodHistKey(ACC, 2), hist(3, { drafts: 1 })],
      [periodHistKey(ACC, 3), hist(3, { drafts: 2 })],
    ]
    expect(readPeriodHist(new Map(sameRecordId), ACC, 2)?.n).toBe(3)
    const views = readPeriodHistory(sameRecordId, ACC)
    expect(views).toHaveLength(2)
    expect(views.map((p) => p.n)).toEqual([3, 3])
    expect(views.map((p) => p.drafts)).toEqual([2, 1])
    // Duplicate key entries in the list are not deduped (the loop walks entries, not the Map): both are shown.
    const duplicateKey: [string, unknown][] = [
      [periodHistKey(ACC, 2), hist(2, { drafts: 1 })],
      [periodHistKey(ACC, 2), hist(2, { drafts: 2 })],
    ]
    expect(readPeriodHistory(duplicateKey, ACC).map((p) => p.drafts)).toEqual([1, 2])
  })
})

// The period-history read through the real DO, setup copied from ledgerAdminPeriod.do.test.ts.
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}

function fakeStorage(data: Map<string, unknown>) {
  let alarm: number | null = null
  return {
    async get(keys: string | string[]) {
      const out = new Map<string, unknown>()
      for (const k of Array.isArray(keys) ? keys : [keys]) if (data.has(k)) out.set(k, structuredClone(data.get(k)))
      return out
    },
    async put(entries: Record<string, unknown>) {
      for (const [k, v] of Object.entries(entries)) data.set(k, structuredClone(v))
    },
    async delete(keys: string | string[]) {
      for (const k of Array.isArray(keys) ? keys : [keys]) data.delete(k)
      return 0
    },
    async list(opts: { prefix: string; limit?: number; startAfter?: string }) {
      const keys = [...data.keys()].filter((k) => k.startsWith(opts.prefix)
        && (opts.startAfter === undefined || k > opts.startAfter)).sort().slice(0, opts.limit ?? Infinity)
      return new Map(keys.map((k) => [k, structuredClone(data.get(k))]))
    },
    async getAlarm() { return alarm },
    async setAlarm(atMs: number) { alarm = atMs },
  }
}

function makeDo(data: Map<string, unknown>) {
  const object = new UsageLedgerDO({ storage: fakeStorage(data) } as unknown as DurableObjectState, {})
  const fetchOp = (op: unknown) => object.fetch(new Request('https://ledger.invalid/', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(op),
  }))
  const post = async <R>(op: unknown): Promise<R> => {
    const res = await fetchOp(op)
    expect(res.status).toBe(200)
    return ((await res.json()) as { result: R }).result
  }
  return { fetchOp, post }
}

const historyRead = () => ({
  op: 'adminLaterRead', session, nowMs: NOW, read: { view: 'periodHistory', email: EMAIL, account: ACC },
})

describe('period-history through the real DO, edge cases', () => {
  it('skips a damaged stored history row and returns the readable rows newest first', async () => {
    const data = new Map<string, unknown>([
      [periodHistKey(ACC, 1), hist(1, { drafts: 1 })],
      [periodHistKey(ACC, 2), { damaged: true }],
      [periodHistKey(ACC, 3), '{bad json'],
      [periodHistKey(ACC, 4), hist(4, { drafts: 4 })],
    ])
    const { post } = makeDo(data)
    const read = await post<{ ok: boolean; value: { email: string; periods: PeriodView[] } }>(historyRead())
    expect(read.ok).toBe(true)
    expect(read.value.periods.map((p) => p.n)).toEqual([4, 1])
    expect(read.value.periods.map((p) => p.drafts)).toEqual([4, 1])
  })

  it('an account with no stored history answers an empty list', async () => {
    const { post } = makeDo(new Map<string, unknown>())
    const read = await post<{ ok: boolean; value: { email: string; periods: PeriodView[] } }>(historyRead())
    expect(read.ok).toBe(true)
    expect(read.value).toEqual({ email: EMAIL, periods: [] })
  })
})

describe('a claim with the current period missing through the real DO', () => {
  it('numbers the new period after the highest stored history row', async () => {
    const data = new Map<string, unknown>([
      [periodHistKey(ACC, 1), hist(1)],
      [periodHistKey(ACC, 2), hist(2)],
      [periodHistKey(ACC, 3), hist(3)],
    ])
    const { post } = makeDo(data)
    const limits = {
      draftsPerMonth: 2, summaryReviewPerMonth: 2, pagesPerDocument: 40, followUpsPerDocument: 2,
      followUpWarnRemaining: 1, modelSpendCeilingMicroUsd: 10_000, ikSpendCapMicroUsdPerAccount: 5_000,
      ikSpendCapMicroUsdTotal: 12_000, draftPeriod: { rule: 'on', ...setting },
    }
    const result = await post<{ ok: boolean; reservation?: { period?: number } }>({
      op: 'claim', account: ACC, month: '2030-01',
      need: { kind: 'draft', matterId: '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e01', maxCostMicroUsd: 100 },
      limits, reservationId: 'res-1', nowMs: NOW,
    })
    expect(result.ok).toBe(true)
    expect(result.reservation?.period).toBe(4)
    expect((data.get(periodKey(ACC)) as PeriodRecord).n).toBe(4)
  })
})
