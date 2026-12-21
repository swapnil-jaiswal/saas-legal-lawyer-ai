import { describe, expect, it } from 'vitest'
import { estimateReading, leftOf } from './readingEstimate'

const rate = { inPerMillion: 1, outPerMillion: 5 }

describe('estimateReading', () => {
  const model = { systemBytes: 0, toolBytes: 0, ceilingTokens: 10_000, maxOutputTokens: 100 }

  it('no parts gives 0 and 0', () => {
    expect(estimateReading({ parts: [], referenceBytes: 0 }, model, rate))
      .toEqual({ aboutMicroUsd: 0, atMostMicroUsd: 0 })
  })

  it('one part: atMost uses bytes + 1000 and max output; about uses bytes / 3 and half output', () => {
    const req = { parts: [{ chars: 300, bytes: 300 }], referenceBytes: 0 }
    // atMost: input 300 + 1000 = 1300, output 100 -> 1300*1 + 100*5 = 1800
    // about: input 300 / 3 = 100, output 50 -> 100*1 + 50*5 = 350
    expect(estimateReading(req, model, rate)).toEqual({ aboutMicroUsd: 350, atMostMicroUsd: 1800 })
  })

  it('adds system, tool and reference bytes to every part call', () => {
    const req = { parts: [{ chars: 300, bytes: 300 }], referenceBytes: 200 }
    const m = { systemBytes: 100, toolBytes: 50, ceilingTokens: 10_000, maxOutputTokens: 100 }
    // call bytes = 100 + 50 + 200 + 300 = 650
    // atMost input 1650 -> 1650 + 500 = 2150; about input min(1650, 650/3), cost 650/3 + 250 rounds up to 467
    expect(estimateReading(req, m, rate)).toEqual({ aboutMicroUsd: 467, atMostMicroUsd: 2150 })
  })

  it('two parts add one join call whose input is every part maximum output', () => {
    const req = { parts: [{ chars: 300, bytes: 300 }, { chars: 300, bytes: 300 }], referenceBytes: 0 }
    // each part atMost input 1300; join bytes = 0 + 2 * 100 * 3 = 600, input 1600
    // total atMost input 1300 + 1300 + 1600 = 4200, output 3 * 100 = 300 -> 4200 + 1500 = 5700
    // about: each part 100, join (0 + 2*100*3)/3 = 200; total input 400, output 3*50 = 150 -> 400 + 750 = 1150
    expect(estimateReading(req, model, rate)).toEqual({ aboutMicroUsd: 1150, atMostMicroUsd: 5700 })
  })

  it('ceiling: one below, exactly at and one above the ceiling token limit', () => {
    const part = { chars: 500, bytes: 500 }
    const req = { parts: [part], referenceBytes: 0 }
    const withCeiling = (ceilingTokens: number) => ({ systemBytes: 0, toolBytes: 0, ceilingTokens, maxOutputTokens: 100 })
    // bytes + 1000 = 1500
    // one below: input 1499 -> 1499 + 500 = 1999 output part
    expect(estimateReading(req, withCeiling(1499), rate).atMostMicroUsd).toBe(1999)
    // exactly at: input 1500 -> 1500 + 500 = 2000
    expect(estimateReading(req, withCeiling(1500), rate).atMostMicroUsd).toBe(2000)
    // one above: capped at 1500, same 2000
    expect(estimateReading(req, withCeiling(1501), rate).atMostMicroUsd).toBe(2000)
  })

  it('about is never above atMost', () => {
    const req = { parts: [{ chars: 9, bytes: 9 }], referenceBytes: 0 }
    const m = { systemBytes: 0, toolBytes: 0, ceilingTokens: 1, maxOutputTokens: 1 }
    const result = estimateReading(req, m, rate)
    expect(result.aboutMicroUsd).toBeLessThanOrEqual(result.atMostMicroUsd)
  })

  it('keeps every money result a whole micro-dollar, rounding up', () => {
    const req = { parts: [{ chars: 1, bytes: 1 }], referenceBytes: 0 }
    const m = { systemBytes: 0, toolBytes: 0, ceilingTokens: 100, maxOutputTokens: 1 }
    const r = estimateReading(req, m, { inPerMillion: 0.5, outPerMillion: 0.5 })
    expect(Number.isInteger(r.aboutMicroUsd)).toBe(true)
    expect(Number.isInteger(r.atMostMicroUsd)).toBe(true)
  })

  it.each([
    ['NaN', Number.NaN],
    ['negative', -10],
    ['infinite', Infinity],
  ])('damaged %s numbers never give NaN, negative or infinite results', (_name, bad) => {
    const req = {
      parts: [{ chars: bad, bytes: bad }, { chars: 100, bytes: 100 }],
      referenceBytes: bad,
    }
    const m = { systemBytes: bad, toolBytes: bad, ceilingTokens: bad, maxOutputTokens: bad }
    const r = estimateReading(req, m, { inPerMillion: bad, outPerMillion: bad })
    for (const money of [r.aboutMicroUsd, r.atMostMicroUsd]) {
      expect(Number.isFinite(money)).toBe(true)
      expect(money).toBeGreaterThanOrEqual(0)
      expect(Number.isInteger(money)).toBe(true)
    }
    expect(r.aboutMicroUsd).toBeLessThanOrEqual(r.atMostMicroUsd)

    const modelFine = { systemBytes: 0, toolBytes: 0, ceilingTokens: 10_000, maxOutputTokens: 100 }
    const r2 = estimateReading(
      { parts: [{ chars: bad, bytes: bad }], referenceBytes: bad }, modelFine, { inPerMillion: bad, outPerMillion: bad })
    expect(r2).toEqual({ aboutMicroUsd: 0, atMostMicroUsd: 0 })

    const r3 = estimateReading(
      { parts: [{ chars: 100, bytes: 100 }], referenceBytes: 0 }, m, rate)
    for (const money of [r3.aboutMicroUsd, r3.atMostMicroUsd]) {
      expect(Number.isFinite(money)).toBe(true)
      expect(money).toBeGreaterThanOrEqual(0)
      expect(Number.isInteger(money)).toBe(true)
    }
  })
})

describe('leftOf', () => {
  it('null when there is no limit left to look at', () => {
    expect(leftOf([])).toBeNull()
    expect(leftOf([{ limit: 0, used: 5 }])).toBeNull()
    expect(leftOf([{ limit: 0, used: 0 }, { limit: -1, used: 0 }])).toBeNull()
  })

  it('bounds: one below, exactly at and one above the limit', () => {
    expect(leftOf([{ limit: 100, used: 99 }])).toBe(1)
    expect(leftOf([{ limit: 100, used: 100 }])).toBe(0)
    expect(leftOf([{ limit: 100, used: 101 }])).toBe(0)
  })

  it('returns the smallest room, skipping limits of 0', () => {
    expect(leftOf([{ limit: 100, used: 90 }, { limit: 0, used: 0 }, { limit: 50, used: 45 }])).toBe(5)
  })

  it('never below 0 and sane on damaged numbers', () => {
    expect(leftOf([{ limit: 100, used: Number.NaN }])).toBe(100)
    expect(leftOf([{ limit: 100, used: -50 }])).toBe(100)
    expect(leftOf([{ limit: 100, used: Infinity }])).toBe(0)
    expect(leftOf([{ limit: Number.NaN, used: 0 }])).toBeNull()
    expect(leftOf([{ limit: Infinity, used: 0 }])).toBeNull()
    expect(leftOf([{ limit: 100, used: 200 }])).toBe(0)
  })
})
