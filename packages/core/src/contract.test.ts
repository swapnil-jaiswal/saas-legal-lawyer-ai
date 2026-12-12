import { describe, expect, it } from 'vitest'
import { mask } from './masking'
import { numberParagraphs } from './numbering'
import { findCitations } from './citations'
import { API_PREFIX, ERROR_STATUS } from './api'

describe('contract stubs', () => {
  it('stubs throw', () => {
    expect(() => mask('x', { entries: [] })).toThrow('not built yet')
    expect(() => numberParagraphs([])).toThrow('not built yet')
    expect(() => findCitations('')).toThrow('not built yet')
  })

  it('error status map', () => {
    expect(ERROR_STATUS.unauthenticated).toBe(401)
    expect(ERROR_STATUS.not_allowed).toBe(403)
    expect(ERROR_STATUS.quota_exceeded).toBe(429)
  })

  it('api prefix', () => {
    expect(API_PREFIX).toBe('/v1')
  })
})
