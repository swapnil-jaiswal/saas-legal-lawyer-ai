// PLAN3 piece B5: the admin acts of drafting periods (ledgerAdminPeriod.ts) and their registration in
// ledgerAdminLater.ts, ledgerAdmin.ts and ledgerAdminGate.ts. Pure unit tests: values in, writes out; sample address
// advocate@example.com only; invented values.
import { describe, expect, it } from 'vitest'
import type { Limits } from '@arzi/core/types'
import type { DictationLimits } from '@arzi/core/apiDictation'
import { planOf } from '@arzi/core/period'
import type { DraftPeriodSetting, PeriodPlan, PeriodRecord } from '@arzi/core/period'
import type { AdminAct, AdminSessionClaim } from './signaturesAdmin'
import type { AdminLaterOp, AdminLaterResults } from './signaturesAdminLater'
import { applyAdminOp } from './ledgerAdmin'
import { adminLaterKeys, applyAdminLaterOp } from './ledgerAdminLater'
import { advPlanKey } from './ledgerAdvPlan'
import { periodHistKey, periodKey, periodOnClaim, periodOnSettle } from './ledgerPeriod'
import { applyRenew, applySetAdvocatePlan, closeMoreRequest, readPeriodHistory, renewKeys } from './ledgerAdminPeriod'

const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const ACC = 'sub-1001'
const EMAIL = 'advocate@example.com'
const ADMIN_EMAIL = 'admin' + '@' + 'example.com'
const MONTH = '2030-01'
const DAY = '2030-01-15'
const ID = (n: number) => `0f0e0d0c-0b0a-4908-8706-0504030201${String(n).padStart(2, '0')}`

const setting: DraftPeriodSetting = {
  rule: 'on', microUsd: 2_000_000, drafts: 5, days: 30, autoRenew: false,
  perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 6_000_000, draftsPerDay: 10,
}
const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 600_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}
const dictationLimits: DictationLimits = { secondsPerDayPerAccount: 600, secondsPerDayTotal: 3600 }
const adminLimits = { month: MONTH, day: DAY, limits, dictationLimits }
const session: AdminSessionClaim = {
  email: ADMIN_EMAIL, sub: 'sub-admin', nonceHash: 'hash-1', tokenHash: 'token-1',
  iatSec: Math.floor(NOW / 1000), expMs: NOW + 3_600_000, issuedAtMs: NOW, pinSub: false,
}
const advocate = { email: EMAIL, account: ACC, allowed: true, bound: true }

function rec(n: number, over: Partial<PeriodRecord> = {}): PeriodRecord {
  return {
    v: 1, n, startMs: NOW - 10_000, enforced: true, plan: planOf(setting, undefined),
    reservedMicroUsd: 0, settledMicroUsd: 0, calls: 0, drafts: 0, draftIds: [], open: {}, docs: {},
    hour: { startMs: NOW - 10_000, microUsd: 0 }, day: { day: DAY, microUsd: 0, drafts: 0 },
    papers: {}, usedDays: 0, lastUsedDay: null, endedMs: null, endedBy: null, ...over,
  }
}

function store() {
  const data = new Map<string, unknown>()
  const run = <O extends AdminLaterOp>(op: O): AdminLaterResults[O['op']] => {
    const first = new Map<string, unknown>()
    for (const key of adminLaterKeys(op)) if (data.has(key)) first.set(key, data.get(key))
    const values = new Map(first)
    for (const key of adminLaterKeys(op, first)) if (data.has(key)) values.set(key, data.get(key))
    const applied = applyAdminLaterOp(values, op)
    for (const [key, value] of applied.writes) if (value === null) data.delete(key); else data.set(key, value)
    return applied.result
  }
  const auditRows = () => [...data].filter(([key]) => key.startsWith('audit:')).map(([, value]) => value)
  return { data, run, auditRows }
}

const laterAct = (idempotencyId: string, act: Extract<AdminLaterOp, { op: 'adminLaterAct' }>['act']) =>
  ({ op: 'adminLaterAct', session, nowMs: NOW, idempotencyId, bodyHash: 'h-' + idempotencyId, act }) as const

