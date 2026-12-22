import { describe, expect, it } from 'vitest'
import {
  parseAdminSpendResponse, parseAllowanceView, parseLimitReached, parseLimitStop, parseMoreRequestResponse,
  parseMoreRequestsResponse, parsePeriodHistoryResponse, parsePeriodView, parsePlanPartAnswer, parseReadingStopped,
  parseReadingEstimateResponse,
} from './limits'

// Seeded, deterministic fuzz of the answer parsers in limits.ts. Nothing here touches source code: a mutation that
// is wrongly accepted is recorded with it.fails and reported.

const EMAIL = 'advocate@example.com'
const AT = Date.UTC(2026, 11, 21, 6, 0)
const PLAN = {
  microUsd: 25_000_000, drafts: 100, days: 30, perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000,
  perDayMicroUsd: 6_000_000, draftsPerDay: 10, autoRenew: false,
}
const VIEW = {
  n: 1, startMs: AT, endsMs: AT + 30 * 86_400_000, enforced: false, plan: PLAN, spentMicroUsd: 1_500_000,
  settledMicroUsd: 1_000_000, calls: 4, drafts: 2, usedDays: 1, endedMs: null, endedBy: null,
}
const VIEW_SAMPLE = { ...VIEW, renewedBy: 'admin', own: ['drafts', 'autoRenew'] }

const BAD_VALUES: readonly (readonly [string, unknown])[] = [
  ['null', null], ['-1', -1], ['1.5', 1.5], ['2**60', 2 ** 60],
  ['MAX_SAFE+2', Number.MAX_SAFE_INTEGER + 2], ['empty string', ''], ['empty array', []],
  ['empty object', {}], ['true', true], ['NaN', Number.NaN],
]

const TEXT_KEYS = new Set(['note', 'paper', 'month', 'day'])
const SEED = 0x5eed2026
const TOTAL_CASES = 4000

type PathSeg = string | number
type Obj = Record<string, unknown>

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

interface Override {
  nullable?: readonly string[]
  optional?: readonly string[]
  partial?: boolean
}
interface ContainerInfo {
  path: PathSeg[]
  keys: string[]
  partial: boolean
  nullable: ReadonlySet<string>
  optional: ReadonlySet<string>
}
interface SpecInput {
  name: string
  parse: (raw: unknown) => unknown
  sample: Obj
  overrides: Record<string, Override>
}
interface ParserSpec extends SpecInput {
  containers: ContainerInfo[]
  baseline: unknown
}

const pathKey = (path: readonly PathSeg[]): string => {
  if (path.length === 0) return 'root'
  return path.map(String).join('/')
}

function collectContainers(value: unknown, path: PathSeg[], out: { path: PathSeg[]; obj: Obj }[]): void {
  if (Array.isArray(value)) {
    value.forEach((el, i) => collectContainers(el, [...path, i], out))
    return
  }
  if (isObj(value)) {
    out.push({ path, obj: value })
    for (const [k, v] of Object.entries(value)) collectContainers(v, [...path, k], out)
  }
}

function buildSpec(input: SpecInput): ParserSpec {
  const found: { path: PathSeg[]; obj: Obj }[] = []
  collectContainers(input.sample, [], found)
  const containers: ContainerInfo[] = found.map(({ path, obj }) => {
    const ov = input.overrides[pathKey(path)] ?? {}
    return {
      path, keys: Object.keys(obj), partial: ov.partial ?? false,
      nullable: new Set(ov.nullable ?? []), optional: new Set(ov.optional ?? []),
    }
  })
  return { ...input, containers, baseline: input.parse(structuredClone(input.sample)) }
}

const VIEW_OVERRIDE: Override = { optional: ['renewedBy', 'own'] }

const SAMPLE_ENTRY = {
  email: EMAIL, period: VIEW_SAMPLE, outsideMicroUsd: 0, averagePerDraftMicroUsd: 4_000_000,
  draftsPer25: { tooEarly: false, drafts: 3, value: 1234 }, daysSince: 3,
  papers: [{ paper: 'petition', calls: 1, microUsd: 2, drafts: 0 }],
  ownPlan: { draftsPerDay: 7, autoRenew: true },
}

