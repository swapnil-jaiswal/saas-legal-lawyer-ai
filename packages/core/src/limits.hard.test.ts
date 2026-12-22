// Hard parser tests for limits.ts (PLAN3 PR 3b/3c contract). Invented data only.
// Every parser must return null on damaged input, never throw, never pass a damaged number.
import { describe, expect, it } from 'vitest'
import {
  ADMIN_CAPS_PATHS, LIMIT_KINDS, MORE_NOTE_MAX_CHARS, REQUEST_MORE_PATH, RESET_COUNTERS,
  isLimitKind, isPeriodViewOrNull, isPlanPart, isRequestState, parseActResponse, parseAllowanceView,
  parseCloseRequest, parseEmailRequest, parseLimitReached, parseLimitStop, parseMoreRequest,
  parseMoreRequestResponse, parseMoreRequestsResponse, parsePeriodHistoryRequest, parsePeriodHistoryResponse,
  parsePeriodView, parsePlanChange, parsePlanPart, parsePlanPartAnswer, parseReadingStopped, parseRenewRequest,
  parseResetCounterRequest, parseSetPlanRequest,
} from './limits'
import type { Parsed } from './limits'

type Raw = Record<string, unknown>

const EMAIL = 'advocate@example.com'
const OTHER_EMAIL = ['clerk', 'two'].join('-') + '@' + ['example', 'com'].join('.')
const ID = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
const AT = Date.UTC(2026, 11, 21, 6, 0)
const PLAN: Raw = {
  microUsd: 25_000_000, drafts: 100, days: 30, perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000,
  perDayMicroUsd: 6_000_000, draftsPerDay: 10, autoRenew: false,
}
const VIEW: Raw = {
  n: 1, startMs: AT, endsMs: AT + 30 * 86_400_000, enforced: false, plan: PLAN, spentMicroUsd: 1_500_000,
  settledMicroUsd: 1_000_000, calls: 4, drafts: 2, usedDays: 1, endedMs: null, endedBy: null,
}
const ROW: Raw = { email: EMAIL, askedMs: AT, limit: 'day_dollars', note: 'More this week, please.' }
const parsed = <T>(value: T | null): Parsed<T> =>
  (value === null || value === undefined ? { ok: false } : { ok: true, value: value as Exclude<T, undefined> })
const parseViewOrNull = (v: unknown): Parsed<ReturnType<typeof parsePeriodView>> =>
  (v === null ? { ok: true, value: null } : parsed(parsePeriodView(v)))
const parsePlanPartAnswerForAct = (v: unknown) => parsed(parsePlanPartAnswer(v))
const parseState = (v: unknown): Parsed<'open' | 'done' | null> =>
  (v === null || v === 'open' || v === 'done' ? { ok: true, value: v } : { ok: false })

const BAD_NUMS: unknown[] = [
  Number.NaN, Infinity, -Infinity, -1, -0.5, 0.1, 1.5, 2 ** 53, -(2 ** 53), Number.MAX_VALUE,
  Number.MIN_VALUE, 1e21, Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 1,
]
const BAD_VALUES: unknown[] = [null, undefined, true, false, '1', 'zq', {}, [], [1], () => 1, 10n, Symbol('zq')]
const NON_OBJECTS: unknown[] = [
  null, undefined, true, false, 0, -1, 1.5, Number.NaN, Infinity, 'zq', '', [], [{}], [1, 2], () => 1,
  Symbol('zq'), 10n,
]

const label = (v: unknown): string => {
  if (typeof v === 'bigint') return `${v}n`
  if (typeof v === 'symbol') return v.toString()
  if (typeof v === 'function') return 'fn'
  try { return JSON.stringify(v) ?? String(v) } catch { return String(v) }
}

const refuse = (name: string, parse: (v: unknown) => unknown, raws: unknown[]): void => {
  for (const raw of raws) {
    let out: unknown = 'not-called'
    expect(() => { out = parse(raw) }, `${name} threw on ${label(raw)}`).not.toThrow()
    expect(out, `${name} accepted ${label(raw)}`).toBeNull()
  }
}

const withField = (base: Raw, key: string, value: unknown): Raw => ({ ...base, [key]: value })
const without = (base: Raw, key: string): Raw => {
  const out: Raw = { ...base }
  delete out[key]
  return out
}
// JSON.parse makes `__proto__` an own enumerable key exactly as the wire does.
const withProtoKey = (base: Raw, proto: unknown = { zqPolluted: true }): unknown =>
  JSON.parse(JSON.stringify({ ...base, ['__proto__']: proto })) as unknown

const numbersSafe = (v: unknown, depth = 0): boolean => {
  if (depth > 25) return false
  if (typeof v === 'number') return Number.isSafeInteger(v) && v >= 0
  if (v === null || typeof v !== 'object') return true
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i += 1) {
      if (!(i in v)) return false
      if (!numbersSafe(v[i], depth + 1)) return false
    }
    return true
  }
  for (const key of Object.keys(v)) {
    if (!numbersSafe((v as Raw)[key], depth + 1)) return false
  }
  return true
}

describe('constants and type guards', () => {
  it('keeps the limit and caps tables exact', () => {
    expect(LIMIT_KINDS).toHaveLength(7)
    expect(ADMIN_CAPS_PATHS).toHaveLength(6)
    expect(RESET_COUNTERS).toHaveLength(4)
    expect(MORE_NOTE_MAX_CHARS).toBe(200)
    expect(REQUEST_MORE_PATH).toBe('/v1/me/request-more')
  })

  it('isLimitKind refuses everything but the seven names', () => {
    for (const kind of LIMIT_KINDS) expect(isLimitKind(kind)).toBe(true)
    refuse('isLimitKind', (v) => (isLimitKind(v) ? v : null), [
      ...BAD_VALUES, ...BAD_NUMS, 'DAY_DRAFTS', 'period-dollar', 'day_drafts ', 'toString', '__proto__',
    ])
    expect(isLimitKind('toString')).toBe(false)
    expect(isLimitKind('__proto__')).toBe(false)
  })

  it('isRequestState allows only null, open and done', () => {
    expect(isRequestState(null)).toBe(true)
    expect(isRequestState('open')).toBe(true)
    expect(isRequestState('done')).toBe(true)
    for (const v of [...BAD_VALUES.filter((x) => x !== null), ...BAD_NUMS, 'OPEN', 'open ', 'closed', {}]) {
      expect(isRequestState(v), label(v)).toBe(false)
    }
  })

  it('isPlanPart and isPeriodViewOrNull mirror their parsers', () => {
    expect(isPlanPart({})).toBe(true)
    expect(isPlanPart(PLAN)).toBe(true)
    expect(isPlanPart({ ...PLAN, drafts: Number.NaN })).toBe(false)
    expect(isPlanPart([])).toBe(false)
    expect(isPlanPart(null)).toBe(false)
    expect(isPeriodViewOrNull(null)).toBe(true)
    expect(isPeriodViewOrNull(VIEW)).toBe(true)
    expect(isPeriodViewOrNull({ ...VIEW, spentMicroUsd: Infinity })).toBe(false)
    expect(isPeriodViewOrNull([])).toBe(false)
    expect(isPeriodViewOrNull(undefined)).toBe(false)
  })
})