describe('applyRenew', () => {
  it('moves the running period to history as renewed, starts n + 1 with the changed plan, closes the request', () => {
    const values = new Map<string, unknown>([
      [periodKey(ACC), rec(1, { settledMicroUsd: 900 })],
      [`moreReq:${ACC}`, { v: 1, askedMs: NOW - 1000, limit: null, note: 'Please more.', state: 'open' }],
    ])
    const out = applyRenew(values, ACC, { seenN: 1, plan: { drafts: 7 } }, setting, NOW)
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(out.before?.n).toBe(1)
    expect(out.after.n).toBe(2)
    expect(out.after.plan).toEqual({ ...planOf(setting, undefined), drafts: 7 })
    expect(out.after.startMs).toBe(NOW)
    const hist = out.writes.get(periodHistKey(ACC, 1)) as PeriodRecord
    expect(hist).toMatchObject({ n: 1, endedMs: NOW, endedBy: 'renewed' })
    const next = out.writes.get(periodKey(ACC)) as PeriodRecord
    expect(next).toMatchObject({ n: 2, reservedMicroUsd: 0, settledMicroUsd: 0, endedBy: null })
    expect((out.writes.get(`moreReq:${ACC}`) as { state: string }).state).toBe('done')
    expect(out.deletes).toEqual([])
  })

  it('save: true keeps the plan change as the advocate\'s own values', () => {
    const values = new Map<string, unknown>([[periodKey(ACC), rec(1)]])
    const out = applyRenew(values, ACC, { seenN: 1, plan: { drafts: 8 }, save: true }, setting, NOW)
    if (!out.ok) throw new Error('renew refused')
    expect(out.writes.get(advPlanKey(ACC))).toEqual({ v: 1, drafts: 8 })
  })

  it('a plan whose microUsd, drafts and days are all 0 is bad_request and writes nothing', () => {
    const values = new Map<string, unknown>([[periodKey(ACC), rec(1)]])
    const out = applyRenew(values, ACC, { seenN: 1, plan: { microUsd: 0, drafts: 0, days: 0 } }, setting, NOW)
    expect(out).toEqual({ ok: false, reason: 'bad_request' })
  })

  it('with no running period starts n = 1 (or the next history number) and before is null', () => {
    const empty = new Map<string, unknown>()
    const first = applyRenew(empty, ACC, { seenN: 0 }, setting, NOW)
    expect(first.ok && first.before === null && first.after.n === 1).toBe(true)
    const withHistory = new Map<string, unknown>([[periodHistKey(ACC, 4), rec(4)]])
    const out = applyRenew(withHistory, ACC, { seenN: 0 }, setting, NOW)
    expect(out.ok && out.after.n === 5 && out.before === null).toBe(true)
  })

  it('the 121st history row deletes the oldest (the row kept at the max)', () => {
    const values = new Map<string, unknown>()
    for (let n = 1; n <= 120; n += 1) values.set(periodHistKey(ACC, n), rec(n, { endedMs: NOW - 1, endedBy: 'renewed' }))
    values.set(periodKey(ACC), rec(121))
    const out = applyRenew(values, ACC, { seenN: 121 }, setting, NOW)
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(out.deletes).toEqual([periodHistKey(ACC, 1)])
    expect(out.after.n).toBe(122)
    // The Durable Object fetches only the candidate row named by renewKeys.
    const sparse = new Map<string, unknown>([
      [periodKey(ACC), rec(121)],
      [periodHistKey(ACC, 1), rec(1)],
    ])
    expect(renewKeys(sparse, ACC)).toContain(periodHistKey(ACC, 1))
    const sparseOut = applyRenew(sparse, ACC, { seenN: 121 }, setting, NOW)
    expect(sparseOut.ok && sparseOut.deletes.includes(periodHistKey(ACC, 1))).toBe(true)
  })
})

