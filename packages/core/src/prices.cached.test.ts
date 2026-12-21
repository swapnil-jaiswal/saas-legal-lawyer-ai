// PROV-1. Cached input is priced only when its own price is given, and never guessed (decision 4).
// Prices here are invented placeholders, not the owner's.
import { describe, expect, it } from 'vitest'
import { costMicroUsd, estimateMaxCost, parsePrices } from './prices'

const IK = { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 }
const raw = (model: Record<string, unknown>) => JSON.stringify({ models: { 'model-x': model }, ik: IK })

describe('parsePrices: cachedInputUsdPerMTok', () => {
  it('keeps an optional cached-input price', () => {
    expect(parsePrices(raw({ inputUsdPerMTok: 2, outputUsdPerMTok: 8, cachedInputUsdPerMTok: 0.5 })).models['model-x'])
      .toEqual({ inputUsdPerMTok: 2, outputUsdPerMTok: 8, cachedInputUsdPerMTok: 0.5 })
  })

  it('leaves it out when it is not given, never fills it in', () => {
    const price = parsePrices(raw({ inputUsdPerMTok: 2, outputUsdPerMTok: 8 })).models['model-x']
    expect(price).toEqual({ inputUsdPerMTok: 2, outputUsdPerMTok: 8 })
    expect(price !== undefined && 'cachedInputUsdPerMTok' in price).toBe(false)
  })

  it.each([[-1], ['0.5'], [null], [Number.NaN]])('refuses a cached price of %s', (value) => {
    expect(() => parsePrices(raw({ inputUsdPerMTok: 2, outputUsdPerMTok: 8, cachedInputUsdPerMTok: value })))
      .toThrow(/cachedInputUsdPerMTok/)
  })

  it('refuses a cached price above the input price as a configuration fault', () => {
    // A cached token dearer than an uncached one could cost more than the reserve, which bounds input at the input rate.
    const rawAbove = raw({ inputUsdPerMTok: 2, outputUsdPerMTok: 8, cachedInputUsdPerMTok: 2.5 })
    expect(() => parsePrices(rawAbove)).toThrow(/^invalid prices: models\.model-x\.cachedInputUsdPerMTok$/)
    // The name of the field only, never a value.
    let message = ''
    try { parsePrices(rawAbove) } catch (e) { message = (e as Error).message }
    expect(message).not.toContain('2.5')
    expect(message).not.toContain('8')
  })

  it('accepts a cached price equal to the input price', () => {
    expect(parsePrices(raw({ inputUsdPerMTok: 2, outputUsdPerMTok: 8, cachedInputUsdPerMTok: 2 })).models['model-x'])
      .toEqual({ inputUsdPerMTok: 2, outputUsdPerMTok: 8, cachedInputUsdPerMTok: 2 })
  })
})

describe('costMicroUsd: cached input', () => {
  const full = { inputUsdPerMTok: 2, outputUsdPerMTok: 8 }
  const withCached = { ...full, cachedInputUsdPerMTok: 0.5 }

  it('without a cached price every input token is charged at the full price', () => {
    expect(costMicroUsd({ inputTokens: 1_000_000, outputTokens: 0, cachedInputTokens: 600_000 }, full)).toBe(2_000_000)
  })

  it('with a cached price the cached part of the input is charged at it, the rest at the full price', () => {
    // 400000 at 2 + 600000 at 0.5 + 100000 at 8 = 0.8 + 0.3 + 0.8 USD.
    const cost = costMicroUsd({ inputTokens: 1_000_000, outputTokens: 100_000, cachedInputTokens: 600_000 }, withCached)
    expect(cost).toBeGreaterThanOrEqual(1_900_000)
    expect(cost).toBeLessThanOrEqual(1_900_002)
  })

  it('no cachedInputTokens is the same as today', () => {
    expect(costMicroUsd({ inputTokens: 1_000_000, outputTokens: 100_000 }, withCached)).toBe(2_800_000)
  })

  it.each([[-1], [1.5], [2_000_000]])('refuses a cached count of %s (negative, fraction, more than the input)', (cached) => {
    expect(() => costMicroUsd({ inputTokens: 1_000_000, outputTokens: 0, cachedInputTokens: cached }, withCached)).toThrow()
  })

  it('never charges less than the cached price would and never more than the full price', () => {
    for (const cached of [0, 1, 999, 500_000, 1_000_000]) {
      const cost = costMicroUsd({ inputTokens: 1_000_000, outputTokens: 7, cachedInputTokens: cached }, withCached)
      expect(cost).toBeLessThanOrEqual(costMicroUsd({ inputTokens: 1_000_000, outputTokens: 7 }, withCached) + 2)
      expect(cost).toBeGreaterThanOrEqual(costMicroUsd({ inputTokens: 1_000_000, outputTokens: 7 },
        { ...full, inputUsdPerMTok: 0.5 }))
    }
  })

  it('the estimate stays the uncached upper bound', () => {
    expect(estimateMaxCost({ maxInputTokens: 1_000_000, maxOutputTokens: 100_000, price: withCached })).toBe(2_800_000)
  })
})