const SPEC_INPUTS: readonly SpecInput[] = [
  {
    name: 'parseLimitStop', parse: parseLimitStop as (raw: unknown) => unknown,
    sample: { limit: 'hour_dollars', untilMs: AT },
    overrides: { root: { nullable: ['untilMs'] } },
  },
  {
    name: 'parseLimitReached', parse: parseLimitReached as (raw: unknown) => unknown,
    sample: { error: { code: 'limit_reached' }, limit: 'day_drafts', untilMs: AT },
    overrides: { root: { nullable: ['untilMs'] } },
  },
  {
    name: 'parseReadingStopped', parse: parseReadingStopped as (raw: unknown) => unknown,
    sample: { limit: 'paper_dollars', untilMs: null, partsDone: 2, of: 5 },
    overrides: {},
  },
  {
    name: 'parsePlanPartAnswer', parse: parsePlanPartAnswer as (raw: unknown) => unknown,
    sample: PLAN,
    overrides: { root: { partial: true } },
  },
  {
    name: 'parseMoreRequestResponse', parse: parseMoreRequestResponse as (raw: unknown) => unknown,
    sample: { state: 'open', askedMs: AT },
    overrides: {},
  },
  {
    name: 'parseMoreRequestsResponse', parse: parseMoreRequestsResponse as (raw: unknown) => unknown,
    sample: {
      rows: [{ email: EMAIL, askedMs: AT, limit: 'day_dollars', note: 'More this week, please.' }],
      unreadable: [EMAIL],
    },
    overrides: {
      root: { optional: ['unreadable'] },
      'rows/0': { nullable: ['limit'] },
    },
  },
  {
    name: 'parsePeriodView', parse: parsePeriodView as (raw: unknown) => unknown,
    sample: VIEW_SAMPLE,
    overrides: { root: VIEW_OVERRIDE },
  },
  {
    name: 'parsePeriodHistoryResponse', parse: parsePeriodHistoryResponse as (raw: unknown) => unknown,
    sample: { email: EMAIL, periods: [VIEW_SAMPLE] },
    overrides: { 'periods/0': VIEW_OVERRIDE },
  },
  {
    name: 'parseAllowanceView', parse: parseAllowanceView as (raw: unknown) => unknown,
    sample: {
      period: VIEW_SAMPLE, leftMicroUsd: 500_000,
      stops: [{ limit: 'day_dollars', untilMs: AT }], pct: 80,
    },
    overrides: {
      root: { nullable: ['period', 'leftMicroUsd'] },
      period: VIEW_OVERRIDE,
      'stops/0': { nullable: ['untilMs'] },
    },
  },
  {
    name: 'parseAdminSpendResponse', parse: parseAdminSpendResponse as (raw: unknown) => unknown,
    sample: {
      month: '2026-12', fromMs: null,
      byAdvocate: [{ email: EMAIL, calls: 1, microUsd: 2, ikMicroUsd: 0 }],
      byPaper: [{ paper: 'petition', calls: 1, microUsd: 2 }],
      notSplitMicroUsd: 0,
      days: [{ day: '2026-12-21', microUsd: 2 }],
      periods: [SAMPLE_ENTRY],
      unreadable: { emails: [], split: false },
      ruleOn: true,
      defaults: PLAN,
      largestCallMicroUsd: 2_500_000,
      limitHits: [{ email: EMAIL, limit: 'day_drafts', count: 2, lastMs: AT, dry: true }],
    },
    overrides: {
      root: { optional: ['limitHits', 'ruleOn', 'defaults', 'largestCallMicroUsd'], nullable: ['fromMs'] },
      'periods/0': {
        optional: ['ownPlan'],
        nullable: ['period', 'averagePerDraftMicroUsd'],
      },
      'periods/0/period': VIEW_OVERRIDE,
      'periods/0/ownPlan': { partial: true },
    },
  },
  {
    name: 'parseReadingEstimateResponse', parse: parseReadingEstimateResponse as (raw: unknown) => unknown,
    sample: { aboutMicroUsd: 12_000, leftMicroUsd: null },
    overrides: {},
  },
]

const SPECS: readonly ParserSpec[] = SPEC_INPUTS.map(buildSpec)

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Op = 'bad' | 'delete' | 'unknown' | 'proto'
interface FuzzCase {
  index: number
  specIndex: number
  op: Op
  containerIndex: number
  keyIndex: number
  valueIndex: number
}