describe('applySetAdvocatePlan', () => {
  it('delegates to setAdvPlan with plan defaults; a fully zero period plan is bad_request', () => {
    const values = new Map<string, unknown>([[advPlanKey(ACC), { v: 1, drafts: 4 }]])
    const ok = applySetAdvocatePlan(values, ACC, { drafts: 9 }, setting)
    expect(ok.ok).toBe(true)
    if (ok.ok) {
      expect(ok.before).toEqual({ drafts: 4 })
      expect(ok.after).toEqual({ drafts: 9 })
      expect(ok.writes.get(advPlanKey(ACC))).toEqual({ v: 1, drafts: 9 })
    }
    expect(applySetAdvocatePlan(values, ACC, { microUsd: 0, drafts: 0, days: 0 }, setting))
      .toEqual({ ok: false, reason: 'bad_request' })
    // null returns a field to the default (the setting).
    const back = applySetAdvocatePlan(values, ACC, { drafts: null }, setting)
    expect(back.ok && back.after).toEqual({})
  })
})

describe('planChangeOk bounds (PERIOD_BOUNDS)', () => {
  it('a direct renewal with a value over a bound or under 1 is bad_request and writes nothing', () => {
    const values = new Map<string, unknown>([[periodKey(ACC), rec(1)]])
    for (const plan of [{ drafts: 1001 }, { days: 367 }, { draftsPerDay: 1001 }, { microUsd: -1 }, { days: 1.5 }]) {
      expect(applyRenew(values, ACC, { seenN: 1, plan: plan as Partial<PeriodPlan> }, setting, NOW))
        .toEqual({ ok: false, reason: 'bad_request' })
    }
    // 0 (no limit of that kind) and the exact bounds are accepted.
    for (const plan of [{ drafts: 0 }, { drafts: 1000 }, { days: 366 }, { microUsd: 1 }]) {
      expect(applyRenew(values, ACC, { seenN: 1, plan: plan as Partial<PeriodPlan> }, setting, NOW).ok).toBe(true)
    }
  })
})

describe('PeriodView renewedBy and own', () => {
  it('a renewed period carries renewedBy admin, a running one null; own lists only the advPlan record fields', () => {
    const values = new Map<string, unknown>([
      [periodKey(ACC), rec(1)],
      [advPlanKey(ACC), { v: 1, drafts: 4, autoRenew: true }],
    ])
    const out = applyRenew(values, ACC, { seenN: 1 }, setting, NOW)
    if (!out.ok) throw new Error('renew refused')
    expect(out.before).toMatchObject({ n: 1, renewedBy: null, own: ['drafts', 'autoRenew'] })
    expect(out.after).toMatchObject({ n: 2, renewedBy: null, own: ['drafts', 'autoRenew'] })
    // The DO reads the advPlan key beside the history rows (periodHistoryKeys); here as the stored values hold it.
    const histEntries = [...out.writes, [advPlanKey(ACC), values.get(advPlanKey(ACC))]] as [string, unknown][]
    const periods = readPeriodHistory(histEntries, ACC)
    expect(periods[0]).toMatchObject({ n: 1, endedBy: 'renewed', endedMs: NOW, renewedBy: 'admin', own: ['drafts', 'autoRenew'] })
    // A saved plan change updates the own list of the new period; a value equal to the default is still own.
    const saved = applyRenew(new Map([[periodKey(ACC), rec(1)]]), ACC, { seenN: 1, plan: { drafts: 5, days: 30 }, save: true }, setting, NOW)
    if (!saved.ok) throw new Error('renew refused')
    expect(saved.after.own).toEqual(['drafts', 'days'])
    // No advPlan record: the list is empty; a damaged one does not hide the history rows.
    const histOnly = histEntries.filter(([key]) => key.startsWith('periodHist:'))
    expect(readPeriodHistory(histOnly, ACC)[0]?.own).toEqual([])
    const damaged = readPeriodHistory([[periodHistKey(ACC, 1), rec(1, { endedMs: NOW, endedBy: 'renewed', renewedBy: 'admin' })],
      [advPlanKey(ACC), { v: 1, drafts: 'many' }]], ACC)
    expect(damaged).toHaveLength(1)
    expect(damaged[0]).toMatchObject({ renewedBy: 'admin', own: [] })
  })
})

