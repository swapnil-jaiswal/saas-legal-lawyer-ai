import { describe, expect, it } from 'vitest'
import {
  courtRuleSettings, parseAnnexureRuleLibrary, putCourtRules, readAnnexureDismissals, warningKey,
} from './annexureRules'
import {
  ANNEXURE_RULES_KIND, MAX_ANNEXURE_RULE_SETS, defaultAnnexureRuleSettings,
} from './annexureRuleFormat'
import type { AnnexureRuleLibrary } from './annexureRuleFormat'
import type { MatterBodyV1 } from './matter'

const NOW = '2030-01-10T10:00:00.000Z'
const EMPTY: AnnexureRuleLibrary = { kind: ANNEXURE_RULES_KIND, version: 1, sets: [], defaults: {} }
const rawLib = (over: Record<string, unknown>) =>
  ({ kind: ANNEXURE_RULES_KIND, version: 1, sets: [], defaults: {}, ...over })

describe('annexure rule library reading stays strict and tolerant', () => {
  it('gives the shipped default value when a stored set holds a fractional value', () => {
    const lib: AnnexureRuleLibrary = {
      ...EMPTY,
      sets: [{ id: 's1', name: 'Made-up set', updatedAt: NOW,
        settings: [{ id: 'number_skipped', enabled: true, value: 1.5 }] }],
      defaults: { 'made-up-court': 's1' },
    }
    expect(courtRuleSettings(lib, 'made-up-court').find((r) => r.id === 'number_skipped')?.value).toBe(0)
  })

  it('drops a rule that takes no value when it carries a number, and counts it', () => {
    const read = parseAnnexureRuleLibrary(rawLib({ sets: [{ id: 's1', name: 'Made-up set', updatedAt: NOW,
      settings: [{ id: 'number_duplicate', enabled: true, value: 3 }] }] }))
    expect(read.library.sets).toHaveLength(1)
    expect(read.library.sets[0]?.settings).toEqual([])
    expect(read.dropped).toBe(1)
  })

  it('keeps the first of two settings for the same rule and counts the second as dropped', () => {
    const read = parseAnnexureRuleLibrary(rawLib({ sets: [{ id: 's1', name: 'Made-up set', updatedAt: NOW,
      settings: [{ id: 'number_duplicate', enabled: false, value: null },
        { id: 'number_duplicate', enabled: true, value: null }] }] }))
    expect(read.library.sets[0]?.settings).toEqual([{ id: 'number_duplicate', enabled: false, value: null }])
    expect(read.dropped).toBe(1)
  })

  it('drops a default stored under a blank court id', () => {
    const read = parseAnnexureRuleLibrary(rawLib({ sets: [{ id: 's1', name: 'Made-up set', updatedAt: NOW, settings: [] }],
      defaults: { '   ': 's1', other: 's1' } }))
    expect(read.library.defaults).toEqual({ other: 's1' })
  })

  it('keeps at most the maximum number of sets and counts the rest as dropped', () => {
    const sets = Array.from({ length: MAX_ANNEXURE_RULE_SETS + 1 }, (_, at) =>
      ({ id: 's' + String(at), name: 'Made-up set ' + String(at), updatedAt: NOW, settings: [] }))
    const read = parseAnnexureRuleLibrary(rawLib({ sets }))
    expect(read.library.sets).toHaveLength(MAX_ANNEXURE_RULE_SETS)
    expect(read.dropped).toBe(1)
  })

  it('moves another court default to the new set id when a shared set name is replaced', () => {
    const lib: AnnexureRuleLibrary = {
      ...EMPTY,
      sets: [{ id: 's1', name: 'Shared set', updatedAt: NOW, settings: [] }],
      defaults: { courtA: 's1', courtB: 's1' },
    }
    const next = putCourtRules(lib, 'courtA', 'Shared set', defaultAnnexureRuleSettings(), 's2', NOW)
    expect(next.defaults['courtA']).toBe('s2')
    expect(next.defaults['courtB']).toBe('s2')
  })
})

describe('annexure dismissals and warning keys', () => {
  it('reads a repeated dismissal key once and ignores a blank one', () => {
    const m = { annexureDismissed: ['k', 'k', ''] } as unknown as MatterBodyV1
    expect(readAnnexureDismissals(m)).toEqual(['k'])
  })

  it('writes null in a warning key as an empty detail and a null row as a dash', () => {
    expect(warningKey('pages_missing', null, null)).toBe('pages_missing|-|')
    expect(warningKey('number_duplicate', 'a1', null)).toBe('number_duplicate|a1|')
  })
})
