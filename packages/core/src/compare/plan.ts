// K3a: money stop and run plan of the comparison script (laptop only, pure: no network, no key, no file access, no
// clock of its own — now is given). Money is whole micro-dollars, never fractions; every cost is rounded up.
// Nothing imports this yet; the script that sends the batches will.

/** The two sides of one comparison item. */
export type Side = 'left' | 'right'
export const SIDES: readonly Side[] = ['left', 'right']

/** One side of the comparison as the caller gives it. A missing level refuses the run: both sides name their level. */
export interface SideInput {
  model?: string
  level?: string
  promptVersion?: string
}

/** What makes a stored side reusable: the same model, level, prompt version and case version. */
export interface SideIdentity {
  model: string
  level: string
  promptVersion: string
  caseVersion: string
}

/** One section of a case and what it may cost at most: its input tokens and its whole output limit. */
export interface SectionSpec {
  section: string
  inputTokens: number
  outputLimitTokens: number
}

/** One made-up case: its id and version, its sections, and how many times each section is sent per side. */
export interface CaseSpec {
  caseId: string
  caseVersion: string
  sections: SectionSpec[]
  repeats?: number
}

/** A model's price in whole micro-dollars per 1,000,000 tokens. A missing field refuses the run. */
export interface PriceSpec {
  inputMicroUsdPerMillion?: number
  outputMicroUsdPerMillion?: number
}

/** The batch service's price factor as a whole fraction, e.g. 1/2 for half price. Given as input. */
export interface BatchFactor {
  num: number
  den: number
}

/**
 * What is already written down about sent batches. A sent batch without a cost line counts at its highest possible
 * cost until the real cost is known. Its item ids are what keeps a restart from sending anything twice.
 */
export type LedgerLine =
  | { kind: 'batch_sent'; batchId: string; itemIds: string[]; worstCaseMicroUsd: number }
  | { kind: 'batch_cost'; batchId: string; actualMicroUsd: number }

/** Everything that fixes an item's id. */
export interface ItemKey {
  caseId: string
  section: string
  model: string
  level: string
  promptVersion: string
  caseVersion: string
  side: Side
  repeat: number
}

/** One planned request: its fixed id, its key and its highest possible cost. */
export interface PlanItem extends ItemKey {
  id: string
  inputTokens: number
  outputLimitTokens: number
  highestMicroUsd: number
}

/** All the plan needs. `now` is the clock, given by the caller; `limitDollars` is whole dollars, 1 to 17. */
export interface PlanInput {
  now: string
  limitDollars?: number | null
  sides?: { left?: SideInput; right?: SideInput } | null
  prices?: Record<string, PriceSpec | undefined> | null
  batchFactor?: BatchFactor
  cases?: CaseSpec[]
  ledgerLines?: LedgerLine[]
}

/** The two sums, in whole micro-dollars. */
export interface Sums {
  limitMicroUsd: number
  spentMicroUsd: number
  estimateMicroUsd: number
  totalMicroUsd: number
}

export type RefuseReason =
  | 'limit_missing'
  | 'limit_out_of_range'
  | 'level_missing'
  | 'price_missing'
  | 'bad_input'
  | 'over_limit'
  | 'batch_outstanding'

export type PlanResult =
  | { ok: true; items: PlanItem[]; worstCaseMicroUsd: number; plannedAt: string }
  | { ok: false; reason: RefuseReason; sums: Sums }

export const MIN_LIMIT_DOLLARS = 1
export const MAX_LIMIT_DOLLARS = 17
export const MICRO_USD_PER_DOLLAR = 1_000_000
const PRICE_UNIT_TOKENS = 1_000_000
const IDENTITY_FIELDS = ['model', 'level', 'promptVersion', 'caseVersion'] as const

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== ''
}

function isWhole(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value)
}

