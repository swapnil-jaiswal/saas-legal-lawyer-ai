import { describe, expect, it } from 'vitest'
import type { PeriodPlan } from './period'
import { capCheck, type CapState } from './capCheck'

const NOW = Date.UTC(2026, 2, 10, 12, 0) // 17:30 IST on 10 March 2026
const IST_MIDNIGHT_10 = Date.UTC(2026, 2, 10, 18, 30) // 00:00 IST on 11 March

const plan = (over: Partial<PeriodPlan> = {}): PeriodPlan => ({
  microUsd: 0, drafts: 0, days: 0, perDocumentMicroUsd: 0, perHourMicroUsd: 0, perDayMicroUsd: 0,
  draftsPerDay: 0, autoRenew: false, ...over,
})

const period = (over: Partial<NonNullable<CapState['period']>> = {}): NonNullable<CapState['period']> => ({
  startMs: NOW, reservedMicroUsd: 0, settledMicroUsd: 0, drafts: 0, openMatters: [], draftIds: [], ...over,
})

const state = (over: Partial<CapState> = {}): CapState => ({
  period: null, paper: { reservedMicroUsd: 0, settledMicroUsd: 0 }, slots: [], day: null, ...over,
})

const call = (maxMicroUsd: number, matterId: string | null = null) => ({ maxMicroUsd, matterId })

describe('period dollars', () => {
  const s = state({ period: period({ reservedMicroUsd: 300, settledMicroUsd: 200 }) })
  const p = plan({ microUsd: 1000 })
  it('one below the limit is allowed', () => {
    expect(capCheck(s, call(499), p, NOW)).toEqual({ stops: [], first: null })
  })
  it('exactly at the limit is allowed', () => {
    expect(capCheck(s, call(500), p, NOW)).toEqual({ stops: [], first: null })
  })
  it('one above the limit stops with no time', () => {
    expect(capCheck(s, call(501), p, NOW))
      .toEqual({ stops: [{ limit: 'period_dollars', untilMs: null }], first: { limit: 'period_dollars', untilMs: null } })
  })
  it('with no period yet counts 0 used', () => {
    expect(capCheck(state(), call(1000, 'm-new'), p, NOW).stops).toEqual([])
    expect(capCheck(state(), call(1001, 'm-new'), p, NOW).stops).toEqual([{ limit: 'period_dollars', untilMs: null }])
  })
  it('L3: a document call with no period is never refused by the allowance dollars', () => {
    expect(capCheck(state(), call(9_000_000, null), p, NOW).stops).toEqual([])
    // A document call inside a running period is still held to its dollars.
    const inPeriod = state({ period: period({ reservedMicroUsd: 300, settledMicroUsd: 200 }) })
    expect(capCheck(inPeriod, call(501, null), p, NOW).stops).toEqual([{ limit: 'period_dollars', untilMs: null }])
  })
  it('a limit of 0 is skipped', () => {
    expect(capCheck(s, call(9_000_000), plan(), NOW)).toEqual({ stops: [], first: null })
  })
})

describe('period drafts', () => {
  const p = plan({ drafts: 3 })
  it('one below the limit is allowed', () => {
    const s = state({ period: period({ drafts: 1, openMatters: ['m-open'] }) }) // 1 + 1 + 1 = 3
    expect(capCheck(s, call(1, 'm-new'), p, NOW)).toEqual({ stops: [], first: null })
  })
  it('a known matter in draftIds or openMatters never adds a draft', () => {
    const s = state({ period: period({ drafts: 3, draftIds: ['m-done'], openMatters: ['m-open'] }) })
    expect(capCheck(s, call(1, 'm-done'), p, NOW).stops).toEqual([])
    expect(capCheck(s, call(1, 'm-open'), p, NOW).stops).toEqual([])
  })
  it('one above the limit stops with no time', () => {
    const s = state({ period: period({ drafts: 1, openMatters: ['m-open', 'm-open2'] }) }) // 2 + 1 = 3 used
    expect(capCheck(s, call(1, 'm-new'), p, NOW))
      .toEqual({ stops: [{ limit: 'period_drafts', untilMs: null }], first: { limit: 'period_drafts', untilMs: null } })
  })
  it('a null matterId is not a new draft', () => {
    const s = state({ period: period({ drafts: 9, openMatters: ['m-open'] }) })
    expect(capCheck(s, call(1, null), p, NOW).stops).toEqual([])
  })
  it('with no period yet counts 0 used and 0 open', () => {
    expect(capCheck(state(), call(1, 'm-new'), plan({ drafts: 1 }), NOW).stops).toEqual([])
  })
  it('a limit of 0 is skipped', () => {
    const s = state({ period: period({ drafts: 500 }) })
    expect(capCheck(s, call(1, 'm-new'), plan(), NOW).stops).toEqual([])
  })
})

