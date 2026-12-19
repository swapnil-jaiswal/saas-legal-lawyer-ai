// Admin page LATER pieces AL-2: router.ts wiring. The tally hook (error counts, refusal history), /v1/me's one
// getMeAdmin call and the announcement line while the admin is on; nothing of it while the admin is off.
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Limits, UsageRecord } from '@arzi/core/types'
import type { Env } from './env'
import type { AllowList, RouterDeps, UsageLedger, VerifyGoogleIdToken } from './signatures'
import type { AdminLaterLedger, TallyEvent } from './signaturesAdminLater'
import { handleRequest } from './router'

// The later-ledger client of the router (AL-3's createAdminLaterLedger) is replaced here by a fake: the router's own
// work (calling getMeAdmin once on /v1/me, noting an error answer, staying silent while off) is what this file tests.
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
const ANNOUNCEMENT = { id: '1a2b3c4d', text: 'Office closed on Monday.' }
const BAD_ANNOUNCEMENT = { id: '2b3c4d5e', text: 'See https://example.com' }
const ZERO_BONUS = { drafts: 0, summaryReview: 0, ikMicroUsd: 0, dictationSeconds: 0 }
const BONUS = { drafts: 3, summaryReview: 2, ikMicroUsd: 0, dictationSeconds: 0 }

const limits: Limits = {
  draftsPerMonth: 10, summaryReviewPerMonth: 15, pagesPerDocument: 40, followUpsPerDocument: 10,
  followUpWarnRemaining: 2, modelSpendCeilingMicroUsd: 20_000_000, ikSpendCapMicroUsdPerAccount: 2_000_000,
  ikSpendCapMicroUsdTotal: 10_000_000,
}

const PRICES = {
  models: { 'model-d-test': { inputUsdPerMTok: 7, outputUsdPerMTok: 11 } },
  ik: { searchMicroUsd: 101, docMicroUsd: 202, fragmentMicroUsd: 303, metaMicroUsd: 404 },
}

const IK_CONFIG = {
  baseUrl: 'https://' + 'api.indiankanoon.org',
  paths: { search: '/s/', meta: '/m/{docId}/', doc: '/d/{docId}/', fragment: '/f/{docId}/' },
  timeoutMs: 5000,
  attribution: { text: 'Source: test attribution', url: 'https://api.indiankanoon.org/' },
  terms: { approved: true, allowModelTransfer: false, allowSessionCache: true },
}

const env: Env = {
  ARZI_KV: {} as KVNamespace,
  USAGE_LEDGER: {} as DurableObjectNamespace,
  GOOGLE_CLIENT_ID: 'client-1.apps.example',
  ALLOWED_ORIGINS: ORIGIN,
  LIMITS_JSON: JSON.stringify(limits),
  RELEASE_VERSION: '0.1.0-test',
  INDIAN_KANOON_API_TOKEN: 'ik-token-for-test',
  PRICES_JSON: JSON.stringify(PRICES),
  IK_CONFIG_JSON: JSON.stringify(IK_CONFIG),
}

/** Admin on: the two secrets alone (the same rule adminAuth.adminConfigured applies). */
const ADMIN_ON: Env = {
  ...env,
  ADMIN_GOOGLE_CLIENT_ID: 'admin-client-1.apps.example',
  ADMIN_NONCE_SECRET: 'fake-secret-1',
}

/** Admin off: one of the two secrets missing, each time. */
const ADMIN_OFF: Env[] = [
  env,
  { ...env, ADMIN_GOOGLE_CLIENT_ID: 'admin-client-1.apps.example' },
  { ...env, ADMIN_NONCE_SECRET: 'fake-secret-1' },
  { ...env, ADMIN_GOOGLE_CLIENT_ID: '', ADMIN_NONCE_SECRET: 'fake-secret-1' },
]

const verify: VerifyGoogleIdToken = async (token) => {
  if (token === GOOD_TOKEN) return { ok: true, identity: { email: EMAIL, sub: SUB } }
  return { ok: false, reason: 'missing' }
}

const record = (month: string): UsageRecord => ({ month, draftMatterIds: [], summaryReview: 0, ikSpendMicroUsd: 0 })

