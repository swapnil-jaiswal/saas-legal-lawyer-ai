import { describe, expect, it } from 'vitest'
import { ERROR_STATUS } from './api'
import {
  ADMIN_CAPS_PATHS, LIMIT_KINDS, RESET_COUNTERS, isPeriodViewOrNull, isPlanPart, parseActResponse, unwrapParsed,
  parseAllowanceView, parseCloseRequest, parseLimitReached, parseLimitStop, parseMoreRequest, parseMoreRequestResponse,
  parseMoreRequestsResponse, parsePeriodHistoryRequest, parsePeriodHistoryResponse, parsePeriodView, parsePlanChange,
  parsePlanPartAnswer, parseReadingStopped, parseRenewRequest, parseResetCounterRequest, parseSetPlanRequest,
  parseAdminSpendResponse,
} from './limits'
import type { Parsed } from './limits'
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
const parsed = <T>(value: T | null): Parsed<T> =>
  (value === null || value === undefined ? { ok: false } : { ok: true, value: value as Exclude<T, undefined> })
const parseViewOrNull = (v: unknown): Parsed<ReturnType<typeof parsePeriodView>> =>
  (v === null ? { ok: true, value: null } : parsed(parsePeriodView(v)))
const parsePlanPartAnswerForAct = (v: unknown) => parsed(parsePlanPartAnswer(v))
const parseState = (v: unknown): Parsed<'open' | 'done' | null> =>
  (v === null || v === 'open' || v === 'done' ? { ok: true, value: v } : { ok: false })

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
  it('reads a stop with a time or null, and ignores an unknown extra key', () => {
    expect(parseLimitStop({ limit: 'hour_dollars', untilMs: AT })).toEqual({ limit: 'hour_dollars', untilMs: AT })
    expect(parseLimitStop({ limit: 'period_days', untilMs: null })).toEqual({ limit: 'period_days', untilMs: null })
    // Decision (docs/RELEASES.md, Answer parsers): a newer relay may add a field to an answer.
    expect(parseLimitStop({ limit: 'hour_dollars', untilMs: AT, extra: 1 }))
      .toEqual({ limit: 'hour_dollars', untilMs: AT })
    expect(parseLimitStop({ limit: 'hour_dollars', untilMs: AT, extra: Number.NaN }))
      .toEqual({ limit: 'hour_dollars', untilMs: AT })
  })
  it.each([
    null, [], {}, { limit: 'month', untilMs: null }, { limit: 'hour_dollars' }, { limit: 'hour_dollars', untilMs: -1 },
    { limit: 'hour_dollars', untilMs: 1.5 }, { limit: 'hour_dollars', untilMs: '1' },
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
    // Decision (docs/RELEASES.md, Answer parsers): an extra field from a newer relay is ignored.
    expect(parseReadingStopped({ limit: 'paper_dollars', untilMs: null, partsDone: 2, of: 5, extra: 1 }))
      .toEqual({ limit: 'paper_dollars', untilMs: null, partsDone: 2, of: 5 })
  })
  it('still refuses a missing key and a wrong type', () => {
    expect(parseReadingStopped({ limit: 'paper_dollars', untilMs: null, partsDone: 2 })).toBeNull()
    expect(parseReadingStopped({ limit: 'paper_dollars', untilMs: null, partsDone: '2', of: 5 })).toBeNull()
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
    // Decision (docs/RELEASES.md, Answer parsers): unknown extra keys on the answer and on a row are ignored.
    expect(parseMoreRequestsResponse({ rows: [{ ...row, extra: 1 }], extra: 1, unreadable: [EMAIL] }))
      .toEqual({ rows: [row], unreadable: [EMAIL] })
    expect(parseMoreRequestsResponse({ rows: [{ ...row, askedMs: 'x' }] })).toBeNull()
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
    // Decision (docs/RELEASES.md, Answer parsers): an extra field on a view or on its plan is ignored.
    expect(parsePeriodView({ ...VIEW, extra: 1, plan: { ...PLAN, extra: 1 } })).toEqual(VIEW)
    // Known fields stay required and typed.
    expect(parsePeriodView({ ...VIEW, plan: { ...PLAN, drafts: undefined } })).toBeNull()
    expect(parsePeriodView({ ...VIEW, spentMicroUsd: '1' })).toBeNull()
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
    // Decision (docs/RELEASES.md, Answer parsers): unknown extra keys on the answer and on a period are ignored.
    expect(parsePeriodHistoryResponse({ email: EMAIL, periods: [{ ...VIEW, extra: 1 }], extra: 1 }))
      .toEqual({ email: EMAIL, periods: [VIEW] })
    expect(parsePeriodHistoryResponse({ email: EMAIL, periods: [{}] })).toBeNull()
    expect(parsePeriodHistoryResponse({ email: EMAIL, periods: [{ ...VIEW, spentMicroUsd: '1' }] })).toBeNull()
    const allowance = { period: VIEW, leftMicroUsd: 500_000, stops: [{ limit: 'day_dollars', untilMs: AT }], pct: 80 }
    expect(parseAllowanceView(allowance)).toEqual(allowance)
    expect(parseAllowanceView({ ...allowance, extra: 1, stops: [{ limit: 'day_dollars', untilMs: AT, extra: 1 }] }))
      .toEqual(allowance)
    expect(parseAllowanceView({ period: null, leftMicroUsd: null, stops: [], pct: 0 })).not.toBeNull()
    expect(parseAllowanceView({ ...allowance, pct: 101 })).toBeNull()
    expect(parseAllowanceView({ ...allowance, pct: '80' })).toBeNull()
    expect(parseAllowanceView({ ...allowance, stops: [{ limit: 'x', untilMs: null }] })).toBeNull()
  })
  it('act answers', () => {
    expect(parseActResponse({ result: 'applied', before: null, after: VIEW }, parseViewOrNull)).not.toBeNull()
    expect(parseActResponse({ result: 'repeat', before: {}, after: { draftsPerDay: 0 } }, parsePlanPartAnswerForAct)).not.toBeNull()
    expect(parseActResponse({ result: 'applied', before: 'open', after: 'done' }, parseState)).not.toBeNull()
    // Decision (docs/RELEASES.md, Answer parsers): extra keys on the envelope and the inner answer are ignored, and
    // parseActResponse rebuilds the inner value through its parser, dropping them.
    expect(parseActResponse(
      { result: 'applied', before: null, after: { ...VIEW, extra: 1 }, extra: 1 }, parseViewOrNull,
    )).toEqual({ result: 'applied', before: null, after: VIEW })
    expect(parseActResponse({ result: 'repeat', before: { extra: 1 }, after: { draftsPerDay: 0, extra: 1 } }, parsePlanPartAnswerForAct))
      .toEqual({ result: 'repeat', before: {}, after: { draftsPerDay: 0 } })
    expect(parseActResponse({ result: 'later', before: 'open', after: 'done' }, parseState)).toBeNull()
    expect(parseActResponse({ result: 'applied', before: 'open', after: 'gone' }, parseState)).toBeNull()
  })
  it('the inner parser must return a tagged result', () => {
    // A boolean type guard or a T | null parser does not fit the tagged inner contract.
    // @ts-expect-error a type guard returns a boolean, not Parsed<T>
    parseActResponse({ result: 'applied', before: 'open', after: VIEW }, isPeriodViewOrNull)
    // @ts-expect-error a T | null parser returns null on damage, not Parsed<T>
    parseActResponse({ result: 'applied', before: {}, after: {} }, parsePlanPartAnswer)
    // A guard passed at runtime (through a cast) is refused, never read as a valid false value.
    const guard = isPeriodViewOrNull as unknown as (v: unknown) => Parsed<unknown>
    expect(parseActResponse({ result: 'applied', before: 'open', after: VIEW }, guard)).toBeNull()
    // Decision (this piece): a T | null parser passed by mistake is refused, never a throw.
    const nullParser = parsePlanPartAnswer as unknown as (v: unknown) => Parsed<unknown>
    expect(parseActResponse({ result: 'applied', before: null, after: {} }, nullParser)).toBeNull()
    // null is refused where the type does not allow it.
    expect(parseActResponse({ result: 'applied', before: null, after: {} }, parsePlanPartAnswerForAct)).toBeNull()
    expect(parseActResponse({ result: 'applied', before: {}, after: null }, parsePlanPartAnswerForAct)).toBeNull()
    const parseCount = (v: unknown): Parsed<number> =>
      (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? { ok: true, value: v } : { ok: false })
    expect(parseActResponse({ result: 'applied', before: 0, after: null }, parseCount)).toBeNull()
  })
  it('an inner result with ok true and no value is refused', () => {
    // Decision (this piece): the type requires a value and closes undefined, so these cannot be built in type-safe code.
    // @ts-expect-error { ok: true } without a value does not fit Parsed<T>
    const noValue: Parsed<number> = { ok: true }
    // @ts-expect-error undefined is not a value where T excludes undefined
    const undefinedValue: Parsed<number> = { ok: true, value: undefined }
    expect(noValue).toBeDefined()
    expect(undefinedValue).toBeDefined()
    // Runtime: a cast parser answering either shape is refused, and the refusal is the usual null answer.
    const missing = (() => ({ ok: true })) as unknown as (v: unknown) => Parsed<number>
    const undef = (() => ({ ok: true, value: undefined })) as unknown as (v: unknown) => Parsed<number>
    expect(parseActResponse({ result: 'applied', before: 1, after: 2 }, missing)).toBeNull()
    expect(parseActResponse({ result: 'applied', before: 1, after: 2 }, undef)).toBeNull()
    // A null value is still valid where T allows it.
    expect(unwrapParsed<number | null>({ ok: true, value: null })).toEqual({ ok: true, value: null })
    expect(unwrapParsed<number>({ ok: true })).toEqual({ ok: false })
    expect(unwrapParsed<number>({ ok: true, value: undefined })).toEqual({ ok: false })
    // A value key inherited from a prototype is not an own value.
    const inherited: Record<string, unknown> = Object.create({ value: 1 }) as Record<string, unknown>
    inherited.ok = true
    expect(unwrapParsed<number>(inherited)).toEqual({ ok: false })
    expect(unwrapParsed<number>({ ok: true, value: 0 })).toEqual({ ok: true, value: 0 })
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
      ...old, ruleOn: true, defaults: PLAN, largestCallMicroUsd: 2_500_000, smallestDraftCallMicroUsd: 42_000,
      periods: [{ ...entry, ownPlan: { draftsPerDay: 7, autoRenew: true } }],
      limitHits: [{ email: EMAIL, limit: 'day_drafts', count: 2, lastMs: AT, dry: true }],
    }
    expect(parseAdminSpendResponse(withFields)).toEqual(withFields)
    // Decision (docs/RELEASES.md, Answer parsers): the spend answer ignores unknown extra keys on itself and on
    // every nested row, so a newer relay can add fields before the page reads them.
    expect(parseAdminSpendResponse({ ...withFields, extra: 1 })).toEqual(withFields)
    expect(parseAdminSpendResponse({
      ...withFields, extra: 1,
      byAdvocate: [{ email: EMAIL, calls: 1, microUsd: 2, ikMicroUsd: 0, extra: 1 }],
      byPaper: [{ paper: 'petition', calls: 1, microUsd: 2, extra: 1 }],
      days: [{ day: '2026-12-21', microUsd: 2, extra: 1 }],
      unreadable: { emails: [], split: false, extra: 1 },
      defaults: { ...PLAN, extra: 1 },
      limitHits: [{ email: EMAIL, limit: 'day_drafts', count: 2, lastMs: AT, dry: true, extra: 1 }],
      periods: [{
        ...entry, extra: 1, ownPlan: { draftsPerDay: 7, autoRenew: true, extra: 1 },
        draftsPer25: { tooEarly: true, drafts: 0, extra: 1 },
        papers: [{ paper: 'petition', calls: 1, microUsd: 2, drafts: 0, extra: 1 }],
        period: { ...VIEW, extra: 1, plan: { ...PLAN, extra: 1 } },
      }],
    })).toEqual({
      ...withFields,
      byAdvocate: [{ email: EMAIL, calls: 1, microUsd: 2, ikMicroUsd: 0 }],
      byPaper: [{ paper: 'petition', calls: 1, microUsd: 2 }],
      days: [{ day: '2026-12-21', microUsd: 2 }],
      limitHits: [{ email: EMAIL, limit: 'day_drafts', count: 2, lastMs: AT, dry: true }],
      periods: [{
        ...entry, ownPlan: { draftsPerDay: 7, autoRenew: true }, draftsPer25: { tooEarly: true, drafts: 0 },
        papers: [{ paper: 'petition', calls: 1, microUsd: 2, drafts: 0 }], period: VIEW,
      }],
    })
    // Damaged known fields or a missing required field are still refused, never read as zero.
    expect(parseAdminSpendResponse({ ...old, defaults: { ...PLAN, drafts: -1 } })).toBeNull()
    expect(parseAdminSpendResponse({ ...old, defaults: { ...PLAN, drafts: undefined } })).toBeNull()
    // When draftsPer25.tooEarly is true, a present value key of the wrong type is still refused.
    expect(parseAdminSpendResponse({
      ...old, periods: [{ ...entry, draftsPer25: { tooEarly: true, drafts: 0, value: 'x' } }],
    })).toBeNull()
    // draftsPer25.value is a count rounded to one decimal: keep decimals, refuse negatives and unsafe numbers.
    const withValue = (value: number) => ({
      ...old, periods: [{ ...entry, draftsPer25: { tooEarly: false, drafts: 2, value } }],
    })
    expect(parseAdminSpendResponse(withValue(1.5))).toEqual(withValue(1.5))
    expect(parseAdminSpendResponse(withValue(Number.MAX_SAFE_INTEGER))).toEqual(withValue(Number.MAX_SAFE_INTEGER))
    expect(parseAdminSpendResponse(withValue(2 ** 60))).toBeNull()
    expect(parseAdminSpendResponse(withValue(Number.MAX_SAFE_INTEGER + 2))).toBeNull()
    expect(parseAdminSpendResponse(withValue(-0.1))).toBeNull()
    expect(parseAdminSpendResponse({ ...old, month: 1 })).toBeNull()
    const { month: _month, ...noMonth } = old
    expect(parseAdminSpendResponse(noMonth)).toBeNull()
    // largestCallMicroUsd must be a positive whole number when present; an old relay answer without it is kept.
    expect(parseAdminSpendResponse({ ...old, largestCallMicroUsd: 0 })).toBeNull()
    expect(parseAdminSpendResponse({ ...old, largestCallMicroUsd: -1 })).toBeNull()
    expect(parseAdminSpendResponse({ ...old, largestCallMicroUsd: 1.5 })).toBeNull()
    expect(parseAdminSpendResponse({ ...old, largestCallMicroUsd: '5' })).toBeNull()
    // smallestDraftCallMicroUsd is read the same way: a positive whole number, or refused.
    expect(parseAdminSpendResponse({ ...old, smallestDraftCallMicroUsd: 0 })).toBeNull()
    expect(parseAdminSpendResponse({ ...old, smallestDraftCallMicroUsd: -1 })).toBeNull()
    expect(parseAdminSpendResponse({ ...old, smallestDraftCallMicroUsd: 1.5 })).toBeNull()
    expect(parseAdminSpendResponse({ ...old, smallestDraftCallMicroUsd: '5' })).toBeNull()
    expect(parseAdminSpendResponse({ ...old, periods: [{ ...entry, ownPlan: { draftsPerDay: -1 } }] })).toBeNull()
    expect(parseAdminSpendResponse({ ...old, unreadable: { emails: [], split: true } })).not.toBeNull()
    // Optional fields stay absent when the relay did not send them.
    const parsed = parseAdminSpendResponse(old)
    expect(parsed !== null && 'defaults' in parsed).toBe(false)
    expect(parsed !== null && 'largestCallMicroUsd' in parsed).toBe(false)
    expect(parsed !== null && 'smallestDraftCallMicroUsd' in parsed).toBe(false)
    expect(parsed?.periods[0] !== undefined && 'ownPlan' in parsed.periods[0]).toBe(false)
  })
})
