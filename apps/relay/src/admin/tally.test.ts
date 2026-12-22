// Admin page LATER items (9) and (15), piece AL-2: error counts by code and the per-account refusal history.
// Contract tests (AL-0), red until AL-2 builds admin/tally.ts. Counts and codes only: no path, no text, no id.
import { describe, expect, it, vi } from 'vitest'
import { ERROR_KEEP_DAYS, REFUSAL_CODES, REFUSAL_KEEP_DAYS } from '@arzi/core/apiAdminLater'
import type { AdminLaterLedger, TallyEvent } from '../signaturesAdminLater'
import {
  applyTally, errorCodeOf, errorDayKeys, errorsKey, isNotTallied, isRefusalCode, markNotTallied, noteOutcome,
  readErrorDays, readRefusalDays, refusalDayKeys, refusalsKey, sweepTally, tallyKeys,
} from './tally'

const A = 'sub-0001'
const DAY = '2030-01-15'
const NOW = Date.UTC(2030, 0, 15, 10, 0, 0)
const DAY_MS = 86_400_000

const run = (data: Map<string, unknown>, event: TallyEvent): void => {
  const values = new Map<string, unknown>()
  for (const key of tallyKeys(event)) if (data.has(key)) values.set(key, data.get(key))
  for (const [key, value] of applyTally(values, event)) data.set(key, value)
}

const errorJson = (code: string, status: number): Response =>
  new Response(JSON.stringify({ error: { code, message: 'x' } }), { status, headers: { 'content-type': 'application/json' } })

describe('tally keys', () => {
  it('names are the contract', () => {
    expect(errorsKey(DAY)).toBe(`errors:${DAY}`)
    expect(refusalsKey(DAY, A)).toBe(`refusals:${DAY}:${A}`)
  })

  it('a refusal of a known account reads both keys; any other error only the day aggregate', () => {
    expect(tallyKeys({ day: DAY, code: 'quota_exceeded', account: A }).sort())
      .toEqual([errorsKey(DAY), refusalsKey(DAY, A)].sort())
    expect(tallyKeys({ day: DAY, code: 'quota_exceeded', account: null })).toEqual([errorsKey(DAY)])
    expect(tallyKeys({ day: DAY, code: 'internal', account: A })).toEqual([errorsKey(DAY)])
  })

  it('isRefusalCode: the refusals an advocate meets, not the relay failures', () => {
    expect(isRefusalCode('quota_exceeded')).toBe(true)
    expect(isRefusalCode('service_paused')).toBe(true)
    expect(isRefusalCode('internal')).toBe(false)
    expect(isRefusalCode('upstream_timeout')).toBe(false)
    expect(isRefusalCode('bad_request')).toBe(false)
  })

  // Fix AF-2 (Opus M2): not_allowed is answered before the account is known to be allowed, so it is never a refusal
  // of an account: it is not in REFUSAL_CODES and it writes no refusals: key.
  it('M2: not_allowed is not a refusal code and writes no refusal key', () => {
    expect(REFUSAL_CODES).not.toContain('not_allowed')
    expect(isRefusalCode('not_allowed')).toBe(false)
    expect(tallyKeys({ day: DAY, code: 'not_allowed', account: A })).toEqual([errorsKey(DAY)])
  })
})

describe('applyTally', () => {
  it('counts per code and day, aggregate and per account', () => {
    const data = new Map<string, unknown>()
    run(data, { day: DAY, code: 'quota_exceeded', account: A })
    run(data, { day: DAY, code: 'quota_exceeded', account: A })
    run(data, { day: DAY, code: 'internal', account: A })
    run(data, { day: DAY, code: 'quota_exceeded', account: null })
    expect(data.get(errorsKey(DAY))).toEqual({ quota_exceeded: 3, internal: 1 })
    expect(data.get(refusalsKey(DAY, A))).toEqual({ quota_exceeded: 2 })
  })

  it('an unreadable counter restarts at one instead of throwing', () => {
    const data = new Map<string, unknown>([[errorsKey(DAY), 'garbage'], [refusalsKey(DAY, A), { quota_exceeded: -4 }]])
    run(data, { day: DAY, code: 'quota_exceeded', account: A })
    expect(data.get(errorsKey(DAY))).toEqual({ quota_exceeded: 1 })
    expect(data.get(refusalsKey(DAY, A))).toEqual({ quota_exceeded: 1 })
  })
})

