// S1-11 WIRING: POST /v1/reading is mounted on the relay. The route itself is S1-7's; what this checks is only that
// the path reaches it (never a 404), that the method is checked by the route and not by the router, and that the
// router builds the route deps from the environment on the request, so an unset configuration refuses in words.
import { describe, expect, it, vi } from 'vitest'
import type { Limits, UsageRecord } from '@arzi/core/types'
import type { Env } from './env'
import type { AllowList, RouterDeps, UsageLedger, VerifyGoogleIdToken } from './signatures'
import { handleRequest } from './router'

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const EMAIL = 'advocate' + '@' + 'example.com'
const SUB = 'sub-' + '4242'
const TOKEN = 'tok-' + 'test'
const DOC_ID = '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f'

const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
}

/** No MODEL_CONFIG_JSON, PRICES_JSON or prompt store: the route must refuse in words, not go missing. */
const env: Env = {
  ARZI_KV: {} as KVNamespace,
  USAGE_LEDGER: {} as DurableObjectNamespace,
  GOOGLE_CLIENT_ID: 'client-1.apps.example',
  ALLOWED_ORIGINS: ORIGIN,
  LIMITS_JSON: JSON.stringify(limits),
  RELEASE_VERSION: '0.1.0-test',
}

const verify: VerifyGoogleIdToken = async (token) =>
  token === TOKEN ? { ok: true, identity: { email: EMAIL, sub: SUB } } : { ok: false, reason: 'missing' }
const allowList: AllowList = { isAllowed: async () => true }
const record = (month: string): UsageRecord => ({ month, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 })
const ledger = {
  getUsage: async (_account: string, month: string) => record(month),
} as unknown as UsageLedger

const deps: RouterDeps = { verify, fetchJwks: vi.fn(async () => []), allowList, ledger, now: () => new Date() }

const readingBody = (): string => JSON.stringify({
  task: 'reading_summary', docId: DOC_ID, requestId: 'req-1', part: { index: 0, count: 1 },
  pages: [{ ref: 'page', n: 1, text: '[[PARTY_1]] filed the suit.' }],
})

const request = (method: string, path: string, body?: string): Request =>
  new Request(`${BASE}${path}`, {
    method,
    headers: { Origin: ORIGIN, Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body }),
  })

describe('POST /v1/reading, mounted', () => {
  it('reaches the reading route and not the 404 of an unknown path', async () => {
    const response = await handleRequest(request('POST', '/v1/reading', readingBody()), env, deps)
    expect(response.status).not.toBe(404)
    const body = await response.json() as { error: { code: string } }
    // Nothing is configured in this environment, so the route refuses before it claims anything.
    expect(response.status).toBe(503)
    expect(body.error.code).toBe('not_configured')
  })

  it('lets the route answer a wrong method with its own 405, not a 404', async () => {
    const response = await handleRequest(request('GET', '/v1/reading'), env, deps)
    expect(response.status).toBe(405)
    const body = await response.json() as { error: { code: string } }
    expect(body.error.code).toBe('method_not_allowed')
  })

  it('answers the preflight for the reading path', async () => {
    const response = await handleRequest(request('OPTIONS', '/v1/reading'), env, deps)
    expect(response.status).toBe(204)
    expect(response.headers.get('Access-Control-Allow-Methods')).toContain('POST')
  })

  it('is an exact path: a near miss is still a 404', async () => {
    const response = await handleRequest(request('POST', '/v1/readings', readingBody()), env, deps)
    expect(response.status).toBe(404)
  })
})