describe('period days', () => {
  const p = plan({ days: 2 })
  const s = state({ period: period({ startMs: NOW }) })
  it('one ms before the end is allowed', () => {
    expect(capCheck(s, call(0), p, NOW + 2 * 86_400_000 - 1).stops).toEqual([])
  })
  it('exactly at the end stops with no time', () => {
    expect(capCheck(s, call(0), p, NOW + 2 * 86_400_000))
      .toEqual({ stops: [{ limit: 'period_days', untilMs: null }], first: { limit: 'period_days', untilMs: null } })
  })
  it('one ms after the end also stops', () => {
    expect(capCheck(s, call(0), p, NOW + 2 * 86_400_000 + 1).stops).toEqual([{ limit: 'period_days', untilMs: null }])
  })
  it('no period yet is never stopped by days', () => {
    expect(capCheck(state(), call(0), p, NOW + 1_000_000_000).stops).toEqual([])
  })
  it('a limit of 0 is skipped', () => {
    expect(capCheck(s, call(0), plan(), NOW + 1_000_000_000).stops).toEqual([])
  })
})

describe('paper dollars', () => {
  const s = state({ paper: { reservedMicroUsd: 400, settledMicroUsd: 300 } })
  const p = plan({ perDocumentMicroUsd: 1000 })
  it('one below the limit is allowed', () => {
    expect(capCheck(s, call(299), p, NOW)).toEqual({ stops: [], first: null })
  })
  it('exactly at the limit is allowed', () => {
    expect(capCheck(s, call(300), p, NOW)).toEqual({ stops: [], first: null })
  })
  it('one above the limit stops with no time', () => {
    expect(capCheck(s, call(301), p, NOW))
      .toEqual({ stops: [{ limit: 'paper_dollars', untilMs: null }], first: { limit: 'paper_dollars', untilMs: null } })
  })
  it('a limit of 0 is skipped', () => {
    expect(capCheck(s, call(9_000_000), plan(), NOW).stops).toEqual([])
  })
})

describe('hour dollars', () => {
  const p = plan({ perHourMicroUsd: 1000 })
  const slots = [
    { atMs: NOW - 50 * 60_000, microUsd: 100 },
    { atMs: NOW - 30 * 60_000, microUsd: 600 },
  ]
  const s = state({ slots })
  it('one below the limit is allowed', () => {
    expect(capCheck(s, call(299), p, NOW)).toEqual({ stops: [], first: null })
  })
  it('exactly at the limit is allowed', () => {
    expect(capCheck(s, call(300), p, NOW)).toEqual({ stops: [], first: null })
  })
  it('one above the limit stops, until the oldest slot leaves the hour', () => {
    const expected = (NOW - 50 * 60_000) + 3_600_000
    expect(capCheck(s, call(301), p, NOW))
      .toEqual({ stops: [{ limit: 'hour_dollars', untilMs: expected }], first: { limit: 'hour_dollars', untilMs: expected } })
    expect(expected).toBe(NOW + 10 * 60_000) // exact to the 5-minute slot
  })
  it('waits for more than one slot when the first one leaving is not enough', () => {
    const p2 = plan({ perHourMicroUsd: 1000 })
    const s2 = state({ slots: [
      { atMs: NOW - 50 * 60_000, microUsd: 300 },
      { atMs: NOW - 20 * 60_000, microUsd: 300 },
    ] })
    // 600 + 750 = 1350; drop 300 -> 1050 still over; drop 300 -> 750 fits
    expect(capCheck(s2, call(750), p2, NOW).first).toEqual({ limit: 'hour_dollars', untilMs: NOW + 40 * 60_000 })
    // 600 + 400 = 1000 fits exactly, no stop
    expect(capCheck(s2, call(400), p2, NOW).stops).toEqual([])
    // 600 + 401 = 1001; drop the oldest 300 -> 701 fits
    expect(capCheck(s2, call(401), p2, NOW).first).toEqual({ limit: 'hour_dollars', untilMs: NOW + 10 * 60_000 })
  })
  it('a slot exactly one hour old does not count; one ms younger does', () => {
    const old = state({ slots: [{ atMs: NOW - 3_600_000, microUsd: 5000 }] })
    expect(capCheck(old, call(1000), p, NOW).stops).toEqual([])
    const young = state({ slots: [{ atMs: NOW - 3_600_000 + 1, microUsd: 5000 }] })
    expect(capCheck(young, call(1000), p, NOW)).toEqual({
      stops: [{ limit: 'hour_dollars', untilMs: NOW + 1 }],
      first: { limit: 'hour_dollars', untilMs: NOW + 1 },
    })
  })
  it('a call alone larger than the hour limit has no time', () => {
    const expected = { stops: [{ limit: 'hour_dollars', untilMs: null }], first: { limit: 'hour_dollars', untilMs: null } }
    expect(capCheck(s, call(1001), p, NOW)).toEqual(expected)
    expect(capCheck(state(), call(1001), p, NOW)).toEqual(expected)
  })
  it('a call alone equal to the hour limit is allowed with no slots', () => {
    expect(capCheck(state(), call(1000), p, NOW).stops).toEqual([])
  })
  it('a limit of 0 is skipped', () => {
    expect(capCheck(s, call(9_000_000), plan(), NOW).stops).toEqual([])
  })
})

