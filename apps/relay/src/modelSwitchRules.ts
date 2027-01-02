// Piece M4a: the rules for switching one AI version group and for going back to the previous choice. Pure: no clock,
// no I/O (the caller passes `nowMs` and everything it read). One function answers the switch, one answers "go back";
// each returns { ok: true } or one refusal of the wire table (ModelSwitchRefusal, packages/core/src/limits.ts).
// Assumptions about real data (also in the brief's notes):
// - a test pass is kept under `admin:modelsTests` as the JSON text of the newest first array of ModelTestPass, at most
//   MODEL_TEST_MAX_PASSES; a damaged or non-array text counts as no pass at all and never throws;
// - a test pass says only that the version answers in the right form. The comparison verdict ("clearly better") is
//   something else and comes in as `clearlyBetter`; no comparison is stored yet, so the ledger passes false;
// - the stored version list is the entries of the AI versions check (`admin:modelsList`, ModelEntry[]); a version is
//   retired when the stored list names its model with lifecycle 'retired' (no entry = not known to be retired);
// - "previous" holds each former choice with its whole version entry (modelsRecord.ts), so Go back restores it;
// - the draft group is locked to the line DRAFTING_FAMILY, as in modelsRecord.ts; any other or unknown line is
//   drafting_locked, and a newer version of the same line needs the verdict: a typed reason never replaces it;
// - "go back" with a present choice and no stored previous choice is the settings file (allowed, no test); with no
//   present choice and no previous choice there is nothing before (nothing_before).
import type { ModelSwitchGroup, ModelSwitchLevel, ModelSwitchPrices, ModelSwitchRefusal } from '@arzi/core/limits'
import type { ModelEntry } from './upstream/modelsList'
import type { ModelsRecord, RecordFamily } from './modelsRecord'

export const MODEL_TEST_MAX_PASSES = 20
/** The only line that drafts sections (modelsRecord.ts refuses any other for the draft group). */
const DRAFTING_FAMILY: RecordFamily = 'opus'
export const MODEL_TEST_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
export const MODEL_REASON_MIN_LETTERS = 10
/** A price more than this many times, or less than one over this many times, the present price needs priceSeen. */
export const MODEL_PRICE_FACTOR = 3

export interface ModelTestPass {
  group: ModelSwitchGroup
  model: string
  level: ModelSwitchLevel
  prices: ModelSwitchPrices
  /** One fingerprint for each live prompt record of the group, in the order the records were read. */
  promptMarks: string[]
  atMs: number
  costMicroUsd: number
}

/** The wish of a switch: the group, the wanted model and level, its prices, priceSeen (price change confirmed) and
 *  the admin's reason. */
export interface ModelSwitchWish {
  group: ModelSwitchGroup
  model: string
  level: ModelSwitchLevel
  prices: ModelSwitchPrices
  priceSeen?: boolean
  reason: string
}

export interface ModelSwitchInput {
  wish: ModelSwitchWish
  /** The stored passes, oldest or newest first; null when none or damaged. */
  passes: readonly ModelTestPass[] | null
  /** The price list in use for the wanted model; null when the settings name no price for it (without priceSeen it
   *  is refused check_price, the same answer as for a price that moved far). */
  presentPrices: ModelSwitchPrices | null
  /** Fingerprints of the live prompt records of the group; null when any of them could not be read. */
  promptMarks: readonly string[] | null
  /** The line of the wanted model, when known (record entry or version list). */
  family: string | null
  /** The stored comparison found this group, version, level and prompts clearly better than the present ones. */
  clearlyBetter: boolean
  nowMs: number
}

export type ModelSwitchVerdict = { ok: true } | { ok: false; refused: ModelSwitchRefusal }

export interface ModelBackInput {
  group: ModelSwitchGroup
  stored: ModelsRecord | null
  versions: readonly ModelEntry[] | null
}

const refuse = (refused: ModelSwitchRefusal): ModelSwitchVerdict => ({ ok: false, refused })

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isGoodAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0

