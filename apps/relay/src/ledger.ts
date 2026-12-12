import type {
  AccountId,
  ApplyLedgerOp,
  LedgerKeys,
  LedgerOp,
  LedgerResults,
  Reservation,
} from './signatures'
import type { MonthKey, UsageRecord } from '@arzi/core/types'
import { emptyUsage, evaluateQuota, ikSpendCheck } from '@arzi/core/quota'

/**
 * The pure half of the usage ledger: which keys an op reads, and the result and writes that follow from those
 * values alone. No clock, no I/O, no mutation of the values given. The Durable Object supplies the values, the
 * reservation id and the storage.
 *
 * Keys. Account ids are Google subs and matter ids are UUIDs, so neither contains ':' and the names are
 * unambiguous. Every op reads at most three keys.
 *
 * Stored values are taken at face value only when they have the shape this file writes. Anything else is an
 * error, never a zero: a record we cannot read is a bug we must not paper over with a fresh month.
 */
const usageKey = (account: AccountId, month: MonthKey): string => `usage:${month}:${account}`
const spendKey = (month: MonthKey): string => `spend:${month}`
const reservationKey = (id: string): string => `reservation:${id}`

/** Month spend is model spend only, reserved plus settled; Indian Kanoon spend stays per account. */
type Spend = number

/** The stored record per account and month: the public UsageRecord plus the draft claim counts. */
interface LedgerRecord extends UsageRecord {
  /** matterId -> claims for it that are still unreleased (a settled claim keeps counting). */
  openClaims: Record<string, number>
}

/** A reservation while it is still live. A settled or released one shrinks to its state. */
interface LiveReservation {
  state: 'reserved'
  kind: 'model' | 'ik'
  account: AccountId
  month: MonthKey
  microUsd: number
  matterId: string | null
  countedUnit: boolean
}

/** What is known about a reservation id: nothing, a live one, or one that was used up already. */
type StoredReservation = LiveReservation | { state: 'settled' | 'released' }

type Applied = { result: LedgerResults[LedgerOp['op']]; writes: Map<string, unknown> }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** An amount is a whole, non-negative, exactly representable number. Anything else is a caller bug. */
const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

function requireAmount(value: unknown): number {
  if (!isAmount(value)) throw new RangeError('amount must be a non-negative safe integer')
  return value
}

/** A stored value that does not read back as this file wrote it. Distinct from RangeError: it is not the caller's
 *  mistake, so the Durable Object answers 500 rather than 400. */
function unreadable(key: string): Error {
  return new Error(`usage ledger storage is unreadable: ${key}`)
}

/** Reads the account's record for the month, or an empty one when nothing was ever stored there. */
function readUsage(values: ReadonlyMap<string, unknown>, account: AccountId, month: MonthKey): LedgerRecord {
  const key = usageKey(account, month)
  const raw = values.get(key)
  if (raw === undefined) return { ...emptyUsage(month), openClaims: {} }
  if (!isRecord(raw)) throw unreadable(key)
  if (raw.month !== month) throw unreadable(key)
  if (!isAmount(raw.summaryReview) || !isAmount(raw.ikSpendMicroUsd)) throw unreadable(key)
  const ids = raw.draftMatterIds
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) throw unreadable(key)
  const storedClaims = raw.openClaims
  if (!isRecord(storedClaims)) throw unreadable(key)
  const openClaims: Record<string, number> = {}
  for (const [matterId, count] of Object.entries(storedClaims)) {
    if (!isAmount(count)) throw unreadable(key)
    openClaims[matterId] = count
  }
  return {
    month,
    draftMatterIds: [...ids],
    summaryReview: raw.summaryReview,
    ikSpendMicroUsd: raw.ikSpendMicroUsd,
    openClaims,
  }
}

function readSpend(values: ReadonlyMap<string, unknown>, month: MonthKey): Spend {
  const key = spendKey(month)
  const raw = values.get(key)
  if (raw === undefined) return 0
  if (!isAmount(raw)) throw unreadable(key)
  return raw
}

function readReservation(values: ReadonlyMap<string, unknown>, id: string): StoredReservation | null {
  const key = reservationKey(id)
  const raw = values.get(key)
  if (raw === undefined) return null
  if (!isRecord(raw)) throw unreadable(key)
  if (raw.state === 'settled' || raw.state === 'released') return { state: raw.state }
  if (raw.state !== 'reserved') throw unreadable(key)
  const { kind, account, month, microUsd, matterId, countedUnit } = raw
  if (kind !== 'model' && kind !== 'ik') throw unreadable(key)
  if (typeof account !== 'string' || typeof month !== 'string') throw unreadable(key)
  if (!isAmount(microUsd)) throw unreadable(key)
  if (matterId !== null && typeof matterId !== 'string') throw unreadable(key)
  if (typeof countedUnit !== 'boolean') throw unreadable(key)
  return { state: 'reserved', kind, account, month, microUsd, matterId, countedUnit }
}

