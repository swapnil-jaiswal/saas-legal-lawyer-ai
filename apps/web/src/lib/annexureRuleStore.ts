// S3A-7-WIRING. The annexure rule library of this browser, kept under ANNEXURE_RULES_STORAGE_KEY like the named page
// sets (pageSetStore.ts) and never sent anywhere. Storage is touched inside load() and save() only, so importing this
// module never reads it. A browser that denies storage, a full store or damaged text reads as the shipped defaults,
// and a refused write costs nothing but the change for the next visit. Nothing here throws.
//
// The library is the shape of annexureRuleFormat.ts: named sets and the default set of a court. Reading goes through
// parseAnnexureRuleLibrary, so every damaged entry is dropped there and never reaches a screen; a change goes through
// putCourtRules and clearCourtRules, so a court's set is made, replaced or forgotten in one place only.
import type {
  AnnexureRuleLibrary, AnnexureRuleSetting,
} from '@arzi/core/annexureRuleFormat'
import {
  ANNEXURE_RULES_KIND, ANNEXURE_RULES_STORAGE_KEY, ANNEXURE_RULES_VERSION,
} from '@arzi/core/annexureRuleFormat'
import { clearCourtRules, parseAnnexureRuleLibrary, putCourtRules } from '@arzi/core/annexureRules'
import type { IsoDateTime } from '@arzi/core/types'

/** A fresh empty library: the shape the parse answers when nothing is stored, never a shared object. */
const emptyLibrary = (): AnnexureRuleLibrary =>
  ({ kind: ANNEXURE_RULES_KIND, version: ANNEXURE_RULES_VERSION, sets: [], defaults: {} })

/** The saved text read as data: text that is not JSON, or not a library, is no library at all. */
const readSaved = (saved: string | null): AnnexureRuleLibrary => {
  if (saved === null) return emptyLibrary()
  try {
    return parseAnnexureRuleLibrary(JSON.parse(saved) as unknown).library
  } catch {
    return emptyLibrary()
  }
}

export interface AnnexureRuleStore {
  /** The library this device holds, or the shipped defaults. Never throws. */
  load(): AnnexureRuleLibrary
  /** Writes the whole library. False when the browser refused it; the caller still shows the change. */
  save(library: AnnexureRuleLibrary): boolean
  /**
   * This court's settings as a named set, made its default, written down. The library after the change, whether or
   * not the write was allowed: the screen keeps working on a browser that refuses storage.
   */
  saveCourtRules(courtId: string, name: string, settings: readonly AnnexureRuleSetting[],
    setId: string, now: IsoDateTime): AnnexureRuleLibrary
  /** Forgets this court's default: the shipped defaults come back for it. The library after the change. */
  resetCourtRules(courtId: string): AnnexureRuleLibrary
}

export const createAnnexureRuleStore = (storage: Storage | null): AnnexureRuleStore => {
  const load = (): AnnexureRuleLibrary => {
    if (storage === null) return emptyLibrary()
    try {
      return readSaved(storage.getItem(ANNEXURE_RULES_STORAGE_KEY))
    } catch {
      return emptyLibrary()
    }
  }
  const save = (library: AnnexureRuleLibrary): boolean => {
    if (storage === null) return false
    try {
      storage.setItem(ANNEXURE_RULES_STORAGE_KEY, JSON.stringify(library))
      return true
    } catch {
      // Quota, private mode or a browser that refuses storage: the change lasts for this page only.
      return false
    }
  }
  const saveCourtRules: AnnexureRuleStore['saveCourtRules'] = (courtId, name, settings, setId, now) => {
    const next = putCourtRules(load(), courtId, name, settings, setId, now)
    save(next)
    return next
  }
  const resetCourtRules: AnnexureRuleStore['resetCourtRules'] = (courtId) => {
    const next = clearCourtRules(load(), courtId)
    save(next)
    return next
  }
  return { load, save, saveCourtRules, resetCourtRules }
}

/**
 * The store of this browser, built once on first use for the reason the language store gives: importing the module
 * never reads storage, so a page in a browser that denies it starts on the shipped defaults without a failed read.
 */
let cachedStore: AnnexureRuleStore | null = null
export const browserAnnexureRuleStore = (): AnnexureRuleStore =>
  (cachedStore ??= createAnnexureRuleStore((() => {
    try {
      return window.localStorage
    } catch {
      return null
    }
  })()))