/** Each of the four price fields: input and output a finite number above 0; cache read and write null or above 0. */
export function isValidSwitchPrices(prices: unknown): prices is ModelSwitchPrices {
  if (!isPlainObject(prices)) return false
  if (!isGoodAmount(prices.inputPerMillionUsd) || !isGoodAmount(prices.outputPerMillionUsd)) return false
  if (prices.cacheReadPerMillionUsd !== null && !isGoodAmount(prices.cacheReadPerMillionUsd)) return false
  if (prices.cacheWritePerMillionUsd !== null && !isGoodAmount(prices.cacheWritePerMillionUsd)) return false
  return true
}

/** Same group, model, level and all four price fields. */
export function sameModelTestPrices(a: ModelSwitchPrices, b: ModelSwitchPrices): boolean {
  return a.inputPerMillionUsd === b.inputPerMillionUsd && a.outputPerMillionUsd === b.outputPerMillionUsd
    && a.cacheReadPerMillionUsd === b.cacheReadPerMillionUsd && a.cacheWritePerMillionUsd === b.cacheWritePerMillionUsd
}

export function parseModelTestPass(raw: unknown): ModelTestPass | null {
  if (!isPlainObject(raw)) return null
  const { group, model, level, prices, promptMarks, atMs, costMicroUsd } = raw
  if (typeof group !== 'string' || !['draft', 'facts', 'change', 'support', 'read'].includes(group)) return null
  const groupName = group as ModelSwitchGroup
  if (typeof model !== 'string' || model.length === 0) return null
  if (level !== null && level !== 'low' && level !== 'medium' && level !== 'high') return null
  if (!isValidSwitchPrices(prices)) return null
  if (!Array.isArray(promptMarks) || !promptMarks.every((mark) => typeof mark === 'string')) return null
  if (typeof atMs !== 'number' || !Number.isSafeInteger(atMs) || atMs < 0) return null
  if (typeof costMicroUsd !== 'number' || !Number.isSafeInteger(costMicroUsd) || costMicroUsd < 0) return null
  return {
    group: groupName, model, level: level as ModelSwitchLevel,
    prices: {
      inputPerMillionUsd: prices.inputPerMillionUsd, outputPerMillionUsd: prices.outputPerMillionUsd,
      cacheReadPerMillionUsd: prices.cacheReadPerMillionUsd, cacheWritePerMillionUsd: prices.cacheWritePerMillionUsd,
    },
    promptMarks: [...(promptMarks as string[])], atMs, costMicroUsd,
  }
}

/** Reads the stored passes text. Missing, not text, not JSON, not an array or any bad entry: no pass for the bad
 *  entries, never a throw. Newest first is not assumed; callers order by atMs. */
export function parseModelTestPassesText(raw: unknown): ModelTestPass[] {
  if (typeof raw !== 'string' || raw.length === 0) return []
  let parsed: unknown
  try { parsed = JSON.parse(raw) } catch { return [] }
  if (!Array.isArray(parsed)) return []
  const kept: ModelTestPass[] = []
  for (const item of parsed) {
    const pass = parseModelTestPass(item)
    if (pass !== null) kept.push(pass)
  }
  return kept
}

/** The passes text kept under the key: newest first, at most MODEL_TEST_MAX_PASSES. */
export function modelTestPassesText(passes: readonly ModelTestPass[]): string {
  return JSON.stringify(passes.slice(0, MODEL_TEST_MAX_PASSES))
}

const sameMarks = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((mark, index) => mark === b[index])

/** True when the pass is for exactly this wish's group, model, level and prices, its marks are the live ones and it
 *  is not older than MODEL_TEST_MAX_AGE_MS (and not stamped in the future). */
export function passMatches(pass: ModelTestPass, wish: ModelSwitchWish, promptMarks: readonly string[], nowMs: number): boolean {
  if (pass.group !== wish.group || pass.model !== wish.model || pass.level !== wish.level) return false
  if (!sameModelTestPrices(pass.prices, wish.prices)) return false
  if (!sameMarks(pass.promptMarks, promptMarks)) return false
  if (pass.atMs > nowMs) return false
  return nowMs - pass.atMs <= MODEL_TEST_MAX_AGE_MS
}

