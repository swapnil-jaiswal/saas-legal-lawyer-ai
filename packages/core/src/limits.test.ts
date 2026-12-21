import { describe, expect, it } from 'vitest'
import { ERROR_STATUS } from './api'
import {
  ADMIN_CAPS_PATHS, LIMIT_KINDS, RESET_COUNTERS, isPeriodViewOrNull, isPlanPart, isRequestState, parseActResponse,
  parseAllowanceView, parseCloseRequest, parseLimitReached, parseLimitStop, parseMoreRequest, parseMoreRequestResponse,
  parseMoreRequestsResponse, parsePeriodHistoryRequest, parsePeriodHistoryResponse, parsePeriodView, parsePlanChange,
  parseReadingStopped, parseRenewRequest, parseResetCounterRequest, parseSetPlanRequest, parseAdminSpendResponse,
} from './limits'
import { PERIOD_DEFAULTS } from './period'

const EMAIL = 'advocate@example.com'
const ID = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const AT = Date.UTC(2026, 11, 21, 6, 0)
const PLAN = {
  microUsd: 25_000_000, drafts: 100, days: 30, perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000,
  perDayMicroUsd: 6_000_000, draftsPerDay: 10, autoRenew: false,
}
const VIEW = {
  n: 1, startMs: AT, endsMs: AT + 30 * 86_400_000, enforced: false, plan: PLAN, spentMicroUsd: 1_500_000,
  settledMicroUsd: 1_000_000, calls: 4, drafts: 2, usedDays: 1, endedMs: null, endedBy: null,
}

describe('limit kinds and codes', () => {
  it('has the seven kinds of PLAN3 and limit_reached answers 429', () => {
    expect(LIMIT_KINDS).toEqual(['period_dollars', 'period_drafts', 'period_days', 'paper_dollars', 'hour_dollars',
      'day_dollars', 'day_drafts'])
    expect(ERROR_STATUS.limit_reached).toBe(429)
    expect(ADMIN_CAPS_PATHS).toHaveLength(6)
    expect(RESET_COUNTERS.every((c) => LIMIT_KINDS.includes(c))).toBe(true)
  })
})

describe('parseLimitStop / parseLimitReached', () => {
  it('reads a stop with a time or null', () => {
    expect(parseLimitStop({ limit: 'hour_dollars', untilMs: AT })).toEqual({ limit: 'hour_dollars', untilMs: AT })
    expect(parseLimitStop({ limit: 'period_days', untilMs: null })).toEqual({ limit: 'period_days', untilMs: null })
  })
  it.each([
    null, [], {}, { limit: 'month', untilMs: null }, { limit: 'hour_dollars' }, { limit: 'hour_dollars', untilMs: -1 },
    { limit: 'hour_dollars', untilMs: 1.5 }, { limit: 'hour_dollars', untilMs: '1' }, { limit: 'hour_dollars', untilMs: 1, x: 1 },
  ])('refuses %j', (raw) => expect(parseLimitStop(raw)).toBeNull())
  it('reads the 429 body and nothing else', () => {
    const body = { error: { code: 'limit_reached', message: 'm' }, limit: 'day_drafts', untilMs: AT }
    expect(parseLimitReached(body)).toEqual({ limit: 'day_drafts', untilMs: AT })
    expect(parseLimitReached({ ...body, error: { code: 'quota_exceeded', message: 'm' } })).toBeNull()
    expect(parseLimitReached({ error: { code: 'limit_reached', message: 'm' } })).toBeNull()
  })
})

