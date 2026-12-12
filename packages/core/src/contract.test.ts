import { describe, expect, it } from 'vitest'
import { mask } from './masking'
import { numberParagraphs } from './numbering'
import type { NumberedParagraph } from './numbering'
import { findCitations, resolveAuthorities } from './citations'
import type { CitationConfirmation, QuotationCheck } from './citations'
import { API_PREFIX, ERROR_STATUS } from './api'

describe('contract stubs', () => {
  it('stubs throw', () => {
    expect(() => mask('x', { entries: [] })).toThrow('not built yet')
    expect(() => numberParagraphs([])).toThrow('not built yet')
    expect(() => findCitations('')).toThrow('not built yet')
    expect(() => resolveAuthorities([], [])).toThrow('not built yet')
  })

  it('error status map', () => {
    expect(ERROR_STATUS.unauthenticated).toBe(401)
    expect(ERROR_STATUS.not_allowed).toBe(403)
    expect(ERROR_STATUS.quota_exceeded).toBe(429)
    expect(ERROR_STATUS.spend_ceiling_reached).toBe(429)
    expect(ERROR_STATUS.upstream_unavailable).toBe(503)
  })

  it('citation confirmation shape', () => {
    const quotation: QuotationCheck = 'not_applicable'
    const confirmation: CitationConfirmation = {
      paragraphId: 'p1', authorityId: 'a1', ikDocId: '1', confirmedAt: '2030-01-15T12:00:00Z',
      paragraphHash: '0'.repeat(64), propositionHash: '1'.repeat(64), passageHash: '2'.repeat(64),
    }
    expect(quotation).toBe('not_applicable')
    expect(Object.keys(confirmation).sort()).toEqual(
      ['authorityId', 'confirmedAt', 'ikDocId', 'paragraphHash', 'paragraphId', 'passageHash', 'propositionHash'])
  })

  it('numbered paragraph text stays unnumbered', () => {
    const p: NumberedParagraph = { id: 'p1', sectionId: 's1', number: 1, text: 'See {{para:p2}}.' }
    expect(p.text).not.toMatch(/^1\./)
  })

  it('api prefix', () => {
    expect(API_PREFIX).toBe('/v1')
  })
})
