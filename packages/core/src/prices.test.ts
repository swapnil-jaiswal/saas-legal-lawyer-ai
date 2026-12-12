// Expects exports parsePrices, estimateMaxCost, costMicroUsd, ikCost from './prices'.
import { describe, expect, it } from 'vitest'
import type * as S from './signatures'
import type { Prices } from './types'

const modulePath = './prices'
const { parsePrices, estimateMaxCost, costMicroUsd, ikCost } = (await import(/* @vite-ignore */ modulePath)) as {
  parsePrices: S.ParsePricesFn; estimateMaxCost: S.EstimateMaxCostFn; costMicroUsd: S.CostMicroUsdFn; ikCost: S.IkCostFn
}

// Made-up amounts, not real prices.
const prices: Prices = {
  models: { 'model-a': { inputUsdPerMTok: 2.5, outputUsdPerMTok: 11 }, 'model-b': { inputUsdPerMTok: 0.7, outputUsdPerMTok: 3.3 } },
  ik: { searchMicroUsd: 1201, docMicroUsd: 2302, fragmentMicroUsd: 3403, metaMicroUsd: 4504 },
}
const raw = (p: unknown) => JSON.stringify(p)
const withIk = (k: string, v: unknown) => raw({ ...prices, ik: { ...prices.ik, [k]: v } })
const errorOf = (f: () => unknown): string => {
  try { f() } catch (e) { return (e as Error).message }
  throw new Error('did not throw')
}

describe('parsePrices', () => {
  it('reads a complete price list', () => {
    expect(parsePrices(raw(prices))).toEqual(prices)
  })
  it('rejects text that is not JSON', () => {
    expect(errorOf(() => parsePrices('{not json'))).toMatch(/^invalid prices/)
  })
  it('has no defaults: a missing field is an error naming that field', () => {
    const { metaMicroUsd: _omit, ...ik } = prices.ik
    expect(errorOf(() => parsePrices(raw({ ...prices, ik })))).toMatch(/^invalid prices: .*metaMicroUsd/)
    expect(errorOf(() => parsePrices(raw({ models: prices.models })))).toMatch(/^invalid prices: .*ik/)
    const { outputUsdPerMTok: _o, ...half } = prices.models['model-a']!
    expect(errorOf(() => parsePrices(raw({ ...prices, models: { 'model-a': half } })))).toMatch(/^invalid prices: .*outputUsdPerMTok/)
  })
  it('rejects negative, non-number, non-finite and unsafe amounts', () => {
    for (const bad of [-1, '1201', null, 1e16])
      expect(errorOf(() => parsePrices(withIk('docMicroUsd', bad)))).toMatch(/^invalid prices: .*docMicroUsd/)
    expect(() => parsePrices('{"models":{"model-a":{"inputUsdPerMTok":1e400,"outputUsdPerMTok":1}},' +
      '"ik":{"searchMicroUsd":1,"docMicroUsd":1,"fragmentMicroUsd":1,"metaMicroUsd":1}}')).toThrow(/^invalid prices/)
  })
  it('names the field only, never the value', () => {
    const msg = errorOf(() => parsePrices(withIk('searchMicroUsd', -98765)))
    expect(msg).toContain('searchMicroUsd')
    expect(msg).not.toContain('98765')
    expect(msg).not.toContain('2302')
  })
})

describe('costMicroUsd', () => {
  it('charges input and output at their own prices', () => {
    expect(costMicroUsd({ inputTokens: 1000, outputTokens: 2000 }, prices.models['model-a']!)).toBe(2500 + 22000)
  })
  it('rounds up to a whole micro-USD', () => {
    expect(costMicroUsd({ inputTokens: 1, outputTokens: 0 }, prices.models['model-b']!)).toBe(1)
    expect(costMicroUsd({ inputTokens: 0, outputTokens: 3 }, prices.models['model-b']!)).toBe(10)
    expect(Number.isInteger(costMicroUsd({ inputTokens: 3, outputTokens: 7 }, prices.models['model-a']!))).toBe(true)
  })
})

describe('estimateMaxCost', () => {
  const price = prices.models['model-b']!
  it('is the cost of the full input ceiling plus the full output cap, rounded up', () => {
    expect(estimateMaxCost({ maxInputTokens: 100000, maxOutputTokens: 8000, price })).toBe(70000 + 26400)
    expect(estimateMaxCost({ maxInputTokens: 1, maxOutputTokens: 3, price })).toBe(11)
  })
  it('never under-bounds any usage within the caps', () => {
    const bound = estimateMaxCost({ maxInputTokens: 50001, maxOutputTokens: 4097, price })
    for (const [i, o] of [[0, 0], [50001, 4097], [50001, 0], [0, 4097], [12345, 678]] as const)
      expect(bound).toBeGreaterThanOrEqual(costMicroUsd({ inputTokens: i, outputTokens: o }, price))
  })
  it('refuses when no safe bound is known', () => {
    for (const bad of [NaN, Infinity, -1, Number.MAX_SAFE_INTEGER * 4])
      expect(() => estimateMaxCost({ maxInputTokens: bad, maxOutputTokens: 100, price })).toThrow()
    expect(() => estimateMaxCost({ maxInputTokens: 100, maxOutputTokens: NaN, price })).toThrow()
    expect(() => estimateMaxCost({ maxInputTokens: 100, maxOutputTokens: 100, price: { inputUsdPerMTok: -1, outputUsdPerMTok: 1 } })).toThrow()
    expect(() => estimateMaxCost({ maxInputTokens: 100, maxOutputTokens: 100, price: { inputUsdPerMTok: 1, outputUsdPerMTok: Infinity } })).toThrow()
  })
})

describe('ikCost', () => {
  it("uses each operation's own price", () => {
    expect(ikCost('search', prices.ik)).toBe(1201)
    expect(ikCost('doc', prices.ik)).toBe(2302)
    expect(ikCost('fragment', prices.ik)).toBe(3403)
    expect(ikCost('meta', prices.ik)).toBe(4504)
  })
  it('rounds a fractional price up to a whole micro-USD', () => {
    expect(ikCost('doc', { ...prices.ik, docMicroUsd: 2302.2 })).toBe(2303)
  })
})

it('rounds a fraction of a micro-USD up, however small it is', () => {
  const tiny = { inputUsdPerMTok: 1.0000001, outputUsdPerMTok: 0 }
  expect(costMicroUsd({ inputTokens: 1, outputTokens: 0 }, tiny)).toBe(2)
  expect(estimateMaxCost({ maxInputTokens: 1, maxOutputTokens: 1, price: tiny })).toBe(2)
  expect(costMicroUsd({ inputTokens: 100, outputTokens: 0 }, { inputUsdPerMTok: 0.07, outputUsdPerMTok: 0 })).toBe(7)
})