describe('parseLimitStop and parseLimitReached', () => {
  it('reads valid stops at the edges', () => {
    expect(parseLimitStop({ limit: 'day_drafts', untilMs: 0 })).toEqual({ limit: 'day_drafts', untilMs: 0 })
    expect(parseLimitStop({ limit: 'period_days', untilMs: Number.MAX_SAFE_INTEGER }))
      .toEqual({ limit: 'period_days', untilMs: Number.MAX_SAFE_INTEGER })
    expect(parseLimitStop({ limit: 'hour_dollars', untilMs: null })).toEqual({ limit: 'hour_dollars', untilMs: null })
    // Decision (docs/RELEASES.md, Answer parsers): an answer ignores an unknown extra key.
    expect(parseLimitStop({ limit: 'day_drafts', untilMs: AT, extra: 1 }))
      .toEqual({ limit: 'day_drafts', untilMs: AT })
    expect(parseLimitStop({ limit: 'day_drafts', untilMs: AT, extra: Number.NaN }))
      .toEqual({ limit: 'day_drafts', untilMs: AT })
  })

  it('refuses damaged stops', () => {
    const base: Raw = { limit: 'day_drafts', untilMs: AT }
    refuse('parseLimitStop', parseLimitStop, [
      ...NON_OBJECTS, { limit: 'day_drafts' }, { untilMs: null },
      ...BAD_VALUES.map((v) => withField(base, 'limit', v)),
      ...BAD_VALUES.filter((v) => v !== null).map((v) => withField(base, 'untilMs', v)),
      ...BAD_NUMS.map((v) => withField(base, 'untilMs', v)),
      ...BAD_NUMS.map((v) => withField(base, 'limit', v)),
      { limit: ` ${'day_drafts'} `.slice(1, -1) + ' ', untilMs: null },
    ])
  })

  it('reads a 429 body and refuses damaged parts', () => {
    const body: Raw = { error: { code: 'limit_reached', message: 'm' }, limit: 'day_drafts', untilMs: AT }
    expect(parseLimitReached({ ...body, extra: 'allowed body field' }))
      .toEqual({ limit: 'day_drafts', untilMs: AT })
    refuse('parseLimitReached', parseLimitReached, [
      ...NON_OBJECTS,
      {}, { error: null }, { error: [] }, { error: 'limit_reached' }, { error: {} },
      { error: { code: 'quota_exceeded' } }, { error: { code: 'limit_reached' } },
      withField(body, 'limit', 'month'), withField(body, 'limit', 1), withField(body, 'limit', []),
      ...BAD_NUMS.map((v) => withField(body, 'untilMs', v)),
      ...BAD_VALUES.filter((v) => v !== null).map((v) => withField(body, 'untilMs', v)),
      withField(body, 'error', withProtoKey({ code: 'quota_exceeded' })),
    ])
  })
})

describe('parseReadingStopped', () => {
  it('reads valid stops and refuses damaged parts', () => {
    const base: Raw = { limit: 'paper_dollars', untilMs: null, partsDone: 2, of: 5 }
    expect(parseReadingStopped(base)).toEqual(base)
    expect(parseReadingStopped({ ...base, untilMs: AT, partsDone: 0, of: 1 })).not.toBeNull()
    expect(parseReadingStopped({ ...base, of: Number.MAX_SAFE_INTEGER })).not.toBeNull()
    // M1: every part read, the joining step refused: partsDone equal to of is kept.
    expect(parseReadingStopped({ ...base, partsDone: 5, of: 5 })).toEqual({ ...base, partsDone: 5, of: 5 })
    // Decision (docs/RELEASES.md, Answer parsers): an answer ignores an unknown extra key.
    expect(parseReadingStopped({ ...base, extra: 1 })).toEqual(base)
    expect(parseReadingStopped({ ...base, extra: Number.NaN })).toEqual(base)
    refuse('parseReadingStopped', parseReadingStopped, [
      ...NON_OBJECTS,
      ...['limit', 'untilMs', 'partsDone', 'of'].map((k) => without(base, k)),
      ...BAD_VALUES.map((v) => withField(base, 'partsDone', v)),
      ...BAD_VALUES.map((v) => withField(base, 'of', v)),
      ...BAD_NUMS.map((v) => withField(base, 'partsDone', v)),
      ...BAD_NUMS.map((v) => withField(base, 'of', v)),
      ...BAD_NUMS.map((v) => withField(base, 'untilMs', v)),
      ...BAD_NUMS.map((v) => withField(base, 'limit', v)),
      withField(base, 'of', 0),
      withField(withField(base, 'partsDone', 6), 'of', 5),
      { ...base, partsDone: -1 }, { ...base, of: 2, partsDone: 3 },
    ])
  })
})

