import type {
  ClaimResult,
  CreateDoLedger,
  IkClaimResult,
  LedgerOp,
  LedgerResults,
} from './signatures'
import type {
  CreateDocLedger,
  DocClaimResult,
  DocLedgerOp,
  DocLedgerResults,
  DocNeed,
  DocReservation,
} from './signaturesReading'
import type { MonthKey, Limits, UsageRecord } from '@arzi/core/types'
import type { AccountId } from './signatures'
import type { GrantOp } from './signaturesAuth'
import type { DictationLimits } from '@arzi/core/apiDictation'
import {
  applyDictationLedgerOp,
  DICTATION_KEY_PREFIX,
  dictationDayOf,
  dictationExtraKeys,
  dictationLedgerKeys,
  staleDictationKeys,
  type DictationClaimResult,
  type DictationLedgerOp,
  type DictationLedgerResults,
  type DictationLedgerWithSettle,
} from './ledgerDictation'
import { applyLedgerOp, ledgerKeys } from './ledger'
import { applyDocLedgerOp, docLedgerKeys } from './ledgerDoc'
import {
  applyGrantOp,
  GRANT_KEY_PREFIX,
  grantKeys,
  isGrantOp,
  SESSIONS_KEY_PREFIX,
  sweepGrants,
  type GrantOpResult,
} from './grantOps'

/** How far ahead the daily sweep alarm is set, and how long after a sweep the next one is set. */
const ALARM_DELAY_MS = 24 * 60 * 60 * 1000
/** At most this many keys in one storage delete call, so a large sweep never exceeds the storage batch limit. */
const STORAGE_BATCH_KEYS = 100

/** One instance holds the counters and the spend for every account and month. */
export const LEDGER_OBJECT_NAME = 'usage-ledger'

const LEDGER_URL = 'https://ledger.invalid/'
const OP_NAMES = new Set(['getUsage', 'claim', 'claimIk', 'settle', 'release', 'totalSpend',
  'claimDoc', 'settleDoc', 'releaseDoc', 'claimDictation', 'dispatchDictation', 'releaseDictation', 'settleDictation',
  'dictationLeft', 'markDictationRefund'])

/** The document ops run in the same object, the same queue and on the same spend record as every other op. */
type AnyOp = LedgerOp | DocLedgerOp | DictationLedgerOp
const isDocOp = (op: AnyOp): op is DocLedgerOp =>
  op.op === 'claimDoc' || op.op === 'settleDoc' || op.op === 'releaseDoc'
/** Dictation ops run in the same queue, but on their own keys only: no money key is ever read or written. */
const isDictationOp = (op: AnyOp): op is DictationLedgerOp =>
  op.op === 'claimDictation' || op.op === 'dispatchDictation' || op.op === 'releaseDictation'
  || op.op === 'settleDictation' || op.op === 'dictationLeft' || op.op === 'markDictationRefund'

const json = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/**
 * The caller never chooses a reservation id, a claim id or the time a claim was made: the object sets them, so
 * the pure step stays deterministic.
 */