describe('parseReadingStopped', () => {
  it('reads parts done below the whole, and a join stop at the whole', () => {
    expect(parseReadingStopped({ limit: 'paper_dollars', untilMs: null, partsDone: 2, of: 5 }))
      .toEqual({ limit: 'paper_dollars', untilMs: null, partsDone: 2, of: 5 })
    expect(parseReadingStopped({ limit: 'paper_dollars', untilMs: null, partsDone: 0, of: 1 })).not.toBeNull()
    // A join refused after every part was read: the stop keeps the whole count, so it survives a reload.
    expect(parseReadingStopped({ limit: 'day_dollars', untilMs: null, partsDone: 5, of: 5 }))
      .toEqual({ limit: 'day_dollars', untilMs: null, partsDone: 5, of: 5 })
  })
  it('M1: keeps a stop at the join, where every part was read (partsDone equal to of)', () => {
    const join = { limit: 'hour_dollars' as const, untilMs: null, partsDone: 5, of: 5 }
    expect(parseReadingStopped(join)).toEqual(join)
    expect(parseReadingStopped({ limit: 'hour_dollars', untilMs: null, partsDone: 6, of: 5 })).toBeNull()
  })
  it.each([
    { limit: 'paper_dollars', untilMs: null, partsDone: 6, of: 5 },
    { limit: 'paper_dollars', untilMs: null, partsDone: 0, of: 0 },
    { limit: 'paper_dollars', untilMs: null, partsDone: -1, of: 2 },
    { limit: 'nope', untilMs: null, partsDone: 0, of: 2 },
  ])('refuses %j', (raw) => expect(parseReadingStopped(raw)).toBeNull())
})

describe('admin requests', () => {
  it('renew: plain, with changes, with save', () => {
    expect(parseRenewRequest({ idempotencyId: ID, email: EMAIL, seenN: 0 })).toEqual({ idempotencyId: ID, email: EMAIL, seenN: 0 })
    expect(parseRenewRequest({ idempotencyId: ID, email: EMAIL, seenN: 3, plan: { drafts: 50, days: 0 }, save: true }))
      .toEqual({ idempotencyId: ID, email: EMAIL, seenN: 3, plan: { drafts: 50, days: 0 }, save: true })
  })
  it.each([
    { email: EMAIL }, { idempotencyId: ID, email: 'nobody' }, { idempotencyId: ID, email: EMAIL, save: true },
    { idempotencyId: ID, email: EMAIL }, { idempotencyId: ID, email: EMAIL, plan: { drafts: 50 } },
    { idempotencyId: ID, email: EMAIL, seenN: -1 }, { idempotencyId: ID, email: EMAIL, seenN: 1.5 },
    { idempotencyId: ID, email: EMAIL, seenN: '1' },
    { idempotencyId: ID, email: EMAIL, plan: { drafts: 50 }, save: false },
    { idempotencyId: ID, email: EMAIL, plan: { drafts: 1001 } }, { idempotencyId: ID, email: EMAIL, plan: { drafts: -1 } },
    { idempotencyId: ID, email: EMAIL, plan: { colour: 1 } }, { idempotencyId: ID, email: EMAIL, plan: { autoRenew: 1 } },
    { idempotencyId: ID, email: EMAIL, seenN: 0, extra: 1 },
  ])('renew refuses %j', (raw) => expect(parseRenewRequest(raw)).toBeNull())
  it('set-advocate-plan: null back to default, 0 no limit', () => {
    const change = { perHourMicroUsd: null, draftsPerDay: 0, autoRenew: true }
    expect(parseSetPlanRequest({ idempotencyId: ID, email: EMAIL, change })).toEqual({ idempotencyId: ID, email: EMAIL, change })
    expect(parsePlanChange({ days: 367 })).toBeNull()
    expect(parsePlanChange({ rule: 'on' })).toBeNull()
    expect(parsePlanChange({ unknown: null })).toBeNull()
    expect(parseSetPlanRequest({ idempotencyId: ID, email: EMAIL })).toBeNull()
  })
  it('history, close and reset', () => {
    expect(parsePeriodHistoryRequest({ email: EMAIL })).toEqual({ email: EMAIL })
    expect(parsePeriodHistoryRequest({ email: EMAIL, n: 1 })).toBeNull()
    expect(parseCloseRequest({ idempotencyId: ID, email: EMAIL })).toEqual({ idempotencyId: ID, email: EMAIL })
    expect(parseCloseRequest({ email: EMAIL })).toBeNull()
    expect(parseResetCounterRequest({ idempotencyId: ID, email: EMAIL, counter: 'day_drafts' }))
      .toEqual({ idempotencyId: ID, email: EMAIL, counter: 'day_drafts' })
    expect(parseResetCounterRequest({ idempotencyId: ID, email: EMAIL, counter: 'period_dollars' })).toBeNull()
  })
  it('the new acts take a UUID idempotencyId like every other admin act (a colon or short id is bad_request)', () => {
    for (const idempotencyId of ['a:b', 'r1', '', 'i'.repeat(201)]) {
      expect(parseRenewRequest({ idempotencyId, email: EMAIL })).toBeNull()
      expect(parseSetPlanRequest({ idempotencyId, email: EMAIL, change: {} })).toBeNull()
      expect(parseCloseRequest({ idempotencyId, email: EMAIL })).toBeNull()
      expect(parseResetCounterRequest({ idempotencyId, email: EMAIL, counter: 'day_drafts' })).toBeNull()
    }
  })
})