function ceilDiv(numerator: bigint, denominator: bigint): number {
  if (numerator < 0n || denominator <= 0n) throw new Error('bad amount')
  const quotient = (numerator + denominator - 1n) / denominator
  if (quotient > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('amount too large')
  return Number(quotient)
}

/** A ledger amount: never negative, never a fraction; a fraction is rounded up. */
function ledgerAmount(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error(`bad ledger line: ${what}`)
  return Math.ceil(value)
}

/** A fixed id from case, section, model, level, prompt version, case version, side and repeat number. */
export function itemId(key: ItemKey): string {
  const parts: string[] = [
    key.caseId, key.section, key.model, key.level, key.promptVersion, key.caseVersion, key.side, String(key.repeat),
  ]
  return parts.map(part => encodeURIComponent(String(part))).join('|')
}

/** A stored side is reused only when model, level, prompt version and case version all match and are named. */
export function reusable(
  stored: Partial<SideIdentity> | null | undefined,
  wanted: Partial<SideIdentity> | null | undefined,
): boolean {
  if (stored == null || wanted == null) return false
  return IDENTITY_FIELDS.every(field => {
    const have = stored[field]
    return isText(have) && have === wanted[field]
  })
}

interface LedgerReading {
  spentMicroUsd: number
  sentItemIds: Set<string>
  outstandingBatchIds: string[]
}

function readLedger(ledgerLines: readonly LedgerLine[]): LedgerReading {
  if (!Array.isArray(ledgerLines)) throw new Error('bad ledger: lines missing')
  const sent = new Map<string, { worstCaseMicroUsd: number; itemIds: string[] }>()
  const costs = new Map<string, number>()
  for (const line of ledgerLines) {
    if (line === null || typeof line !== 'object') throw new Error('bad ledger line')
    const batchId: unknown = (line as { batchId?: unknown }).batchId
    if (!isText(batchId)) throw new Error('bad ledger line: batch id')
    if (line.kind === 'batch_sent') {
      if (sent.has(batchId) || costs.has(batchId)) throw new Error(`bad ledger: batch ${batchId} written twice`)
      if (!Array.isArray(line.itemIds) || line.itemIds.length === 0 || !line.itemIds.every(isText)) {
        throw new Error(`bad ledger: batch ${batchId} item ids`)
      }
      sent.set(batchId, { worstCaseMicroUsd: ledgerAmount(line.worstCaseMicroUsd, 'worst case'), itemIds: line.itemIds })
      continue
    }
    if (line.kind === 'batch_cost') {
      if (costs.has(batchId)) throw new Error(`bad ledger: batch ${batchId} cost written twice`)
      costs.set(batchId, ledgerAmount(line.actualMicroUsd, 'actual cost'))
      continue
    }
    throw new Error('bad ledger line: unknown kind')
  }
  for (const batchId of costs.keys()) {
    if (!sent.has(batchId)) throw new Error(`bad ledger: cost for unknown batch ${batchId}`)
  }
  let spentMicroUsd = 0
  const sentItemIds = new Set<string>()
  const outstandingBatchIds: string[] = []
  for (const [batchId, entry] of sent) {
    const cost = costs.get(batchId)
    spentMicroUsd += cost ?? entry.worstCaseMicroUsd
    if (cost === undefined) outstandingBatchIds.push(batchId)
    for (const id of entry.itemIds) sentItemIds.add(id)
  }
  return { spentMicroUsd, sentItemIds, outstandingBatchIds }
}

/** What the ledger says was spent: a sent batch without a known cost counts at its highest possible cost. */
export function spentSoFar(ledgerLines: readonly LedgerLine[]): number {
  return readLedger(ledgerLines).spentMicroUsd
}

interface ResolvedSide {
  side: Side
  model: string
  level: string
  promptVersion: string
}

function checkSide(side: Side, raw: SideInput | undefined): { ok: true; value: ResolvedSide } | { ok: false; reason: RefuseReason } {
  const level = raw?.level
  if (!isText(level)) return { ok: false, reason: 'level_missing' }
  const model = raw?.model
  const promptVersion = raw?.promptVersion
  if (!isText(model) || !isText(promptVersion)) return { ok: false, reason: 'bad_input' }
  return { ok: true, value: { side, model, level, promptVersion } }
}

function readPrice(prices: PlanInput['prices'], model: string): { input: number; output: number } | null {
  const price = prices?.[model]
  if (price === undefined || price === null) return null
  const input = price.inputMicroUsdPerMillion
  const output = price.outputMicroUsdPerMillion
  if (!isWhole(input) || input < 0 || !isWhole(output) || output < 0) return null
  return { input, output }
}

function emptySums(): Sums {
  return { limitMicroUsd: 0, spentMicroUsd: 0, estimateMicroUsd: 0, totalMicroUsd: 0 }
}

function refuse(reason: RefuseReason, sums: Sums): PlanResult {
  return { ok: false, reason, sums }
}

/**
 * Plans the next batch: the first case not yet fully in the ledger, one case only. Refuses before anything is sent
 * when the limit is not given or out of range, a side has no level, a price is missing, a sent batch still waits for
 * its real cost, or the estimate plus what is already spent is above the limit.
 */
export function planRun(input: PlanInput): PlanResult {
  const sums = emptySums()
  const limitDollars = input.limitDollars
  if (limitDollars === undefined || limitDollars === null) return refuse('limit_missing', sums)
  if (!isWhole(limitDollars) || limitDollars < MIN_LIMIT_DOLLARS || limitDollars > MAX_LIMIT_DOLLARS) {
    return refuse('limit_out_of_range', sums)
  }
  sums.limitMicroUsd = limitDollars * MICRO_USD_PER_DOLLAR

  const left = checkSide('left', input.sides?.left)
  if (!left.ok) return refuse(left.reason, sums)
  const right = checkSide('right', input.sides?.right)
  if (!right.ok) return refuse(right.reason, sums)
  const leftPrice = readPrice(input.prices, left.value.model)
  if (leftPrice === null) return refuse('price_missing', sums)
  const rightPrice = readPrice(input.prices, right.value.model)
  if (rightPrice === null) return refuse('price_missing', sums)

  const factor = input.batchFactor
  if (factor === undefined || factor === null || !isWhole(factor.num) || !isWhole(factor.den) || factor.num <= 0 || factor.den <= 0) {
    return refuse('bad_input', sums)
  }
  if (!isText(input.now)) return refuse('bad_input', sums)

  const cases = input.cases ?? []
  for (const one of cases) {
    const repeats = one.repeats ?? 1
    if (!isText(one.caseId) || !isText(one.caseVersion) || !Array.isArray(one.sections) || one.sections.length === 0) {
      return refuse('bad_input', sums)
    }
    if (!isWhole(repeats) || repeats < 1) return refuse('bad_input', sums)
    for (const section of one.sections) {
      if (!isText(section.section)) return refuse('bad_input', sums)
      if (!isWhole(section.inputTokens) || section.inputTokens < 0) return refuse('bad_input', sums)
      if (!isWhole(section.outputLimitTokens) || section.outputLimitTokens < 0) return refuse('bad_input', sums)
    }
  }

  let ledger: LedgerReading
  try {
    ledger = readLedger(input.ledgerLines ?? [])
  } catch {
    return refuse('bad_input', sums)
  }
  sums.spentMicroUsd = ledger.spentMicroUsd
  // A sent batch still waiting for its real cost stops the next case until the cost is measured.
  if (ledger.outstandingBatchIds.length > 0) {
    sums.totalMicroUsd = sums.spentMicroUsd
    return refuse('batch_outstanding', sums)
  }

  const sides: { spec: ResolvedSide; price: { input: number; output: number } }[] = [
    { spec: left.value, price: leftPrice },
    { spec: right.value, price: rightPrice },
  ]
  const highestCost = (inputTokens: number, outputLimitTokens: number, price: { input: number; output: number }): number => {
    const unbatched = BigInt(inputTokens) * BigInt(price.input) + BigInt(outputLimitTokens) * BigInt(price.output)
    return ceilDiv(unbatched * BigInt(factor.num), BigInt(PRICE_UNIT_TOKENS) * BigInt(factor.den))
  }

  let items: PlanItem[] = []
  for (const one of cases) {
    const repeats = one.repeats ?? 1
    const planned: PlanItem[] = []
    for (let repeat = 1; repeat <= repeats; repeat++) {
      for (const section of one.sections) {
        for (const side of sides) {
          const key: ItemKey = {
            caseId: one.caseId,
            section: section.section,
            model: side.spec.model,
            level: side.spec.level,
            promptVersion: side.spec.promptVersion,
            caseVersion: one.caseVersion,
            side: side.spec.side,
            repeat,
          }
          const id = itemId(key)
          if (ledger.sentItemIds.has(id)) continue
          planned.push({
            ...key,
            id,
            inputTokens: section.inputTokens,
            outputLimitTokens: section.outputLimitTokens,
            highestMicroUsd: highestCost(section.inputTokens, section.outputLimitTokens, side.price),
          })
        }
      }
    }
    if (planned.length > 0) {
      items = planned
      break
    }
  }

  let worstCaseMicroUsd = 0
  for (const item of items) worstCaseMicroUsd += item.highestMicroUsd
  sums.estimateMicroUsd = worstCaseMicroUsd
  sums.totalMicroUsd = sums.spentMicroUsd + worstCaseMicroUsd
  if (sums.totalMicroUsd > sums.limitMicroUsd) return refuse('over_limit', sums)
  return { ok: true, items, worstCaseMicroUsd, plannedAt: input.now }
}
