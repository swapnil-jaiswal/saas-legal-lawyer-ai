// /v1/me and the announcement end date (CF-2): the announcement is left out when the request time is at or after
// until, is shown before it, and a stored announcement without until behaves exactly as today. Admin off unchanged.
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Limits, UsageRecord } from '@arzi/core/types'
import type { Env } from './env'
import type { AllowList, RouterDeps, UsageLedger, VerifyGoogleIdToken } from './signatures'
import type { AdminLaterLedger } from './signaturesAdminLater'
import { handleRequest } from './router'

const later = vi.hoisted(() => ({ current: null as unknown, created: 0 }))
vi.mock('./ledgerAdminLater', () => ({
  createAdminLaterLedger: (ns: unknown) => {
    void ns
    later.created += 1
    if (later.current === null) throw new Error('no later ledger in this test')
    return later.current
  },
}))

const BASE = 'https://relay.example'
const ORIGIN = 'https://app.example'
const EMAIL = 'advocate@example.com'
const SUB = 'sub-0001'
const GOOD_TOKEN = 'good-' + 'token'
const UNTIL = Date.UTC(2030, 0, 15, 18, 29, 59, 999) // 2030-01-15 23:59:59.999 IST
const TEXT = 'Office closed on Monday.'
const WITH_UNTIL = { id: '1a2b3c4d', text: TEXT, until: UNTIL }
const WITHOUT_UNTIL = { id: '1a2b3c4d', text: TEXT }
const ZERO_BONUS = { drafts: 0, summaryReview: 0, ikMicroUsd: 0, dictationSeconds: 0 }

const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}

const env: Env = {
  ARZI_KV: {} as KVNamespace,
  USAGE_LEDGER: {} as DurableObjectNamespace,
  GOOGLE_CLIENT_ID: 'client-1.apps.example',
  ALLOWED_ORIGINS: ORIGIN,
  LIMITS_JSON: JSON.stringify(limits),
  RELEASE_VERSION: '0.1.0-test',
}

const ADMIN_ON: Env = {
  ...env,
  ADMIN_GOOGLE_CLIENT_ID: 'admin-client-1.apps.example',
  ADMIN_NONCE_SECRET: 'fake-secret-1',
}
const ADMIN_OFF: Env = env

const verify: VerifyGoogleIdToken = async (token) => {
  if (token === GOOD_TOKEN) return { ok: true, identity: { email: EMAIL, sub: SUB } }
  return { ok: false, reason: 'missing' }
}

const record = (month: string): UsageRecord => ({ month, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 })

function fakeLedger(): UsageLedger {
  return {
    getUsage: vi.fn(async (_account: string, month: string) => record(month)),
    claim: vi.fn((async () => ({ ok: false, reason: 'quota_exceeded', record: record('2030-01') })) as UsageLedger['claim']),
    claimIk: vi.fn(async () => ({ ok: false as const, reason: 'ik_cap_reached' as const, record: record('2030-01') })),
    settle: vi.fn(async () => undefined),
    release: vi.fn(async () => undefined),
    totalSpend: vi.fn(async () => 0),
  }
}

function fakeLater(announcement: unknown) {
  const getMeAdmin = vi.fn(async () => ({ bonus: ZERO_BONUS, announcement, override: {} }))
  const ledger = { read: vi.fn(), act: vi.fn(), noteOutcome: vi.fn(), getMeAdmin } as unknown as AdminLaterLedger
  return { ledger, getMeAdmin }
}

type TestDeps = RouterDeps & { waitUntil(p: Promise<unknown>): void; now: () => Date }

const depsAt = (nowMs: number, ledger: UsageLedger = fakeLedger()): TestDeps => ({
  verify,
  fetchJwks: async () => [],
  allowList: { isAllowed: async () => true } satisfies AllowList,
  ledger,
  now: () => new Date(nowMs),
  waitUntil: () => undefined,
})

const request = (): Request => {
  const headers: Record<string, string> = { Origin: ORIGIN, Authorization: 'Bearer ' + GOOD_TOKEN }
  return new Request(BASE + '/v1/me', { method: 'GET', headers })
}

type MeAnswer = { announcement?: { id: string; text: string; until?: number } }

const me = async (nowMs: number, adminEnv: Env = ADMIN_ON): Promise<{ status: number; body: MeAnswer }> => {
  const res = await handleRequest(request(), adminEnv, depsAt(nowMs))
  return { status: res.status, body: (await res.json()) as MeAnswer }
}

afterEach(() => {
  later.current = null
  later.created = 0
})

describe('/v1/me and announcement until', () => {
  it('shows the announcement before until, without an until field in the answer', async () => {
    const fake = fakeLater(WITH_UNTIL)
    later.current = fake.ledger
    const before = UNTIL - 1
    const { status, body } = await me(before)
    expect(status).toBe(200)
    expect(body.announcement).toEqual({ id: WITH_UNTIL.id, text: TEXT })
    expect('until' in (body.announcement as object)).toBe(false)
  })

  it('omits the announcement at until and after it (request clock), with no second call', async () => {
    const fake = fakeLater(WITH_UNTIL)
    later.current = fake.ledger
    for (const nowMs of [UNTIL, UNTIL + 1, UNTIL + 86_400_000]) {
      const { status, body } = await me(nowMs)
      expect(status, String(nowMs)).toBe(200)
      expect(Object.prototype.hasOwnProperty.call(body, 'announcement'), String(nowMs)).toBe(false)
    }
    expect(fake.getMeAdmin).toHaveBeenCalledTimes(3)
  })

  it('a stored announcement without until is shown exactly as before', async () => {
    const fake = fakeLater(WITHOUT_UNTIL)
    later.current = fake.ledger
    const { status, body } = await me(UNTIL + 86_400_000)
    expect(status).toBe(200)
    expect(body.announcement).toEqual({ id: WITHOUT_UNTIL.id, text: TEXT })
  })

  it('admin off: no announcement and no later ledger call', async () => {
    const fake = fakeLater(WITH_UNTIL)
    later.current = fake.ledger
    const { status, body } = await me(UNTIL - 1, ADMIN_OFF)
    expect(status).toBe(200)
    expect(Object.prototype.hasOwnProperty.call(body, 'announcement')).toBe(false)
    expect(fake.getMeAdmin).not.toHaveBeenCalled()
    expect(later.created).toBe(0)
  })
})
