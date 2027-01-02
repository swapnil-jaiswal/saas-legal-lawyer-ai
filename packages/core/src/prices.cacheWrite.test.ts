// A1: cache-write token kinds (5m, 1h). Each kind is priced only from its own price, never guessed.
// Prices and models here are invented placeholders.
import { describe, expect, it } from 'vitest'
import { costMicroUsd, estimateMaxCost, parsePrices } from './prices'

const IK = { searchMicroUsd: 1, docMicroUsd: 1, fragmentMicroUsd: 1, metaMicroUsd: 1 }
const raw = (model: Record<string, unknown>) => JSON.stringify({ models: { 'model-x': model }, ik: IK })

describe('parsePrices: cache-write prices', () => {
  it('keeps optional 5m and 1h write prices, even above the input price', () => {
    expect(parsePrices(raw({ inputUsdPerMTok: 2, outputUsdPerMTok: 8, cacheWrite5mUsdPerMTok: 3.5,
      cacheWrite1hUsdPerMTok: 5 })).models['model-x'])
      .toEqual({ inputUsdPerMTok: 2, outputUsdPerMTok: 8, cacheWrite5mUsdPerMTok: 3.5, cacheWrite1hUsdPerMTok: 5 })
  })

  it('leaves them out when not given, never fills one in from another price', () => {
    const price = parsePrices(raw({ inputUsdPerMTok: 2, outputUsdPerMTok: 8, cachedInputUsdPerMTok: 0.5 })).models['model-x']
    expect(price).toEqual({ inputUsdPerMTok: 2, outputUsdPerMTok: 8, cachedInputUsdPerMTok: 0.5 })
    expect(price !== undefined && 'cacheWrite5mUsdPerMTok' in price).toBe(false)
    expect(price !== undefined && 'cacheWrite1hUsdPerMTok' in price).toBe(false)
  })

  it.each([['cacheWrite5mUsdPerMTok'], ['cacheWrite1hUsdPerMTok']])('refuses a bad %s like any bad price', (field) => {
    for (const value of [-1, '0.5', null, Number.NaN, Number.POSITIVE_INFINITY]) {
      let message = ''
      try { parsePrices(raw({ inputUsdPerMTok: 2, outputUsdPerMTok: 8, [field]: value })) } catch (e) { message = (e as Error).message }
      expect(message).toBe(`invalid prices: models.model-x.${field}`)
    }
  })
})

describe('costMicroUsd: cache writes', () => {
  const full = { inputUsdPerMTok: 2, outputUsdPerMTok: 8 }
  const priced = { ...full, cachedInputUsdPerMTok: 0.5, cacheWrite5mUsdPerMTok: 3.5, cacheWrite1hUsdPerMTok: 5 }

  it('a write kind with tokens and no price throws', () => {
    expect(() => costMicroUsd({ inputTokens: 600, outputTokens: 20, cacheWrite5mInputTokens: 500 },
      { ...full, cacheWrite1hUsdPerMTok: 5 })).toThrow()
    expect(() => costMicroUsd({ inputTokens: 600, outputTokens: 20, cacheWrite1hInputTokens: 500 },
      { ...full, cacheWrite5mUsdPerMTok: 3.5 })).toThrow()
    expect(() => costMicroUsd({ inputTokens: 600, outputTokens: 20, cacheWrite5mInputTokens: 300,
      cacheWrite1hInputTokens: 200 }, { ...full, cacheWrite5mUsdPerMTok: 3.5 })).toThrow()
  })

  it('a write count of zero needs no write price', () => {
    expect(costMicroUsd({ inputTokens: 100, outputTokens: 20, cacheWrite5mInputTokens: 0, cacheWrite1hInputTokens: 0 },
      full)).toBe(costMicroUsd({ inputTokens: 100, outputTokens: 20 }, full))
  })

  it('each kind at its own price, each part rounded up once', () => {
    // Rest of input 100 at 2 = 200; output 100 at 8 = 800; cached 400 at 0.5 = 200; 5m 300 at 3.5 = 1050; 1h 200 at 5 = 1000.
    expect(costMicroUsd({ inputTokens: 1000, outputTokens: 100, cachedInputTokens: 400, cacheWrite5mInputTokens: 300,
      cacheWrite1hInputTokens: 200 }, priced)).toBe(200 + 800 + 200 + 1050 + 1000)
  })

  it('rounds each part up on its own, not only the sum', () => {
    const halves = { inputUsdPerMTok: 1, outputUsdPerMTok: 0, cachedInputUsdPerMTok: 0.5,
      cacheWrite5mUsdPerMTok: 0.5, cacheWrite1hUsdPerMTok: 0.5 }
    // Four parts: 1 token at 1 = 1, and three tokens each at 0.5 → 1 each. Rounded once at the end would be 3.
    expect(costMicroUsd({ inputTokens: 4, outputTokens: 0, cachedInputTokens: 1, cacheWrite5mInputTokens: 1,
      cacheWrite1hInputTokens: 1 }, halves)).toBe(4)
  })

  it('read tokens without a cached price still pay the full input price', () => {
    // Every token not written to the cache (the 400 read + 100 uncached) at 2 = 1000; output 800; 5m 1050; 1h 1000.
    expect(costMicroUsd({ inputTokens: 1000, outputTokens: 100, cachedInputTokens: 400, cacheWrite5mInputTokens: 300,
      cacheWrite1hInputTokens: 200 }, { inputUsdPerMTok: 2, outputUsdPerMTok: 8, cacheWrite5mUsdPerMTok: 3.5,
      cacheWrite1hUsdPerMTok: 5 })).toBe(1000 + 800 + 1050 + 1000)
  })

  it('cached plus writes more than the input throws', () => {
    expect(() => costMicroUsd({ inputTokens: 100, outputTokens: 0, cachedInputTokens: 50, cacheWrite5mInputTokens: 30,
      cacheWrite1hInputTokens: 21 }, priced)).toThrow()
    expect(() => costMicroUsd({ inputTokens: 100, outputTokens: 0, cacheWrite5mInputTokens: 60,
      cacheWrite1hInputTokens: 50 }, priced)).toThrow()
  })

  it.each([[-1], [1.5], ['5']])('a write count of %s throws', (bad) => {
    const usage = { inputTokens: 1000, outputTokens: 0, cacheWrite5mInputTokens: bad as number }
    expect(() => costMicroUsd(usage, priced)).toThrow()
    expect(() => costMicroUsd({ inputTokens: 1000, outputTokens: 0, cacheWrite1hInputTokens: bad as number }, priced)).toThrow()
  })
})

