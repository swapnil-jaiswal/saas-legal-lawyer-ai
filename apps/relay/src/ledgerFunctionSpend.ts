// Piece M1 (relay half): money and calls of settled provider calls counted by function (the prompt name the
// server chose) and model. Pure; the Durable Object supplies the values and writes what is returned. No clock, no
// I/O, no mutation of the values given. Every amount is a safe whole number >= 0 in micro-USD.
//
// Key:
//   fnSpend:<month>   { rows: [{ fn, model, calls, microUsd }] }
// At most FN_SPEND_ROWS_MAX rows of one (fn, model); a new pair after that goes to the one other row
// { fn: 'other', model: 'other' }. One key per month, like spendSplit:<month> (no alarm sweep lists it).
//
// This file only counts: nothing in it may stop or change a claim, settle or release. A damaged stored value is
// left alone (the caller gets no write), and no input is ever refused with an exception.
import type { MonthKey } from '@arzi/core/types'

export interface FnSpendRow { fn: string; model: string; calls: number; microUsd: number; answeredModel?: string }
export interface FnSpend { rows: FnSpendRow[] }

const ANSWERED_MODEL_MAX = 100

/** The fn of the one row a new pair is added to once FN_SPEND_ROWS_MAX rows are stored. */
export const OTHER_FN = 'other'
export const FN_SPEND_ROWS_MAX = 200

export const fnSpendKey = (month: MonthKey): string => `fnSpend:${month}`

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0

/** `fnSpend:<month>` rows, or null when nothing was stored. Damaged throws (never a zero). */
export function readFnSpend(values: ReadonlyMap<string, unknown>, month: MonthKey): FnSpendRow[] | null {
  const key = fnSpendKey(month)
  const raw = values.get(key)
  if (raw === undefined) return null
  if (!isRecord(raw) || Object.keys(raw).length !== 1 || !Array.isArray(raw.rows)) throw new Error(`unreadable: ${key}`)
  const rows: FnSpendRow[] = []
  for (const value of raw.rows) {
    if (!isRecord(value)) throw new Error(`unreadable: ${key}`)
    const keys = Object.keys(value)
    if (keys.length !== 4 && keys.length !== 5) throw new Error(`unreadable: ${key}`)
    if (keys.length === 5 && value.answeredModel === undefined) throw new Error(`unreadable: ${key}`)
    if (!isText(value.fn) || !isText(value.model) || !isAmount(value.calls) || !isAmount(value.microUsd)) {
      throw new Error(`unreadable: ${key}`)
    }
    const answeredModel = value.answeredModel
    if (answeredModel !== undefined && !isText(answeredModel)) throw new Error(`unreadable: ${key}`)
    rows.push({ fn: value.fn, model: value.model, calls: value.calls, microUsd: value.microUsd,
      ...(answeredModel === undefined ? {} : { answeredModel }) })
  }
  return rows
}

/**
 * Settle: count one settled call (failed or not) under its fn and model. Without both names, or with a damaged
 * stored value, or with any bad input or overflow: an empty map (nothing written, never a throw).
 */
export function fnSpendOnSettle(values: ReadonlyMap<string, unknown>, month: MonthKey,
  call: { fn?: unknown; model?: unknown; answeredModel?: unknown } | undefined, actual: unknown): Map<string, unknown> {
  try {
    if (call === undefined || !isAmount(actual)) return new Map()
    const fn = call.fn
    const model = call.model
    if (!isText(fn) || !isText(model)) return new Map()
    const answeredModel = isText(call.answeredModel) ? call.answeredModel.slice(0, ANSWERED_MODEL_MAX) : undefined
    const stored = readFnSpend(values, month)
    const rows = stored === null ? [] : stored.map((row) => ({ ...row }))
    const same = (row: FnSpendRow): boolean => row.fn === fn && row.model === model
    let target = rows.find(same)
    if (target === undefined && rows.length >= FN_SPEND_ROWS_MAX) {
      target = rows.find((row) => row.fn === OTHER_FN && row.model === OTHER_FN)
      if (target === undefined) {
        target = { fn: OTHER_FN, model: OTHER_FN, calls: 0, microUsd: 0 }
        rows.push(target)
      }
    }
    if (target === undefined) {
      target = { fn, model, calls: 0, microUsd: 0 }
      rows.push(target)
    }
    const calls = target.calls + 1
    const microUsd = target.microUsd + actual
    if (!isAmount(calls) || !isAmount(microUsd)) return new Map()
    target.calls = calls
    target.microUsd = microUsd
    // The newest answer's model name wins; an answer with no usable name leaves the stored one as it was.
    if (answeredModel !== undefined) target.answeredModel = answeredModel
    return new Map([[fnSpendKey(month), { rows } satisfies FnSpend]])
  } catch {
    return new Map()
  }
}
