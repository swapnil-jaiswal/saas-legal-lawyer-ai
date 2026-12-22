import { describe, expect, it } from 'vitest'
import type { NumberedParagraph } from './numbering'
import { compareQuotation as legacyCompare } from './citations'
import { compareQuotation } from './quotation'
import type { CitationConfirmation, QuotationCheck } from './citations'
import type { DraftRecord } from './types'
import type { MatterBodyV1 } from './matter'
import { API_PREFIX, ERROR_STATUS } from './api'
import { CONTRACT_VERSION } from './version'
import { DEFAULT_TEMPLATE } from './template'
import { loadCatalogue } from './courtTemplate'
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from './templateData'
import { expectTypeOf } from 'vitest'

describe('shared contract', () => {
  it('extends the draft body without a storage migration', () => {
    expect(CONTRACT_VERSION).toBe(3)
    expectTypeOf<MatterBodyV1>().toExtend<DraftRecord['body']>()
    expect(legacyCompare).toBe(compareQuotation)
  })

  it('error status map', () => {
    expect(ERROR_STATUS.unauthenticated).toBe(401)
    expect(ERROR_STATUS.not_allowed).toBe(403)
    expect(ERROR_STATUS.quota_exceeded).toBe(429)
    expect(ERROR_STATUS.spend_ceiling_reached).toBe(429)
    expect(ERROR_STATUS.upstream_unavailable).toBe(503)
    expect(ERROR_STATUS).toMatchObject({ payload_too_large: 413, not_configured: 503, upstream_error: 502, upstream_timeout: 504 })
    // Admin page v1 (apiAdmin.ts): a paused service, the admin's own rate limit and a bonus over its cap.
    expect(ERROR_STATUS).toMatchObject({ service_paused: 503, rate_limited: 429, bonus_cap_reached: 409 })
    // A repeated piece id whose speech call failed and made no text: 409, retryable as a new piece.
    expect(ERROR_STATUS).toMatchObject({ dictation_piece_failed: 409 })
  })

  it('citation confirmation shape', () => {
    const quotation: QuotationCheck = 'not_applicable'
    const confirmation: CitationConfirmation = {
      key: 'p1:a1#s1:0', passageId: 's1', paragraphId: 'p1', authorityId: 'a1', ikDocId: '1', confirmedAt: '2030-01-15T12:00:00Z',
      paragraphHash: '0'.repeat(64), propositionHash: '1'.repeat(64), passageHash: '2'.repeat(64),
    }
    expect(quotation).toBe('not_applicable')
    expect(Object.keys(confirmation).sort()).toEqual(
      ['authorityId', 'confirmedAt', 'ikDocId', 'key', 'paragraphHash', 'paragraphId', 'passageHash', 'passageId', 'propositionHash'])
  })

  it('numbered paragraph text stays unnumbered', () => {
    const p: NumberedParagraph = { id: 'p1', sectionId: 's1', number: 1, text: 'See {{para:p2}}.' }
    expect(p.text).not.toMatch(/^1\./)
  })

  it('api prefix', () => {
    expect(API_PREFIX).toBe('/v1')
  })

  it('derives the default template from the default template data', () => {
    const catalogue = loadCatalogue(COURT_TEMPLATE_DATA)
    expect(catalogue.rejected).toEqual([])
    const loaded = catalogue.templates.find((t) => t.id === DEFAULT_COURT_TEMPLATE_ID)
    expect(loaded).toBeDefined()
    if (loaded === undefined) return

    expect(DEFAULT_TEMPLATE.id).toBe(loaded.id)
    expect(DEFAULT_TEMPLATE.defaultPaperSize).toBe(loaded.paper.defaultSize)
    expect(DEFAULT_TEMPLATE.annexure).toEqual({ pattern: loaded.annexures.labelPattern, style: loaded.annexures.style })

    // every numbering rule the data carries, and no other; the flag travels only when the data sets it
    const expectedNumbering: Record<string, { group: string; style: string; lastUnnumbered?: boolean }> = {}
    for (const [sectionId, rule] of Object.entries(loaded.numbering)) {
      if (rule === undefined) continue
      expectedNumbering[sectionId] = rule.lastUnnumbered === true
        ? { group: rule.group, style: rule.style, lastUnnumbered: true }
        : { group: rule.group, style: rule.style }
    }
    expect(DEFAULT_TEMPLATE.numbering).toEqual(expectedNumbering)

    // the layout holds the template's own layout data, key for key
    const layout = DEFAULT_TEMPLATE.layout ?? {}
    expect(Object.keys(layout).length).toBeGreaterThan(0)
    for (const [key, value] of Object.entries(layout)) {
      expect(value, `layout.${key} is not from the template data`).toEqual((loaded as unknown as Record<string, unknown>)[key])
    }
  })
})