function makeCases(): FuzzCase[] {
  const rng = mulberry32(SEED)
  const cases: FuzzCase[] = []
  for (let i = 0; i < TOTAL_CASES; i += 1) {
    const specIndex = i % SPECS.length
    const spec = SPECS[specIndex]!
    const opRoll = rng()
    const op: Op = opRoll < 0.45 ? 'bad' : opRoll < 0.60 ? 'delete' : opRoll < 0.80 ? 'unknown' : 'proto'
    const containerIndex = Math.floor(rng() * spec.containers.length)
    const container = spec.containers[containerIndex]!
    const keyIndex = container.keys.length === 0 ? 0 : Math.floor(rng() * container.keys.length)
    const valueIndex = Math.floor(rng() * BAD_VALUES.length)
    cases.push({ index: i, specIndex, op, containerIndex, keyIndex, valueIndex })
  }
  return cases
}

const CASES: readonly FuzzCase[] = makeCases()

function atPath(root: unknown, path: readonly PathSeg[]): Obj {
  let cur: unknown = root
  for (const seg of path) {
    if (Array.isArray(cur)) cur = cur[seg as number]
    else if (isObj(cur)) cur = cur[String(seg)]
    else throw new Error(`fuzz path ${pathKey(path)} does not reach an object`)
  }
  if (!isObj(cur)) throw new Error(`fuzz path ${pathKey(path)} is not an object`)
  return cur
}

function caseLabel(c: FuzzCase, extra: string): string {
  const spec = SPECS[c.specIndex]!
  const container = spec.containers[c.containerIndex]!
  const key = container.keys[c.keyIndex] ?? '(none)'
  return `case ${c.index} ${spec.name} ${c.op} at ${pathKey(container.path)} key=${key} ${extra}`
}

function assertSafeResult(value: unknown, label: string, seen: Set<object>): void {
  if (value === null || typeof value !== 'object') return
  if (seen.has(value)) return
  seen.add(value)
  if (Array.isArray(value)) {
    if (Object.getPrototypeOf(value) !== Array.prototype) throw new Error(`${label}: array prototype changed`)
    for (const el of value) assertSafeResult(el, label, seen)
    return
  }
  if (Object.getPrototypeOf(value) !== Object.prototype) throw new Error(`${label}: result prototype changed`)
  if (Object.prototype.hasOwnProperty.call(value, '__proto__')) {
    throw new Error(`${label}: result has own __proto__ key`)
  }
  if (Object.prototype.hasOwnProperty.call(value, 'polluted')) {
    throw new Error(`${label}: polluted key leaked into result`)
  }
  for (const [k, v] of Object.entries(value)) {
    if (k === '__proto__') throw new Error(`${label}: __proto__ key in result`)
    assertSafeResult(v, label, seen)
  }
}

function spendWithValue(value: number): unknown {
  const spec = SPECS.find((s) => s.name === 'parseAdminSpendResponse')
  if (spec === undefined) throw new Error('spend spec missing')
  const raw = structuredClone(spec.sample)
  const periods = raw.periods as Obj[]
  const entry = periods[0]!
  const draftsPer25 = entry.draftsPer25 as Obj
  draftsPer25.value = value
  return raw
}