describe('parsePlanPart and parsePlanChange', () => {
  const NUM_FIELDS = ['microUsd', 'drafts', 'days', 'perDocumentMicroUsd', 'perHourMicroUsd', 'perDayMicroUsd', 'draftsPerDay']

  it('plan part accepts 0, bounds and rejects the rest', () => {
    expect(parsePlanPart({})).toEqual({})
    expect(parsePlanPart(PLAN)).toEqual(PLAN)
    expect(parsePlanPart({ drafts: 0, days: 1, autoRenew: true })).toEqual({ drafts: 0, days: 1, autoRenew: true })
    expect(parsePlanPart({ drafts: 1000, days: 366, microUsd: Number.MAX_SAFE_INTEGER })).not.toBeNull()
    refuse('parsePlanPart', parsePlanPart, [
      ...NON_OBJECTS, withProtoKey(PLAN), { ...PLAN, extra: 1 }, { rule: 'on' },
      { ...PLAN, drafts: 1001 }, { ...PLAN, days: 367 }, { ...PLAN, drafts: -1 }, { ...PLAN, days: -1 },
      ...NUM_FIELDS.flatMap((k) => [
        ...BAD_VALUES.map((v) => withField(PLAN, k, v)),
        ...BAD_NUMS.map((v) => withField(PLAN, k, v)),
      ]),
      ...BAD_VALUES.filter((v) => typeof v !== 'boolean').map((v) => withField(PLAN, 'autoRenew', v)),
      ...BAD_NUMS.map((v) => withField(PLAN, 'autoRenew', v)),
      ...['toString', 'constructor', 'valueOf', 'rule', '__proto__', 'x'.repeat(5000)]
        .map((k) => withField(PLAN, k, 1)),
    ])
  })

  it('plan part output holds only validated numeric fields', () => {
    for (const raw of [
      {}, PLAN, { drafts: 0 }, { microUsd: 42, autoRenew: true },
    ]) {
      const out = parsePlanPart(raw)
      expect(out).not.toBeNull()
      expect(numbersSafe(out)).toBe(true)
      expect(Object.keys(out as Raw).every((k) => NUM_FIELDS.includes(k) || k === 'autoRenew')).toBe(true)
    }
  })

  it('plan change allows null (default), 0 and bounds; refuses everything else', () => {
    expect(parsePlanChange({})).toEqual({})
    expect(parsePlanChange({ drafts: null, autoRenew: null })).toEqual({ drafts: null, autoRenew: null })
    expect(parsePlanChange({ drafts: 0, days: 366, microUsd: Number.MAX_SAFE_INTEGER, autoRenew: false })).not.toBeNull()
    refuse('parsePlanChange', parsePlanChange, [
      ...NON_OBJECTS, withProtoKey(PLAN), withProtoKey({}), withField({ drafts: null }, '__proto__', null),
      { unknown: null }, { unknown: 1 }, { rule: 'on' }, { rule: null }, { ...PLAN, extra: null },
      { ...PLAN, drafts: 1001 }, { ...PLAN, days: 367 }, { ...PLAN, drafts: -1 },
      ...NUM_FIELDS.flatMap((k) => [
        ...BAD_VALUES.filter((v) => v !== null).map((v) => withField(PLAN, k, v)),
        ...BAD_NUMS.map((n) => withField(PLAN, k, n)),
      ]),
      ...BAD_VALUES.filter((v) => v !== null && typeof v !== 'boolean').map((v) => withField(PLAN, 'autoRenew', v)),
      ...BAD_NUMS.map((v) => withField(PLAN, 'autoRenew', v)),
    ])
  })

  it('plan change output holds only validated numeric fields', () => {
    for (const raw of [{}, { drafts: null, autoRenew: null }, { days: 0, autoRenew: true }]) {
      const out = parsePlanChange(raw)
      expect(out).not.toBeNull()
      expect(numbersSafe(out)).toBe(true)
    }
    expect(Object.keys(parsePlanChange({ drafts: null }) as Raw)).toEqual(['drafts'])
  })
})

describe('admin request parsers', () => {
  it('renew accepts base, plan and save rules', () => {
    expect(parseRenewRequest({ idempotencyId: ID, email: EMAIL, seenN: 0 })).toEqual({ idempotencyId: ID, email: EMAIL, seenN: 0 })
    expect(parseRenewRequest({ idempotencyId: ID, email: EMAIL, seenN: 2, plan: { drafts: 0 }, save: true }))
      .toEqual({ idempotencyId: ID, email: EMAIL, seenN: 2, plan: { drafts: 0 }, save: true })
    expect(parseRenewRequest({ idempotencyId: ID, email: OTHER_EMAIL, seenN: 0, plan: {} }))
      .toEqual({ idempotencyId: ID, email: OTHER_EMAIL, seenN: 0, plan: {} })
  })

  it('renew refuses damaged fields, save misuse, extras and proto', () => {
    const base: Raw = { idempotencyId: ID, email: EMAIL, seenN: 0, plan: { drafts: 50 }, save: true }
    refuse('parseRenewRequest', parseRenewRequest, [
      ...NON_OBJECTS, withProtoKey(base), withProtoKey({ idempotencyId: ID, email: EMAIL }),
      withField(base, 'seenN', -1), withField(base, 'seenN', 1.5), withField(base, 'seenN', '0'),
      withField(base, 'seenN', null), without(base, 'seenN'),
      { email: EMAIL }, { idempotencyId: ID }, { ...base, extra: 1 }, { ...base, extra: null },
      withField(base, 'idempotencyId', ''), withField(base, 'idempotencyId', 'i'.repeat(201)),
      withField(base, 'idempotencyId', 1), withField(base, 'idempotencyId', []),
      withField(base, 'email', ''), withField(base, 'email', 'nobody'), withField(base, 'email', 1),
      withField(base, 'email', [EMAIL]),
      withField(base, 'email', 'a'.repeat(319) + '@b'),
      withField(base, 'email', 1),
      ...BAD_VALUES.filter((v) => v !== true && v !== undefined).map((v) => withField(base, 'save', v)),
      withField(withField(base, 'save', true), 'plan', undefined),
      withField(withField(base, 'save', true), 'plan', null),
      withField(withField(base, 'save', true), 'plan', []),
      withField(base, 'plan', { drafts: Number.NaN }), withField(base, 'plan', { drafts: -1 }),
      withField(base, 'plan', { drafts: 1.5 }), withField(base, 'plan', { drafts: '5' }),
      withField(base, 'plan', { drafts: 2 ** 53 }), withField(base, 'plan', { drafts: 1001 }),
      withField(base, 'plan', { colour: 1 }), withField(base, 'plan', { autoRenew: 1 }),
      withField(base, 'plan', withProtoKey({ drafts: 5 })),
    ])
  })

  it('set-plan accepts base change shapes and refuses damage', () => {
    expect(parseSetPlanRequest({ idempotencyId: ID, email: EMAIL, change: {} }))
      .toEqual({ idempotencyId: ID, email: EMAIL, change: {} })
    const change = { perHourMicroUsd: null, draftsPerDay: 0, autoRenew: true }
    expect(parseSetPlanRequest({ idempotencyId: ID, email: EMAIL, change }))
      .toEqual({ idempotencyId: ID, email: EMAIL, change })
    const base: Raw = { idempotencyId: ID, email: EMAIL, change: { days: 7 } }
    refuse('parseSetPlanRequest', parseSetPlanRequest, [
      ...NON_OBJECTS, withProtoKey(base), { idempotencyId: ID, email: EMAIL },
      { idempotencyId: ID, email: EMAIL, change: null },
      { idempotencyId: ID, email: EMAIL, change: [] },
      { idempotencyId: ID, email: EMAIL, change: withProtoKey({ drafts: 1 }) },
      { ...base, extra: 1 }, withField(base, 'change', { days: 367 }),
      withField(base, 'change', { days: Number.NaN }), withField(base, 'change', { unknown: null }),
      withField(base, 'idempotencyId', ''), withField(base, 'idempotencyId', 'i'.repeat(201)),
      withField(base, 'email', 'bad'), withField(base, 'email', 'a'.repeat(320) + '@b'),
      withProtoKey(base),
    ])
  })

  it('email requests accept only { email }', () => {
    expect(parseEmailRequest({ email: EMAIL })).toEqual({ email: EMAIL })
    expect(parsePeriodHistoryRequest({ email: OTHER_EMAIL })).toEqual({ email: OTHER_EMAIL })
    const bad: unknown[] = [
      ...NON_OBJECTS, {}, { email: EMAIL, extra: 1 }, { email: EMAIL, extra: null },
      withProtoKey({ email: EMAIL }), { email: '' }, { email: 'nobody' }, { email: 1 }, { email: null },
      { email: [EMAIL] }, { email: 'a'.repeat(319) + '@b' },
    ]
    refuse('parseEmailRequest', parseEmailRequest, bad)
    refuse('parsePeriodHistoryRequest', parsePeriodHistoryRequest, bad)
  })

  it('close request and reset request refuse damage', () => {
    const close: Raw = { idempotencyId: ID, email: EMAIL }
    expect(parseCloseRequest(close)).toEqual(close)
    refuse('parseCloseRequest', parseCloseRequest, [
      ...NON_OBJECTS, withProtoKey(close), { ...close, extra: 1 }, without(close, 'idempotencyId'),
      without(close, 'email'), withField(close, 'idempotencyId', ''), withField(close, 'idempotencyId', 'i'.repeat(201)),
      withField(close, 'email', ''), withField(close, 'email', 'nobody'), withField(close, 'email', 1),
    ])
    for (const counter of RESET_COUNTERS) {
      const req: Raw = { idempotencyId: ID, email: EMAIL, counter }
      expect(parseResetCounterRequest(req)).toEqual(req)
    }
    const reset: Raw = { idempotencyId: ID, email: EMAIL, counter: 'day_drafts' }
    refuse('parseResetCounterRequest', parseResetCounterRequest, [
      ...NON_OBJECTS, withProtoKey(reset), { ...reset, extra: 1 }, without(reset, 'counter'),
      ...['period_dollars', 'period_drafts', 'period_days', 'hour_drafts', 'DAY_DRAFTS', 'day_drafts ',
        'toString', '__proto__', ''].map((v) => withField(reset, 'counter', v)),
      ...BAD_VALUES.map((v) => withField(reset, 'counter', v)),
      ...BAD_NUMS.map((v) => withField(reset, 'counter', v)),
      withField(reset, 'idempotencyId', ''), withField(reset, 'idempotencyId', 'i'.repeat(201)),
      withField(reset, 'email', 'nobody'),
    ])
  })
})

