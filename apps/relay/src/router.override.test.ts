// Admin page LATER item (3), fix round AF-3: /v1/me's usage shows the limits the account really has. While the admin
// is on, the one getMeAdmin call carries the stored override, which replaces the per-account base limit (clamped to
// 4 x base) with the month's bonus on top; while the admin is off /v1/me keeps the getBonus path unchanged.
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Limits, UsageRecord } from '@arzi/core/types'
import type { Env } from './env'
import type { AllowList, RouterDeps, UsageLedger, VerifyGoogleIdToken } from './signatures'
import type { AdminLaterLedger } from './signaturesAdminLater'
import { handleRequest } from './router'

// The later-ledger client of the router is replaced by a fake: what this file tests is the router's own arithmetic
// on the getMeAdmin answer (override first, then bonus) and that nothing of it is used while the admin is off.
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
const NOW = new Date('2030-01-15T12:00:00Z')
const DAY = '2030-01-15'
const ZERO_BONUS = { drafts: 0, summaryReview: 0, ikMicroUsd: 0, dictationSeconds: 0 }
const BONUS = { drafts: 3, summaryReview: 2, ikMicroUsd: 0, dictationSeconds: 0 }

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

/** Admin on: the two secrets alone (the rule adminAuth.adminConfigured applies). */
const ADMIN_ON: Env = {
  ...env,
  ADMIN_GOOGLE_CLIENT_ID: 'admin-client-1.apps.example',
  ADMIN_NONCE_SECRET: 'fake-secret-1',
}

const verify: VerifyGoogleIdToken = async (token) => {
  if (token === GOOD_TOKEN) return { ok: true, identity: { email: EMAIL, sub: SUB } }
  return { ok: false, reason: 'missing' }
}

const record = (month: string): UsageRecord => ({ month, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 })

function fakeLedger(getBonus?: UsageLedger['getBonus']): UsageLedger {
  const ledger: UsageLedger = {
    getUsage: vi.fn(async (_account: string, month: string) => record(month)),
    claim: vi.fn((async () => ({ ok: false, reason: 'quota_exceeded', record: record('2030-01') })) as UsageLedger['claim']),
    claimIk: vi.fn(async () => ({ ok: false as const, reason: 'ik_cap_reached' as const, record: record('2030-01') })),
    settle: vi.fn(async () => undefined),
    release: vi.fn(async () => undefined),
    totalSpend: vi.fn(async () => 0),
  }
  if (getBonus !== undefined) ledger.getBonus = vi.fn(getBonus)
  return ledger
}

function fakeLater(me?: AdminLaterLedger['getMeAdmin']) {
  const impl: AdminLaterLedger['getMeAdmin'] = me
    ?? (async () => ({ bonus: ZERO_BONUS, announcement: null, override: {} }))
  const getMeAdmin = vi.fn(impl)
  const ledger = {
    read: vi.fn(), act: vi.fn(), noteOutcome: vi.fn(async () => undefined), getMeAdmin,
  } as unknown as AdminLaterLedger
  return { ledger, getMeAdmin }
}

type TestDeps = RouterDeps & { waitUntil(p: Promise<unknown>): void }

const deps = (ledger: UsageLedger): TestDeps => ({
  verify,
  fetchJwks: async () => [],
  allowList: { isAllowed: async () => true } satisfies AllowList,
  ledger,
  now: () => NOW,
  waitUntil: (p: Promise<unknown>) => { void p },
})

const meRequest = (): Request =>
  new Request(BASE + '/v1/me', { headers: { Origin: ORIGIN, Authorization: 'Bearer ' + GOOD_TOKEN } })

type MeAnswer = {
  usage: { drafts: { limit: number }; summaryReview: { limit: number } }
  announcement?: { id: string; text: string }
}

afterEach(() => {
  later.current = null
  later.created = 0
})

describe('admin on: /v1/me usage shows the override plus the bonus', () => {
  it('an account with {draftsPerMonth: 40} gets usage.drafts.limit === 40 + bonus', async () => {
    const fake = fakeLater(async () => ({ bonus: BONUS, announcement: null, override: { draftsPerMonth: 40 } }))
    later.current = fake.ledger
    const bonus = async (): Promise<typeof BONUS> => BONUS
    const ledger = fakeLedger(bonus)
    const res = await handleRequest(meRequest(), ADMIN_ON, deps(ledger))
    expect(res.status).toBe(200)
    const body = (await res.json()) as MeAnswer
    expect(body.usage.drafts.limit).toBe(40 + BONUS.drafts)
    expect(body.usage.summaryReview.limit).toBe(limits.summaryReviewPerMonth + BONUS.summaryReview)
    expect(fake.getMeAdmin).toHaveBeenCalledTimes(1)
    expect(fake.getMeAdmin).toHaveBeenCalledWith(SUB, '2030-01', DAY)
    expect(ledger.getBonus).not.toHaveBeenCalled()
  })

  it('an override with no bonus shows the override alone; a stored override above 4 x base is clamped', async () => {
    const fake = fakeLater(async () => ({ bonus: ZERO_BONUS, announcement: null, override: { draftsPerMonth: 40 } }))
    later.current = fake.ledger
    const res = await handleRequest(meRequest(), ADMIN_ON, deps(fakeLedger()))
    expect(res.status).toBe(200)
    expect(((await res.json()) as MeAnswer).usage.drafts.limit).toBe(40)
    const huge = fakeLater(async () => ({ bonus: ZERO_BONUS, announcement: null, override: { draftsPerMonth: 400 } }))
    later.current = huge.ledger
    const clamped = await handleRequest(meRequest(), ADMIN_ON, deps(fakeLedger()))
    expect(clamped.status).toBe(200)
    expect(((await clamped.json()) as MeAnswer).usage.drafts.limit).toBe(limits.draftsPerMonth * 4)
  })

  it('a rejected getMeAdmin still answers 200 at the base limits, no bonus, no announcement', async () => {
    const fake = fakeLater(async () => { throw new Error('do down') })
    later.current = fake.ledger
    const res = await handleRequest(meRequest(), ADMIN_ON, deps(fakeLedger()))
    expect(res.status).toBe(200)
    const body = (await res.json()) as MeAnswer
    expect(body.usage.drafts.limit).toBe(limits.draftsPerMonth)
    expect(Object.prototype.hasOwnProperty.call(body, 'announcement')).toBe(false)
  })
})

describe('admin off: /v1/me is unchanged and reads no override', () => {
  it('the getBonus path stands: base + bonus, no later ledger created or called', async () => {
    const fake = fakeLater(async () => ({ bonus: ZERO_BONUS, announcement: null, override: { draftsPerMonth: 40 } }))
    later.current = fake.ledger
    const bonus = async (): Promise<typeof BONUS> => BONUS
    const ledger = fakeLedger(bonus)
    const res = await handleRequest(meRequest(), env, deps(ledger))
    expect(res.status).toBe(200)
    const body = (await res.json()) as MeAnswer
    expect(body.usage.drafts.limit).toBe(limits.draftsPerMonth + BONUS.drafts)
    expect(Object.prototype.hasOwnProperty.call(body, 'announcement')).toBe(false)
    expect(ledger.getBonus).toHaveBeenCalledWith(SUB, '2030-01', DAY)
    expect(later.created).toBe(0)
    expect(fake.getMeAdmin).not.toHaveBeenCalled()
  })
})
