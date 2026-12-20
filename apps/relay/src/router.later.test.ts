// Admin page LATER pieces AL-2: router.ts wiring. The tally hook (error counts, refusal history), /v1/me's one
// getMeAdmin call and the announcement line while the admin is on; nothing of it while the admin is off.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAX_MODEL_BODY_BYTES } from '@arzi/core/api'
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
// One byte over the body limit: the route refuses it before reading a field of it.
const OVERSIZE = 'x'.repeat(MAX_MODEL_BODY_BYTES + 1)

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

  // Fix AF-2 (Opus H1): only an answer of a signed-in, allowed account is tallied; never an answer with no account
  // (401 no token, 404 unknown path, 405) and never upstream_unavailable or internal, even when an account signed in.
  it('H1: 401 no token, 404 unknown path, 405, upstream_unavailable and internal make no tally call', async () => {
    const fake = fakeLater()
    later.current = fake.ledger
    const errorCodeOf = async (res: Response): Promise<string> =>
      ((await res.json()) as { error: { code: string } }).error.code
    const cases: { name: string; res: () => Promise<Response>; status: number; code: string; pending: Promise<unknown>[]
      schedules: boolean }[] = []
    const c = (name: string, env: Env, r: Request, ledger: UsageLedger | null, status: number, code: string,
      schedules: boolean) => {
      const pending: Promise<unknown>[] = []
      cases.push({ name, res: () => handleRequest(r, env, deps(ledger, pending)), status, code, pending, schedules })
    }
    c('401 no token', ADMIN_ON, req('/v1/me'), fakeLedger(), 401, 'unauthenticated', false)
    c('404 unknown path', ADMIN_ON, req('/v1/nope', { token: GOOD_TOKEN }), fakeLedger(), 404, 'not_found', false)
    c('405 wrong method', ADMIN_ON, req('/v1/me', { method: 'POST', token: GOOD_TOKEN }), fakeLedger(), 405,
      'method_not_allowed', false)
    // A verified, allowed account, then the ledger is missing: upstream_unavailable. The code is only known after
    // the body is read, so the local read is scheduled, and it sends nothing to the ledger.
    c('upstream_unavailable with an account', ADMIN_ON, req('/v1/me', { token: GOOD_TOKEN }), null, 503,
      'upstream_unavailable', true)
    // A verified, allowed account, then the limits are unreadable: internal.
    c('internal with an account', { ...ADMIN_ON, LIMITS_JSON: '{' }, req('/v1/me', { token: GOOD_TOKEN }),
      fakeLedger(), 500, 'internal', true)
    for (const item of cases) {
      const res = await item.res()
      expect(res.status, item.name).toBe(item.status)
      expect(await errorCodeOf(res), item.name).toBe(item.code)
      await flush(item.pending)
      if (!item.schedules) expect(item.pending, item.name).toHaveLength(0)
    }
    expect(fake.noteOutcome).not.toHaveBeenCalled()
  })

  // Fix AF-2 (Opus M2): onAccount is told only after the allow-list passes, so an unlisted Google account leaves
  // neither a refusal key nor any tally call.
  it('M2: a verified but unlisted token is 403 not_allowed and makes no tally call', async () => {
    const fake = fakeLater()
    later.current = fake.ledger
    const pending: Promise<unknown>[] = []
    const unlisted: TestDeps = { ...deps(fakeLedger(), pending), allowList: { isAllowed: async () => false } }
    const res = await handleRequest(req('/v1/me', { token: GOOD_TOKEN }), ADMIN_ON, unlisted)
    expect(res.status).toBe(403)
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('not_allowed')
    await flush(pending)
    expect(pending).toHaveLength(0)
    expect(fake.noteOutcome).not.toHaveBeenCalled()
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

describe('admin on: an oversize drafting or reading request is in the refusal history', () => {
  it.each(['/v1/model', '/v1/reading'])("a signed-in, approved advocate's oversize %s request is tallied as payload_too_large", async (path) => {
    const fake = fakeLater()
    later.current = fake.ledger
    const pending: Promise<unknown>[] = []
    const res = await handleRequest(req(path, { method: 'POST', token: GOOD_TOKEN, body: OVERSIZE }),
      ADMIN_ON, deps(fakeLedger(), pending))
    expect(res.status).toBe(413)
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('payload_too_large')
    // The sign-in check runs after the answer (waitUntil), and the tally it schedules is a second waitUntil.
    await flush(pending)
    await flush(pending)
    expect(fake.noteOutcome).toHaveBeenCalledTimes(1)
    expect(fake.noteOutcome).toHaveBeenCalledWith({ day: DAY, code: 'payload_too_large', account: SUB })
  })

  it.each(['/v1/model', '/v1/reading'])('the oversize %s answer never waits for the sign-in check (a stalled allow-list read)', async (path) => {
    const fake = fakeLater()
    later.current = fake.ledger
    const pending: Promise<unknown>[] = []
    const stalled: AllowList = { isAllowed: () => new Promise<boolean>(() => undefined) }
    const res = await handleRequest(req(path, { method: 'POST', token: GOOD_TOKEN, body: OVERSIZE }),
      ADMIN_ON, { ...deps(fakeLedger(), pending), allowList: stalled })
    expect(res.status).toBe(413)
    expect(fake.noteOutcome).not.toHaveBeenCalled()
  })

  it.each(['/v1/model', '/v1/reading'])('an oversize %s request with no token, a bad token or an unlisted account is not tallied', async (path) => {
    const fake = fakeLater()
    later.current = fake.ledger
    const asks: { name: string; token?: string; allowList?: AllowList }[] = [
      { name: 'no token' },
      { name: 'bad token', token: 'bad-' + 'token' },
      { name: 'unlisted account', token: GOOD_TOKEN, allowList: { isAllowed: async () => false } },
    ]
    for (const ask of asks) {
      const pending: Promise<unknown>[] = []
      const d: TestDeps = ask.allowList === undefined ? deps(fakeLedger(), pending)
        : { ...deps(fakeLedger(), pending), allowList: ask.allowList }
      const res = await handleRequest(req(path, { method: 'POST', ...(ask.token === undefined ? {} : { token: ask.token }),
        body: OVERSIZE }), ADMIN_ON, d)
      expect(res.status, ask.name).toBe(413)
      expect(((await res.json()) as { error: { code: string } }).error.code, ask.name).toBe('payload_too_large')
      await flush(pending)
      await flush(pending)
    }
    expect(fake.noteOutcome).not.toHaveBeenCalled()
  })

  it.each(['/v1/model', '/v1/reading'])('with admin off an oversize %s request runs no check and writes nothing new', async (path) => {
    const fake = fakeLater()
    later.current = fake.ledger
    for (const off of ADMIN_OFF) {
      const pending: Promise<unknown>[] = []
      const verifySpy = vi.fn(verify)
      const res = await handleRequest(req(path, { method: 'POST', token: GOOD_TOKEN, body: OVERSIZE }),
        off, { ...deps(fakeLedger(), pending), verify: verifySpy })
      expect(res.status).toBe(413)
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe('payload_too_large')
      await flush(pending)
      expect(pending).toHaveLength(0)
      expect(verifySpy).not.toHaveBeenCalled()
    }
    expect(later.created).toBe(0)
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