describe('Request more', () => {
  it('note up to 200 code points after trim; an emoji counts one', () => {
    expect(parseMoreRequest({ limit: null, note: '' })).toEqual({ limit: null, note: '' })
    expect(parseMoreRequest({ limit: 'period_drafts', note: `  ${'😀'.repeat(200)}  ` })).not.toBeNull()
    expect(parseMoreRequest({ limit: null, note: 'a'.repeat(201) })).toBeNull()
    expect(parseMoreRequest({ limit: 'month', note: '' })).toBeNull()
    expect(parseMoreRequest({ limit: null })).toBeNull()
  })
  it('answers', () => {
    expect(parseMoreRequestResponse({ state: 'open', askedMs: AT })).toEqual({ state: 'open', askedMs: AT })
    expect(parseMoreRequestResponse({ state: 'done', askedMs: AT })).toBeNull()
    const row = { email: EMAIL, askedMs: AT, limit: 'day_dollars', note: 'More this week, please.' }
    expect(parseMoreRequestsResponse({ rows: [row] })).toEqual({ rows: [row] })
    expect(parseMoreRequestsResponse({ rows: [] })).toEqual({ rows: [] })
    expect(parseMoreRequestsResponse({ rows: [{ ...row, askedMs: 'x' }] })).toBeNull()
    // unreadable: the emails of damaged stored requests, optional (sent only when there are any).
    expect(parseMoreRequestsResponse({ rows: [row], unreadable: [EMAIL] }))
      .toEqual({ rows: [row], unreadable: [EMAIL] })
    expect(parseMoreRequestsResponse({ rows: [], unreadable: 'not a list' })).toBeNull()
    expect(parseMoreRequestsResponse({ rows: [], unreadable: ['not-an-email'] })).toBeNull()
    const holey: unknown[] = []
    holey.length = 1
    expect(parseMoreRequestsResponse({ rows: [], unreadable: holey })).toBeNull()
  })
})

