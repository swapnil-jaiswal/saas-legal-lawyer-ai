import { describe, expect, it } from 'vitest'
import { clearCourtRules, putCourtRules } from './annexureRules'
import { defaultAnnexureRuleSettings } from './annexureRuleFormat'
import type { AnnexureRuleLibrary } from './annexureRuleFormat'

const NOW = '2026-12-23T10:00:00.000Z'
const EMPTY: AnnexureRuleLibrary = { kind: 'arzi-annexure-rules', version: 1, sets: [], defaults: {} }

describe('court rules for a court id with surrounding spaces', () => {
  it('clears the default kept for the trimmed court id', () => {
    const lib = putCourtRules(EMPTY, ' hc ', 'Set', defaultAnnexureRuleSettings(), 's1', NOW)
    expect(lib.defaults).toEqual({ hc: 's1' })
    expect(clearCourtRules(lib, ' hc ').defaults).toEqual({})
  })
})