describe('readPeriodHistory', () => {
  it('newest first and damaged rows are skipped', () => {
    const entries: [string, unknown][] = [
      [periodHistKey(ACC, 1), rec(1, { endedMs: NOW - 3000, endedBy: 'renewed' })],
      [periodHistKey(ACC, 2), { damaged: true }],
      [periodHistKey(ACC, 3), rec(3, { endedMs: NOW - 1000, endedBy: 'renewed' })],
      [periodHistKey('other', 4), rec(4)],
      [periodKey(ACC), rec(4)],
    ]
    const periods = readPeriodHistory(entries, ACC)
    expect(periods.map((p) => p.n)).toEqual([3, 1])
  })

  it('says a damaged current period (unreadable) while a missing one still lists the rows', () => {
    const rows: [string, unknown][] = [
      [periodKey(ACC), { damaged: true }],
      [periodHistKey(ACC, 1), rec(1, { endedMs: NOW - 1000, endedBy: 'renewed' })],
    ]
    expect(() => readPeriodHistory(rows, ACC)).toThrow(/unreadable/)
    expect(readPeriodHistory(rows.slice(1), ACC).map((p) => p.n)).toEqual([1])
  })
})

describe('a damaged request for more', () => {
  const damaged = new Map<string, unknown>([
    [periodKey(ACC), rec(1)],
    [`moreReq:${ACC}`, { v: 1, askedMs: 1, note: 'x', state: 'open' }],
  ])

  it('closeMoreRequest and renew treat it as ledgerMoreReq.closeRequest does: unreadable, never none', () => {
    expect(() => closeMoreRequest(damaged, ACC)).toThrow(/unreadable/)
    expect(() => applyRenew(damaged, ACC, { seenN: 1 }, setting, NOW)).toThrow(/unreadable/)
  })
})

describe('the renew-period act through ledgerAdminLater', () => {
  it('a repeat with the same id answers the first answer and writes no second audit row', () => {
    const s = store()
    s.data.set(periodKey(ACC), rec(1, { settledMicroUsd: 500 }))
    const act: Extract<AdminLaterOp, { op: 'adminLaterAct' }>['act'] = {
      act: 'renewPeriod', advocate, seenN: 1, setting,
    }
    const first = s.run(laterAct(ID(1), act))
    expect(first).toMatchObject({ ok: true, value: { result: 'applied', before: { n: 1 }, after: { n: 2 } } })
    expect(s.auditRows()).toHaveLength(1)
    expect(s.auditRows()[0]).toMatchObject({
      action: 'renew-period', by: ADMIN_EMAIL, email: EMAIL, amount: 2, service: null, kind: null, paused: null,
    })
    const second = s.run(laterAct(ID(1), act))
    expect(second).toMatchObject({ ok: true, value: { result: 'repeat', before: { n: 1 }, after: { n: 2 } } })
    expect(s.auditRows()).toHaveLength(1)
    expect((s.data.get(periodKey(ACC)) as PeriodRecord).n).toBe(2)
  })

  it('set-advocate-plan stores the own values and audits the email only', () => {
    const s = store()
    const res = s.run(laterAct(ID(2), {
      act: 'setAdvocatePlan', email: EMAIL, account: ACC, change: { drafts: 12 }, setting,
    }))
    expect(res).toMatchObject({ ok: true, value: { result: 'applied', before: {}, after: { drafts: 12 } } })
    expect(s.data.get(advPlanKey(ACC))).toEqual({ v: 1, drafts: 12 })
    expect(s.auditRows()[0]).toMatchObject({ action: 'set-advocate-plan', email: EMAIL, amount: null })
  })

  it('a damaged advPlan throws (never read as no own values)', () => {
    const s = store()
    s.data.set(advPlanKey(ACC), { v: 1, drafts: 'many' })
    expect(() => s.run(laterAct(ID(3), {
      act: 'setAdvocatePlan', email: EMAIL, account: ACC, change: { drafts: 12 }, setting,
    }))).toThrow(/unreadable/)
  })
})

