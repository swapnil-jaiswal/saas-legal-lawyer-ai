// The advocate's defect-check settings on this device: own checks and switched-off built-in ids, kept in
// localStorage under DEFECT_SETTINGS_STORAGE_KEY like the page sets and annexure rules. Never sent to the relay or a
// model; they go into the encrypted backup and stay on the device otherwise. Nothing here throws.
import { useSyncExternalStore } from 'react'
import type { DefectSettings } from '@arzi/core/defectSettings'
import { DEFECT_SETTINGS_STORAGE_KEY, emptyDefectSettings, parseDefectSettings } from '@arzi/core/defectSettings'

export interface DefectSettingsStore {
  load(): DefectSettings
  save(settings: DefectSettings): boolean
}

const readSaved = (saved: string | null): DefectSettings => {
  if (saved === null) return emptyDefectSettings()
  try {
    return parseDefectSettings(JSON.parse(saved) as unknown)
  } catch {
    return emptyDefectSettings()
  }
}

export const createDefectSettingsStore = (
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
): DefectSettingsStore => ({
  load: () => {
    if (storage === null) return emptyDefectSettings()
    try {
      return readSaved(storage.getItem(DEFECT_SETTINGS_STORAGE_KEY))
    } catch {
      return emptyDefectSettings()
    }
  },
  save: (settings) => {
    if (storage === null) return false
    try {
      storage.setItem(DEFECT_SETTINGS_STORAGE_KEY, JSON.stringify(settings))
      return true
    } catch {
      return false
    }
  },
})

let cachedStore: DefectSettingsStore | null = null
let watchingStorage = false
const watchStorage = (): void => {
  if (watchingStorage || typeof window === 'undefined') return
  watchingStorage = true
  window.addEventListener('storage', (event) => {
    if (event.key !== null && event.key !== DEFECT_SETTINGS_STORAGE_KEY) return
    reloadDefectSettings()
  })
}
const browserStore = (): DefectSettingsStore =>
  (cachedStore ??= createDefectSettingsStore((() => {
    try {
      return window.localStorage
    } catch {
      return null
    }
  })()))

let snapshot: DefectSettings | null = null
const listeners = new Set<() => void>()
const emit = (): void => {
  for (const listener of [...listeners]) listener()
}

/** The settings in force on this device, read once and then kept in step with every save. */
export const getDefectSettings = (): DefectSettings => {
  watchStorage()
  return (snapshot ??= browserStore().load())
}

/** Stores the whole settings object and tells every screen that reads it. */
export const saveDefectSettings = (next: DefectSettings): void => {
  watchStorage()
  const clean = parseDefectSettings(next)
  snapshot = clean
  browserStore().save(clean)
  emit()
}

/** Reads the settings again from storage: used after a restored backup writes them. */
export const reloadDefectSettings = (): void => {
  watchStorage()
  snapshot = browserStore().load()
  emit()
}

export const subscribeDefectSettings = (listener: () => void): (() => void) => {
  watchStorage()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useDefectSettings = (): DefectSettings =>
  useSyncExternalStore(subscribeDefectSettings, getDefectSettings, getDefectSettings)

/** Test helper: forget the cached snapshot and store so a fresh test reads storage from scratch. */
export const resetDefectSettingsCache = (): void => {
  snapshot = null
  cachedStore = null
  emit()
}
