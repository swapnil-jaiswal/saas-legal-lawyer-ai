// PLAN3 3c, W6: routes/requestMore.ts. POST /v1/me/request-more (shape, the cleaned note, sign-in, the ledger op,
// the answer and the mail slot) and the allowanceOf helper of GET /v1/me. The ledger client is a fake here; the real
// Durable Object path is in router.requestMore.test.ts.
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AllowanceView, MoreRequestRow } from '@arzi/core/limits'
import type { Limits } from '@arzi/core/types'
import type { Env } from '../env'
import type { RouterDeps, RouteDepsBase } from '../signatures'
import type { RequestMoreResult } from '../ledgerMoreOps'
import { allowanceOf, handleRequestMore } from './requestMore'

const ops = vi.hoisted(() => ({
  requestMore: vi.fn(),
  allowance: vi.fn(),
  created: 0,
}))
vi.mock('../ledgerMoreOps', () => ({
  createMoreOpsLedger: () => {
    ops.created += 1
    return { requestMore: ops.requestMore, allowance: ops.allowance }
  },
}))

const NOW = Date.UTC(2030, 0, 15, 12, 0, 0)
const EMAIL = 'advocate@example.com'
const ACC = 'sub-0001'
const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const SECRET = 'PRIVATE NOTE MARKER Q'
const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}
const WITH_PERIOD: Limits = { ...limits, draftPeriod: { rule: 'on' } }
const env = { USAGE_LEDGER: {} as DurableObjectNamespace } as unknown as Env

const ALLOWANCE: AllowanceView = { period: null, leftMicroUsd: 2_000_000, stops: [], pct: 0 }

function setup(o: { onMoreRequest?: RouterDeps['onMoreRequest'] } = {}) {
  const waited: Promise<unknown>[] = []
  const deps: RouteDepsBase = {
    verify: async () => ({ ok: false, reason: 'missing' }),
    fetchJwks: async () => [],
    allowList: { isAllowed: async () => true },
    ledger: null,
    now: () => new Date(NOW),
    authorize: async () => ({
      ok: true, email: EMAIL, account: ACC, month: '2030-01',
      record: { month: '2030-01', draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 },
      limits, countsNew: false, reservation: null,
    }),
    respond: (status, body) => new Response(JSON.stringify(body), {
      status, headers: { 'Content-Type': 'application/json; charset=utf-8' },
    }),
    waitUntil: (promise) => { waited.push(promise) },
    ...(o.onMoreRequest === undefined ? {} : { onMoreRequest: o.onMoreRequest }),
  }
  return { deps, waited }
}

