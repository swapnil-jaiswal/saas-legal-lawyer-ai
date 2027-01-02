// K3b part 1: the comparison report (pure: facts in, rows and text out; no prompt text, no answer text, no key).

import type { CollectedResult, ResultKind } from './collect'
import { RESULT_KINDS } from './collect'
import { withoutKey } from './keyFile'
import type { BatchFactor, PriceSpec, Side } from './plan'

const PRICE_UNIT_TOKENS = 1_000_000

/** Same whole-micro-dollar round-up as the plan: a fraction of a micro-dollar is rounded up. */
function ceilDiv(numerator: bigint, denominator: bigint): number {
  if (numerator <= 0n) return 0
  if (denominator <= 0n) return 0
  const quotient = (numerator + denominator - 1n) / denominator
  if (quotient > BigInt(Number.MAX_SAFE_INTEGER)) return Number.MAX_SAFE_INTEGER
  return Number(quotient)
}

/** What one answer cost in whole micro-dollars at the given price, or null when the price is missing. */
export function itemCostMicroUsd(
  inputTokens: number,
  outputTokens: number,
  price: PriceSpec | null | undefined,
  batchFactor?: BatchFactor | null,
): number | null {
  const priceIn = price?.inputMicroUsdPerMillion
  const priceOut = price?.outputMicroUsdPerMillion
  if (typeof priceIn !== 'number' || !Number.isInteger(priceIn) || priceIn < 0) return null
  if (typeof priceOut !== 'number' || !Number.isInteger(priceOut) || priceOut < 0) return null
  let num = 1n
  let den = 1n
  if (batchFactor && Number.isInteger(batchFactor.num) && Number.isInteger(batchFactor.den) && batchFactor.num > 0 && batchFactor.den > 0) {
    num = BigInt(batchFactor.num)
    den = BigInt(batchFactor.den)
  }
  const tokensIn = Number.isInteger(inputTokens) && inputTokens > 0 ? inputTokens : 0
  const tokensOut = Number.isInteger(outputTokens) && outputTokens > 0 ? outputTokens : 0
  const unbatched = BigInt(tokensIn) * BigInt(priceIn) + BigInt(tokensOut) * BigInt(priceOut)
  return ceilDiv(unbatched * num, BigInt(PRICE_UNIT_TOKENS) * den)
}

/** One item as the report reads it. `prompt` may be present and is never copied into the report. */
export interface ReportItem {
  id: string
  caseId: string
  section: string
  language: string
  side: Side
  level: string
  model: string
  result: CollectedResult
  timeMs: number
  prompt?: string
}

export interface ReportInput {
  items: readonly ReportItem[]
  prices?: Record<string, PriceSpec | undefined> | null
  batchFactor?: BatchFactor
  /** When given, every reported text has it removed. */
  key?: string
}

export interface ReportRow {
  id: string
  case: string
  section: string
  language: string
  side: Side
  level: string
  modelAsked: string
  modelAnswered: string | null
  inputTokens: number
  outputTokens: number
  costMicroUsd: number
  priced: boolean
  timeMs: number
  kind: ResultKind
  counts: boolean
}

export interface ReportTotal {
  section: string
  language: string
  side: Side
  items: number
  good: number
  inputTokens: number
  outputTokens: number
  costMicroUsd: number
  timeMs: number
  byKind: Record<ResultKind, number>
}

export interface Report {
  rows: ReportRow[]
  totals: ReportTotal[]
  goodCount: number
  totalCostMicroUsd: number
}

function whole(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0
}

function emptyByKind(): Record<ResultKind, number> {
  const byKind = {} as Record<ResultKind, number>
  for (const kind of RESULT_KINDS) byKind[kind] = 0
  return byKind
}

/**
 * One row per item and a total per section, language and side. Only a good answer counts; every other kind keeps its
 * own name in the row and the totals. Prompt and answer text never enter the report, and a given key is removed from
 * every reported string.
 */