describe('Request more parsers', () => {
  it('more request reads limits and the 200 code point note rule', () => {
    expect(parseMoreRequest({ limit: null, note: '' })).toEqual({ limit: null, note: '' })
    expect(parseMoreRequest({ limit: 'day_drafts', note: 'Zq' })).toEqual({ limit: 'day_drafts', note: 'Zq' })
    const emoji200 = '😀'.repeat(200)
    expect(parseMoreRequest({ limit: 'period_drafts', note: `  ${emoji200}  ` }))
      .toEqual({ limit: 'period_drafts', note: `  ${emoji200}  ` })
    expect(parseMoreRequest({ limit: null, note: ' '.repeat(50_000) + 'a'.repeat(200) + ' '.repeat(50_000) }))
      .not.toBeNull()
  })

  it('more request refuses damage, long text and extras', () => {
    const base: Raw = { limit: 'day_drafts', note: 'Zq note' }
    refuse('parseMoreRequest', parseMoreRequest, [
      ...NON_OBJECTS, withProtoKey(base), { ...base, extra: 1 }, { ...base, extra: null },
      { note: 'Zq' }, { limit: null }, { limit: 'month', note: '' }, { limit: 1, note: '' },
      { limit: null, note: 'a'.repeat(MORE_NOTE_MAX_CHARS + 1) },
      { limit: null, note: '😀'.repeat(MORE_NOTE_MAX_CHARS) + 'a' },
      { limit: null, note: 'a'.repeat(100_000) },
      { limit: null, note: ` ${'a'.repeat(201)} ` },
      ...BAD_VALUES.filter((v) => v !== null).map((v) => withField(base, 'limit', v)),
      ...BAD_VALUES.filter((v) => typeof v !== 'string').map((v) => withField(base, 'note', v)),
      ...BAD_NUMS.map((v) => withField(base, 'limit', v)),
      ...BAD_NUMS.map((v) => withField(base, 'note', v)),
    ])
  })

  it('more response reads open and refuses damaged askedMs', () => {
    expect(parseMoreRequestResponse({ state: 'open', askedMs: AT })).toEqual({ state: 'open', askedMs: AT })
    expect(parseMoreRequestResponse({ state: 'open', askedMs: 0, extra: Number.NaN }))
      .toEqual({ state: 'open', askedMs: 0 })
    const base: Raw = { state: 'open', askedMs: AT }
    refuse('parseMoreRequestResponse', parseMoreRequestResponse, [
      ...NON_OBJECTS, withField(base, 'state', 'done'), withField(base, 'state', 'OPEN'),
      withField(base, 'state', 'open '), withField(base, 'state', null), without(base, 'state'),
      without(base, 'askedMs'),
      ...BAD_VALUES.map((v) => withField(base, 'askedMs', v)),
      ...BAD_NUMS.map((v) => withField(base, 'askedMs', v)),
      ...BAD_VALUES.map((v) => withField(base, 'state', v)),
    ])
  })

  it('more requests rows read cleanly and refuse damaged fields', () => {
    expect(parseMoreRequestsResponse({ rows: [] })).toEqual({ rows: [] })
    expect(parseMoreRequestsResponse({ rows: [ROW] })).toEqual({ rows: [ROW] })
    expect(parseMoreRequestsResponse({ rows: [ROW], extra: 'x' })).toEqual({ rows: [ROW] })
    expect(parseMoreRequestsResponse({ rows: [{ ...ROW, extra: Number.NaN }] })).toEqual({ rows: [ROW] })
    const base: Raw = { rows: [ROW] }
    refuse('parseMoreRequestsResponse', parseMoreRequestsResponse, [
      ...NON_OBJECTS, { rows: null }, { rows: {} }, { rows: 'x' }, { rows: [null] },
      { rows: [{}] }, { rows: [[ROW]] }, without(base, 'rows'),
      ...['email', 'askedMs', 'limit', 'note'].flatMap((k) => [
        without(ROW, k),
        ...BAD_VALUES.filter((v) => (k === 'limit' ? v !== null : k !== 'note' || typeof v !== 'string'))
          .map((v) => ({ rows: [withField(ROW, k, v)] })),
        ...BAD_NUMS.map((v) => ({ rows: [withField(ROW, k, v)] })),
      ]),
      { rows: [{ ...ROW, email: 'nobody' }] }, { rows: [{ ...ROW, email: 'a'.repeat(319) + '@b' }] },
      { rows: [withField(ROW, 'limit', 'month')] }, { rows: [withField(ROW, 'note', 1)] },
      { rows: [ROW, withField(ROW, 'askedMs', Number.NaN)] },
    ])
  })
})