describe('reading and sweeping', () => {
  it('refusal history: newest first, empty days left out, at most REFUSAL_KEEP_DAYS days', () => {
    const keys = refusalDayKeys(A, NOW)
    expect(keys).toHaveLength(REFUSAL_KEEP_DAYS)
    expect(keys).toContain(refusalsKey(DAY, A))
    expect(keys).toContain(refusalsKey('2030-01-02', A))
    expect(keys).not.toContain(refusalsKey('2030-01-01', A))
    const values = new Map<string, unknown>([
      [refusalsKey('2030-01-10', A), { service_paused: 1 }],
      [refusalsKey(DAY, A), { quota_exceeded: 2, ik_cap_reached: 1 }],
    ])
    expect(readRefusalDays(values, A, NOW)).toEqual([
      { day: DAY, counts: { quota_exceeded: 2, ik_cap_reached: 1 } },
      { day: '2030-01-10', counts: { service_paused: 1 } },
    ])
  })

  it('error counts: newest first over ERROR_KEEP_DAYS days', () => {
    expect(errorDayKeys(NOW)).toHaveLength(ERROR_KEEP_DAYS)
    const values = new Map<string, unknown>([[errorsKey('2030-01-14'), { internal: 4 }], [errorsKey(DAY), { not_found: 1 }]])
    expect(readErrorDays(values, NOW)).toEqual([
      { day: DAY, counts: { not_found: 1 } }, { day: '2030-01-14', counts: { internal: 4 } },
    ])
  })

  it('the sweep deletes only tally keys past their keep days', () => {
    const old = new Date(NOW - (REFUSAL_KEEP_DAYS + 1) * DAY_MS).toISOString().slice(0, 10)
    const oldErrors = new Date(NOW - (ERROR_KEEP_DAYS + 1) * DAY_MS).toISOString().slice(0, 10)
    const swept = sweepTally([refusalsKey(old, A), refusalsKey(DAY, A), errorsKey(old), errorsKey(oldErrors),
      'bonus:2030-01:' + A, 'auditSeq'], NOW)
    expect([...swept.keys()].sort()).toEqual([refusalsKey(old, A), errorsKey(oldErrors)].sort())
    for (const value of swept.values()) expect(value).toBeNull()
  })
})

