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
import { applyLedgerOp, ledgerExtraKeys, ledgerKeys } from './ledger'
import { applyDocLedgerOp, docLedgerKeys } from './ledgerDoc'
import { applyMoreIn, isMoreOp, MORE_REQ_DAY_PREFIX, staleMoreReqDayKeys } from './ledgerMoreOps'
import { sweepablePaperCostKeys } from './ledgerCaps'
import { applyReadingEstimateOp, isReadingEstimateOp, readingEstimateReadKeys } from './ledgerReadingEstimate'
import { adminKeys, applyAdminOp } from './ledgerAdmin'
import { sweepAdmin } from './ledgerAdminGate'
import { adminLaterKeys, applyAdminLaterOp } from './ledgerAdminLater'
import { MODELS_RECORD_KEY } from './ledgerModelsRecord'
import { periodHistPrefix, periodHistoryListNeeded } from './ledgerAdminPeriod'
import { readTextLimited } from './http'
import { sweepTally } from './admin/tally'
import type { AdminLaterOp, AdminLaterResults } from './signaturesAdminLater'
import type {
  AdminAct, AdminLedger, AdminOp, AdminRead, AdminResults, AdminSessionClaim, AdminSignOutResult, Bonus,
  CreateAdminLedger,
} from './signaturesAdmin'
import { GRANT_OBJECT_NAME } from './grantStore'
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

/** PLAN3 3b (C10): no ledger step reads more keys than this. */
export const STEP_KEYS_MAX = 100
/** At most this many keys of one prefix are listed for one step or one sweep, in batches of STORAGE_BATCH_KEYS. */
export const PREFIX_KEYS_MAX = 1000
/** Keys under these prefixes are listed by the daily sweep in batches of STORAGE_BATCH_KEYS. */
const PAPER_COST_PREFIX = 'paperCost:'
/** The most keys one storage get, put or delete may name (platform limit 128; every caller stays at 100 or below). */
const STORAGE_CALL_KEYS_MAX = 128

/** One instance holds the counters and the spend for every account and month. */
export const LEDGER_OBJECT_NAME = 'usage-ledger'

const LEDGER_URL = 'https://ledger.invalid/'
const OP_NAMES = new Set(['getUsage', 'claim', 'claimIk', 'settle', 'release', 'totalSpend',
  'claimDoc', 'settleDoc', 'releaseDoc', 'claimDictation', 'dispatchDictation', 'releaseDictation', 'settleDictation',
  'dictationLeft', 'markDictationRefund'])
/** Admin ops (piece P4): the same instance and queue, their own keys; refused like a ledger op on an error. */
const ADMIN_OP_NAMES = new Set(['adminSignOut', 'adminRead', 'adminAct', 'getBonus', 'removeAccess'])
const isAdminOp = (value: unknown): value is AdminOp =>
  typeof value === 'object' && value !== null && typeof (value as { op?: unknown }).op === 'string'
  && ADMIN_OP_NAMES.has((value as { op: string }).op)
/** The admin prefixes the daily alarm lists and sweepAdmin clears; never a usage key. */
const ADMIN_SWEEP_PREFIXES = ['audit:', 'adminDone:', 'adminNonce:', 'adminRate:', 'adminAdds:'] as const
/** Admin later ops (piece AL-3): the same instance and queue, their own keys; refused like an admin op on an error. */
const ADMIN_LATER_OP_NAMES = new Set(['adminLaterRead', 'adminLaterAct', 'noteOutcome', 'getMeAdmin'])
const isAdminLaterOp = (value: unknown): value is AdminLaterOp =>
  typeof value === 'object' && value !== null && typeof (value as { op?: unknown }).op === 'string'
  && ADMIN_LATER_OP_NAMES.has((value as { op: string }).op)
/** The tally prefixes the daily alarm lists and sweepTally clears; never a usage key. */
const TALLY_SWEEP_PREFIXES = ['refusals:', 'errors:'] as const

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

/** Internal ops come from relay routes, whose own caps are at most 400 KB; anything larger is refused unread. */
export const MAX_OP_BODY_BYTES = 400_000

/**
 * The caller never chooses a reservation id, a claim id or the time an op runs: the object sets them, so the pure
 * step stays deterministic. Every claim, settle and release (a ledger or document reservation, and the dictation
 * settle that marks the day used) carries the object's clock as nowMs (PLAN3 M13, pieces A5/A6); any nowMs the
 * caller wrote itself is replaced, never trusted.
 */
