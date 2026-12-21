// Admin page shared limits, piece S6: /v1/me reads the stored shared limits (getMeAdmin's `shared`) and applies them
// BEFORE applyOverride (which drops the admin-off flag), so the stored Indian Kanoon total decides ikConnected the
// same way it decides the claims. Kept to the one field /v1/me shows from a shared limit: ikConnected.
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Limits, UsageRecord } from '@arzi/core/types'
import type { StoredSharedLimits } from '@arzi/core/apiAdminLimits'
import type { Env } from './env'
import type { AllowList, ClaimResult, IkClaimResult, LedgerOp, RouterDeps, UsageLedger, VerifyGoogleIdToken } from './signatures'
import type { AdminLaterLedger } from './signaturesAdminLater'
import { handleRequest } from './router'
import { applyLedgerOp, ledgerKeys } from './ledger'

// The later-ledger client of the router is replaced by a fake: what this file tests is the router's own arithmetic
// on the getMeAdmin answer (shared limits first, then the override, then the bonus) and that nothing of it is used
// while the admin is off.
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
const ZERO_BONUS = { drafts: 0, summaryReview: 0, ikMicroUsd: 0, dictationSeconds: 0 }

const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}
/** The shipped shape: the Indian Kanoon total is 0 while the per-account cap is above 0. */
const zeroTotal: Limits = { ...limits, ikSpendCapMicroUsdTotal: 0 }
/** The per-account cap is 0, so every lookup stays refused whatever the total. */
const zeroPerAccount: Limits = { ...limits, ikSpendCapMicroUsdPerAccount: 0 }

const envWith = (l: Limits): Env => ({
  ARZI_KV: {} as KVNamespace,
  USAGE_LEDGER: {} as DurableObjectNamespace,
  GOOGLE_CLIENT_ID: 'client-1.apps.example',
  ALLOWED_ORIGINS: ORIGIN,
  LIMITS_JSON: JSON.stringify(l),
  RELEASE_VERSION: '0.1.0-test',
  INDIAN_KANOON_API_TOKEN: 'ik-' + 'tok',
})

const ADMIN_ON = (l: Limits): Env => ({
  ...envWith(l),
  ADMIN_GOOGLE_CLIENT_ID: 'admin-client-1.apps.example',
  ADMIN_NONCE_SECRET: 'fake-secret-1',
})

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

function fakeLater(shared?: StoredSharedLimits, override: Record<string, number> = {}) {
  const getMeAdmin = vi.fn(async () => ({
    bonus: ZERO_BONUS, announcement: null, override,
    ...(shared === undefined ? {} : { shared }),
  }))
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

type MeAnswer = { ikConnected?: boolean; usage: { drafts: { limit: number } } }

async function meConnected(env: Env, shared?: StoredSharedLimits, override: Record<string, number> = {}): Promise<boolean> {
  const fake = fakeLater(shared, override)
  later.current = fake.ledger
  const res = await handleRequest(meRequest(), env, deps(fakeLedger()))
  expect(res.status).toBe(200)
  const body = (await res.json()) as MeAnswer
  expect(typeof body.ikConnected).toBe('boolean')
  return body.ikConnected === true
}

/** A ledger over a stored values map, for the admin-off claim check (the real pure claim code). */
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

describe('admin on: /v1/me applies the stored shared limits before the override', () => {
  it('LIMITS_JSON total 0, stored ik above 0, per-account above 0: ikConnected true', async () => {
    expect(await meConnected(ADMIN_ON(zeroTotal), { ik: 5_000_000 })).toBe(true)
    const fake = fakeLater({ ik: 5_000_000 })
    expect(fake.getMeAdmin).toBeDefined()
    expect(later.created).toBeGreaterThan(0)
  })

  it('LIMITS_JSON total 0, stored ik 0: ikConnected false', async () => {
    expect(await meConnected(ADMIN_ON(zeroTotal), { ik: 0 })).toBe(false)
  })

  it('LIMITS_JSON total above 0, stored ik 0: ikConnected false (the stored value wins)', async () => {
    expect(await meConnected(ADMIN_ON(limits), { ik: 0 })).toBe(false)
  })

  it('LIMITS_JSON total above 0, no stored ik (or no shared field from an old fake): ikConnected true', async () => {
    expect(await meConnected(ADMIN_ON(limits), {})).toBe(true)
    expect(await meConnected(ADMIN_ON(limits), undefined)).toBe(true)
    expect(await meConnected(ADMIN_ON(limits), { drafting: 5_000_000 })).toBe(true)
  })

  it('stored ik above the highest allowed is clamped to the highest (still on), never dropped to 0', async () => {
    // Max with no LIMITS_JSON max set: max(default 0, floor 10_000_000) = 10_000_000.
    expect(await meConnected(ADMIN_ON(zeroTotal), { ik: 999_000_000_000 })).toBe(true)
  })

  it('per-account cap 0 keeps ikConnected false whatever the stored ik is', async () => {
    expect(await meConnected(ADMIN_ON(zeroPerAccount), { ik: 5_000_000 })).toBe(false)
  })

  it('an override of the per-account cap to 0 still wins over a stored ik above 0', async () => {
    expect(await meConnected(ADMIN_ON(zeroTotal), { ik: 5_000_000 }, { ikSpendCapMicroUsdPerAccount: 0 })).toBe(false)
  })

  it('an override of the per-account cap above 0 with stored ik 0 stays false (independent fields)', async () => {
    expect(await meConnected(ADMIN_ON(zeroTotal), { ik: 0 }, { ikSpendCapMicroUsdPerAccount: 4_000_000 })).toBe(false)
  })
})

describe('admin off: stored shared limits are inert on /v1/me', () => {
  it('admin off: getMeAdmin is never called and LIMITS_JSON total 0 stays false', async () => {
    const fake = fakeLater({ ik: 5_000_000 })
    later.current = fake.ledger
    for (const off of [
      envWith(zeroTotal),
      { ...envWith(zeroTotal), ADMIN_GOOGLE_CLIENT_ID: 'admin-client-1.apps.example' },
      { ...envWith(zeroTotal), ADMIN_NONCE_SECRET: 'fake-secret-1' },
    ]) {
      const res = await handleRequest(meRequest(), off, deps(fakeLedger()))
      expect(res.status).toBe(200)
      expect(((await res.json()) as MeAnswer).ikConnected).toBe(false)
    }
    expect(fake.getMeAdmin).not.toHaveBeenCalled()
    expect(later.created).toBe(0)
  })

  it('admin off: a ledger that reads the stored shared key does not turn IK on', async () => {
    const data = new Map<string, unknown>([['admin:sharedLimits', { ik: 5_000_000 }]])
    const ledger = storedLedger(data)
    const res = await handleRequest(meRequest(), envWith(zeroTotal), deps(ledger))
    expect(res.status).toBe(200)
    expect(((await res.json()) as MeAnswer).ikConnected).toBe(false)
  })
})