describe('errorCodeOf and noteOutcome (the router hook)', () => {
  it('reads the code of an error answer and leaves the body readable', async () => {
    const res = errorJson('quota_exceeded', 429)
    expect(await errorCodeOf(res)).toBe('quota_exceeded')
    expect(await res.json()).toMatchObject({ error: { code: 'quota_exceeded' } })
    expect(await errorCodeOf(new Response('{}', { status: 200 }))).toBeNull()
    expect(await errorCodeOf(new Response('not json', { status: 500 }))).toBeNull()
    expect(await errorCodeOf(errorJson('made_up_code', 400))).toBeNull()
  })

  const ledger = (): AdminLaterLedger & { noteOutcome: ReturnType<typeof vi.fn> } => ({
    read: vi.fn(), act: vi.fn(), getMeAdmin: vi.fn(), noteOutcome: vi.fn(async () => undefined),
  })

  it('admin off: nothing is sent and nothing is scheduled', async () => {
    const l = ledger()
    const waitUntil = vi.fn()
    noteOutcome({ adminOn: false, ledger: l, response: errorJson('quota_exceeded', 429), account: A, nowMs: NOW, waitUntil })
    expect(waitUntil).not.toHaveBeenCalled()
    expect(l.noteOutcome).not.toHaveBeenCalled()
  })

  it('admin on: one noteOutcome with the day, code and account, through waitUntil', async () => {
    const l = ledger()
    const pending: Promise<unknown>[] = []
    noteOutcome({ adminOn: true, ledger: l, response: errorJson('quota_exceeded', 429), account: A, nowMs: NOW,
      waitUntil: (p) => { pending.push(p) } })
    await Promise.all(pending)
    expect(l.noteOutcome).toHaveBeenCalledTimes(1)
    expect(l.noteOutcome).toHaveBeenCalledWith({ day: DAY, code: 'quota_exceeded', account: A })
  })

  it('admin on: a success sends nothing; a rejected send is swallowed', async () => {
    const l = ledger()
    const pending: Promise<unknown>[] = []
    noteOutcome({ adminOn: true, ledger: l, response: new Response('{}', { status: 200 }), account: A, nowMs: NOW,
      waitUntil: (p) => { pending.push(p) } })
    await Promise.all(pending)
    expect(l.noteOutcome).not.toHaveBeenCalled()
    l.noteOutcome.mockRejectedValueOnce(new Error('down'))
    noteOutcome({ adminOn: true, ledger: l, response: errorJson('bad_request', 400), account: A, nowMs: NOW,
      waitUntil: (p) => { pending.push(p) } })
    await expect(Promise.all(pending)).resolves.toBeDefined()
  })

  // Fix AF-2 (Opus H1): the tally belongs to a signed-in, allowed account only, and never to a relay failure.
  it('H1: an answer with no account (401 no token, 404 unknown path) sends nothing and schedules nothing', async () => {
    const l = ledger()
    const waitUntil = vi.fn()
    for (const res of [errorJson('unauthenticated', 401), errorJson('not_found', 404)]) {
      noteOutcome({ adminOn: true, ledger: l, response: res, account: null, nowMs: NOW, waitUntil })
    }
    expect(waitUntil).not.toHaveBeenCalled()
    expect(l.noteOutcome).not.toHaveBeenCalled()
  })

  it('H1: upstream_unavailable, upstream_busy and internal are never tallied, even with an account', async () => {
    const l = ledger()
    const pending: Promise<unknown>[] = []
    const waitUntil = (p: Promise<unknown>): void => { pending.push(p) }
    for (const [code, status] of [['upstream_unavailable', 503], ['upstream_busy', 503],
      ['internal', 500]] as const) {
      noteOutcome({ adminOn: true, ledger: l, response: errorJson(code, status), account: A, nowMs: NOW, waitUntil })
    }
    await Promise.all(pending)
    expect(l.noteOutcome).not.toHaveBeenCalled()
  })

  // Decision (Opus 5.6 review): upstream_error stays tallied so a real provider failure shows in the admin counts;
  // only the answer of a failed ledger claim is marked and sends nothing (the ledger is the service that failed).
  it('a provider 502 upstream_error is tallied once', async () => {
    const l = ledger()
    const pending: Promise<unknown>[] = []
    noteOutcome({ adminOn: true, ledger: l, response: errorJson('upstream_error', 502), account: A, nowMs: NOW,
      waitUntil: (p) => { pending.push(p) } })
    await Promise.all(pending)
    expect(l.noteOutcome).toHaveBeenCalledTimes(1)
    expect(l.noteOutcome).toHaveBeenCalledWith({ day: DAY, code: 'upstream_error', account: A })
  })

  it('a failed ledger claim is marked not tallied: its 502 upstream_error sends nothing', async () => {
    const l = ledger()
    const waitUntil = vi.fn()
    const res = markNotTallied(errorJson('upstream_error', 502))
    expect(isNotTallied(res)).toBe(true)
    noteOutcome({ adminOn: true, ledger: l, response: res, account: A, nowMs: NOW, waitUntil })
    expect(waitUntil).not.toHaveBeenCalled()
    expect(l.noteOutcome).not.toHaveBeenCalled()
  })
})