function withReservationId(op: AnyOp): AnyOp {
  const nowMs = Date.now()
  switch (op.op) {
    case 'claimDictation':
      return { ...op, claimId: crypto.randomUUID(), nowMs }
    case 'dictationLeft':
      return { ...op, nowMs }
    case 'claim':
    case 'claimIk':
    case 'claimDoc':
      // nowMs is the object's field on every op (PLAN3 M13); the contract's LedgerOp / DocLedgerOp do not name it yet.
      return { ...op, reservationId: crypto.randomUUID(), nowMs } as unknown as AnyOp
    case 'settle':
    case 'release':
    case 'settleDoc':
    case 'releaseDoc':
    case 'settleDictation':
      return { ...op, nowMs } as unknown as AnyOp
    default:
      return op
  }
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
    // Only the grant, session, dictation, admin, tally, paperCost and (PLAN3 3c) moreReqDay prefixes are ever listed.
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
    // Admin keys: audit rows and adminDone keys past 12 months, expired adminNonce records and adminRate:/adminAdds:
    // keys of a period that started more than a day ago (sweepAdmin). Usage keys are never listed.
    const adminValues = new Map<string, unknown>()
    for (const prefix of ADMIN_SWEEP_PREFIXES) {
      const found = await maybe.list({ prefix })
      for (const [key, value] of found) if (key.startsWith(prefix)) adminValues.set(key, value)
    }
    const adminWrites = sweepAdmin(adminValues, nowMs)
    for (const [key, value] of adminWrites) writes.set(key, value)
    let adminLeft = false
    for (const key of adminValues.keys()) {
      if (adminWrites.get(key) !== null) {
        adminLeft = true
        break
      }
    }
    // Tally keys: refusals:<day>:<account> and errors:<day> past their keep days (sweepTally). Only the listed
    // tally prefixes are read, and any kept tally key keeps the daily alarm going.
    const tallyValues = new Map<string, unknown>()
    for (const prefix of TALLY_SWEEP_PREFIXES) {
      const found = await maybe.list({ prefix })
      for (const [key, value] of found) if (key.startsWith(prefix)) tallyValues.set(key, value)
    }
    const tallyWrites = sweepTally([...tallyValues.keys()], nowMs)
    for (const [key, value] of tallyWrites) writes.set(key, value)
    let tallyLeft = false
    for (const key of tallyValues.keys()) {
      if (tallyWrites.get(key) !== null) {
        tallyLeft = true
        break
      }
    }
    // PLAN3 3b: paperCost keys the caps rule names as sweepable (nothing reserved, last use over 60 days ago; a record
    // of an older build without lastMs counts from firstMs), at most PREFIX_KEYS_MAX per sweep, listed in batches.
    // The deletion of what it names goes out through applyWrites in batches of at most STORAGE_BATCH_KEYS keys.
    const paperCosts = await this.listPrefix(PAPER_COST_PREFIX)
    const paperStale = new Set(sweepablePaperCostKeys(paperCosts, nowMs))
    for (const key of paperStale) writes.set(key, null)
    let paperLeft = paperCosts.size > paperStale.size
    if (paperCosts.size >= PREFIX_KEYS_MAX) paperLeft = true
    // PLAN3 3c: moreReqDay:<account> keys of an India day before today are swept (one count per advocate per day).
    const moreReqDays = await this.listPrefix(MORE_REQ_DAY_PREFIX)
    const moreReqStale = new Set(staleMoreReqDayKeys(moreReqDays, nowMs))
    for (const key of moreReqStale) writes.set(key, null)
    let moreReqLeft = moreReqDays.size > moreReqStale.size
    if (moreReqDays.size >= PREFIX_KEYS_MAX) moreReqLeft = true
    // Any grant, session or kept dictation key left after the sweep keeps the daily alarm going. It is set first, so
    // a sweep that fails half way is taken up again the next day.
    let left = adminLeft || tallyLeft || paperLeft || moreReqLeft || dictationKeys.some((key) => !stale.has(key))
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
    const read = await readTextLimited(req, MAX_OP_BODY_BYTES)
    if (read.kind !== 'ok') return json({ error: 'bad_request' }, 400)
    let raw: unknown
    try {
      raw = JSON.parse(read.text) as unknown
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
    if (isAdminOp(raw)) {
      try {
        const result = await this.applyAdmin(raw)
        return json({ result }, 200)
      } catch (error) {
        if (error instanceof RangeError) return json({ error: 'bad_request' }, 400)
        return json({ error: 'storage_unreadable' }, 500)
      }
    }
    if (isAdminLaterOp(raw)) {
      try {
        const result = await this.applyAdminLater(raw)
        return json({ result }, 200)
      } catch (error) {
        if (error instanceof RangeError) return json({ error: 'bad_request' }, 400)
        return json({ error: 'storage_unreadable' }, 500)
      }
    }
    // The reading estimate read (PLAN3 3c): three keys read, nothing written, its own small op union.
    if (isReadingEstimateOp(raw)) {
      try {
        const values = await this.storage.get(readingEstimateReadKeys(raw.account))
        const { result } = applyReadingEstimateOp(values, raw)
        return json({ result }, 200)
      } catch (error) {
        if (error instanceof RangeError) return json({ error: 'bad_request' }, 400)
        return json({ error: 'storage_unreadable' }, 500)
      }
    }
    // Piece M2c: the stored model settings record text, one key read, nothing written.
    if (typeof (raw as { op?: unknown }).op === 'string' && (raw as { op: string }).op === 'getModelsRecord') {
      try {
        const stored = await this.storage.get(MODELS_RECORD_KEY)
        return json({ result: typeof stored === 'string' ? stored : null }, 200)
      } catch {
        return json({ error: 'storage_unreadable' }, 500)
      }
    }
    if (!OP_NAMES.has(op.op)) {
      if (isMoreOp(raw)) {
        try {
          return json({ result: await applyMoreIn(this.storage, raw) }, 200)
        } catch (error) {
          if (error instanceof RangeError) return json({ error: 'bad_request' }, 400)
          return json({ error: 'storage_unreadable' }, 500)
        }
      }
      return json({ error: 'bad_request' }, 400)
    }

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

  /**
   * The keys under one prefix, in key order, at most PREFIX_KEYS_MAX, read in batches of STORAGE_BATCH_KEYS. A fake
   * storage that ignores limit and startAfter still gives each key once. Without listing: none.
   */
  private async listPrefix(prefix: string): Promise<Map<string, unknown>> {
    const maybe = this.storage as unknown as {
      list?: (options: { prefix: string; limit?: number; startAfter?: string }) => Promise<Map<string, unknown>>
    }
    const out = new Map<string, unknown>()
    if (typeof maybe.list !== 'function') return out
    let after: string | undefined
    while (out.size < PREFIX_KEYS_MAX) {
      const found = await maybe.list({ prefix, limit: STORAGE_BATCH_KEYS, ...(after === undefined ? {} : { startAfter: after }) })
      const batch = [...found.keys()]
        .filter((key) => key.startsWith(prefix) && (after === undefined || key > after))
        .sort()
        .slice(0, Math.min(STORAGE_BATCH_KEYS, PREFIX_KEYS_MAX - out.size))
      for (const key of batch) out.set(key, found.get(key))
      if (batch.length < STORAGE_BATCH_KEYS) break
      after = batch[batch.length - 1]
    }
    return out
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
   * Admin ops: the keys the op names are read first; for the audit page and the overview the audit row keys follow
   * from auditSeq, so a second pass reads those too. Every change and its audit row are in one writes map, which
   * applyWrites stores in one transaction (or one batch), so a failed write leaves neither.
   */
  private async applyAdmin(op: AdminOp): Promise<AdminResults[AdminOp['op']]> {
    const fetched = new Set<string>()
    const values = new Map<string, unknown>()
    const fetch = async (keys: string[]): Promise<void> => {
      const missing = [...new Set(keys)].filter((key) => !fetched.has(key))
      for (let start = 0; start < missing.length; start += STORAGE_BATCH_KEYS) {
        const batch = missing.slice(start, start + STORAGE_BATCH_KEYS)
        for (const key of batch) fetched.add(key)
        const got = await this.storage.get(batch)
        for (const [key, value] of got) values.set(key, value)
      }
    }
    await fetch(adminKeys(op))
    await fetch(adminKeys(op, values))
    const { result, writes } = applyAdminOp(values, op)
    // Decision (fix round AF2, Opus M2 / Fable M2): an admin write on the ledger instance arms the daily alarm, so
    // the admin sweep runs where the admin keys live. Set before the write, like signIn: if it fails nothing is written.
    if (writes.size > 0 && (op.op === 'adminRead' || op.op === 'adminAct' || op.op === 'adminSignOut')) {
      await this.scheduleAlarmIfNone(op.nowMs + ALARM_DELAY_MS)
    }
    await this.applyWrites(writes)
    return result
  }

  /**
   * Admin later ops (piece AL-3): the same two-pass read as applyAdmin (the new act's audit row key follows from
   * auditSeq), one writes map stored in one transaction. The alarm is armed when the op stores something: by the two
   * session ops (their nowMs sets it), and by noteOutcome when it creates a tally key that was absent (fix round
   * AF-3, Opus M4 / DeepSeek MEDIUM 2: the 14/30-day sweep must run on a ledger nobody signs in to). getMeAdmin
   * never arms it.
   */
  private async applyAdminLater(op: AdminLaterOp): Promise<AdminLaterResults[AdminLaterOp['op']]> {
    const fetched = new Set<string>()
    const values = new Map<string, unknown>()
    const fetch = async (keys: string[]): Promise<void> => {
      const missing = [...new Set(keys)].filter((key) => !fetched.has(key))
      for (let start = 0; start < missing.length; start += STORAGE_BATCH_KEYS) {
        const batch = missing.slice(start, start + STORAGE_BATCH_KEYS)
        for (const key of batch) fetched.add(key)
        const got = await this.storage.get(batch)
        for (const [key, value] of got) values.set(key, value)
      }
    }
    await fetch(adminLaterKeys(op))
    await fetch(adminLaterKeys(op, values))
    // PLAN3 3b: reset-counter 'paper_dollars' clears every paperCost key of the account, so they are listed and handed
    // in (at most PREFIX_KEYS_MAX, in batches). A key already read keeps the value read.
    if (op.op === 'adminLaterAct' && op.act.act === 'resetCounter' && op.act.counter === 'paper_dollars'
      && typeof op.act.account === 'string' && op.act.account.length > 0) {
      for (const [key, value] of await this.listPrefix(`${PAPER_COST_PREFIX}${op.act.account}:`)) {
        if (!values.has(key)) values.set(key, value)
      }
    }
    // PLAN3 3b relay fixes: when period:<account> is missing or damaged the period-history window cannot come
    // from its n, so the history keys are listed by prefix (as reset-counter lists paperCost keys), at most
    // PREFIX_KEYS_MAX in batches of STORAGE_BATCH_KEYS. The read itself says a damaged period (unreadable).
    // A renewal also needs the highest stored history number when the current record is missing: without
    // listing the history rows the renewal restarts at n 1 and reuses a stored history number.
    let periodListAccount: string | null = null
    if (op.op === 'adminLaterRead' && op.read.view === 'periodHistory') periodListAccount = op.read.account
    else if (op.op === 'adminLaterAct' && op.act.act === 'renewPeriod') periodListAccount = op.act.advocate.account
    if (periodListAccount !== null && typeof periodListAccount === 'string' && periodListAccount.length > 0
      && periodHistoryListNeeded(values, periodListAccount)) {
      for (const [key, value] of await this.listPrefix(periodHistPrefix(periodListAccount))) {
        if (!values.has(key)) values.set(key, value)
      }
    }
    const { result, writes } = applyAdminLaterOp(values, op)
    if (writes.size > 0 && (op.op === 'adminLaterRead' || op.op === 'adminLaterAct')) {
      await this.scheduleAlarmIfNone(op.nowMs + ALARM_DELAY_MS)
    }
    // noteOutcome has no nowMs of its own: a key it creates arms the daily alarm at the object's clock, and a key
    // that already existed checks no alarm (at most one getAlarm per key per day). The alarm is set before the
    // write, as in signIn: if setting it fails nothing is written.
    if (op.op === 'noteOutcome') {
      let created = false
      for (const [key, value] of writes) {
        if (value !== null && !values.has(key)) {
          created = true
          break
        }
      }
      if (created) await this.scheduleAlarmIfNone(Date.now() + ALARM_DELAY_MS)
    }
    await this.applyWrites(writes)
    return result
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
    // No storage get names over STORAGE_CALL_KEYS_MAX keys: the extra keys go out in batches of STORAGE_BATCH_KEYS.
    for (let start = 0; start < extra.length; start += STORAGE_BATCH_KEYS) {
      const fetched = await this.storage.get(extra.slice(start, start + STORAGE_BATCH_KEYS))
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
    const keys = doc ? docLedgerKeys(op) : ledgerKeys(op)
    // PLAN3 3b (C10): one step reads at most STEP_KEYS_MAX keys (claim 14, settle 11); more is a bug, never a read.
    if (keys.length > STEP_KEYS_MAX) throw new Error('usage ledger step names too many keys')
    const values = new Map(await this.storage.get(keys))
    if (!doc) {
      // L3: a settle or release whose caller left out the period still finds the stored reservation's history
      // record. Its n is read from the stored reservation, so at most one more key is read.
      const extra = ledgerExtraKeys(values, op as LedgerOp).filter((key) => !values.has(key))
      if (extra.length > 0) {
        const got = await this.storage.get(extra)
        for (const [key, value] of got) values.set(key, value)
      }
      // A claim that numbers a new period needs the highest stored history number when the current record is
      // missing: without listing the history rows it restarts at n 1 and reuses a stored history number.
      if (op.op === 'claim' && typeof op.account === 'string' && op.account.length > 0
        && periodHistoryListNeeded(values, op.account)) {
        for (const [key, value] of await this.listPrefix(periodHistPrefix(op.account))) {
          if (!values.has(key)) values.set(key, value)
        }
      }
    }
    const { result, writes } = doc ? applyDocLedgerOp(values, op) : applyLedgerOp(values, op)
    // Writes are stored before the answer goes out, so a new instance over the same storage sees them. M1: a claim
    // step may name a key with value null (an auto-renewal's 121st history row): null deletes, as in applyWrites,
    // in the same step (one transaction/batch) as the writes beside it. No other op writes a null.
    let deletes = false
    const entries: Record<string, unknown> = {}
    for (const [key, value] of writes) {
      if (value === null) deletes = true
      else entries[key] = value
    }
    // No storage put names over STORAGE_CALL_KEYS_MAX keys (a ledger step writes at most about 15; more is a bug).
    if (Object.keys(entries).length > STORAGE_CALL_KEYS_MAX) throw new Error('usage ledger step writes too many keys')
    if (deletes) await this.applyWrites(writes)
    else if (Object.keys(entries).length > 0) await this.storage.put(entries)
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
    settle: (reservation, actualMicroUsd, failed, call) =>
      post<null>({ op: 'settle', reservation, actualMicroUsd, failed,
        ...(call === undefined ? {} : { fn: call.fn, model: call.model,
          ...(call.answeredModel === undefined ? {} : { answeredModel: call.answeredModel }) }) }).then(() => undefined),
    release: (reservation) => post<null>({ op: 'release', reservation }).then(() => undefined),
    totalSpend: (month) => post<number>({ op: 'totalSpend', month }),
    // Piece M2c: the stored model settings record text (`admin:modelsRecord`), one read-only op.
    getModelsRecord: () => post<string | null>({ op: 'getModelsRecord' }),
  }
}

/** Piece M2c: one read of the stored model settings record text, for callers holding the ledger namespace. */
export const readModelsRecordFrom = (ns: DurableObjectNamespace | undefined): Promise<string | null> =>
  ns === undefined ? Promise.resolve(null) : createDoLedger(ns).getModelsRecord!()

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
    settleDoc: (reservation: DocReservation, actualMicroUsd: number, failed?: 'failed', call?: { fn: string; model: string; answeredModel?: string }) =>
      post<null>({ op: 'settleDoc', reservation, actualMicroUsd, ...(failed === undefined ? {} : { failed }),
        ...(call === undefined ? {} : { fn: call.fn, model: call.model,
          ...(call.answeredModel === undefined ? {} : { answeredModel: call.answeredModel }) }) }).then(() => undefined),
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

/**
 * The admin client the route uses (piece P4): the same LEDGER_OBJECT_NAME instance and queue, and removeAccess on
 * the 'google-grants' instance beside it. Same error mapping as every other client: a bad amount or shape is a
 * RangeError (400) and anything else a rejected promise, which the route answers 503 upstream_unavailable.
 */
export const createAdminLedger: CreateAdminLedger = (ns): AdminLedger => {
  async function post<R>(op: AdminOp, objectName: string = LEDGER_OBJECT_NAME): Promise<R> {
    const res = await ns.get(ns.idFromName(objectName)).fetch(LEDGER_URL, {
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
    signOut: (session: AdminSessionClaim, nowMs: number) =>
      post<AdminSignOutResult>({ op: 'adminSignOut', session, nowMs }),
    read: (session: AdminSessionClaim, nowMs: number, read: AdminRead) =>
      post<AdminResults['adminRead']>({ op: 'adminRead', session, nowMs, read }),
    act: (session: AdminSessionClaim, nowMs: number, idempotencyId: string, act: AdminAct, bodyHash: string) =>
      post<AdminResults['adminAct']>({ op: 'adminAct', session, nowMs, idempotencyId, bodyHash, act }),
    getBonus: (account, month, day) => post<Bonus>({ op: 'getBonus', account, month, day }),
    removeAccess: (account) => post<null>({ op: 'removeAccess', account }, GRANT_OBJECT_NAME).then(() => undefined),
  }
}