describe('limits answer parsers fuzz', () => {
  it('builds a deterministic fixed-seed case list with valid baselines', () => {
    expect(CASES).toHaveLength(TOTAL_CASES)
    expect(CASES[0]).toEqual(makeCases()[0])
    expect(CASES[TOTAL_CASES - 1]).toEqual(makeCases()[TOTAL_CASES - 1])
    for (const spec of SPECS) {
      expect(spec.baseline, spec.name).not.toBeNull()
      expect(spec.containers.length, spec.name).toBeGreaterThan(0)
    }
  })

  // Known hole found by this fuzz: parseDraftsPer checks Number.isFinite and >= 0 for draftsPer25.value, so a
  // finite but unsafe number is accepted. 1.5 is valid on purpose (value is one decimal). Source left unchanged.
  it.fails('known hole: refuses draftsPer25.value 2**60 (fuzz case 3496)', () => {
    expect(parseAdminSpendResponse(spendWithValue(2 ** 60))).toBeNull()
  })

  it.fails('known hole: refuses draftsPer25.value MAX_SAFE_INTEGER+2', () => {
    expect(parseAdminSpendResponse(spendWithValue(Number.MAX_SAFE_INTEGER + 2))).toBeNull()
  })

  it('never throws and holds its invariants over the seeded mutations', () => {
    const pollutedProtoBefore = Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted')
    for (const c of CASES) {
      const spec = SPECS[c.specIndex]!
      const container = spec.containers[c.containerIndex]!
      const key = container.keys[c.keyIndex] ?? ''
      const raw = structuredClone(spec.sample)
      const target = atPath(raw, container.path)

      let label: string
      if (c.op === 'bad') {
        const [valueName, value] = BAD_VALUES[c.valueIndex]!
        label = caseLabel(c, `value=${valueName}`)
        target[key] = value
      } else if (c.op === 'delete') {
        label = caseLabel(c, '')
        delete target[key]
      } else if (c.op === 'unknown') {
        const unknownKey = `__fuzz_unknown_${c.index}`
        label = caseLabel(c, `unknown=${unknownKey}`)
        target[unknownKey] = { fuzz: c.index, value: BAD_VALUES[c.valueIndex]![1] }
      } else {
        label = caseLabel(c, 'proto')
        Object.defineProperty(target, '__proto__', {
          value: { polluted: true, email: 'advocate@example.com', drafts: 99, limit: 'day_drafts', fuzz: c.index },
          enumerable: true, writable: true, configurable: true,
        })
      }

      let threw: unknown = null
      let result: unknown
      try {
        result = spec.parse(raw)
      } catch (err) {
        threw = err
        result = undefined
      }
      if (threw !== null) throw new Error(`${label}: parser threw ${String(threw)}`)

      if (c.op === 'bad') {
        const [valueName, value] = BAD_VALUES[c.valueIndex]!
        const sampleVal = atPath(spec.sample, container.path)[key]
        const isNullable = container.nullable.has(key) || sampleVal === null
        const isText = TEXT_KEYS.has(key) && typeof sampleVal === 'string'
        const isArray = Array.isArray(sampleVal)
        const isBool = typeof sampleVal === 'boolean'
        // draftsPer25.value is deliberately one decimal (periodFigures draftsPer), so 1.5 is a valid value there.
        const isDecimal = spec.name === 'parseAdminSpendResponse'
          && pathKey(container.path) === 'periods/0/draftsPer25' && key === 'value'
        const accepted =
          (valueName === 'null' && isNullable) ||
          (valueName === 'empty string' && isText) ||
          (valueName === 'empty array' && isArray) ||
          (valueName === 'true' && isBool) ||
          (valueName === '1.5' && isDecimal)
        // Known hole (see it.fails below): parseDraftsPer checks Number.isFinite, not a safe-integer bound, so an
        // unsafe finite number for draftsPer25.value is accepted (fuzz case 3496 in this seed is 2**60).
        const knownHole = isDecimal && (valueName === '2**60' || valueName === 'MAX_SAFE+2')
        if (accepted) {
          if (result === null) throw new Error(`${label}: accepted value was refused (${String(value)})`)
        } else if (result !== null) {
          if (!knownHole) throw new Error(`${label}: mutated known key was accepted: ${JSON.stringify(result)}`)
        } else if (knownHole) {
          throw new Error(`${label}: known hole is closed; change the it.fails below to a normal test`)
        }
      } else if (c.op === 'delete') {
        const optional = container.partial || container.optional.has(key)
        if (optional) {
          if (result === null) throw new Error(`${label}: optional key deletion was refused`)
          if (container.path.length === 0 && isObj(result) && Object.prototype.hasOwnProperty.call(result, key)) {
            throw new Error(`${label}: deleted optional key is still in the result`)
          }
        } else if (result !== null) {
          throw new Error(`${label}: deleted required key was accepted: ${JSON.stringify(result)}`)
        }
      } else {
        // Unknown keys and an own __proto__ key are ignored completely, and no prototype is changed.
        if (JSON.stringify(result) !== JSON.stringify(spec.baseline)) {
          throw new Error(`${label}: result differs from baseline: ${JSON.stringify(result)}`)
        }
        assertSafeResult(result, label, new Set<object>())
        if (c.op === 'unknown') {
          const unknownKey = `__fuzz_unknown_${c.index}`
          if (JSON.stringify(result).includes(unknownKey)) {
            throw new Error(`${label}: unknown key appeared in the result`)
          }
        }
      }
    }
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted')).toBe(pollutedProtoBefore)
  })
})