/** The caller handed back the reservation we stored, field by field, and it is still untouched. */
function isTheSameReservation(stored: StoredReservation | null, passed: Reservation): stored is LiveReservation {
  return stored !== null && stored.state === 'reserved' && stored.kind === passed.kind &&
    stored.account === passed.account && stored.month === passed.month && stored.microUsd === passed.microUsd
}

/** A total that fits a safe integer and is not negative; anything else would corrupt the counters. */
function requireTotal(total: number): number {
  if (!isAmount(total)) throw new RangeError('total would leave the safe integer range')
  return total
}

/** What a caller of getUsage or claim may see: the stored record without the claim bookkeeping. */
const publicRecord = (record: LedgerRecord): UsageRecord => ({
  month: record.month,
  draftMatterIds: [...record.draftMatterIds],
  summaryReview: record.summaryReview,
  ikSpendMicroUsd: record.ikSpendMicroUsd,
})

function claim(values: ReadonlyMap<string, unknown>, op: Extract<LedgerOp, { op: 'claim' }>): Applied {
  const { account, month, need, limits, reservationId } = op
  // Every stored value this op names is read and checked before anything is computed.
  const before = readUsage(values, account, month)
  const spend = readSpend(values, month)
  const max = requireAmount(need.maxCostMicroUsd)

  const decision = evaluateQuota({
    kind: need.kind,
    matterId: need.kind === 'draft' ? need.matterId : undefined,
    record: before,
    limits,
  })
  if (!decision.ok) {
    // evaluateQuota only refuses for the quota; the ceiling is decided below, after the quota has passed.
    return { result: { ok: false, reason: 'quota_exceeded', record: publicRecord(before) }, writes: new Map() }
  }
  const total = spend + max
  // A total past the safe integer range is past any ceiling: refuse, never wrap around.
  if (!Number.isSafeInteger(total) || total > limits.modelSpendCeilingMicroUsd) {
    return { result: { ok: false, reason: 'spend_ceiling_reached', record: publicRecord(before) }, writes: new Map() }
  }

  const after: LedgerRecord = {
    ...before,
    draftMatterIds: [...before.draftMatterIds],
    openClaims: { ...before.openClaims },
  }
  let matterId: string | null = null
  if (need.kind === 'draft') {
    matterId = need.matterId
    if (decision.countsNew) after.draftMatterIds.push(need.matterId)
    after.openClaims[need.matterId] = (after.openClaims[need.matterId] ?? 0) + 1
  } else {
    after.summaryReview += 1
  }

  const writes = new Map<string, unknown>()
  writes.set(usageKey(account, month), after)
  writes.set(spendKey(month), total)
  writes.set(reservationKey(reservationId), {
    state: 'reserved',
    kind: 'model',
    account,
    month,
    microUsd: max,
    matterId,
    countedUnit: decision.countsNew,
  })
  return {
    result: {
      ok: true,
      reservation: { id: reservationId, kind: 'model', account, month, microUsd: max },
      countsNew: decision.countsNew,
      record: publicRecord(after),
    },
    writes,
  }
}

function claimIk(values: ReadonlyMap<string, unknown>, op: Extract<LedgerOp, { op: 'claimIk' }>): Applied {
  const { account, month, limits, reservationId } = op
  const before = readUsage(values, account, month)
  const microUsd = requireAmount(op.microUsd)
  // ikSpendCheck also refuses a spent + amount total that would leave the safe integer range.
  if (!ikSpendCheck(before, limits, microUsd).ok) {
    return { result: { ok: false, reason: 'ik_cap_reached', record: publicRecord(before) }, writes: new Map() }
  }
  const after: LedgerRecord = { ...before, ikSpendMicroUsd: before.ikSpendMicroUsd + microUsd }

  const writes = new Map<string, unknown>()
  writes.set(usageKey(account, month), after)
  writes.set(reservationKey(reservationId), {
    state: 'reserved',
    kind: 'ik',
    account,
    month,
    microUsd,
    matterId: null,
    countedUnit: false,
  })
  return {
    result: {
      ok: true,
      reservation: { id: reservationId, kind: 'ik', account, month, microUsd },
      record: publicRecord(after),
    },
    writes,
  }
}