export function buildReport(input: ReportInput): Report {
  const key = typeof input.key === 'string' && input.key.trim() !== '' ? input.key.trim() : undefined
  const clean = (value: string): string => {
    const text = typeof value === 'string' ? value : String(value ?? '')
    return key === undefined ? text : withoutKey(text, key)
  }
  const prices = input.prices ?? null
  const items = Array.isArray(input.items) ? input.items : []
  const rows: ReportRow[] = []
  const totals = new Map<string, ReportTotal>()
  let goodCount = 0
  let totalCostMicroUsd = 0

  for (const item of items) {
    const result = item?.result
    const kind: ResultKind = result && RESULT_KINDS.includes(result.kind) ? result.kind : 'format_broken'
    const answeredRaw = typeof result?.modelAnswered === 'string' && result.modelAnswered !== '' ? result.modelAnswered : null
    const inputTokens = whole(result?.inputTokens)
    const outputTokens = whole(result?.outputTokens)
    const price = prices?.[answeredRaw ?? item.model] ?? prices?.[item.model]
    const cost = itemCostMicroUsd(inputTokens, outputTokens, price, input.batchFactor)
    const row: ReportRow = {
      id: clean(item.id),
      case: clean(item.caseId),
      section: clean(item.section),
      language: clean(item.language),
      side: item.side === 'right' ? 'right' : 'left',
      level: clean(item.level),
      modelAsked: clean(item.model),
      modelAnswered: answeredRaw === null ? null : clean(answeredRaw),
      inputTokens,
      outputTokens,
      costMicroUsd: cost ?? 0,
      priced: cost !== null,
      timeMs: whole(item.timeMs),
      kind,
      counts: kind === 'good',
    }
    rows.push(row)
    if (row.counts) goodCount++
    totalCostMicroUsd += row.costMicroUsd

    const mapKey = `${row.section}\u0000${row.language}\u0000${row.side}`
    let total = totals.get(mapKey)
    if (total === undefined) {
      total = {
        section: row.section,
        language: row.language,
        side: row.side,
        items: 0,
        good: 0,
        inputTokens: 0,
        outputTokens: 0,
        costMicroUsd: 0,
        timeMs: 0,
        byKind: emptyByKind(),
      }
      totals.set(mapKey, total)
    }
    total.items++
    if (row.counts) total.good++
    total.inputTokens += row.inputTokens
    total.outputTokens += row.outputTokens
    total.costMicroUsd += row.costMicroUsd
    total.timeMs += row.timeMs
    total.byKind[row.kind]++
  }

  return { rows, totals: [...totals.values()], goodCount, totalCostMicroUsd }
}

const HEADER = [
  'case',
  'section',
  'language',
  'side',
  'level',
  'model asked',
  'model answered',
  'input tokens',
  'output tokens',
  'cost micro-usd',
  'time ms',
  'kind',
].join(' | ')

/** The report as plain text. It only reads report rows, so no prompt, answer or key can leak through it. */
export function renderReport(report: Report): string {
  const lines: string[] = [HEADER]
  for (const row of report.rows) {
    lines.push(
      [
        row.case,
        row.section,
        row.language,
        row.side,
        row.level,
        row.modelAsked,
        row.modelAnswered ?? '-',
        String(row.inputTokens),
        String(row.outputTokens),
        String(row.costMicroUsd),
        String(row.timeMs),
        row.kind,
      ].join(' | '),
    )
  }
  for (const total of report.totals) {
    lines.push(
      [
        'TOTAL',
        total.section,
        total.language,
        total.side,
        `items ${total.items}`,
        `good ${total.good}`,
        `in ${total.inputTokens}`,
        `out ${total.outputTokens}`,
        `cost ${total.costMicroUsd}`,
        `time ${total.timeMs}`,
        ...RESULT_KINDS.filter(kind => total.byKind[kind] > 0).map(kind => `${kind} ${total.byKind[kind]}`),
      ].join(' | '),
    )
  }
  return lines.join('\n')
}