describe('period view and history parsers', () => {
  const VIEW_NUMS = ['n', 'startMs', 'endsMs', 'spentMicroUsd', 'settledMicroUsd', 'calls', 'drafts', 'usedDays']

  it('period view reads valid views at the edges', () => {
    expect(parsePeriodView(VIEW)).toEqual(VIEW)
    expect(parsePeriodView({ ...VIEW, endedMs: AT, endedBy: 'renewed' })).toEqual({ ...VIEW, endedMs: AT, endedBy: 'renewed' })
    expect(parsePeriodView({ ...VIEW, n: 0, spentMicroUsd: 0, usedDays: 0, endedBy: 'dayDrafts' })).not.toBeNull()
    expect(parsePeriodView({ ...VIEW, plan: { ...PLAN, drafts: 0, days: 0 } })).not.toBeNull()
    expect(parsePeriodView(withField(VIEW, 'plan', { ...PLAN, microUsd: Number.MAX_SAFE_INTEGER }))).not.toBeNull()
    // Decision (docs/RELEASES.md, Answer parsers): an extra key on a view or its plan is ignored and dropped.
    expect(parsePeriodView({ ...VIEW, zqExtra: 1 })).toEqual(VIEW)
    expect(parsePeriodView(withField(VIEW, 'plan', { ...PLAN, extra: 1 }))).toEqual(VIEW)
    expect(parsePeriodView(withField(VIEW, 'plan', { ...PLAN, extra: null }))).toEqual(VIEW)
    expect(parsePeriodView(withField(VIEW, 'plan', withProtoKey(PLAN)))).toEqual(VIEW)
  })

  it('period view refuses every damaged field and nested plan damage', () => {
    refuse('parsePeriodView', parsePeriodView, [
      ...NON_OBJECTS,
      ...VIEW_NUMS.flatMap((k) => [
        without(VIEW, k),
        ...BAD_VALUES.map((v) => withField(VIEW, k, v)),
        ...BAD_NUMS.map((v) => withField(VIEW, k, v)),
      ]),
      without(VIEW, 'enforced'), without(VIEW, 'plan'), without(VIEW, 'endedMs'), without(VIEW, 'endedBy'),
      ...BAD_VALUES.filter((v) => typeof v !== 'boolean').map((v) => withField(VIEW, 'enforced', v)),
      ...BAD_NUMS.map((v) => withField(VIEW, 'enforced', v)),
      ...BAD_VALUES.filter((v) => v !== null).map((v) => withField(VIEW, 'endedMs', v)),
      ...BAD_NUMS.map((v) => withField(VIEW, 'endedMs', v)),
      ...BAD_VALUES.filter((v) => v !== null).map((v) => withField(VIEW, 'endedBy', v)),
      ...BAD_NUMS.map((v) => withField(VIEW, 'endedBy', v)),
      ...['bored', 'DAYDRAFTS', 'renewed ', 'toString', ''].map((v) => withField(VIEW, 'endedBy', v)),
      withField(VIEW, 'plan', null), withField(VIEW, 'plan', []),
      ...['microUsd', 'drafts', 'days', 'perDocumentMicroUsd', 'perHourMicroUsd', 'perDayMicroUsd', 'draftsPerDay']
        .flatMap((k) => [
          withField(VIEW, 'plan', without(PLAN, k)),
          ...BAD_VALUES.map((v) => withField(VIEW, 'plan', withField(PLAN, k, v))),
          ...BAD_NUMS.map((v) => withField(VIEW, 'plan', withField(PLAN, k, v))),
        ]),
      ...BAD_VALUES.filter((v) => typeof v !== 'boolean').map((v) => withField(VIEW, 'plan', withField(PLAN, 'autoRenew', v))),
      ...BAD_NUMS.map((v) => withField(VIEW, 'plan', withField(PLAN, 'autoRenew', v))),
      withField(VIEW, 'plan', { ...PLAN, drafts: 1001 }),
      withField(VIEW, 'plan', { ...PLAN, drafts: -1 }),
    ])
  })

  it('period history reads cleanly and refuses damage', () => {
    expect(parsePeriodHistoryResponse({ email: EMAIL, periods: [] })).toEqual({ email: EMAIL, periods: [] })
    expect(parsePeriodHistoryResponse({ email: EMAIL, periods: [VIEW] }))
      .toEqual({ email: EMAIL, periods: [VIEW] })
    expect(parsePeriodHistoryResponse({ email: EMAIL, periods: [VIEW], extra: Number.NaN }))
      .toEqual({ email: EMAIL, periods: [VIEW] })
    refuse('parsePeriodHistoryResponse', parsePeriodHistoryResponse, [
      ...NON_OBJECTS, {}, { periods: [VIEW] }, { email: EMAIL },
      { email: EMAIL, periods: null }, { email: EMAIL, periods: {} }, { email: EMAIL, periods: 'x' },
      { email: EMAIL, periods: [null] }, { email: EMAIL, periods: [{}] },
      { email: EMAIL, periods: [withField(VIEW, 'spentMicroUsd', Number.NaN)] },
      { email: EMAIL, periods: [VIEW, withField(VIEW, 'endedBy', 'bored')] },
      { email: 'nobody', periods: [VIEW] }, { email: 1, periods: [VIEW] },
      { email: 'a'.repeat(319) + '@b', periods: [VIEW] },
    ])
  })
})