describe('day dollars (India day)', () => {
  const p = plan({ perDayMicroUsd: 1000 })
  const today = '2026-03-10'
  const s = state({ day: { day: today, microUsd: 700, draftIds: [] } })
  it('one below the limit is allowed', () => {
    expect(capCheck(s, call(299), p, NOW)).toEqual({ stops: [], first: null })
  })
  it('exactly at the limit is allowed', () => {
    expect(capCheck(s, call(300), p, NOW)).toEqual({ stops: [], first: null })
  })
  it('one above the limit stops until the next India midnight', () => {
    expect(capCheck(s, call(301), p, NOW))
      .toEqual({ stops: [{ limit: 'day_dollars', untilMs: IST_MIDNIGHT_10 }], first: { limit: 'day_dollars', untilMs: IST_MIDNIGHT_10 } })
  })
  it('the next midnight is right across a UTC date change', () => {
    const late = Date.UTC(2026, 2, 10, 18, 29) // 23:59 IST on 10 March, 10 March UTC
    expect(capCheck(s, call(301), p, late).first).toEqual({ limit: 'day_dollars', untilMs: Date.UTC(2026, 2, 10, 18, 30) })
    const early = Date.UTC(2026, 2, 10, 19, 0) // 00:30 IST on 11 March, still 10 March UTC
    const nextDay = state({ day: { day: '2026-03-11', microUsd: 700, draftIds: [] } })
    expect(capCheck(nextDay, call(301), p, early).first)
      .toEqual({ limit: 'day_dollars', untilMs: Date.UTC(2026, 2, 11, 18, 30) })
  })
  it('another India day counts as 0 used', () => {
    const yesterday = state({ day: { day: '2026-03-09', microUsd: 5000, draftIds: [] } })
    expect(capCheck(yesterday, call(1000), p, NOW).stops).toEqual([])
    expect(capCheck(yesterday, call(1001), p, NOW).first).toEqual({ limit: 'day_dollars', untilMs: null })
  })
  it('a new India day counts as 0 used', () => {
    const late = Date.UTC(2026, 2, 10, 18, 29) // 23:59 IST on 10 March, still the record's day
    const early = Date.UTC(2026, 2, 10, 18, 30) // 00:00 IST on 11 March, a new day
    expect(capCheck(s, call(300), p, late).stops).toEqual([])
    expect(capCheck(s, call(301), p, late).first).toEqual({ limit: 'day_dollars', untilMs: Date.UTC(2026, 2, 10, 18, 30) })
    expect(capCheck(s, call(1000), p, early).stops).toEqual([])
    expect(capCheck(s, call(1001), p, early).first).toEqual({ limit: 'day_dollars', untilMs: null })
  })
  it('no day record counts as 0 used', () => {
    expect(capCheck(state(), call(1000), p, NOW).stops).toEqual([])
  })
  it('a call alone larger than the day limit has no time', () => {
    expect(capCheck(state(), call(1001), p, NOW))
      .toEqual({ stops: [{ limit: 'day_dollars', untilMs: null }], first: { limit: 'day_dollars', untilMs: null } })
  })
  it('a limit of 0 is skipped', () => {
    expect(capCheck(s, call(9_000_000), plan(), NOW).stops).toEqual([])
  })
})

