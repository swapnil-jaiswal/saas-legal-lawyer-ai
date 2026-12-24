// S3A-7-WIRING. The annexure checks of one draft, in one hook: the warnings of the rules in force for the court of the
// moment, the keys this draft holds as dismissed, what the advocate recorded, and the three changes that belong to the
// draft. Every change goes through the workspace's own autosave `update`, so an undo and the Drive sync behave as they
// do for every other change, and the reordered list reads back from the body, not from memory.
//
// The rules live on this device, one library for all drafts (annexureRuleLibrary.ts / annexureRuleStore.ts): a set
// named for a court, made that court's default. A draft never carries a copy, so two drafts read the same set and a
// dismissal in one is never seen in the other. Nothing here is sent anywhere and no body is written to a log.
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { MatterBodyV1 } from '@arzi/core/matter'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { IsoDateTime } from '@arzi/core/types'
import type {
  AnnexureNumberFormat, AnnexureRecord, AnnexureRuleLibrary, AnnexureRuleSet,
  AnnexureRuleSetting, AnnexureWarning,
} from '@arzi/core/annexureRuleFormat'
import { ANNEXURE_RULES_STORAGE_KEY } from '@arzi/core/annexureRuleFormat'
import { annexureRecordsOf, withAnnexureRecord } from '@arzi/core/annexureContentChecks'
import {
  annexureWarnings, courtRuleSettings, readAnnexureDismissals, setAnnexureDismissed,
} from '@arzi/core/annexureRules'
import { browserAnnexureRuleStore } from '../lib/annexureRuleStore'
import type { AnnexureRuleStore } from '../lib/annexureRuleStore'

/** What the draft's own changes need: the workspace's autosave update, by which every other change is written. */
export type UpdateMatter = (change: (current: MatterBodyV1) => MatterBodyV1) => void

/** A fresh id for a rule set. The hook's caller may hand its own in, as every other part of the app does. */
const freshId = (): string => {
  const generator = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
  if (generator !== undefined && typeof generator.randomUUID === 'function') return generator.randomUUID()
  return `set-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`
}

const freshTime = (): IsoDateTime => new Date().toISOString()

// One device has one rule library, read by more than one hook: the settings screen saves a court's rules and the open
// draft's page, hidden behind that screen and never unmounted, keeps showing its warnings. A save therefore tells
// every mounted hook of the change, so the open draft's rules are the rules in force at once. The change carries the
// store that made it, so a hook over the same store takes it as written even where the browser refused the write.
interface LibraryChange {
  readonly store: AnnexureRuleStore
  readonly library: AnnexureRuleLibrary
}
const libraryListeners = new Set<(change: LibraryChange) => void>()
const announceLibrary = (change: LibraryChange): void => {
  for (const listener of [...libraryListeners]) listener(change)
}

export interface AnnexureRuleLibraryOptions {
  /** The store of this device. The hook builds the browser's own when none is handed in. */
  store?: AnnexureRuleStore
  newId?: () => string
  now?: () => IsoDateTime
}

export interface AnnexureRuleLibraryState {
  /** Every named set on this device, in the order the library keeps them. */
  ruleSets: readonly AnnexureRuleSet[]
  /** The rules in force for this court: the default set, completed to every rule, or the shipped defaults. */
  settings: readonly AnnexureRuleSetting[]
  /** Stores the settings as a set named for the court and makes it that court's default. */
  saveCourtRules: (settings: readonly AnnexureRuleSetting[]) => void
  /** Forgets this court's default: the shipped defaults come back. The named set stays in the library. */
  resetCourtRules: () => void
}

/**
 * The rule library for one court. A court with no id (no template in force) reads and writes nothing: the shipped
 * defaults are shown and no set is stored under an empty name.
 */
