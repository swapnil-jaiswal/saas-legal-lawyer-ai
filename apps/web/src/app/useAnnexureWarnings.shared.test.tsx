// S3A-7-WIRING: the settings screen and the open draft's warnings panel are two hooks over one device library. A rule
// changed on the settings screen is in force for the draft already open, because the draft's page stays mounted behind
// the settings view and is never reopened to pick the change up. Hook state left to itself stays on the rules read
// when the draft was opened. Every name, court and draft below is invented.
import { describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { emptyMatter } from '@arzi/core/matterOps'
import { loadCatalogue, resolveTemplate } from '@arzi/core/courtTemplate'
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from '@arzi/core/templateData'
import { formatNumber } from '@arzi/core/numbering'
import { ANNEXURE_RULE_IDS } from '@arzi/core/annexureRuleFormat'
import type { AnnexureRuleSetting } from '@arzi/core/annexureRuleFormat'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import { createAnnexureRuleStore } from '../lib/annexureRuleStore'
import { useAnnexureRuleLibrary, useAnnexureWarnings } from './useAnnexureWarnings'

const template = (): CourtTemplateV1 => {
  const catalogue = loadCatalogue(COURT_TEMPLATE_DATA)
  const resolved = resolveTemplate(DEFAULT_COURT_TEMPLATE_ID, catalogue, DEFAULT_COURT_TEMPLATE_ID)
  if (resolved === null) throw new Error('the shipped template is missing')
  return resolved.template
}
const memoryStorage = (): Storage => {
  const saved = new Map<string, string>()
  return {
    get length() { return saved.size },
    clear: () => { saved.clear() },
    getItem: (name) => saved.get(name) ?? null,
    key: (index) => [...saved.keys()][index] ?? null,
    removeItem: (name) => { saved.delete(name) },
    setItem: (name, value) => { saved.set(name, value) },
  }
}
const settingsWith = (off: string | null): readonly AnnexureRuleSetting[] =>
  ANNEXURE_RULE_IDS.map((id) => ({ id, enabled: id !== off, value: id === 'number_skipped' ? 0 : null }))

describe('a rule saved on the settings screen reaches the open draft', () => {
  it('updates the warnings of a hook already mounted when another hook saves the court rule set', () => {
    const store = createAnnexureRuleStore(memoryStorage())
    const court = template()
    const draft = renderHook(() => useAnnexureWarnings({
      matter: { ...emptyMatter(), annexures: [
        { id: 'a1', label: 'Annexure 1', description: 'A made-up paper', date: null, attached: false, scanned: false },
        { id: 'a4', label: 'Annexure 4', description: 'Another made-up paper', date: null, attached: false, scanned: false },
      ] },
      update: () => undefined, template: court, format: formatNumber, store, newId: () => 'set-made-up',
      now: () => '2026-12-13T10:00:00.000Z',
    }))
    expect(draft.result.current.warnings.some((warning) => warning.id === 'number_skipped')).toBe(true)
    const settingsScreen = renderHook(() => useAnnexureRuleLibrary(court.id, court.name, {
      store, newId: () => 'set-made-up', now: () => '2026-12-13T10:00:00.000Z',
    }))
    act(() => { settingsScreen.result.current.saveCourtRules(settingsWith('number_skipped')) })
    expect(settingsScreen.result.current.settings.find((rule) => rule.id === 'number_skipped')?.enabled).toBe(false)
    expect(draft.result.current.settings.find((rule) => rule.id === 'number_skipped')?.enabled).toBe(false)
    expect(draft.result.current.warnings.some((warning) => warning.id === 'number_skipped')).toBe(false)
  })
})