describe('allowance and act response parsers', () => {
  const ALLOWANCE: Raw = {
    period: VIEW, leftMicroUsd: 500_000, stops: [{ limit: 'day_dollars', untilMs: AT }], pct: 80,
  }

  it('allowance reads valid views at the edges', () => {
    expect(parseAllowanceView(ALLOWANCE)).toEqual(ALLOWANCE)
    expect(parseAllowanceView({ period: null, leftMicroUsd: null, stops: [], pct: 0 }))
      .toEqual({ period: null, leftMicroUsd: null, stops: [], pct: 0 })
    expect(parseAllowanceView({ ...ALLOWANCE, pct: 100, leftMicroUsd: 0 })).not.toBeNull()
    expect(parseAllowanceView({ ...ALLOWANCE, leftMicroUsd: Number.MAX_SAFE_INTEGER })).not.toBeNull()
    expect(parseAllowanceView({ ...ALLOWANCE, extra: Number.NaN })).toEqual(ALLOWANCE)
    // Decision (docs/RELEASES.md, Answer parsers): an extra key on a stop is ignored and dropped.
    expect(parseAllowanceView(withField(ALLOWANCE, 'stops', [withField({ limit: 'day_dollars', untilMs: null }, 'extra', 1)])))
      .toEqual({ ...ALLOWANCE, stops: [{ limit: 'day_dollars', untilMs: null }] })
  })

  it('allowance refuses damaged fields, stops and nested period', () => {
    refuse('parseAllowanceView', parseAllowanceView, [
      ...NON_OBJECTS, {}, without(ALLOWANCE, 'period'),
      without(ALLOWANCE, 'leftMicroUsd'), without(ALLOWANCE, 'stops'), without(ALLOWANCE, 'pct'),
      withField(ALLOWANCE, 'period', undefined), withField(ALLOWANCE, 'period', []),
      withField(ALLOWANCE, 'period', withField(VIEW, 'spentMicroUsd', Number.NaN)),
      withField(ALLOWANCE, 'stops', null), withField(ALLOWANCE, 'stops', {}),
      withField(ALLOWANCE, 'stops', 'x'), withField(ALLOWANCE, 'stops', [null]),
      withField(ALLOWANCE, 'stops', [{ limit: 'x', untilMs: null }]),
      withField(ALLOWANCE, 'stops', [withField({ limit: 'day_dollars', untilMs: null }, 'untilMs', Number.NaN)]),
      ...BAD_VALUES.map((v) => withField(ALLOWANCE, 'pct', v)),
      ...BAD_NUMS.map((v) => withField(ALLOWANCE, 'pct', v)),
      ...BAD_VALUES.filter((v) => v !== null).map((v) => withField(ALLOWANCE, 'leftMicroUsd', v)),
      ...BAD_NUMS.map((v) => withField(ALLOWANCE, 'leftMicroUsd', v)),
      { ...ALLOWANCE, pct: 101 }, { ...ALLOWANCE, pct: 100.5 }, { ...ALLOWANCE, pct: -1 },
      { ...ALLOWANCE, pct: 2 ** 53 }, { ...ALLOWANCE, leftMicroUsd: -1 },
    ])
  })

  it('act response reads valid envelopes and refuses damage', () => {
    expect(parseActResponse({ result: 'applied', before: null, after: VIEW }, parseViewOrNull))
      .toEqual({ result: 'applied', before: null, after: VIEW })
    expect(parseActResponse({ result: 'repeat', before: {}, after: { draftsPerDay: 0 } }, parsePlanPartAnswerForAct))
      .toEqual({ result: 'repeat', before: {}, after: { draftsPerDay: 0 } })
    expect(parseActResponse({ result: 'applied', before: 'open', after: 'done' }, parseState))
      .toEqual({ result: 'applied', before: 'open', after: 'done' })
    expect(parseActResponse({ result: 'applied', before: 'open', after: 'done', extra: Number.NaN }, parseState))
      .toEqual({ result: 'applied', before: 'open', after: 'done' })
    const base: Raw = { result: 'applied', before: null, after: VIEW }
    refuse('parseActResponse', (v) => parseActResponse(v, parseViewOrNull), [
      ...NON_OBJECTS, {}, { result: 'applied' }, { result: 'applied', before: null },
      { result: 'applied', after: VIEW }, without(base, 'result'), without(base, 'before'), without(base, 'after'),
      withField(base, 'result', 'later'), withField(base, 'result', 'repeat '), withField(base, 'result', null),
      ...BAD_VALUES.map((v) => withField(base, 'result', v)),
      ...BAD_NUMS.map((v) => withField(base, 'result', v)),
      withField(base, 'before', 'open'), withField(base, 'before', {}), withField(base, 'before', []),
      withField(base, 'after', []),
      withField(base, 'after', withField(VIEW, 'spentMicroUsd', Number.NaN)),
      withField(base, 'after', withField(VIEW, 'plan', withField(PLAN, 'drafts', -1))),
    ])
    // Decision (docs/RELEASES.md, Answer parsers): an extra key on an inner answer is ignored by its parser, and
    // parseActResponse returns the rebuilt parsed inner value so unknown keys are dropped.
    expect(parseActResponse({ result: 'applied', before: null, after: { ...VIEW, extra: 1 } }, parseViewOrNull))
      .toEqual({ result: 'applied', before: null, after: VIEW })
    expect(parseActResponse({ result: 'applied', before: { unknown: null }, after: {} }, parsePlanPartAnswerForAct))
      .toEqual({ result: 'applied', before: {}, after: {} })
    refuse('parseActResponse(isPlanPart)', (v) => parseActResponse(v, parsePlanPartAnswerForAct), [
      { result: 'applied', before: null, after: {} },
      { result: 'applied', before: {}, after: { drafts: Number.NaN } },
      { result: 'applied', before: [], after: {} },
    ])
    refuse('parseActResponse(isRequestState)', (v) => parseActResponse(v, parseState), [
      { result: 'applied', before: 'open', after: 'gone' },
      { result: 'applied', before: 1, after: 'done' },
      { result: 'applied', before: null, after: undefined },
    ])
    // Decision (this piece): an inner { ok: true } with no value is refused, never accepted as undefined.
    const noValue = (() => ({ ok: true })) as unknown as (v: unknown) => Parsed<number>
    expect(parseActResponse({ result: 'applied', before: 1, after: 2 }, noValue)).toBeNull()
  })
})

