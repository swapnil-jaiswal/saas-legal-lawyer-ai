// Admin page LATER item (3), fix round AF-3: /v1/me's usage shows the limits the account really has. While the admin
// is on, the one getMeAdmin call carries the stored override, which replaces the per-account base limit (clamped to
// 4 x base) with the month's bonus on top; while the admin is off /v1/me keeps the getBonus path unchanged.
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Limits, UsageRecord } from '@arzi/core/types'
import type { Env } from './env'
import type { AllowList, ClaimResult, IkClaimResult, LedgerOp, RouterDeps, UsageLedger, VerifyGoogleIdToken } from './signatures'
import type { AdminLaterLedger } from './signaturesAdminLater'
import { authorize, handleRequest } from './router'
import { applyLedgerOp, ledgerKeys } from './ledger'
import { overrideKey } from './ledgerOverride'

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
const MATTER = '3f2b8c1e-5d4a-4c7b-9e1f-0a2b3c4d5e6f'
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
  ikConnected: boolean
  announcement?: { id: string; text: string }
}

/** A ledger over a stored values map, so a stored override meets the real pure claim code. */
function storedLedger(data: Map<string, unknown>): UsageLedger {
  let n = 0
  const run = (op: LedgerOp): unknown => {
    const values = new Map<string, unknown>()
    for (const key of ledgerKeys(op)) if (data.has(key)) values.set(key, data.get(key))
    const applied = applyLedgerOp(values, op)
    for (const [key, value] of applied.writes) if (value === null) data.delete(key); else data.set(key, value)
    return applied.result
  }
  return {
    getUsage: async (account, month) => run({ op: 'getUsage', account, month }) as UsageRecord,
    claim: async (account, month, need, l) =>
      run({ op: 'claim', account, month, need, limits: l, reservationId: `r${++n}` }) as ClaimResult,
    claimIk: async (account, month, microUsd, l) =>
      run({ op: 'claimIk', account, month, microUsd, limits: l, reservationId: `k${++n}` }) as IkClaimResult,
    settle: async (reservation, actualMicroUsd, failed) => {
      run({ op: 'settle', reservation, actualMicroUsd, ...(failed === undefined ? {} : { failed }) })
      return undefined
    },
    release: async (reservation) => {
      run({ op: 'release', reservation })
      return undefined
    },
    totalSpend: async (month) => run({ op: 'totalSpend', month }) as number,
  }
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


describe('admin off: overrides are inert on claims and /v1/me agrees (AF-1)', () => {
  it('a stored {draftsPerMonth: 0} does not refuse the claim while off; /v1/me shows the plan base', async () => {
    const data = new Map<string, unknown>([[overrideKey(SUB), { draftsPerMonth: 0 }]])
    const ledger = storedLedger(data)
    const me = await handleRequest(meRequest(), env, deps(ledger))
    expect(me.status).toBe(200)
    const body = (await me.json()) as MeAnswer
    expect(body.usage.drafts.limit).toBe(limits.draftsPerMonth)
    const need = { kind: 'draft', matterId: MATTER, maxCostMicroUsd: 100 } as const
    const result = await authorize(meRequest(), env, deps(ledger), need)
    expect(result.ok).toBe(true)
    const after = await handleRequest(meRequest(), env, deps(ledger))
    expect(((await after.json()) as MeAnswer).usage.drafts.limit).toBe(limits.draftsPerMonth)
  })

  it('with the admin on the very same stored {draftsPerMonth: 0} still refuses the claim', async () => {
    const data = new Map<string, unknown>([[overrideKey(SUB), { draftsPerMonth: 0 }]])
    const ledger = storedLedger(data)
    const fake = fakeLater(async () => ({ bonus: ZERO_BONUS, announcement: null, override: { draftsPerMonth: 0 } }))
    later.current = fake.ledger
    const need = { kind: 'draft', matterId: MATTER, maxCostMicroUsd: 100 } as const
    const result = await authorize(meRequest(), ADMIN_ON, deps(ledger), need)
    expect(result.ok).toBe(false)
  })

  it('admin on: an IK override of 0 shows ikConnected false; the plan base alone shows true', async () => {
    const ikEnv: Env = { ...ADMIN_ON, INDIAN_KANOON_API_TOKEN: 'ik-' + 'tok' }
    const zero = fakeLater(async () => ({ bonus: ZERO_BONUS, announcement: null, override: { ikSpendCapMicroUsdPerAccount: 0 } }))
    later.current = zero.ledger
    const res = await handleRequest(meRequest(), ikEnv, deps(fakeLedger()))
    expect(res.status).toBe(200)
    expect(((await res.json()) as MeAnswer).ikConnected).toBe(false)
    const none = fakeLater(async () => ({ bonus: ZERO_BONUS, announcement: null, override: {} }))
    later.current = none.ledger
    const res2 = await handleRequest(meRequest(), ikEnv, deps(fakeLedger()))
    expect(res2.status).toBe(200)
    expect(((await res2.json()) as MeAnswer).ikConnected).toBe(true)
  })
})