function settle(values: ReadonlyMap<string, unknown>, op: Extract<LedgerOp, { op: 'settle' }>): Applied {
  const { reservation } = op
  // Every stored value this op names is read and checked before anything is computed.
  const stored = readReservation(values, reservation.id)
  const record = readUsage(values, reservation.account, reservation.month)
  const spend = readSpend(values, reservation.month)
  const actual = requireAmount(op.actualMicroUsd)

  // Unknown ids, and reservations handed back with a field that does not match the stored one, change nothing.
  if (!isTheSameReservation(stored, reservation)) return { result: null, writes: new Map() }

  const writes = new Map<string, unknown>()
  if (stored.kind === 'ik') {
    const total = requireTotal(record.ikSpendMicroUsd - stored.microUsd + actual)
    writes.set(usageKey(stored.account, stored.month), { ...record, ikSpendMicroUsd: total })
  } else {
    // Both kinds of model claim land in the month of the claim, and are recorded in full even above the ceiling.
    writes.set(spendKey(stored.month), requireTotal(spend - stored.microUsd + actual))
  }
  writes.set(reservationKey(reservation.id), { state: 'settled', countedUnit: stored.countedUnit })
  return { result: null, writes }
}

function release(values: ReadonlyMap<string, unknown>, op: Extract<LedgerOp, { op: 'release' }>): Applied {
  const { reservation } = op
  // Every stored value this op names is read and checked before anything is computed.
  const stored = readReservation(values, reservation.id)
  const record = readUsage(values, reservation.account, reservation.month)
  const spend = readSpend(values, reservation.month)

  if (!isTheSameReservation(stored, reservation)) return { result: null, writes: new Map() }

  const after: LedgerRecord = {
    ...record,
    draftMatterIds: [...record.draftMatterIds],
    openClaims: { ...record.openClaims },
  }
  if (stored.kind === 'ik') {
    after.ikSpendMicroUsd = requireTotal(record.ikSpendMicroUsd - stored.microUsd)
  } else if (stored.matterId !== null) {
    // The matter stays counted while any claim for it in this month is still unreleased, whatever the order.
    const open = after.openClaims[stored.matterId] ?? 0
    if (open > 1) {
      after.openClaims[stored.matterId] = open - 1
    } else {
      delete after.openClaims[stored.matterId]
      after.draftMatterIds = after.draftMatterIds.filter((id) => id !== stored.matterId)
    }
  } else if (stored.countedUnit) {
    // A model claim without a matter is a summary or review: it counted one unit of its own.
    after.summaryReview -= 1
  }

  const writes = new Map<string, unknown>()
  // A released model claim gives its money back; an Indian Kanoon one is given back in the account's record.
  if (stored.kind === 'model') writes.set(spendKey(stored.month), requireTotal(spend - stored.microUsd))
  writes.set(usageKey(stored.account, stored.month), after)
  // A released reservation is remembered only as released, so it can never be paid back twice.
  writes.set(reservationKey(reservation.id), { state: 'released' })
  return { result: null, writes }
}

function apply(values: ReadonlyMap<string, unknown>, op: LedgerOp): Applied {
  switch (op.op) {
    case 'getUsage':
      return { result: publicRecord(readUsage(values, op.account, op.month)), writes: new Map() }
    case 'totalSpend':
      return { result: readSpend(values, op.month), writes: new Map() }
    case 'claim':
      return claim(values, op)
    case 'claimIk':
      return claimIk(values, op)
    case 'settle':
      return settle(values, op)
    case 'release':
      return release(values, op)
  }
}

export const ledgerKeys: LedgerKeys = (op) => {
  switch (op.op) {
    case 'getUsage':
      return [usageKey(op.account, op.month)]
    case 'totalSpend':
      return [spendKey(op.month)]
    case 'claim':
      return [usageKey(op.account, op.month), spendKey(op.month)]
    case 'claimIk':
      // Indian Kanoon spend is capped per account and is not part of the month's model spend.
      return [usageKey(op.account, op.month)]
    case 'settle':
    case 'release':
      return [
        reservationKey(op.reservation.id),
        usageKey(op.reservation.account, op.reservation.month),
        spendKey(op.reservation.month),
      ]
  }
}

// The result type is generic in the op, so it depends on the op passed in; the switch above covers every member.
export const applyLedgerOp: ApplyLedgerOp = apply as unknown as ApplyLedgerOp