/** Number of letters (Unicode letters) in the reason after trimming: the "10 letters" rule counts letters only. */
export function reasonLetters(reason: string): number {
  let count = 0
  for (const char of reason.trim()) if (/\p{L}/u.test(char)) count += 1
  return count
}

/** More than MODEL_PRICE_FACTOR times or less than a third of the present price, on any field both sides state. */
function priceMovedTooFar(wish: ModelSwitchPrices, present: ModelSwitchPrices): boolean {
  const checked: [number, number | null, number | null][] = [
    [wish.inputPerMillionUsd, present.inputPerMillionUsd, present.inputPerMillionUsd],
    [wish.outputPerMillionUsd, present.outputPerMillionUsd, present.outputPerMillionUsd],
  ]
  if (wish.cacheReadPerMillionUsd !== null && present.cacheReadPerMillionUsd !== null) {
    checked.push([wish.cacheReadPerMillionUsd, present.cacheReadPerMillionUsd, present.cacheReadPerMillionUsd])
  }
  if (wish.cacheWritePerMillionUsd !== null && present.cacheWritePerMillionUsd !== null) {
    checked.push([wish.cacheWritePerMillionUsd, present.cacheWritePerMillionUsd, present.cacheWritePerMillionUsd])
  }
  for (const [wanted, , now] of checked) {
    if (now === null || now <= 0) continue
    if (wanted > now * MODEL_PRICE_FACTOR) return true
    if (wanted * MODEL_PRICE_FACTOR < now) return true
  }
  return false
}

/**
 * The rules of one switch, in the order of the table's checks:
 * bad_price -> check_price -> not_usable -> drafting_locked -> (draft) needs_verdict -> needs_reason -> needs_test.
 * A comparison verdict stands in for the typed reason; nothing stands in for the test, and for the draft group
 * nothing stands in for the verdict.
 * The last check needs a fresh pass for the same group, model, level, prices and promptMarks; a missing pass, one for
 * another level/group/prices, one whose promptMarks differ and one older than 7 days all answer needs_test.
 */
export function checkModelSwitch(input: ModelSwitchInput): ModelSwitchVerdict {
  const { wish, passes, presentPrices, promptMarks, family, clearlyBetter, nowMs } = input
  if (!isValidSwitchPrices(wish.prices)) return refuse('bad_price')
  if (wish.priceSeen !== true && (presentPrices === null || priceMovedTooFar(wish.prices, presentPrices))) {
    return refuse('check_price')
  }
  if (promptMarks === null) return refuse('not_usable')

  if (wish.group === 'draft') {
    if (family !== DRAFTING_FAMILY) return refuse('drafting_locked')
    if (!clearlyBetter) return refuse('needs_verdict')
  }
  if (!clearlyBetter && reasonLetters(wish.reason) < MODEL_REASON_MIN_LETTERS) return refuse('needs_reason')
  if (!(passes ?? []).some((pass) => passMatches(pass, wish, promptMarks, nowMs))) return refuse('needs_test')
  return { ok: true }
}

/**
 * "Go back": with a stored previous choice of the group, that choice is allowed with no test and no reason, unless
 * the stored version list says its model is retired (stopped). With a present choice and no previous choice the
 * group goes back to the settings file (allowed, no test). With neither, nothing_before.
 */
export function checkModelBack(input: ModelBackInput): ModelSwitchVerdict {
  const { group, stored, versions } = input
  const present = stored?.groups[group] ?? null
  const previous = stored?.previous[group] ?? null
  if (present === null && previous === null) return refuse('nothing_before')
  if (previous === null) return { ok: true }
  const model = stored?.versions[previous.version]?.model ?? previous.entry.model ?? previous.version
  const entry = (versions ?? []).find((one) => one.id === model)
  if (entry !== undefined && entry.lifecycle === 'retired') return refuse('stopped')
  return { ok: true }
}