describe('ledgerAdmin registration: remove ok and give-bonus drafts', () => {
  const removeAct = (id: number, token: string) => ({
    act: 'allowFinish', change: 'remove', email: EMAIL, outcome: 'ok', token,
  }) as unknown as AdminAct
  const removeValues = (id: number, token: string, period: PeriodRecord, nowMs: number) => new Map<string, unknown>([
    [`adminDone:${ID(id)}`, {
      response: { result: 'applied', before: true, after: false }, kvStep: 'delete', outcome: 'started',
      atMs: nowMs, bodyHash: 'h-rm-' + id, seq: id, account: ACC,
    }],
    [`adminAllowBusy:${EMAIL}`, { idempotencyId: ID(id), seq: id, atMs: nowMs, token }],
    [periodKey(ACC), period],
    [advPlanKey(ACC), { v: 1, drafts: 6 }],
    ['auditSeq', 0],
  ])
  const applyWrites = (values: Map<string, unknown>, writes: Map<string, unknown>) => {
    for (const [key, value] of writes) if (value === null) values.delete(key); else values.set(key, value)
  }

  it('allow-remove ok leaves the current record under period:<account> ended removed and keeps advPlan', () => {
    const values = removeValues(10, 'tok-1', rec(1, { settledMicroUsd: 1000 }), NOW)
    const out = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 1000, idempotencyId: ID(10), bodyHash: 'h-rm-10', act: removeAct(10, 'tok-1'),
    })
    expect(out.result).toMatchObject({ ok: true })
    // No history row yet: the record stays current, ended 'removed', and a late settle still finds it.
    expect([...out.writes.keys()].some((key) => key.startsWith('periodHist:'))).toBe(false)
    const current = out.writes.get(periodKey(ACC)) as PeriodRecord
    expect(current).toMatchObject({ n: 1, endedBy: 'removed', endedMs: NOW + 1000, settledMicroUsd: 1000 })
    expect(out.writes.has(advPlanKey(ACC))).toBe(false)
    applyWrites(values, out.writes)
    expect(readPeriodOrNull(values)).toMatchObject({ n: 1, endedBy: 'removed', endedMs: NOW + 1000 })
  })

  it('two removals in a row keep the first endedMs and write no history row', () => {
    const values = new Map<string, unknown>([['auditSeq', 0]])
    const first = removeValues(10, 'tok-1', rec(1, { settledMicroUsd: 1000 }), NOW)
    for (const [key, value] of first) if (key !== 'auditSeq') values.set(key, value)
    const out1 = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 1000, idempotencyId: ID(10), bodyHash: 'h-rm-10', act: removeAct(10, 'tok-1'),
    })
    applyWrites(values, out1.writes)
    const ended = values.get(periodKey(ACC)) as PeriodRecord
    expect(ended).toMatchObject({ endedBy: 'removed', endedMs: NOW + 1000 })
    values.set(`adminDone:${ID(12)}`, {
      response: { result: 'applied', before: true, after: false }, kvStep: 'delete', outcome: 'started',
      atMs: NOW + 4000, bodyHash: 'h-rm-12', seq: 12, account: ACC,
    })
    values.set(`adminAllowBusy:${EMAIL}`, { idempotencyId: ID(12), seq: 12, atMs: NOW + 4000, token: 'tok-2' })
    const out2 = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 5000, idempotencyId: ID(12), bodyHash: 'h-rm-12', act: removeAct(12, 'tok-2'),
    })
    expect(out2.result).toMatchObject({ ok: true })
    expect(out2.writes.has(periodKey(ACC))).toBe(false)
    expect([...out2.writes.keys()].some((key) => key.startsWith('periodHist:'))).toBe(false)
    expect(values.get(periodKey(ACC))).toMatchObject({ endedBy: 'removed', endedMs: NOW + 1000 })
  })

  it('remove, add, claim: history keeps the removed n, late settle of the old period lands in it', () => {
    const values = new Map<string, unknown>([['auditSeq', 0]])
    const first = removeValues(10, 'tok-1', rec(1, { settledMicroUsd: 1000 }), NOW)
    for (const [key, value] of first) if (key !== 'auditSeq') values.set(key, value)
    const out = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW + 1000, idempotencyId: ID(10), bodyHash: 'h-rm-10', act: removeAct(10, 'tok-1'),
    })
    applyWrites(values, out.writes)
    // Re-added: the next draft claim under rule on moves the removed record to history 1 and starts 2.
    const onLimits: Limits = { ...limits, draftPeriod: { rule: 'on', ...setting } }
    const claim = periodOnClaim(values, ACC, { matterId: 'm-1', paper: 'petition', max: 100 }, onLimits, NOW + 2000)
    expect(claim.n).toBe(2)
    applyWrites(values, claim.writes)
    expect(values.get(periodHistKey(ACC, 1))).toMatchObject({ n: 1, endedBy: 'removed', endedMs: NOW + 1000 })
    expect(values.get(periodKey(ACC))).toMatchObject({ n: 2, endedMs: null })
    // A late settle of a call claimed in period 1 still finds history 1.
    const settled = periodOnSettle(values, { account: ACC, period: 1, paper: 'petition', microUsd: 100, matterId: 'm-old' }, 80, false, NOW + 3000)
    const hist = settled.get(periodHistKey(ACC, 1)) as PeriodRecord
    expect(hist.settledMicroUsd).toBe(1080)
    expect((values.get(periodKey(ACC)) as PeriodRecord).settledMicroUsd).toBe(0)
  })

  it('renew after removal keeps endedBy removed and writes renewedBy admin', () => {
    const removed = rec(3, { endedMs: NOW - 500, endedBy: 'removed', settledMicroUsd: 500 })
    const values = new Map<string, unknown>([[periodKey(ACC), removed]])
    const out = applyRenew(values, ACC, { seenN: 3 }, setting, NOW)
    if (!out.ok) throw new Error('renew refused')
    expect(out.after.n).toBe(4)
    const hist = out.writes.get(periodHistKey(ACC, 3)) as PeriodRecord
    expect(hist).toMatchObject({ n: 3, endedBy: 'removed', endedMs: NOW - 500, renewedBy: 'admin' })
    // A running period renewed by the admin ends 'renewed'.
    const live = new Map<string, unknown>([[periodKey(ACC), rec(1)]])
    const renewed = applyRenew(live, ACC, { seenN: 1 }, setting, NOW)
    if (!renewed.ok) throw new Error('renew refused')
    expect(renewed.writes.get(periodHistKey(ACC, 1))).toMatchObject({ endedBy: 'renewed', renewedBy: 'admin' })
  })

  it('give-bonus of drafts raises the current period\'s drafts', () => {
    const values = new Map<string, unknown>([
      [periodKey(ACC), rec(1, { plan: { ...planOf(setting, undefined), drafts: 5 } })],
      ['auditSeq', 0],
    ])
    const act = {
      act: 'giveBonus', advocate, kind: 'drafts', amount: 2, ...adminLimits,
    } as unknown as AdminAct
    const out = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW, idempotencyId: ID(11), bodyHash: 'h-bonus', act,
    })
    expect(out.result).toMatchObject({ ok: true })
    const period = out.writes.get(periodKey(ACC)) as PeriodRecord
    expect(period.plan.drafts).toBe(7)
  })

  it('give-bonus of drafts leaves a period with no draft limit (0) at 0', () => {
    const values = new Map<string, unknown>([
      [periodKey(ACC), rec(1, { plan: { ...planOf(setting, undefined), drafts: 0 } })],
      ['auditSeq', 0],
    ])
    const act = {
      act: 'giveBonus', advocate, kind: 'drafts', amount: 2, ...adminLimits,
    } as unknown as AdminAct
    const out = applyAdminOp(values, {
      op: 'adminAct', session, nowMs: NOW, idempotencyId: ID(13), bodyHash: 'h-bonus-2', act,
    })
    expect(out.result).toMatchObject({ ok: true })
    expect(out.writes.has(periodKey(ACC))).toBe(false)
  })
})