const req = (body: unknown, method = 'POST'): Request =>
  new Request(BASE + '/v1/me/request-more', {
    method,
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
    ...(method === 'POST' ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  })

afterEach(() => {
  vi.clearAllMocks()
})

describe('handleRequestMore', () => {
  it('refuses a method other than POST with 405 and reads no ledger', async () => {
    const { deps } = setup()
    const res = await handleRequestMore(req({ limit: null, note: '' }, 'GET'), env, deps)
    expect(res.status).toBe(405)
    expect((await res.json()) as { error: { code: string } }).toMatchObject({ error: { code: 'method_not_allowed' } })
    expect(ops.requestMore).not.toHaveBeenCalled()
  })

  it('refuses a damaged body with 400 bad_request and never echoes the note', async () => {
    const { deps } = setup()
    const bodies: unknown[] = [
      'not json',
      [],
      { limit: null },
      { limit: 'month', note: '' },
      { limit: null, note: `${SECRET} ${'x'.repeat(201)}` },
      { limit: null, note: 5 },
      { limit: null, note: '', extra: 1 },
    ]
    for (const body of bodies) {
      const res = await handleRequestMore(req(body), env, deps)
      expect(res.status, JSON.stringify(body)).toBe(400)
      const text = await res.text()
      expect(text).toContain('"bad_request"')
      expect(text).not.toContain(SECRET)
    }
    expect(ops.requestMore).not.toHaveBeenCalled()
  })

  it('stops a chunked body as soon as it passes 8000 bytes and does not wait for a cancel that never ends', async () => {
    const { deps } = setup()
    let pulled = 0
    const chunk = new Uint8Array(1024).fill(0x41)
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += chunk.byteLength
        controller.enqueue(chunk)
      },
      cancel() {
        return new Promise<void>(() => undefined)
      },
    })
    const request = new Request(BASE + '/v1/me/request-more', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body,
      duplex: 'half',
    } as RequestInit)
    const answer = await Promise.race([
      handleRequestMore(request, env, deps),
      new Promise<'held'>((resolve) => {
        setTimeout(() => resolve('held'), 100)
      }),
    ])
    expect(answer).not.toBe('held')
    expect(answer instanceof Response && answer.status).toBe(413)
    expect(pulled).toBeLessThan(30_000)
    expect(ops.requestMore).not.toHaveBeenCalled()
  })

  it('cleans the note, stores the request and calls onMoreRequest once with the row', async () => {
    ops.requestMore.mockResolvedValue({ ok: true, state: 'open', askedMs: NOW } satisfies RequestMoreResult)
    const rows: MoreRequestRow[] = []
    const onMoreRequest = vi.fn(async (row: MoreRequestRow) => { rows.push(row) })
    const { deps, waited } = setup({ onMoreRequest })
    const res = await handleRequestMore(req({ limit: 'day_dollars', note: '  one\ntwo  ' }), env, deps)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ state: 'open', askedMs: NOW })
    expect(ops.requestMore).toHaveBeenCalledTimes(1)
    expect(ops.requestMore).toHaveBeenCalledWith(ACC, { limit: 'day_dollars', note: 'one two' }, NOW)
    expect(onMoreRequest).toHaveBeenCalledTimes(1)
    expect(rows).toEqual([{ email: EMAIL, askedMs: NOW, limit: 'day_dollars', note: 'one two' }])
    expect(waited).toHaveLength(1)
    await expect(waited[0]).resolves.toBeUndefined()
  })

  it('a repeat that wrote nothing does not call onMoreRequest again', async () => {
    ops.requestMore.mockResolvedValue(
      { ok: true, state: 'open', askedMs: NOW, wrote: false } satisfies RequestMoreResult)
    const onMoreRequest = vi.fn(async () => undefined)
    const { deps, waited } = setup({ onMoreRequest })
    const res = await handleRequestMore(req({ limit: null, note: 'same request' }), env, deps)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ state: 'open', askedMs: NOW })
    expect(onMoreRequest).not.toHaveBeenCalled()
    expect(waited).toHaveLength(0)
  })

  it('without onMoreRequest the answer is still 200 (no-op slot)', async () => {
    ops.requestMore.mockResolvedValue({ ok: true, state: 'open', askedMs: NOW } satisfies RequestMoreResult)
    const { deps, waited } = setup()
    const res = await handleRequestMore(req({ limit: null, note: '' }), env, deps)
    expect(res.status).toBe(200)
    expect(waited).toHaveLength(1)
    await expect(waited[0]).resolves.toBeUndefined()
  })

  it('a slot that throws or rejects never takes the answer with it', async () => {
    ops.requestMore.mockResolvedValue({ ok: true, state: 'open', askedMs: NOW } satisfies RequestMoreResult)
    const throwing = setup({ onMoreRequest: () => { throw new Error('mail down') } })
    expect((await handleRequestMore(req({ limit: null, note: '' }), env, throwing.deps)).status).toBe(200)
    const rejecting = setup({ onMoreRequest: async () => { throw new Error('mail down') } })
    const res = await handleRequestMore(req({ limit: null, note: '' }), env, rejecting.deps)
    expect(res.status).toBe(200)
    await expect(rejecting.waited[0]).resolves.toBeUndefined()
  })

  it('rate_limited is 429 with its fixed text and never the note', async () => {
    ops.requestMore.mockResolvedValue({ ok: false, reason: 'rate_limited' } satisfies RequestMoreResult)
    const { deps } = setup()
    const res = await handleRequestMore(req({ limit: null, note: SECRET }), env, deps)
    expect(res.status).toBe(429)
    const text = await res.text()
    expect(text).toContain('"rate_limited"')
    expect(text).not.toContain(SECRET)
  })

  it('a ledger refusal bad_request is 400, and a ledger that throws is 503 upstream_unavailable', async () => {
    ops.requestMore.mockResolvedValue({ ok: false, reason: 'bad_request' } satisfies RequestMoreResult)
    const { deps } = setup()
    const bad = await handleRequestMore(req({ limit: null, note: '' }), env, deps)
    expect(bad.status).toBe(400)
    expect(await bad.json()).toMatchObject({ error: { code: 'bad_request' } })
    ops.requestMore.mockRejectedValue(new Error('unreachable'))
    const down = await handleRequestMore(req({ limit: null, note: '' }), env, deps)
    expect(down.status).toBe(503)
    expect(await down.json()).toMatchObject({ error: { code: 'upstream_unavailable' } })
  })
})

describe('allowanceOf', () => {
  it('is absent without draftPeriod in LIMITS_JSON and reads nothing', async () => {
    expect(await allowanceOf(env, ACC, limits, NOW)).toBeUndefined()
    expect(ops.allowance).not.toHaveBeenCalled()
  })

  it('reads the allowance read-only op while draftPeriod is set', async () => {
    ops.allowance.mockResolvedValue(ALLOWANCE)
    expect(await allowanceOf(env, ACC, WITH_PERIOD, NOW)).toEqual(ALLOWANCE)
    expect(ops.allowance).toHaveBeenCalledWith(ACC, WITH_PERIOD, NOW)
  })

  it('a read that fails leaves the block out and never throws', async () => {
    ops.allowance.mockRejectedValue(new Error('unreachable'))
    expect(await allowanceOf(env, ACC, WITH_PERIOD, NOW)).toBeUndefined()
  })
})
