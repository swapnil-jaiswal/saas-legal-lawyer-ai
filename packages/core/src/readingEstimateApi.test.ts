// Reading estimate contract (3b/3c): the request before a long document is read and its answer. Damaged input is null.
import { describe, expect, it } from 'vitest'
import { parseReadingEstimateRequest, parseReadingEstimateResponse } from './readingEstimateApi'

describe('parseReadingEstimateRequest', () => {
  it('reads pages and purpose', () => {
    expect(parseReadingEstimateRequest({ pages: 51, purpose: 'summary' }))
      .toEqual({ pages: 51, purpose: 'summary' })
    expect(parseReadingEstimateRequest({ pages: 1, purpose: 'review' }))
      .toEqual({ pages: 1, purpose: 'review' })
  })
  it.each([
    null, [], 'x', {}, { pages: 51 }, { purpose: 'summary' },
    { pages: 0, purpose: 'summary' }, { pages: -1, purpose: 'summary' }, { pages: 1.5, purpose: 'summary' },
    { pages: Number.NaN, purpose: 'summary' }, { pages: Number.POSITIVE_INFINITY, purpose: 'summary' },
    { pages: Number.MAX_SAFE_INTEGER + 1, purpose: 'summary' }, { pages: '51', purpose: 'summary' },
    { pages: 51, purpose: 'followup' }, { pages: 51, purpose: null },
    { pages: 51, purpose: 'summary', extra: 1 },
  ])('refuses %j', (raw) => expect(parseReadingEstimateRequest(raw)).toBeNull())
})

describe('parseReadingEstimateResponse', () => {
  it('reads the estimate and what is left, including no dollar limit', () => {
    expect(parseReadingEstimateResponse({ aboutMicroUsd: 1_250_000, leftMicroUsd: 9_500_000 }))
      .toEqual({ aboutMicroUsd: 1_250_000, leftMicroUsd: 9_500_000 })
    expect(parseReadingEstimateResponse({ aboutMicroUsd: 0, leftMicroUsd: null }))
      .toEqual({ aboutMicroUsd: 0, leftMicroUsd: null })
  })
  it.each([
    null, [], {}, { aboutMicroUsd: 1_250_000 }, { leftMicroUsd: 9_500_000 },
    { aboutMicroUsd: -1, leftMicroUsd: 10 }, { aboutMicroUsd: 1.5, leftMicroUsd: 10 },
    { aboutMicroUsd: Number.NaN, leftMicroUsd: 10 }, { aboutMicroUsd: Number.POSITIVE_INFINITY, leftMicroUsd: 10 },
    { aboutMicroUsd: Number.MAX_SAFE_INTEGER + 1, leftMicroUsd: 10 }, { aboutMicroUsd: '1', leftMicroUsd: 10 },
    { aboutMicroUsd: 10, leftMicroUsd: -1 }, { aboutMicroUsd: 10, leftMicroUsd: 1.5 },
    { aboutMicroUsd: 10, leftMicroUsd: Number.NaN }, { aboutMicroUsd: 10, leftMicroUsd: '10' },
    { aboutMicroUsd: 10, leftMicroUsd: undefined },
  ])('refuses %j', (raw) => expect(parseReadingEstimateResponse(raw)).toBeNull())
  it('ignores an unknown extra key on the answer', () => {
    // Decision (docs/RELEASES.md, Answer parsers): a newer relay may add a field before the page reads it.
    expect(parseReadingEstimateResponse({ aboutMicroUsd: 1_250_000, leftMicroUsd: 9_500_000, extra: 1 }))
      .toEqual({ aboutMicroUsd: 1_250_000, leftMicroUsd: 9_500_000 })
    expect(parseReadingEstimateResponse({ aboutMicroUsd: 0, leftMicroUsd: null, extra: Number.NaN }))
      .toEqual({ aboutMicroUsd: 0, leftMicroUsd: null })
  })
})