describe('estimateMaxCost: cacheWrite option', () => {
  const full = { inputUsdPerMTok: 2, outputUsdPerMTok: 8 }

  it('without the option it is as today', () => {
    expect(estimateMaxCost({ maxInputTokens: 100_000, maxOutputTokens: 8_000, price: full })).toBe(200_000 + 64_000)
  })

  it('with cacheWrite 5m the whole input is at the dearer of input and write price', () => {
    const dearer = { ...full, cacheWrite5mUsdPerMTok: 3 }
    expect(estimateMaxCost({ maxInputTokens: 100_000, maxOutputTokens: 8_000, price: dearer, cacheWrite: '5m' }))
      .toBe(300_000 + 64_000)
    const cheaper = { ...full, cacheWrite5mUsdPerMTok: 1 }
    expect(estimateMaxCost({ maxInputTokens: 100_000, maxOutputTokens: 8_000, price: cheaper, cacheWrite: '5m' }))
      .toBe(200_000 + 64_000)
  })

  it('with cacheWrite 1h the whole input is at the dearer of input and write price', () => {
    const dearer = { ...full, cacheWrite1hUsdPerMTok: 5 }
    expect(estimateMaxCost({ maxInputTokens: 100_000, maxOutputTokens: 8_000, price: dearer, cacheWrite: '1h' }))
      .toBe(500_000 + 64_000)
    const cheaper = { ...full, cacheWrite1hUsdPerMTok: 1.5 }
    expect(estimateMaxCost({ maxInputTokens: 100_000, maxOutputTokens: 8_000, price: cheaper, cacheWrite: '1h' }))
      .toBe(200_000 + 64_000)
  })

  it('throws when the asked kind has no price (the other kind does not stand in for it)', () => {
    expect(() => estimateMaxCost({ maxInputTokens: 100_000, maxOutputTokens: 8_000,
      price: { ...full, cacheWrite1hUsdPerMTok: 5 }, cacheWrite: '5m' })).toThrow()
    expect(() => estimateMaxCost({ maxInputTokens: 100_000, maxOutputTokens: 8_000,
      price: { ...full, cacheWrite5mUsdPerMTok: 3 }, cacheWrite: '1h' })).toThrow()
  })

  it('refuses an unknown cacheWrite word', () => {
    expect(() => estimateMaxCost({ maxInputTokens: 100_000, maxOutputTokens: 8_000, price: full,
      cacheWrite: '2h' as unknown as '1h' })).toThrow()
  })
})