function fakeLedger(o: { getBonus?: UsageLedger['getBonus'] } = {}): UsageLedger {
  const ledger: UsageLedger = {
    getUsage: vi.fn(async (_account: string, month: string) => record(month)),
    claim: vi.fn((async () => ({ ok: false, reason: 'quota_exceeded', record: record('2030-01') })) as UsageLedger['claim']),
    claimIk: vi.fn(async () => ({ ok: false as const, reason: 'ik_cap_reached' as const, record: record('2030-01') })),
    settle: vi.fn(async () => undefined),
    release: vi.fn(async () => undefined),
    totalSpend: vi.fn(async () => 0),
  }
  if (o.getBonus !== undefined) ledger.getBonus = vi.fn(o.getBonus)
  return ledger
}

interface FakeLater {
  ledger: AdminLaterLedger
  noteOutcome: ReturnType<typeof vi.fn>
  getMeAdmin: ReturnType<typeof vi.fn>
}

function fakeLater(o: { me?: AdminLaterLedger['getMeAdmin'] } = {}): FakeLater {
  const noteOutcome = vi.fn(async (_event: TallyEvent): Promise<void> => undefined)
  const me: AdminLaterLedger['getMeAdmin'] = o.me
    ?? (async () => ({ bonus: ZERO_BONUS, announcement: null }))
  const getMeAdmin = vi.fn(me)
  const ledger = { read: vi.fn(), act: vi.fn(), noteOutcome, getMeAdmin } as unknown as AdminLaterLedger
  return { ledger, noteOutcome, getMeAdmin }
}

type TestDeps = RouterDeps & { waitUntil(p: Promise<unknown>): void }

const deps = (ledger: UsageLedger | null = fakeLedger(), pending: Promise<unknown>[] = []): TestDeps => ({
  verify,
  fetchJwks: async () => [],
  allowList: { isAllowed: async () => true } satisfies AllowList,
  ledger,
  now: () => NOW,
  waitUntil: (p: Promise<unknown>) => { pending.push(p) },
})

function req(path: string, o: { method?: string; token?: string; body?: string } = {}): Request {
  const headers: Record<string, string> = { Origin: ORIGIN }
  if (o.token !== undefined) headers.Authorization = 'Bearer ' + o.token
  if (o.body !== undefined || o.method === 'POST') headers['Content-Type'] = 'application/json'
  return new Request(BASE + path, { method: o.method ?? 'GET', headers, body: o.body })
}

const IK_SEARCH = JSON.stringify({ query: 'tenancy notice', page: 0 })

type MeAnswer = {
  usage: { drafts: { limit: number }; summaryReview: { limit: number } }
  announcement?: { id: string; text: string }
}

const flush = async (pending: Promise<unknown>[]): Promise<void> => {
  await Promise.all(pending)
  // One more turn, so a chain scheduled after the first waitUntil promise has settled has run too.
  await Promise.resolve()
}

afterEach(() => {
  later.current = null
  later.created = 0
})

describe('admin off: nothing of the tally or the announcement runs', () => {
  it('/v1/me is what it was: no announcement key, getBonus as today, no later ledger created or called', async () => {
    const fake = fakeLater()
    later.current = fake.ledger
    for (const off of ADMIN_OFF) {
      const pending: Promise<unknown>[] = []
      const bonus = async (): Promise<typeof BONUS> => BONUS
      const ledger = fakeLedger({ getBonus: bonus })
      const res = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), off, deps(ledger, pending))
      expect(res.status).toBe(200)
      const body = (await res.json()) as MeAnswer
      expect(Object.prototype.hasOwnProperty.call(body, 'announcement')).toBe(false)
      expect(body.usage.drafts.limit).toBe(limits.draftsPerMonth + BONUS.drafts)
      expect(ledger.getBonus).toHaveBeenCalledWith(SUB, '2030-01', DAY)
      await flush(pending)
      expect(pending).toHaveLength(0)
    }
    expect(later.created).toBe(0)
    expect(fake.getMeAdmin).not.toHaveBeenCalled()
    expect(fake.noteOutcome).not.toHaveBeenCalled()
  })

  it('a 429 answer makes no tally call and schedules nothing', async () => {
    const fake = fakeLater()
    later.current = fake.ledger
    for (const off of ADMIN_OFF) {
      const pending: Promise<unknown>[] = []
      const res = await handleRequest(req('/v1/ik/search', { method: 'POST', token: GOOD_TOKEN, body: IK_SEARCH }),
        off, deps(fakeLedger(), pending))
      expect(res.status).toBe(429)
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe('ik_cap_reached')
      await flush(pending)
      expect(pending).toHaveLength(0)
    }
    expect(later.created).toBe(0)
    expect(fake.noteOutcome).not.toHaveBeenCalled()
  })
})