describe('day drafts (India day)', () => {
  const p = plan({ draftsPerDay: 2 })
  const today = '2026-03-10'
  it('one below the limit is allowed', () => {
    const s = state({ day: { day: today, microUsd: 0, draftIds: [] } }) // 0 + 1 = 1
    expect(capCheck(s, call(1, 'm1'), p, NOW)).toEqual({ stops: [], first: null })
  })
  it('exactly at the limit is allowed', () => {
    const s = state({ day: { day: today, microUsd: 0, draftIds: ['m1'] } }) // 1 + 1 = 2
    expect(capCheck(s, call(1, 'm2'), p, NOW)).toEqual({ stops: [], first: null })
  })
  it('one above the limit stops until the next India midnight', () => {
    const s = state({ day: { day: today, microUsd: 0, draftIds: ['m1', 'm2'] } }) // 2 + 1 = 3
    expect(capCheck(s, call(1, 'm3'), p, NOW))
      .toEqual({ stops: [{ limit: 'day_drafts', untilMs: IST_MIDNIGHT_10 }], first: { limit: 'day_drafts', untilMs: IST_MIDNIGHT_10 } })
  })
  it('a matter already drafted today adds no draft', () => {
    const s = state({ day: { day: today, microUsd: 0, draftIds: ['m1', 'm2'] } })
    expect(capCheck(s, call(1, 'm2'), p, NOW).stops).toEqual([])
  })
  it('a null matterId is not a new draft', () => {
    const s = state({ day: { day: today, microUsd: 0, draftIds: ['m1', 'm2'] } })
    expect(capCheck(s, call(1, null), p, NOW).stops).toEqual([])
  })
  it('another India day counts as 0 drafts', () => {
    const s = state({ day: { day: '2026-03-09', microUsd: 0, draftIds: ['m1', 'm2', 'm3'] } })
    expect(capCheck(s, call(1, 'm4'), p, NOW).stops).toEqual([])
  })
  it('no day record counts as 0 drafts', () => {
    expect(capCheck(state(), call(1, 'm1'), p, NOW).stops).toEqual([])
  })
  it('a limit of 0 is skipped', () => {
    const s = state({ day: { day: today, microUsd: 0, draftIds: ['m1', 'm2', 'm3'] } })
    expect(capCheck(s, call(1, 'm4'), plan(), NOW).stops).toEqual([])
  })
})

