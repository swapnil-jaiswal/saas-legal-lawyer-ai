// Hardening for the reading-estimate parsers (readingEstimateApi.ts): a damaged number or a missing field is
// refused with null, never thrown and never passed on. An unknown key in the answer is ignored (main 1.16.5: a later
// relay may add a field) and never passed on; the request this build sends stays closed and refuses one.
import { describe, expect, it } from 'vitest'
import { parseReadingEstimateRequest, parseReadingEstimateResponse } from './readingEstimateApi'

const BAD_NUMBERS: unknown[] = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, -0.5, 1.5, 0.1,
  Number.MAX_SAFE_INTEGER + 1, '12', null, undefined, true, [], {}]

describe('parseReadingEstimateResponse', () => {
  it('reads a whole estimate and a whole or null amount left', () => {
    expect(parseReadingEstimateResponse({ aboutMicroUsd: 1200, leftMicroUsd: 5000 })).toEqual({ aboutMicroUsd: 1200, leftMicroUsd: 5000 })
    expect(parseReadingEstimateResponse({ aboutMicroUsd: 0, leftMicroUsd: null })).toEqual({ aboutMicroUsd: 0, leftMicroUsd: null })
  })

  it.each(BAD_NUMBERS)('refuses %s as the estimate', (value) => {
    expect(() => parseReadingEstimateResponse({ aboutMicroUsd: value, leftMicroUsd: 10 })).not.toThrow()
    expect(parseReadingEstimateResponse({ aboutMicroUsd: value, leftMicroUsd: 10 })).toBeNull()
  })

  it.each(BAD_NUMBERS.filter((value) => value !== null))('refuses %s as the amount left', (value) => {
    expect(parseReadingEstimateResponse({ aboutMicroUsd: 10, leftMicroUsd: value })).toBeNull()
  })

  it('refuses a missing field', () => {
    expect(parseReadingEstimateResponse({ leftMicroUsd: 10 })).toBeNull()
    expect(parseReadingEstimateResponse({ aboutMicroUsd: 10 })).toBeNull()
    expect(parseReadingEstimateResponse({})).toBeNull()
  })

  it('ignores an unknown key without passing it on, and refuses anything that is not a plain object', () => {
    expect(parseReadingEstimateResponse({ aboutMicroUsd: 10, leftMicroUsd: null, extra: 1, accountId: 'zz-1' }))
      .toEqual({ aboutMicroUsd: 10, leftMicroUsd: null })
    expect(parseReadingEstimateResponse({ aboutMicroUsd: Number.NaN, leftMicroUsd: null, extra: 1 })).toBeNull()
    for (const raw of [null, undefined, 'x', 12, [], [{ aboutMicroUsd: 1, leftMicroUsd: null }]]) {
      expect(parseReadingEstimateResponse(raw)).toBeNull()
    }
  })
})

describe('parseReadingEstimateRequest', () => {
  it('reads whole pages from 1 and a known purpose', () => {
    expect(parseReadingEstimateRequest({ pages: 1, purpose: 'summary' })).toEqual({ pages: 1, purpose: 'summary' })
    expect(parseReadingEstimateRequest({ pages: 150, purpose: 'review' })).toEqual({ pages: 150, purpose: 'review' })
  })

  it.each([...BAD_NUMBERS, 0])('refuses %s as the pages', (value) => {
    expect(() => parseReadingEstimateRequest({ pages: value, purpose: 'summary' })).not.toThrow()
    expect(parseReadingEstimateRequest({ pages: value, purpose: 'summary' })).toBeNull()
  })

  it('refuses a missing field, an unknown purpose and an unknown key', () => {
    expect(parseReadingEstimateRequest({ purpose: 'summary' })).toBeNull()
    expect(parseReadingEstimateRequest({ pages: 3 })).toBeNull()
    expect(parseReadingEstimateRequest({ pages: 3, purpose: 'Summary' })).toBeNull()
    expect(parseReadingEstimateRequest({ pages: 3, purpose: 'summary', extra: true })).toBeNull()
  })
})