export const useAnnexureRuleLibrary = (
  courtId: string, courtName: string, options: AnnexureRuleLibraryOptions = {},
): AnnexureRuleLibraryState => {
  const store = options.store ?? browserAnnexureRuleStore()
  const newId = options.newId ?? freshId
  const now = options.now ?? freshTime
  const [library, setLibrary] = useState<AnnexureRuleLibrary>(() => store.load())

  useEffect(() => {
    const listener = (change: LibraryChange): void => {
      setLibrary(change.store === store ? change.library : store.load())
    }
    libraryListeners.add(listener)
    const onStorage = (event: StorageEvent): void => {
      if (event.key !== null && event.key !== ANNEXURE_RULES_STORAGE_KEY) return
      setLibrary(store.load())
    }
    if (typeof window !== 'undefined') window.addEventListener('storage', onStorage)
    return () => {
      libraryListeners.delete(listener)
      if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage)
    }
  }, [store])

  const settings = useMemo(() => courtRuleSettings(library, courtId), [library, courtId])

  const saveCourtRules = useCallback((next: readonly AnnexureRuleSetting[]): void => {
    if (courtId === '') return
    const saved = store.saveCourtRules(courtId, courtName, next, newId(), now())
    setLibrary(saved)
    announceLibrary({ store, library: saved })
  }, [store, courtId, courtName, newId, now])

  const resetCourtRules = useCallback((): void => {
    if (courtId === '') return
    const saved = store.resetCourtRules(courtId)
    setLibrary(saved)
    announceLibrary({ store, library: saved })
  }, [store, courtId])

  return { ruleSets: library.sets, settings, saveCourtRules, resetCourtRules }
}

export interface AnnexureWarningsOptions extends AnnexureRuleLibraryOptions {
  /** The draft as it stands: the warnings and the records are read from this, never from a copy. */
  matter: MatterBodyV1
  /** The workspace's autosave update: every change of this draft goes out by the same path as every other change. */
  update: UpdateMatter
  /** The template the export will print. Null: no court and no check, so the panel shows nothing to warn about. */
  template: CourtTemplateV1 | null
  /** The number formatter the export tab already uses, so a label is read the same way everywhere. */
  format: AnnexureNumberFormat
}

export interface AnnexureWarningsState extends AnnexureRuleLibraryState {
  /** Every warning of the rules in force, dismissed ones included: the panel shows a dismissed one with its restore. */
  warnings: readonly AnnexureWarning[]
  /** The keys this draft holds as dismissed, from its own body. */
  dismissedKeys: readonly string[]
  /** What the advocate recorded about each annexure of this draft. A missing one reads as nothing recorded. */
  records: ReadonlyMap<string, AnnexureRecord>
  /** Dismisses one warning for this draft alone. */
  dismiss: (key: string) => void
  /** Brings one dismissed warning back, for this draft alone. */
  restore: (key: string) => void
  /** Records one detail of one annexure, through the same autosave path as every other change. */
  record: (id: string, patch: Partial<AnnexureRecord>) => void
}

export const useAnnexureWarnings = (o: AnnexureWarningsOptions): AnnexureWarningsState => {
  const { matter, update, template, format } = o
  const library = useAnnexureRuleLibrary(template?.id ?? '', template?.name ?? '', o)

  const records = useMemo(() => annexureRecordsOf(matter), [matter])
  const dismissedKeys = useMemo(() => readAnnexureDismissals(matter), [matter])

  // The panel needs every warning, also a dismissed one: it is the one place that shows "Dismissed" beside "Show again".
  // The rules that are off and the gaps the court allows are still left out here, by annexureWarnings itself.
  const warnings = useMemo(
    () => (template === null ? [] : annexureWarnings(matter, template, format, library.settings, [])),
    [matter, template, format, library.settings],
  )

  const dismiss = useCallback((key: string): void => {
    update((current) => setAnnexureDismissed(current, key, true))
  }, [update])

  const restore = useCallback((key: string): void => {
    update((current) => setAnnexureDismissed(current, key, false))
  }, [update])

  const record = useCallback((id: string, patch: Partial<AnnexureRecord>): void => {
    update((current) => withAnnexureRecord(current, id, patch))
  }, [update])

  return { warnings, dismissedKeys, records, settings: library.settings, ruleSets: library.ruleSets,
    dismiss, restore, record, saveCourtRules: library.saveCourtRules, resetCourtRules: library.resetCourtRules }
}
