import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFECT_SETTINGS_STORAGE_KEY } from '@arzi/core/defectSettings'
import {
  createDefectSettingsStore, getDefectSettings, reloadDefectSettings, resetDefectSettingsCache, saveDefectSettings,
} from './defectSettingsStore'

describe('defectSettingsStore', () => {
  beforeEach(() => {
    window.localStorage.clear()
    resetDefectSettingsCache()
  })

  afterEach(() => {
    window.localStorage.clear()
    resetDefectSettingsCache()
  })

  it('round-trips settings through storage and keeps the shape', () => {
    const store = createDefectSettingsStore(window.localStorage)
    const settings = {
      kind: 'arzi-defect-checks' as const, version: 1 as const,
      own: [{ id: 'own-1', title: 'Made-up title', description: 'Made-up text.', enabled: true }],
      disabledBuiltIn: ['built-in-1'],
    }
    expect(store.save(settings)).toBe(true)
    expect(store.load()).toEqual(settings)
  })

  it('reads damaged or missing storage as empty and survives a refusing storage', () => {
    const store = createDefectSettingsStore(window.localStorage)
    expect(store.load().own).toEqual([])
    window.localStorage.setItem(DEFECT_SETTINGS_STORAGE_KEY, '{not json')
    expect(store.load().own).toEqual([])
    const broken = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') } }
    expect(createDefectSettingsStore(broken).load().own).toEqual([])
    expect(createDefectSettingsStore(broken).save(getDefectSettings())).toBe(false)
    expect(createDefectSettingsStore(null).load().own).toEqual([])
  })

  it('saves to storage and reload reads the saved value', () => {
    const settings = {
      kind: 'arzi-defect-checks' as const, version: 1 as const,
      own: [{ id: 'own-1', title: 'Made-up title', description: '', enabled: false }],
      disabledBuiltIn: [],
    }
    saveDefectSettings(settings)
    expect(window.localStorage.getItem(DEFECT_SETTINGS_STORAGE_KEY)).toContain('Made-up title')
    expect(getDefectSettings()).toEqual(settings)
    window.localStorage.clear()
    reloadDefectSettings()
    expect(getDefectSettings().own).toEqual([])
  })
})