describe('stops and first', () => {
  it('a plan of all zeros stops nothing even with every counter full', () => {
    const s = state({
      period: period({ reservedMicroUsd: 9_000_000, settledMicroUsd: 9_000_000, drafts: 500, openMatters: ['m1'], draftIds: ['m2'] }),
      paper: { reservedMicroUsd: 9_000_000, settledMicroUsd: 9_000_000 },
      slots: [{ atMs: NOW, microUsd: 9_000_000 }],
      day: { day: '2026-03-10', microUsd: 9_000_000, draftIds: ['m1', 'm2'] },
    })
    expect(capCheck(s, call(9_000_000, 'm-new'), plan(), NOW)).toEqual({ stops: [], first: null })
  })
  it('lists every broken limit in LimitKind order and reports the one lasting longest', () => {
    const p = plan({
      microUsd: 100, drafts: 1, days: 1, perDocumentMicroUsd: 100, perHourMicroUsd: 100, perDayMicroUsd: 100,
      draftsPerDay: 1,
    })
    const s = state({
      period: period({ startMs: NOW - 2 * 86_400_000, reservedMicroUsd: 100, settledMicroUsd: 100, drafts: 1, openMatters: ['m-open'] }),
      paper: { reservedMicroUsd: 100, settledMicroUsd: 100 },
      slots: [{ atMs: NOW - 10 * 60_000, microUsd: 100 }],
      day: { day: '2026-03-10', microUsd: 100, draftIds: ['m1'] },
    })
    const result = capCheck(s, call(100, 'm-new'), p, NOW)
    expect(result.stops).toEqual([
      { limit: 'period_dollars', untilMs: null },
      { limit: 'period_drafts', untilMs: null },
      { limit: 'period_days', untilMs: null },
      { limit: 'paper_dollars', untilMs: null },
      { limit: 'hour_dollars', untilMs: null },
      { limit: 'day_dollars', untilMs: null },
      { limit: 'day_drafts', untilMs: null },
    ])
    expect(result.first).toEqual({ limit: 'period_dollars', untilMs: null }) // null beats every time
  })
  it('M2: with autoRenew ON a day, hour or day-draft stop keeps its time although the days end first', () => {
    const p = plan({ days: 3, autoRenew: true, perHourMicroUsd: 1000, perDayMicroUsd: 1000, draftsPerDay: 2 })
    const s = state({
      period: period({ startMs: NOW - 3 * 86_400_000 + 30 * 60_000 }),
      slots: [{ atMs: NOW - 20 * 60_000, microUsd: 700 }],
      day: { day: '2026-03-10', microUsd: 700, draftIds: ['m-1', 'm-2'] },
    })
    expect(capCheck(s, call(500, 'm-new'), p, NOW).stops).toEqual([
      { limit: 'hour_dollars', untilMs: NOW + 40 * 60_000 },
      { limit: 'day_dollars', untilMs: IST_MIDNIGHT_10 },
      { limit: 'day_drafts', untilMs: IST_MIDNIGHT_10 },
    ])
    // With autoRenew OFF the same windows still lose their time at the days end.
    expect(capCheck(s, call(500, 'm-new'), { ...p, autoRenew: false }, NOW).stops.map((x) => x.untilMs))
      .toEqual([null, null, null])
  })
  it('a window that would free the call at or after the period days end has no time', () => {
    // The period ends by its days 30 minutes from now; the hour slot frees 40 minutes from now.
    const p = plan({ days: 3, perHourMicroUsd: 1000, perDayMicroUsd: 1000 })
    const s = state({
      period: period({ startMs: NOW - 3 * 86_400_000 + 30 * 60_000 }),
      slots: [{ atMs: NOW - 20 * 60_000, microUsd: 700 }],
      day: { day: '2026-03-10', microUsd: 700, draftIds: [] },
    })
    // hour frees at NOW + 40m (>= period end NOW + 30m) -> null; day midnight is also after -> null.
    expect(capCheck(s, call(500, 'm-new'), p, NOW).stops).toEqual([
      { limit: 'hour_dollars', untilMs: null },
      { limit: 'day_dollars', untilMs: null },
    ])
    // One minute earlier the hours slot ends at NOW + 39m which is still after the period end: still null.
    expect(capCheck(s, call(500, 'm-new'), p, NOW - 1).stops[0]).toEqual({ limit: 'hour_dollars', untilMs: null })
    // A period that ends after the hour frees it keeps the time.
    const p2 = plan({ days: 3, perHourMicroUsd: 1000 })
    const later = state({ period: period({ startMs: NOW - 3 * 86_400_000 + 30 * 60_000 }), slots: [{ atMs: NOW - 42 * 60_000, microUsd: 700 }] })
    expect(capCheck(later, call(500), p2, NOW).stops).toEqual([{ limit: 'hour_dollars', untilMs: NOW + 18 * 60_000 }])
  })
  it('without a null stop, the latest time wins', () => {
    // Hour stop 50 minutes from now beats the India midnight (30 minutes away)?
    const late = Date.UTC(2026, 2, 10, 18, 29) // 23:59 IST, midnight in 1 minute
    const p = plan({ perHourMicroUsd: 100, perDayMicroUsd: 100 })
    const s = state({
      slots: [{ atMs: late - 10 * 60_000, microUsd: 100 }],
      day: { day: '2026-03-10', microUsd: 100, draftIds: [] },
    })
    const result = capCheck(s, call(100), p, late)
    expect(result.stops).toEqual([
      { limit: 'hour_dollars', untilMs: late + 50 * 60_000 },
      { limit: 'day_dollars', untilMs: Date.UTC(2026, 2, 10, 18, 30) },
    ])
    expect(result.first).toEqual({ limit: 'hour_dollars', untilMs: late + 50 * 60_000 })
    // Reverse: the midnight is further away, so it wins.
    const morning = Date.UTC(2026, 2, 10, 0, 0) // 05:30 IST
    const s2 = state({
      slots: [{ atMs: morning - 1_000, microUsd: 100 }],
      day: { day: '2026-03-10', microUsd: 100, draftIds: [] },
    })
    const result2 = capCheck(s2, call(100), p, morning)
    expect(result2.first).toEqual({ limit: 'day_dollars', untilMs: IST_MIDNIGHT_10 })
  })
  it('equal times keep the earlier limit in LimitKind order', () => {
    // hour until equals the India midnight: slot at now - 50m must end at now + 10m = midnight
    const now = IST_MIDNIGHT_10 - 10 * 60_000
    const p = plan({ perHourMicroUsd: 100, perDayMicroUsd: 100 })
    const s = state({
      slots: [{ atMs: now - 50 * 60_000, microUsd: 100 }],
      day: { day: '2026-03-10', microUsd: 100, draftIds: [] },
    })
    const result = capCheck(s, call(100), p, now)
    expect(result.stops).toEqual([
      { limit: 'hour_dollars', untilMs: IST_MIDNIGHT_10 },
      { limit: 'day_dollars', untilMs: IST_MIDNIGHT_10 },
    ])
    expect(result.first).toEqual({ limit: 'hour_dollars', untilMs: IST_MIDNIGHT_10 })
  })
})
