import { describe, expect, it } from 'vitest'
import { clearCourtRules, courtRuleSettings, putCourtRules } from './annexureRules'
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

  it('returns the saved settings for a court id with surrounding spaces', () => {
    const custom = defaultAnnexureRuleSettings()
    custom[0] = { ...custom[0]!, enabled: false }
    const lib = putCourtRules(EMPTY, ' hc ', 'Set', custom, 's1', NOW)
    expect(courtRuleSettings(lib, ' hc ')).toEqual(courtRuleSettings(lib, 'hc'))
    expect(courtRuleSettings(lib, ' hc ')[0]?.enabled).toBe(false)
  })
})