describe('prototype keys never leak or pollute', () => {
  it('a __proto__ key on a strict parser input gives null and pollutes nothing', () => {
    const payloads: [string, unknown][] = [
      ['plan part', withProtoKey(PLAN)],
      ['plan change', withProtoKey({ drafts: null })],
      ['renew', withProtoKey({ idempotencyId: ID, email: EMAIL, seenN: 0 })],
      ['set plan', withProtoKey({ idempotencyId: ID, email: EMAIL, change: {} })],
      ['email', withProtoKey({ email: EMAIL })],
      ['close', withProtoKey({ idempotencyId: ID, email: EMAIL })],
      ['reset', withProtoKey({ idempotencyId: ID, email: EMAIL, counter: 'day_drafts' })],
      ['more', withProtoKey({ limit: null, note: 'Zq' })],
    ]
    const parsers: Record<string, (v: unknown) => unknown> = {
      'plan part': parsePlanPart, 'plan change': parsePlanChange,
      renew: parseRenewRequest, 'set plan': parseSetPlanRequest, email: parseEmailRequest, close: parseCloseRequest,
      reset: parseResetCounterRequest, more: parseMoreRequest,
    }
    for (const [key, payload] of payloads) {
      const parse = parsers[key]
      if (!parse) throw new Error(`no parser for ${key}`)
      expect(parse(payload), key).toBeNull()
    }
    expect(({} as Raw).zqPolluted).toBeUndefined()
  })

  it('tolerant response parsers drop an extra __proto__ key and return a clean object', () => {
    const stop = parseLimitStop(withProtoKey({ limit: 'day_drafts', untilMs: null }))
    expect(stop).toEqual({ limit: 'day_drafts', untilMs: null })
    expect(Object.hasOwn(stop as object, '__proto__')).toBe(false)
    const stopped = parseReadingStopped(withProtoKey({ limit: 'day_drafts', untilMs: null, partsDone: 0, of: 2 }))
    expect(stopped).toEqual({ limit: 'day_drafts', untilMs: null, partsDone: 0, of: 2 })
    expect(Object.hasOwn(stopped as object, '__proto__')).toBe(false)
    const view = parsePeriodView(withProtoKey(VIEW))
    expect(view).toEqual(VIEW)
    expect(Object.hasOwn(view as object, '__proto__')).toBe(false)
    const more = parseMoreRequestResponse(withProtoKey({ state: 'open', askedMs: AT }))
    expect(more).toEqual({ state: 'open', askedMs: AT })
    expect(Object.hasOwn(more as object, '__proto__')).toBe(false)
    const rows = parseMoreRequestsResponse(withProtoKey({ rows: [withProtoKey(ROW)] }))
    expect(rows).toEqual({ rows: [ROW] })
    const row0 = (rows as unknown as { rows: object[] } | null)?.rows[0]
    expect(row0).toBeDefined()
    expect(Object.hasOwn(row0 as object, '__proto__')).toBe(false)
    const history = parsePeriodHistoryResponse(withProtoKey({ email: EMAIL, periods: [VIEW] }))
    expect(history).toEqual({ email: EMAIL, periods: [VIEW] })
    expect(Object.hasOwn(history as object, '__proto__')).toBe(false)
    const allowance = parseAllowanceView(withProtoKey({
      period: null, leftMicroUsd: null, stops: [], pct: 0,
    }))
    expect(allowance).toEqual({ period: null, leftMicroUsd: null, stops: [], pct: 0 })
    expect(Object.hasOwn(allowance as object, '__proto__')).toBe(false)
    const act = parseActResponse(
      withProtoKey({ result: 'applied', before: null, after: VIEW }), parseViewOrNull,
    )
    expect(act).toEqual({ result: 'applied', before: null, after: VIEW })
    expect(Object.hasOwn(act as object, '__proto__')).toBe(false)
    // 429 bodies carry extra keys by contract, including an error message, but the parsed stop stays clean.
    expect(parseLimitReached(withProtoKey({ error: { code: 'limit_reached' }, limit: 'day_drafts', untilMs: null })))
      .toEqual({ limit: 'day_drafts', untilMs: null })
    expect(({} as Raw).zqPolluted).toBeUndefined()
  })
})