describe('admin on: the tally hook', () => {
  it('records one noteOutcome on a 429, with the UTC day, the code and the signed-in account, through waitUntil', async () => {
    const fake = fakeLater()
    later.current = fake.ledger
    const pending: Promise<unknown>[] = []
    const res = await handleRequest(req('/v1/ik/search', { method: 'POST', token: GOOD_TOKEN, body: IK_SEARCH }),
      ADMIN_ON, deps(fakeLedger(), pending))
    expect(res.status).toBe(429)
    // The hook never holds the answer: the 429 is complete before the note is sent.
    expect(pending).toHaveLength(1)
    await flush(pending)
    expect(fake.noteOutcome).toHaveBeenCalledTimes(1)
    expect(fake.noteOutcome).toHaveBeenCalledWith({ day: DAY, code: 'ik_cap_reached', account: SUB })
  })

  it('a 200 answer sends nothing to the tally', async () => {
    const fake = fakeLater()
    later.current = fake.ledger
    const pending: Promise<unknown>[] = []
    const res = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), ADMIN_ON, deps(fakeLedger(), pending))
    expect(res.status).toBe(200)
    await flush(pending)
    expect(pending).toHaveLength(0)
    expect(fake.noteOutcome).not.toHaveBeenCalled()
  })
})

describe('admin on: /v1/me calls getMeAdmin instead of getBonus', () => {
  it('adds the bonus and the announcement, with one getMeAdmin call and no getBonus call', async () => {
    const fake = fakeLater()
    const me = async () => ({ bonus: BONUS, announcement: ANNOUNCEMENT })
    fake.getMeAdmin.mockImplementation(me)
    later.current = fake.ledger
    const pending: Promise<unknown>[] = []
    const bonus = async (): Promise<typeof BONUS> => BONUS
    const ledger = fakeLedger({ getBonus: bonus })
    const res = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), ADMIN_ON, deps(ledger, pending))
    expect(res.status).toBe(200)
    const body = (await res.json()) as MeAnswer
    expect(body.usage.drafts.limit).toBe(limits.draftsPerMonth + BONUS.drafts)
    expect(body.usage.summaryReview.limit).toBe(limits.summaryReviewPerMonth + BONUS.summaryReview)
    expect(body.announcement).toEqual(ANNOUNCEMENT)
    expect(fake.getMeAdmin).toHaveBeenCalledTimes(1)
    expect(fake.getMeAdmin).toHaveBeenCalledWith(SUB, '2030-01', DAY)
    expect(ledger.getBonus).not.toHaveBeenCalled()
    await flush(pending)
  })

  it('an announcement whose text fails announcementText is left out; the bonus still applies', async () => {
    const fake = fakeLater({ me: async () => ({ bonus: BONUS, announcement: BAD_ANNOUNCEMENT }) })
    later.current = fake.ledger
    const res = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), ADMIN_ON, deps(fakeLedger()))
    expect(res.status).toBe(200)
    const body = (await res.json()) as MeAnswer
    expect(body.usage.drafts.limit).toBe(limits.draftsPerMonth + BONUS.drafts)
    expect(Object.prototype.hasOwnProperty.call(body, 'announcement')).toBe(false)
  })

  it('a rejected getMeAdmin still answers 200: today\'s answer, no bonus and no announcement', async () => {
    const fake = fakeLater({ me: async () => { throw new Error('do down') } })
    later.current = fake.ledger
    const pending: Promise<unknown>[] = []
    const bonus = async (): Promise<typeof BONUS> => BONUS
    const ledger = fakeLedger({ getBonus: bonus })
    const res = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), ADMIN_ON, deps(ledger, pending))
    expect(res.status).toBe(200)
    const body = (await res.json()) as MeAnswer
    expect(body.usage.drafts.limit).toBe(limits.draftsPerMonth)
    expect(Object.prototype.hasOwnProperty.call(body, 'announcement')).toBe(false)
    expect(ledger.getBonus).not.toHaveBeenCalled()
    await flush(pending)
  })

  it('with no later ledger at all (no binding), /v1/me answers 200 without a bonus or an announcement', async () => {
    const pending: Promise<unknown>[] = []
    const res = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), { ...ADMIN_ON, USAGE_LEDGER: undefined as unknown as DurableObjectNamespace }, deps(fakeLedger(), pending))
    expect(res.status).toBe(200)
    const body = (await res.json()) as MeAnswer
    expect(body.usage.drafts.limit).toBe(limits.draftsPerMonth)
    expect(Object.prototype.hasOwnProperty.call(body, 'announcement')).toBe(false)
    await flush(pending)
  })
})
