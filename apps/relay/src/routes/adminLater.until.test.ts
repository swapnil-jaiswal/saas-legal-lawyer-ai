// Announcement end date at the admin route (CF-2): parseLaterBody accepts an optional until (epoch ms, end of an IST
// day), and handleAdminLater refuses a past day, more than 366 days ahead, or an invalid date with 400 bad_request
// before the ledger is called.
import { describe, expect, it, vi } from 'vitest'
import type { AdminSessionClaim } from '../signaturesAdmin'
import type { AdminLaterAct, AdminLaterLedger } from '../signaturesAdminLater'
import type { Env } from '../env'
import { parseLaterBody, handleAdminLater } from './adminLater'

const NOW_MS = Date.UTC(2030, 0, 15, 6, 30) // 2030-01-15 12:00 IST
const IST_OFFSET_MS = 330 * 60_000
const DAY_MS = 86_400_000
const endOf = (year: number, month: number, day: number): number =>
  Date.UTC(year, month - 1, day) + DAY_MS - IST_OFFSET_MS - 1
const dayAhead = (days: number): number => endOf(2030, 1, 15 + days)
const ID = '0f0e0d0c-0b0a-4908-8706-050403020100'
const TEXT = 'Office closed on Monday.'

const session: AdminSessionClaim = {
  email: 'admin' + '@' + 'example.com', sub: 'sub-admin', nonceHash: 'nh', tokenHash: 'th',
  iatSec: Math.floor(NOW_MS / 1000), expMs: NOW_MS + 3_600_000, issuedAtMs: NOW_MS, pinSub: false,
}

function makeLedger() {
  const act = vi.fn(async () => ({
    ok: true as const, value: { result: 'applied' as const, before: '', after: TEXT }, kvStep: null,
  }))
  const ledger = { read: vi.fn(), act, noteOutcome: vi.fn(), getMeAdmin: vi.fn() } as unknown as AdminLaterLedger
  return { ledger, act }
}

const deps = (ledger: AdminLaterLedger) => ({
  auth: { nowMs: () => NOW_MS, sha256Hex: async () => 'body-hash' },
  respond: (status: number, body: unknown): Response =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } }),
  kv: {} as KVNamespace,
  laterLedger: ledger,
  waitUntil: () => undefined,
}) as never

const request = (): Request => new Request('https://relay.example/v1/admin/announce', { method: 'POST' })

const post = (body: unknown, ledger: AdminLaterLedger): Promise<Response> =>
  handleAdminLater(request(), {} as Env, deps(ledger), 'announce', session, body)

describe('parseLaterBody: announce until', () => {
  it('accepts announce with and without until', () => {
    expect(parseLaterBody('announce', { text: '  Office closed on Monday.  ', idempotencyId: ID }))
      .toEqual({ path: 'announce', text: TEXT, idempotencyId: ID })
    expect(parseLaterBody('announce', { text: TEXT, idempotencyId: ID, until: endOf(2030, 1, 16) }))
      .toEqual({ path: 'announce', text: TEXT, idempotencyId: ID, until: endOf(2030, 1, 16) })
  })

  it('refuses until that is not a positive safe integer, an unknown key beside it, and a bad text', () => {
    for (const until of ['2030-01-16', 1.5, 0, -1, null, true, [endOf(2030, 1, 16)]]) {
      expect(parseLaterBody('announce', { text: TEXT, idempotencyId: ID, until }), String(until)).toBeNull()
    }
    expect(parseLaterBody('announce', { text: TEXT, idempotencyId: ID, until: endOf(2030, 1, 16), extra: 1 }))
      .toBeNull()
    expect(parseLaterBody('announce', { text: 'See https://example.com', idempotencyId: ID, until: endOf(2030, 1, 16) }))
      .toBeNull()
  })
})

describe('handleAdminLater: announce until', () => {
  it('hands the checked text and until to the ledger; today and 366 days ahead are allowed', async () => {
    for (const until of [endOf(2030, 1, 15), endOf(2030, 1, 16), dayAhead(366)]) {
      const { ledger, act } = makeLedger()
      const res = await post({ text: '  Office closed on Monday.  ', idempotencyId: ID, until }, ledger)
      expect(res.status, String(until)).toBe(200)
      expect(act).toHaveBeenCalledTimes(1)
      const [, , idempotencyId, body] = act.mock.calls[0] as unknown as
        [AdminSessionClaim, number, string, AdminLaterAct, string]
      expect(idempotencyId).toBe(ID)
      expect(body).toEqual({ act: 'announce', text: TEXT, until })
    }
  })

  it('without until the act is exactly today\'s shape (no until key)', async () => {
    const { ledger, act } = makeLedger()
    const res = await post({ text: TEXT, idempotencyId: ID }, ledger)
    expect(res.status).toBe(200)
    const [, , , body] = act.mock.calls[0] as unknown as [AdminSessionClaim, number, string, AdminLaterAct, string]
    expect(body).toEqual({ act: 'announce', text: TEXT })
    expect('until' in (body as object)).toBe(false)
  })

  it('a clear (text "") ignores until: no window check and no until reaches the ledger', async () => {
    for (const until of [endOf(2030, 1, 14), endOf(2030, 1, 16), dayAhead(367)]) {
      const { ledger, act } = makeLedger()
      const res = await post({ text: '', idempotencyId: ID, until }, ledger)
      expect(res.status, String(until)).toBe(200)
      expect(act).toHaveBeenCalledTimes(1)
      const [, , , body] = act.mock.calls[0] as unknown as [AdminSessionClaim, number, string, AdminLaterAct, string]
      expect(body).toEqual({ act: 'announce', text: '' })
      expect('until' in (body as object)).toBe(false)
    }
  })

  it('a past day, more than 366 days ahead, or not the end of an IST day is 400 bad_request and calls no ledger',
    async () => {
      const bad = [
        endOf(2030, 1, 14), dayAhead(367), endOf(2030, 1, 16) - 1, NOW_MS, 1,
      ]
      for (const until of bad) {
        const { ledger, act } = makeLedger()
        const res = await post({ text: TEXT, idempotencyId: ID, until }, ledger)
        expect(res.status, String(until)).toBe(400)
        const body = (await res.json()) as { error: { code: string; message: string } }
        expect(body.error.code).toBe('bad_request')
        expect(act).not.toHaveBeenCalled()
      }
    })

  it('a bad until shape is 400 bad_request and calls no ledger', async () => {
    for (const until of ['2030-01-16', 1.5, 0, null, true]) {
      const { ledger, act } = makeLedger()
      const res = await post({ text: TEXT, idempotencyId: ID, until }, ledger)
      expect(res.status, String(until)).toBe(400)
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe('bad_request')
      expect(act).not.toHaveBeenCalled()
    }
  })
})