function withReservationId(op: AnyOp): AnyOp {
  if (op.op === 'claimDictation') {
    return { ...op, claimId: crypto.randomUUID(), nowMs: Date.now() }
  }
  if (op.op === 'dictationLeft') return { ...op, nowMs: Date.now() }
  if (op.op !== 'claim' && op.op !== 'claimIk' && op.op !== 'claimDoc') return op
  return { ...op, reservationId: crypto.randomUUID() }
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

  /** Cloudflare calls this when the daily sweep alarm fires: the sweep runs in the same one-at-a-time queue. */
  alarm(): Promise<void> {
    const run = this.tail.then(
      () => this.handleAlarm(),
      () => this.handleAlarm(),
    )
    this.tail = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  private async handleAlarm(): Promise<void> {
    const maybe = this.storage as unknown as {
      list?: (options: { prefix: string }) => Promise<Map<string, unknown>>
      setAlarm?: (atMs: number) => Promise<void>
    }
    // An old fake storage without listing or alarms cannot sweep; it is not an op and must not break one.
    if (typeof maybe.list !== 'function') return
    // Only the grant, session and dictation prefixes are ever read: a money ledger key is never even listed.
    const nowMs = Date.now()
    const values = new Map<string, unknown>()
    for (const prefix of [GRANT_KEY_PREFIX, SESSIONS_KEY_PREFIX]) {
      const found = await maybe.list({ prefix })
      for (const [key, value] of found) {
        if (key.startsWith(prefix)) values.set(key, value)
      }
    }
    const writes = sweepGrants(values, nowMs)
    // Old dictation days are cleared here, not on someone's next claim, so the published retention does not depend
    // on later use.
    const dictation = await maybe.list({ prefix: DICTATION_KEY_PREFIX })
    const dictationKeys: string[] = []
    for (const key of dictation.keys()) if (key.startsWith(DICTATION_KEY_PREFIX)) dictationKeys.push(key)
    const stale = new Set(staleDictationKeys(dictationKeys, dictationDayOf(nowMs)))
    for (const key of stale) writes.set(key, null)
    // Any grant, session or kept dictation key left after the sweep keeps the daily alarm going. It is set first, so
    // a sweep that fails half way is taken up again the next day.
    let left = dictationKeys.some((key) => !stale.has(key))
    if (!left) {
      for (const key of values.keys()) {
        if (writes.get(key) !== null) {
          left = true
          break
        }
      }
    }
    if (left && typeof maybe.setAlarm === 'function') await maybe.setAlarm(nowMs + ALARM_DELAY_MS)
    await this.applyWrites(writes)
  }

  private async handle(req: Request): Promise<Response> {
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
    let raw: unknown
    try {
      raw = await req.json()
    } catch {
      return json({ error: 'bad_request' }, 400)
    }
    if (typeof raw !== 'object' || raw === null) return json({ error: 'bad_request' }, 400)

    // The grant and session ops share this class and this one-at-a-time queue, but never a ledger key. A malformed
    // grant op is refused before storage is read, and the answer never repeats what was sent.
    if (isGrantOp(raw)) {
      try {
        const result = await this.applyGrant(raw)
        return json({ result }, 200)
      } catch (error) {
        if (error instanceof RangeError) return json({ error: 'bad_request' }, 400)
        return json({ error: 'storage_unreadable' }, 500)
      }
    }

    const op = raw as AnyOp
    if (!OP_NAMES.has(op.op)) return json({ error: 'bad_request' }, 400)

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

  /** The grant and session ops: one storage read, one write or delete, never touching a ledger key. */
  private async applyGrant(op: GrantOp): Promise<GrantOpResult> {
    const values = await this.storage.get(grantKeys(op))
    const { result, writes } = applyGrantOp(values, op)
    // The daily sweep alarm is set BEFORE a sign-in is written when none is set yet: if setting it fails,
    // nothing is written and the sign-in fails, which the route treats as a storage failure.
    if (op.op === 'signIn' && result === true) await this.scheduleAlarmIfNone(op.nowMs + ALARM_DELAY_MS)
    await this.applyWrites(writes)
    return result
  }

  /**
   * A null value in the map deletes the key; all other values are written together. When the storage offers a
   * transaction, every put and delete of the op runs inside it, so a failure rolls the whole op back: a batch
   * that failed half way can never leave a refunded claim live or a claim without its counters. An older fake
   * storage without transactions gets every put and delete issued with no await between them (batches of at
   * most 100 keys), so they land in one batch.
   */
  private async applyWrites(writes: Map<string, unknown>): Promise<void> {
    if (writes.size === 0) return
    const puts: [string, unknown][] = []
    const deletes: string[] = []
    for (const [key, value] of writes) {
      if (value === null) deletes.push(key)
      else puts.push([key, value])
    }
    const maybe = this.storage as unknown as {
      transaction?: <T>(closure: (txn: DurableObjectTransaction) => Promise<T>) => Promise<T>
    }
    if (typeof maybe.transaction === 'function') {
      await maybe.transaction(async (txn) => {
        for (let start = 0; start < puts.length; start += STORAGE_BATCH_KEYS) {
          txn.put(Object.fromEntries(puts.slice(start, start + STORAGE_BATCH_KEYS)))
        }
        for (let start = 0; start < deletes.length; start += STORAGE_BATCH_KEYS) {
          txn.delete(deletes.slice(start, start + STORAGE_BATCH_KEYS))
        }
      })
      return
    }
    // Storage takes a bounded number of keys per call, so a large sweep goes out in batches of at most 100.
    // Every batch is issued before awaiting any of them: counter, index, claim delete and piece record together.
    const pending: Promise<unknown>[] = []
    for (let start = 0; start < puts.length; start += STORAGE_BATCH_KEYS) {
      pending.push(this.storage.put(Object.fromEntries(puts.slice(start, start + STORAGE_BATCH_KEYS))))
    }
    for (let start = 0; start < deletes.length; start += STORAGE_BATCH_KEYS) {
      pending.push(this.storage.delete(deletes.slice(start, start + STORAGE_BATCH_KEYS)))
    }
    await Promise.all(pending)
  }

  private async scheduleAlarmIfNone(atMs: number): Promise<void> {
    const maybe = this.storage as unknown as {
      getAlarm?: () => Promise<number | null>
      setAlarm?: (atMs: number) => Promise<void>
    }
    // An old fake storage has no alarms; a sign-in op must still work there.
    if (typeof maybe.getAlarm !== 'function' || typeof maybe.setAlarm !== 'function') return
    const current = await maybe.getAlarm()
    if (current === null || current === undefined) await maybe.setAlarm(atMs)
  }

  /**
   * One claim reads its counters and the outstanding index; the sweep may refund a call belonging to another
   * account, so that account's counter is loaded too before anything is computed.
   */
  private async applyDictation(op: DictationLedgerOp): Promise<DictationClaimResult | number | boolean | null> {
    const values = new Map(await this.storage.get(dictationLedgerKeys(op)))
    // Keys the op did not name but needs: counters for another account's stale claim (today, and yesterday for a
    // piece retry) and the claim records of any refund_pending marker for this account and day.
    const extra = dictationExtraKeys(values, op)
    if (extra.length > 0) {
      const fetched = await this.storage.get(extra)
      for (const [key, value] of fetched) values.set(key, value)
    }
    const { result, writes } = applyDictationLedgerOp(values, op)
    await this.applyWrites(writes)
    return result
  }

  private async apply(op: AnyOp): Promise<LedgerResults[LedgerOp['op']] | DocLedgerResults[DocLedgerOp['op']]
    | DictationLedgerResults[DictationLedgerOp['op']]> {
    if (isDictationOp(op)) return this.applyDictation(op)
    const doc = isDocOp(op)
    const values = await this.storage.get(doc ? docLedgerKeys(op) : ledgerKeys(op))
    const { result, writes } = doc ? applyDocLedgerOp(values, op) : applyLedgerOp(values, op)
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
    settle: (reservation, actualMicroUsd, failed) =>
      post<null>({ op: 'settle', reservation, actualMicroUsd, failed }).then(() => undefined),
    release: (reservation) => post<null>({ op: 'release', reservation }).then(() => undefined),
    totalSpend: (month) => post<number>({ op: 'totalSpend', month }),
  }
}

/**
 * The document ledger over the same single instance: one queue, one month spend, one summaryReview counter. Same
 * error mapping as createDoLedger, so a bad docId or amount is a RangeError and unreadable storage is an Error.
 */
export const createDocLedger: CreateDocLedger = (ns) => {
  async function post<R>(op: unknown): Promise<R> {
    const res = await ns.get(ns.idFromName(LEDGER_OBJECT_NAME)).fetch(LEDGER_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(op),
    })
    if (res.status === 400) throw new RangeError('usage ledger refused the request')
    if (res.status !== 200) throw new Error('usage ledger failed with status ' + String(res.status))
    const body = (await res.json()) as { result: R }
    return body.result
  }

  return {
    claimDoc: (account: AccountId, month: MonthKey, need: DocNeed, limits: Limits) =>
      post<DocClaimResult>({ op: 'claimDoc', account, month, need, limits }),
    settleDoc: (reservation: DocReservation, actualMicroUsd: number, failed?: 'failed') =>
      post<null>({ op: 'settleDoc', reservation, actualMicroUsd, ...(failed === undefined ? {} : { failed }) }).then(() => undefined),
    releaseDoc: (reservation: DocReservation) =>
      post<null>({ op: 'releaseDoc', reservation }).then(() => undefined),
  }
}

/** The dictation ledger over the same single instance and queue, on its own keys. The caller never sends a claimId. */
export const createDictationLedger = (ns: DurableObjectNamespace): DictationLedgerWithSettle => {
  async function post<R>(op: unknown): Promise<R> {
    const res = await ns.get(ns.idFromName(LEDGER_OBJECT_NAME)).fetch(LEDGER_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(op),
    })
    if (res.status === 400) throw new RangeError('usage ledger refused the request')
    if (res.status !== 200) throw new Error('usage ledger failed with status ' + String(res.status))
    const body = (await res.json()) as { result: R }
    return body.result
  }

  return {
    claimDictation: (account: string, day: string, seconds: number, limits: DictationLimits, pieceId?: string) =>
      post<DictationClaimResult>({ op: 'claimDictation', account, day, seconds, limits,
        ...(pieceId === undefined ? {} : { pieceId }) }),
    dispatchDictation: (account: string, day: string, claimId: string, pieceId?: string) =>
      post<boolean>({ op: 'dispatchDictation', account, day, claimId,
        ...(pieceId === undefined ? {} : { pieceId }) }),
    releaseDictation: (account: string, day: string, claimId: string, pieceId?: string) =>
      post<null>({ op: 'releaseDictation', account, day, claimId,
        ...(pieceId === undefined ? {} : { pieceId }) }).then(() => undefined),
    settleDictation: (account: string, day: string, claimId: string, pieceId?: string, textLength?: number | null) =>
      post<null>({ op: 'settleDictation', account, day, claimId,
        ...(pieceId === undefined ? {} : { pieceId }),
        ...(textLength === undefined ? {} : { textLength }) }).then(() => undefined),
    dictationLeft: (account: string, day: string, limits: DictationLimits) =>
      post<number>({ op: 'dictationLeft', account, day, limits }),
    markDictationRefund: (account: string, day: string, claimId: string, pieceId?: string) =>
      post<null>({ op: 'markDictationRefund', account, day, claimId,
        ...(pieceId === undefined ? {} : { pieceId }) }).then(() => undefined),
  }
}
