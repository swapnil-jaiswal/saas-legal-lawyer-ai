import type {
  ClaimResult,
  CreateDoLedger,
  IkClaimResult,
  LedgerOp,
  LedgerResults,
} from './signatures'
import type { UsageRecord } from '@arzi/core/types'
import { applyLedgerOp, ledgerKeys } from './ledger'

/** One instance holds the counters and the spend for every account and month. */
export const LEDGER_OBJECT_NAME = 'usage-ledger'

const LEDGER_URL = 'https://ledger.invalid/'
const OP_NAMES = new Set(['getUsage', 'claim', 'claimIk', 'settle', 'release', 'totalSpend'])

const json = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** The caller does not choose a reservation id, so the pure step stays deterministic. */
function withReservationId(op: LedgerOp): LedgerOp {
  if (op.op !== 'claim' && op.op !== 'claimIk') return op
  const given = op.reservationId
  return { ...op, reservationId: typeof given === 'string' && given !== '' ? given : crypto.randomUUID() }
}

/**
 * The single Durable Object behind the UsageLedger interface. It is fetch-based so the same class runs in the
 * worker and under vitest, which cannot resolve 'cloudflare:workers'.
 */
export class UsageLedgerDO {
  private readonly storage: DurableObjectStorage
  /**
   * Ops run one at a time inside the instance: the test state offers asynchronous storage and no input gates, so
   * a bare read-then-write would interleave with another request. Nothing but storage is awaited in between.
   */
  private tail: Promise<unknown> = Promise.resolve()

  constructor(state: DurableObjectState, _env: unknown) {
    this.storage = state.storage
  }

  fetch(req: Request): Promise<Response> {
    // Each op waits for the one before it, whether that one succeeded or failed.
    const run = this.tail.then(
      () => this.handle(req),
      () => this.handle(req),
    )
    this.tail = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  private async handle(req: Request): Promise<Response> {
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
    let op: LedgerOp
    try {
      op = (await req.json()) as LedgerOp
    } catch {
      return json({ error: 'bad_request' }, 400)
    }
    if (typeof op !== 'object' || op === null || !OP_NAMES.has(op.op)) return json({ error: 'bad_request' }, 400)

    try {
      const result = await this.apply(withReservationId(op))
      return json({ result }, 200)
    } catch (error) {
      // A bad amount is the caller's mistake: it changed nothing, so it is a 400, not an upstream failure.
      if (error instanceof RangeError) return json({ error: 'bad_amount' }, 400)
      // A stored value we cannot read is ours, not the caller's: answer 500 so the client rejects and nothing is
      // reported as changed.
      return json({ error: 'storage_unreadable' }, 500)
    }
  }

  private async apply(op: LedgerOp): Promise<LedgerResults[LedgerOp['op']]> {
    const values = await this.storage.get(ledgerKeys(op))
    const { result, writes } = applyLedgerOp(values, op)
    // Writes are stored before the answer goes out, so a new instance over the same storage sees them. The ledger
    // never deletes a key, so every write of one op goes out in a single storage call.
    const entries: Record<string, unknown> = {}
    for (const [key, value] of writes) if (value !== null) entries[key] = value
    if (Object.keys(entries).length > 0) await this.storage.put(entries)
    return result
  }
}

export const createDoLedger: CreateDoLedger = (ns) => {
  async function post<R>(op: unknown): Promise<R> {
    const res = await ns.get(ns.idFromName(LEDGER_OBJECT_NAME)).fetch(LEDGER_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(op),
    })
    // Nothing is known to have changed, so the router may report an upstream failure.
    if (res.status === 400) throw new RangeError('usage ledger refused the request')
    if (res.status !== 200) throw new Error('usage ledger failed with status ' + String(res.status))
    const body = (await res.json()) as { result: R }
    return body.result
  }

  return {
    getUsage: (account, month) => post<UsageRecord>({ op: 'getUsage', account, month }),
    claim: (account, month, need, limits) => post<ClaimResult>({ op: 'claim', account, month, need, limits }),
    claimIk: (account, month, microUsd, limits) => post<IkClaimResult>({ op: 'claimIk', account, month, microUsd, limits }),
    settle: (reservation, actualMicroUsd) =>
      post<null>({ op: 'settle', reservation, actualMicroUsd }).then(() => undefined),
    release: (reservation) => post<null>({ op: 'release', reservation }).then(() => undefined),
    totalSpend: (month) => post<number>({ op: 'totalSpend', month }),
  }
}