const readPeriodOrNull = (values: ReadonlyMap<string, unknown>): PeriodRecord | null =>
  (values.get(periodKey(ACC)) as PeriodRecord | undefined) ?? null

describe('reset-counter', () => {
  it('clears the counter and keeps the period money', () => {
    const s = store()
    s.data.set(periodKey(ACC), rec(1, { settledMicroUsd: 9000 }))
    s.data.set(`throttle:${ACC}`, {
      day: DAY, dayMicroUsd: 500, dayDrafts: 1, dayDraftIds: ['m-1'],
      slots: [{ atMs: Math.floor(NOW / 300_000) * 300_000, microUsd: 500 }],
    })
    const res = s.run(laterAct(ID(20), { act: 'resetCounter', email: EMAIL, account: ACC, counter: 'day_dollars' }))
    expect(res).toMatchObject({ ok: true, value: { result: 'applied', before: 500, after: 0 } })
    const throttle = s.data.get(`throttle:${ACC}`) as { dayMicroUsd: number }
    expect(throttle.dayMicroUsd).toBe(0)
    expect((s.data.get(periodKey(ACC)) as PeriodRecord).settledMicroUsd).toBe(9000)
  })
})

describe('renewal seenN (one renewal never happens twice)', () => {
  it('refuses a seenN that is not the stored n, nothing written; a closed or removed one still has its n', () => {
    const values = new Map<string, unknown>([[periodKey(ACC), rec(1)]])
    expect(applyRenew(values, ACC, { seenN: 0 }, setting, NOW)).toEqual({ ok: false, reason: 'allowance_changed' })
    expect(applyRenew(values, ACC, { seenN: 2 }, setting, NOW)).toEqual({ ok: false, reason: 'allowance_changed' })
    expect(applyRenew(values, ACC, { seenN: 1 }, setting, NOW).ok).toBe(true)
    const removed = new Map<string, unknown>([[periodKey(ACC), rec(3, { endedMs: NOW - 500, endedBy: 'removed' })]])
    expect(applyRenew(removed, ACC, { seenN: 2 }, setting, NOW)).toEqual({ ok: false, reason: 'allowance_changed' })
    expect(applyRenew(removed, ACC, { seenN: 3 }, setting, NOW).ok).toBe(true)
    // No stored period: the page's number is 0, 1 is refused.
    expect(applyRenew(new Map(), ACC, { seenN: 1 }, setting, NOW)).toEqual({ ok: false, reason: 'allowance_changed' })
    expect(applyRenew(new Map(), ACC, { seenN: 0 }, setting, NOW).ok).toBe(true)
    // A bad seenN is bad_request.
    expect(applyRenew(values, ACC, { seenN: -1 }, setting, NOW)).toEqual({ ok: false, reason: 'bad_request' })
  })

  it('two renewals with two ids and the same seenN, issued together: exactly one happens, one audit row', () => {
    const s = store()
    s.data.set(periodKey(ACC), rec(1))
    const act: Extract<AdminLaterOp, { op: 'adminLaterAct' }>['act'] = {
      act: 'renewPeriod', advocate, seenN: 1, setting,
    }
    const first = s.run(laterAct(ID(21), act))
    const second = s.run(laterAct(ID(22), act))
    expect(first).toMatchObject({ ok: true, value: { result: 'applied', before: { n: 1 }, after: { n: 2 } } })
    expect(second).toEqual({ ok: false, reason: 'allowance_changed' })
    expect(s.auditRows()).toHaveLength(1)
    expect((s.data.get(periodKey(ACC)) as PeriodRecord).n).toBe(2)
    // The same id again still gets its first answer.
    const again = s.run(laterAct(ID(21), act))
    expect(again).toMatchObject({ ok: true, value: { result: 'repeat', before: { n: 1 }, after: { n: 2 } } })
    expect(s.auditRows()).toHaveLength(1)
  })

  it('refuses the old seenN after an auto-renewal in between', () => {
    const s = store()
    s.data.set(periodKey(ACC), rec(2, { startMs: NOW - 1000 }))
    const res = s.run(laterAct(ID(23), { act: 'renewPeriod', advocate, seenN: 1, setting }))
    expect(res).toEqual({ ok: false, reason: 'allowance_changed' })
    expect(s.auditRows()).toHaveLength(0)
    expect((s.data.get(periodKey(ACC)) as PeriodRecord).n).toBe(2)
  })
})