describe('period views, history, allowance, act answers', () => {
  it('reads a view and refuses a damaged one', () => {
    expect(parsePeriodView(VIEW)).toEqual(VIEW)
    expect(parsePeriodView({ ...VIEW, plan: { ...PLAN, autoRenew: undefined } })).toBeNull()
    expect(parsePeriodView({ ...VIEW, endedBy: 'bored' })).toBeNull()
    expect(parsePeriodView({ ...VIEW, endedMs: AT, endedBy: 'renewed' })).not.toBeNull()
    expect(parsePeriodView({ ...VIEW, spentMicroUsd: Number.NaN })).toBeNull()
    // Optional fields from an admin answer are rebuilt from known fields only.
    const withExtras = { ...VIEW, renewedBy: 'admin', own: ['drafts', 'autoRenew'] }
    expect(parsePeriodView(withExtras)).toEqual(withExtras)
    expect(parsePeriodView({ ...VIEW, renewedBy: null })).toEqual({ ...VIEW, renewedBy: null })
    expect(parsePeriodView({ ...VIEW, own: [] })).toEqual({ ...VIEW, own: [] })
    expect(parsePeriodView({ ...VIEW, renewedBy: 'someone' })).toBeNull()
    expect(parsePeriodView({ ...VIEW, renewedBy: undefined })).toBeNull()
    expect(parsePeriodView({ ...VIEW, own: ['drafts', 'nope'] })).toBeNull()
    expect(parsePeriodView({ ...VIEW, own: ['drafts', 'drafts'] })).toBeNull()
    expect(parsePeriodView({ ...VIEW, own: 'drafts' })).toBeNull()
    const sparse: unknown[] = new Array(2)
    sparse[1] = 'drafts'
    expect(parsePeriodView({ ...VIEW, own: sparse })).toBeNull()
  })
  it('history and allowance', () => {
    expect(parsePeriodHistoryResponse({ email: EMAIL, periods: [VIEW] })).toEqual({ email: EMAIL, periods: [VIEW] })
    expect(parsePeriodHistoryResponse({ email: EMAIL, periods: [{}] })).toBeNull()
    const allowance = { period: VIEW, leftMicroUsd: 500_000, stops: [{ limit: 'day_dollars', untilMs: AT }], pct: 80 }
    expect(parseAllowanceView(allowance)).toEqual(allowance)
    expect(parseAllowanceView({ period: null, leftMicroUsd: null, stops: [], pct: 0 })).not.toBeNull()
    expect(parseAllowanceView({ ...allowance, pct: 101 })).toBeNull()
    expect(parseAllowanceView({ ...allowance, stops: [{ limit: 'x', untilMs: null }] })).toBeNull()
  })
  it('act answers', () => {
    expect(parseActResponse({ result: 'applied', before: null, after: VIEW }, isPeriodViewOrNull)).not.toBeNull()
    expect(parseActResponse({ result: 'repeat', before: {}, after: { draftsPerDay: 0 } }, isPlanPart)).not.toBeNull()
    expect(parseActResponse({ result: 'applied', before: 'open', after: 'done' }, isRequestState)).not.toBeNull()
    expect(parseActResponse({ result: 'later', before: 'open', after: 'done' }, isRequestState)).toBeNull()
    expect(parseActResponse({ result: 'applied', before: 'open', after: 'gone' }, isRequestState)).toBeNull()
  })
  it('the default plan reads as a plan part', () => {
    const { rule: _rule, ...plan } = PERIOD_DEFAULTS
    expect(isPlanPart(plan)).toBe(true)
  })
  it('the spend answer parser accepts answers with and without defaults and ownPlan', () => {
    const entry = {
      email: EMAIL, period: VIEW, outsideMicroUsd: 0, averagePerDraftMicroUsd: null,
      draftsPer25: { tooEarly: true, drafts: 0 }, daysSince: 3, papers: [],
    }
    const old = {
      month: '2026-12', fromMs: null, byAdvocate: [], byPaper: [], notSplitMicroUsd: 0, days: [], periods: [entry],
      unreadable: { emails: [], split: false },
    }
    expect(parseAdminSpendResponse(old)).toEqual(old)
    const withFields = {
      ...old, ruleOn: true, defaults: PLAN, largestCallMicroUsd: 2_500_000,
      periods: [{ ...entry, ownPlan: { draftsPerDay: 7, autoRenew: true } }],
      limitHits: [{ email: EMAIL, limit: 'day_drafts', count: 2, lastMs: AT, dry: true }],
    }
    expect(parseAdminSpendResponse(withFields)).toEqual(withFields)
    // Damaged new fields or unknown keys are refused, never read as zero.
    expect(parseAdminSpendResponse({ ...old, defaults: { ...PLAN, zq: 1 } })).toBeNull()
    expect(parseAdminSpendResponse({ ...old, defaults: { ...PLAN, drafts: -1 } })).toBeNull()
    // largestCallMicroUsd must be a positive whole number when present; an old relay answer without it is kept.
    expect(parseAdminSpendResponse({ ...old, largestCallMicroUsd: 0 })).toBeNull()
    expect(parseAdminSpendResponse({ ...old, largestCallMicroUsd: -1 })).toBeNull()
    expect(parseAdminSpendResponse({ ...old, largestCallMicroUsd: 1.5 })).toBeNull()
    expect(parseAdminSpendResponse({ ...old, largestCallMicroUsd: '5' })).toBeNull()
    expect(parseAdminSpendResponse({ ...old, periods: [{ ...entry, ownPlan: { nope: 1 } }] })).toBeNull()
    expect(parseAdminSpendResponse({ ...old, extra: 1 })).toBeNull()
    expect(parseAdminSpendResponse({ ...old, unreadable: { emails: [], split: true } })).not.toBeNull()
    // Optional fields stay absent when the relay did not send them.
    const parsed = parseAdminSpendResponse(old)
    expect(parsed !== null && 'defaults' in parsed).toBe(false)
    expect(parsed !== null && 'largestCallMicroUsd' in parsed).toBe(false)
    expect(parsed?.periods[0] !== undefined && 'ownPlan' in parsed.periods[0]).toBe(false)
  })
})