describe('500 generated damaged cases with a fixed seed', () => {
  const mulberry32 = (seed: number): (() => number) => {
    let a = seed >>> 0
    return () => {
      a = (a + 0x6d2b79f5) >>> 0
      let t = a
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  const childKeys = (v: unknown): (string | number)[] => {
    if (Array.isArray(v)) return v.length > 0 ? [0] : []
    if (v !== null && typeof v === 'object') return Object.keys(v as Raw)
    return []
  }
  const asRecord = (v: unknown): Record<string | number, unknown> => v as Record<string | number, unknown>
  const parentAt = (root: unknown, path: (string | number)[]): Record<string | number, unknown> => {
    let cur: unknown = root
    for (const k of path.slice(0, -1)) cur = asRecord(cur)[k]
    return asRecord(cur)
  }

  const cases: { name: string; parse: (v: unknown) => unknown; base: Raw }[] = [
    { name: 'limitStop', parse: parseLimitStop, base: { limit: 'day_drafts', untilMs: AT } },
    {
      name: 'limitReached', parse: parseLimitReached,
      base: { error: { code: 'limit_reached', message: 'm' }, limit: 'day_drafts', untilMs: AT },
    },
    {
      name: 'readingStopped', parse: parseReadingStopped,
      base: { limit: 'paper_dollars', untilMs: null, partsDone: 1, of: 3 },
    },
    { name: 'planPart', parse: parsePlanPart, base: PLAN },
    { name: 'planChange', parse: parsePlanChange, base: { drafts: 50, autoRenew: true } },
    { name: 'renew', parse: parseRenewRequest, base: { idempotencyId: ID, email: EMAIL, seenN: 0, plan: { drafts: 50 }, save: true } },
    {
      name: 'setPlan', parse: parseSetPlanRequest,
      base: { idempotencyId: ID, email: EMAIL, change: { days: 7, autoRenew: null } },
    },
    { name: 'email', parse: parseEmailRequest, base: { email: EMAIL } },
    { name: 'historyReq', parse: parsePeriodHistoryRequest, base: { email: EMAIL } },
    { name: 'close', parse: parseCloseRequest, base: { idempotencyId: ID, email: EMAIL } },
    {
      name: 'reset', parse: parseResetCounterRequest,
      base: { idempotencyId: ID, email: EMAIL, counter: 'day_drafts' },
    },
    { name: 'more', parse: parseMoreRequest, base: { limit: 'day_drafts', note: 'Zq note' } },
    { name: 'moreAnswer', parse: parseMoreRequestResponse, base: { state: 'open', askedMs: AT } },
    { name: 'rowsAnswer', parse: parseMoreRequestsResponse, base: { rows: [ROW] } },
    { name: 'view', parse: parsePeriodView, base: VIEW },
    { name: 'historyAnswer', parse: parsePeriodHistoryResponse, base: { email: EMAIL, periods: [VIEW] } },
    {
      name: 'allowance', parse: parseAllowanceView,
      base: { period: VIEW, leftMicroUsd: 500_000, stops: [{ limit: 'day_dollars', untilMs: AT }], pct: 80 },
    },
    {
      name: 'actAnswer', parse: (v) => parseActResponse(v, parseViewOrNull),
      base: { result: 'applied', before: null, after: VIEW },
    },
  ]

  it('runs 500 fixed-seed cases that never throw and never pass a damaged number', () => {
    const rnd = mulberry32(0x5eed2026)
    let nulls = 0
    let nonNulls = 0
    let count = 0
    for (let i = 0; i < 500; i += 1) {
      const pick = cases[Math.floor(rnd() * cases.length)]
      if (!pick) throw new Error('no generated case')
      let raw: unknown = JSON.parse(JSON.stringify(pick.base)) as Raw
      const kind = Math.floor(rnd() * 7)
      if (kind === 6) {
        raw = withProtoKey(raw as Raw)
      } else if (kind === 3) {
        raw = [raw]
      } else if (kind === 4) {
        raw = rnd() < 0.5 ? 'zq' : 10n
      } else {
        const obj = raw as Raw
        const path = (() => {
          const out: (string | number)[] = []
          let cur: unknown = obj
          for (;;) {
            const keys = childKeys(cur)
            if (keys.length === 0) break
            const key = keys[Math.floor(rnd() * keys.length)]
            if (key === undefined) break
            out.push(key)
            cur = asRecord(cur)[key]
            if (rnd() < 0.45) break
          }
          return out
        })()
        if (path.length === 0) {
          raw = 'zq'
        } else {
          const parent = parentAt(obj, path)
          const key = path[path.length - 1] as string | number
          if (kind === 0) {
            parent[key] = BAD_NUMS[Math.floor(rnd() * BAD_NUMS.length)]
          } else if (kind === 1) {
            parent[key] = BAD_VALUES[Math.floor(rnd() * BAD_VALUES.length)]
          } else if (kind === 2) {
            if (Array.isArray(parent)) parent.splice(Number(key), 1)
            else delete parent[key]
          } else if (kind === 5) {
            parent[key] = 'z'.repeat(5_000)
          } else {
            obj['zqExtra'] = 'zq'
          }
        }
      }
      let out: unknown = 'not-called'
      expect(() => { out = pick.parse(raw) }, `${pick.name} threw on case ${i} ${label(raw)}`).not.toThrow()
      expect(out === null || numbersSafe(out), `${pick.name} leaked a damaged value on case ${i} ${label(raw)}`)
        .toBe(true)
      if (out === null) nulls += 1
      else nonNulls += 1
      count += 1
    }
    expect(count).toBe(500)
    expect(nulls).toBeGreaterThan(0)
    expect(nonNulls).toBeGreaterThan(0)
    expect(({} as Raw).zqPolluted).toBeUndefined()
  })
})

// ---- damaged inputs that limits.ts once let through: now normal passing tests ----

describe('damaged inputs refused by the parsers', () => {
  it('parsePeriodView accepts an unknown extra key and drops it', () => {
    // Decision (docs/RELEASES.md, Answer parsers): a newer relay may add a field before the page reads it.
    expect(parsePeriodView({ ...VIEW, zqExtra: 1 })).toEqual(VIEW)
  })

  it('parsePeriodView never returns a damaged number in an extra key', () => {
    const out = parsePeriodView({ ...VIEW, zqExtra: Number.NaN })
    expect(out).toEqual(VIEW)
    expect(numbersSafe(out)).toBe(true)
  })

  it('parsePeriodView returns no own __proto__ key from the wire', () => {
    const out = parsePeriodView(withProtoKey(VIEW))
    expect(out).toEqual(VIEW)
    expect(Object.hasOwn((out ?? {}) as object, '__proto__')).toBe(false)
  })

  it('parseActResponse with a period view parser accepts a damaged value in an unknown extra key and drops it', () => {
    const before = { ...VIEW, zqExtra: Number.NaN }
    expect(parseActResponse({ result: 'applied', before, after: VIEW }, parseViewOrNull))
      .toEqual({ result: 'applied', before: VIEW, after: VIEW })
  })

  it('parseMoreRequestsResponse refuses a sparse rows array', () => {
    const rows: unknown[] = []
    rows.length = 1
    expect(parseMoreRequestsResponse({ rows })).toBeNull()
  })

  it('parsePeriodHistoryResponse refuses a sparse periods array', () => {
    const periods: unknown[] = []
    periods.length = 1
    expect(parsePeriodHistoryResponse({ email: EMAIL, periods })).toBeNull()
  })

  it('parseAllowanceView refuses a sparse stops array', () => {
    const stops: unknown[] = []
    stops.length = 1
    expect(parseAllowanceView({ period: null, leftMicroUsd: null, stops, pct: 0 })).toBeNull()
  })

  it('parseAllowanceView refuses a stops array with a trailing hole', () => {
    const stops: unknown[] = [{ limit: 'day_dollars', untilMs: null }]
    stops.length = 2
    expect(parseAllowanceView({ period: null, leftMicroUsd: null, stops, pct: 0 })).toBeNull()
  })

  it('parseMoreRequestsResponse refuses an over-long note on a row', () => {
    const row = { email: EMAIL, askedMs: AT, limit: null, note: 'Zq'.repeat(MORE_NOTE_MAX_CHARS) }
    expect(parseMoreRequestsResponse({ rows: [row] })).toBeNull()
  })
})