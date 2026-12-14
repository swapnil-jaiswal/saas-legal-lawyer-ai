// S3A-7-WIRING, my own tests for the two new files. They check the cases the brief calls hard: a damaged or refusing
// store never stops the screen, a court's set is the court's and not the draft's, two drafts never share a dismissal,
// and a recorded detail lives in the body so it is there when the draft is opened again.
import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { MatterBodyV1 } from '@arzi/core/matter'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import { emptyMatter } from '@arzi/core/matterOps'
import { loadCatalogue, resolveTemplate } from '@arzi/core/courtTemplate'
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from '@arzi/core/templateData'
import { formatNumber } from '@arzi/core/numbering'
import { ANNEXURE_RULES_STORAGE_KEY, ANNEXURE_RULE_IDS } from '@arzi/core/annexureRuleFormat'
import type { AnnexureRuleSetting } from '@arzi/core/annexureRuleFormat'
import { annexureRecordsOf } from '@arzi/core/annexureContentChecks'
import { readAnnexureDismissals } from '@arzi/core/annexureRules'
import { createAnnexureRuleStore } from '../lib/annexureRuleStore'
import { useAnnexureWarnings } from './useAnnexureWarnings'

const template = (): CourtTemplateV1 => {
  const catalogue = loadCatalogue(COURT_TEMPLATE_DATA)
  const resolved = resolveTemplate(DEFAULT_COURT_TEMPLATE_ID, catalogue, DEFAULT_COURT_TEMPLATE_ID)
  if (resolved === null) throw new Error('the shipped template is missing')
  return resolved.template
}

/** A made-up draft with two annexures, so the number check names the missing numbers between them. */
const madeUpMatter = (): MatterBodyV1 => ({
  ...emptyMatter(),
  annexures: [
    { id: 'a1', label: 'Annexure 1', description: 'A made-up paper', date: null, attached: false, scanned: false },
    { id: 'a2', label: 'Annexure 4', description: 'Another made-up paper', date: null, attached: false, scanned: false },
  ],
})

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

/** A browser that refuses storage in both directions, as private mode times out does. */
const refusedStorage = (): Storage => ({
  length: 0,
  clear: () => { throw new Error('refused') },
  getItem: () => { throw new Error('refused') },
  key: () => null,
  removeItem: () => { throw new Error('refused') },
  setItem: () => { throw new Error('refused') },
})

const settingsWith = (off: string | null): readonly AnnexureRuleSetting[] =>
  ANNEXURE_RULE_IDS.map((id) => ({ id, enabled: id !== off, value: id === 'number_skipped' ? 0 : null }))

const renderFor = (storage: Storage, court: CourtTemplateV1 = template()) => {
  let matter = madeUpMatter()
  const update = (change: (current: MatterBodyV1) => MatterBodyV1): void => { matter = change(matter) }
  const view = renderHook(() => useAnnexureWarnings({
    matter, update, template: court, format: formatNumber,
    store: createAnnexureRuleStore(storage), newId: () => 'set-made-up', now: () => '2026-12-13T10:00:00.000Z',
  }))
  return { view, body: () => matter }
}

describe('the annexure rule store and the warnings hook', () => {
  it('reads the shipped defaults from a store that is damaged, absent or refused, and never throws', () => {
    const damaged = memoryStorage()
    damaged.setItem(ANNEXURE_RULES_STORAGE_KEY, '{not json')
    for (const storage of [damaged, refusedStorage(), memoryStorage()]) {
      const { view } = renderFor(storage)
      expect(view.result.current.settings).toHaveLength(ANNEXURE_RULE_IDS.length)
      expect(view.result.current.settings.every((setting) => setting.enabled)).toBe(true)
      expect(view.result.current.ruleSets).toEqual([])
    }
    // A refused write is silent: the change is shown for this page and the screen keeps working.
    const { view } = renderFor(refusedStorage())
    expect(() => { act(() => { view.result.current.saveCourtRules(settingsWith('number_skipped')) }) }).not.toThrow()
    expect(view.result.current.settings.find((setting) => setting.id === 'number_skipped')?.enabled).toBe(false)
  })

  it('keeps a court set for that court alone and lets another court fall back to the defaults', () => {
    const storage = memoryStorage()
    const first = renderFor(storage)
    act(() => { first.view.result.current.saveCourtRules(settingsWith('number_skipped')) })
    const saved = first.view.result.current.settings.find((setting) => setting.id === 'number_skipped')
    expect(saved?.enabled).toBe(false)
    expect(first.view.result.current.ruleSets).toHaveLength(1)
    // The same court reads the set again, also from a fresh hook: the library is on the device, not in a draft.
    const again = renderFor(storage)
    expect(again.view.result.current.settings.find((setting) => setting.id === 'number_skipped')?.enabled).toBe(false)
    // Another court gets the shipped defaults while the saved set stays in the library, ready to be made default.
    const other = renderFor(storage, { ...template(), id: 'made-up-court-two', name: 'Made-up Court Two' })
    expect(other.view.result.current.settings.find((setting) => setting.id === 'number_skipped')?.enabled).toBe(true)
    expect(other.view.result.current.ruleSets).toHaveLength(1)
  })

  it('keeps a dismissal and a recorded detail in the draft body, and the dismissal in this draft alone', () => {
    const { view, body } = renderFor(memoryStorage())
    const warningKey = view.result.current.warnings.find((warning) => warning.id === 'number_skipped')?.key
    expect(warningKey).toBeDefined()
    act(() => { view.result.current.dismiss(warningKey as string) })
    expect(readAnnexureDismissals(body())).toContain(warningKey)
    act(() => { view.result.current.restore(warningKey as string) })
    expect(readAnnexureDismissals(body())).toEqual([])
    act(() => { view.result.current.record('a1', { language: 'other', pages: { from: 2, to: 3 } }) })
    // The body holds it, so reopening the draft reads the same record out of it.
    expect(annexureRecordsOf(body()).get('a1')).toEqual({
      language: 'other', translation: null, trueCopy: null, pages: { from: 2, to: 3 }, illegiblePages: [],
    })
    // A draft that received none of this shows neither.
    const other = madeUpMatter()
    expect(readAnnexureDismissals(other)).toEqual([])
    expect(annexureRecordsOf(other).size).toBe(0)
  })

  it('warns on a draft with gaps, and leaves the rule out once the court turns it off', () => {
    const { view } = renderFor(memoryStorage())
    expect(view.result.current.warnings.some((warning) => warning.id === 'number_skipped')).toBe(true)
    act(() => { view.result.current.saveCourtRules(settingsWith('number_skipped')) })
    expect(view.result.current.warnings.some((warning) => warning.id === 'number_skipped')).toBe(false)
    // A draft with no annexures is never flooded: nothing to warn about, no line about a detail of nothing.
    const empty = renderHook(() => useAnnexureWarnings({
      matter: emptyMatter(), update: vi.fn(), template: template(), format: formatNumber,
      store: createAnnexureRuleStore(memoryStorage()),
    }))
    expect(empty.result.current.warnings).toEqual([])
  })
})
