// Piece PG2-CORE-SETS: the named sets of page values and the draft's own copy. Pure: ids and times come in.
// Contract and decisions: pageFormat.ts. Nothing here writes, syncs or checks a template: a set is a name and a
// PageValues, and a draft holds a copy of both so an edit or a removal of the set never reaches it.
import {
  DRAFT_PAGE_SETTINGS_KEY, EMPTY_PAGE_SET_LIBRARY, MAX_PAGE_SETS, MAX_SET_NAME,
  PAGE_VALUE_KEYS,
} from './pageFormat'
import type {
  CopyPageSetFn, CreatePageSetFn, DefaultPageSetForFn, DraftPageSettings, DraftSetLinkFn,
  DraftSettingsFromSetFn, EffectivePageValuesFn, LibraryResult, PageSet, PageSetLibrary, PageValues,
  ParsePageSetLibraryFn, ReadDraftPageSettingsFn, RefreshFromSetFn, RemovePageSetFn, SetDefaultPageSetFn,
  SetNameProblem, SetOwnPageValueFn, UpdatePageSetFn, WithDraftPageSettingsFn,
} from './pageFormat'
import type { DocTypeId } from './doctype'
import type { MatterBodyV1 } from './matter'
import type { IsoDateTime } from './types'
import { parsePageValues } from './pageSettings'

// -- small readers ----------------------------------------------------------------------------------------------
// A body, a library and a draft copy all arrive from storage, so every key is data. These three names are never
// written as a property, as in matterOps.ts.
const GUARDED_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype'])

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const has = (record: Record<string, unknown>, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(record, key)

const readField = (record: Record<string, unknown>, key: string): unknown =>
  GUARDED_KEYS.has(key) || !has(record, key) ? undefined : record[key]

/** The tolerant read of page values is the one the check uses (pageSettings.ts), so a set and a draft read alike. */
const readPageValues = (raw: unknown): PageValues => parsePageValues(raw).values

/** A deep copy of the contract's keys only, so a caller's object is never stored or shared. */
const cloneValues = (values: PageValues | undefined): PageValues => {
  const out: Record<string, unknown> = {}
  if (values === undefined || values === null) return out
  const source = values as unknown as Record<string, unknown>
  for (const key of PAGE_VALUE_KEYS) {
    if (GUARDED_KEYS.has(key)) continue
    const value = readField(source, key)
    if (value === undefined) continue
    out[key] = isRecord(value) ? { ...value } : value
  }
  return out as PageValues
}

/** The same values written the same way whatever the key order: used to tell "same" from "set_changed". */
const canonical = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (isRecord(value)) {
    const keys = Object.keys(value).sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value ?? null) ?? 'null'
}

// -- the library -------------------------------------------------------------------------------------------------

const libraryOf = (sets: PageSet[], defaults: Partial<Record<DocTypeId, string>>): PageSetLibrary => ({
  kind: 'arzi-page-sets', version: 1, sets, defaults,
})

const fail = (problem: SetNameProblem): LibraryResult => ({ ok: false, problem })

const nameProblem = (lib: PageSetLibrary, name: string, exceptId?: string): SetNameProblem | null => {
  const trimmed = name.trim()
  if (trimmed.length === 0) return 'name_empty'
  if (trimmed.length > MAX_SET_NAME) return 'name_too_long'
  const lower = trimmed.toLowerCase()
  const taken = lib.sets.some((set) => set.id !== exceptId && set.name.trim().toLowerCase() === lower)
  return taken ? 'name_taken' : null
}

const readSet = (raw: unknown): PageSet | null => {
  if (!isRecord(raw)) return null
  const id = readField(raw, 'id')
  const name = readField(raw, 'name')
  const updatedAt = readField(raw, 'updatedAt')
  if (typeof id !== 'string' || id.length === 0) return null
  if (typeof name !== 'string') return null
  const trimmed = name.trim()
  if (trimmed.length === 0 || trimmed.length > MAX_SET_NAME) return null
  if (typeof updatedAt !== 'string' || updatedAt.length === 0) return null
  return { id, name: trimmed, values: readPageValues(readField(raw, 'values')), updatedAt: updatedAt as IsoDateTime }
}

export const parsePageSetLibrary: ParsePageSetLibraryFn = (raw) => {
  if (!isRecord(raw)) return { library: { ...EMPTY_PAGE_SET_LIBRARY, sets: [], defaults: {} }, dropped: 0 }
  if (readField(raw, 'kind') !== EMPTY_PAGE_SET_LIBRARY.kind || readField(raw, 'version') !== 1) {
    return { library: { kind: 'arzi-page-sets', version: 1, sets: [], defaults: {} }, dropped: 0 }
  }
  let dropped = 0
  const sets: PageSet[] = []
  const ids = new Set<string>()
  const names = new Set<string>()
  const rawSets = readField(raw, 'sets')
  if (Array.isArray(rawSets)) {
    for (const entry of rawSets) {
      const set = readSet(entry)
      if (set === null) dropped += 1
      else if (ids.has(set.id) || names.has(set.name.trim().toLowerCase())) dropped += 1
      else {
        ids.add(set.id)
        names.add(set.name.trim().toLowerCase())
        sets.push(set)
      }
    }
  }
  const defaults: Partial<Record<DocTypeId, string>> = {}
  const rawDefaults = readField(raw, 'defaults')
  if (isRecord(rawDefaults)) {
    for (const key of Object.keys(rawDefaults)) {
      if (GUARDED_KEYS.has(key)) continue
      const target = readField(rawDefaults, key)
      if (typeof target === 'string' && ids.has(target)) defaults[key as DocTypeId] = target
    }
  }
  return { library: libraryOf(sets, defaults), dropped }
}

// -- changing the library ---------------------------------------------------------------------------------------

export const createPageSet: CreatePageSetFn = (lib, name, values, id, now) => {
  const problem = nameProblem(lib, name)
  if (problem !== null) return fail(problem)
  if (lib.sets.length >= MAX_PAGE_SETS) return fail('too_many_sets')
  const set: PageSet = { id, name: name.trim(), values: cloneValues(values), updatedAt: now }
  return { ok: true, library: libraryOf([...lib.sets, set], { ...lib.defaults }) }
}

export const updatePageSet: UpdatePageSetFn = (lib, id, patch, now) => {
  const index = lib.sets.findIndex((set) => set.id === id)
  if (index === -1) return fail('no_such_set')
  const current = lib.sets[index]!
  let name = current.name
  if (patch.name !== undefined) {
    const problem = nameProblem(lib, patch.name, id)
    if (problem !== null) return fail(problem)
    name = patch.name.trim()
  }
  // values arrive whole: the edit form sends the set's values, so a key it leaves out is a key the advocate cleared.
  const values = patch.values === undefined ? cloneValues(current.values) : cloneValues(patch.values)
  const sets = lib.sets.map((set, at) => (at === index ? { id, name, values, updatedAt: now } : set))
  return { ok: true, library: libraryOf(sets, { ...lib.defaults }) }
}

export const copyPageSet: CopyPageSetFn = (lib, id, newId, name, now) => {
  const source = lib.sets.find((set) => set.id === id)
  if (source === undefined) return fail('no_such_set')
  const problem = nameProblem(lib, name)
  if (problem !== null) return fail(problem)
  if (lib.sets.length >= MAX_PAGE_SETS) return fail('too_many_sets')
  const copy: PageSet = { id: newId, name: name.trim(), values: cloneValues(source.values), updatedAt: now }
  return { ok: true, library: libraryOf([...lib.sets, copy], { ...lib.defaults }) }
}

export const removePageSet: RemovePageSetFn = (lib, id) => {
  if (!lib.sets.some((set) => set.id === id)) return fail('no_such_set')
  const sets = lib.sets.filter((set) => set.id !== id)
  const defaults: Partial<Record<DocTypeId, string>> = {}
  for (const [docType, setId] of Object.entries(lib.defaults)) {
    if (setId !== undefined && setId !== id) defaults[docType as DocTypeId] = setId
  }
  return { ok: true, library: libraryOf(sets, defaults) }
}

export const setDefaultPageSet: SetDefaultPageSetFn = (lib, docType, setId) => {
  const defaults: Partial<Record<DocTypeId, string>> = { ...lib.defaults }
  if (setId === null) {
    delete defaults[docType]
    return { ok: true, library: libraryOf([...lib.sets], defaults) }
  }
  if (!lib.sets.some((set) => set.id === setId)) return fail('no_such_set')
  defaults[docType] = setId
  return { ok: true, library: libraryOf([...lib.sets], defaults) }
}

export const defaultPageSetFor: DefaultPageSetForFn = (lib, docType) => {
  const setId = lib.defaults[docType]
  if (setId === undefined) return null
  return lib.sets.find((set) => set.id === setId) ?? null
}

// -- the draft's copy --------------------------------------------------------------------------------------------

export const draftSettingsFromSet: DraftSettingsFromSetFn = (set) => ({
  kind: 'arzi-draft-page', version: 1, setId: set.id, setName: set.name, fromSet: cloneValues(set.values), own: {},
})

export const draftSetLink: DraftSetLinkFn = (draft, lib) => {
  if (draft === null || draft.setId === null) return 'none'
  const set = lib.sets.find((candidate) => candidate.id === draft.setId)
  if (set === undefined) return 'set_missing'
  return canonical(set.values) === canonical(draft.fromSet) ? 'same' : 'set_changed'
}

export const effectivePageValues: EffectivePageValuesFn = (draft) => {
  if (draft === null) return {}
  const fromSet = cloneValues(draft.fromSet)
  const own = cloneValues(draft.own)
  return { ...fromSet, ...own }
}

export const refreshFromSet: RefreshFromSetFn = (draft, lib) => {
  const copy: DraftPageSettings = {
    kind: 'arzi-draft-page', version: 1, setId: draft.setId, setName: draft.setName,
    fromSet: cloneValues(draft.fromSet), own: cloneValues(draft.own),
  }
  if (draft.setId === null) return copy
  const set = lib.sets.find((candidate) => candidate.id === draft.setId)
  if (set === undefined) return copy
  return { ...copy, setName: set.name, fromSet: cloneValues(set.values) }
}

export const setOwnPageValue: SetOwnPageValueFn = (draft, key, value) => {
  const base: DraftPageSettings = draft === null
    ? { kind: 'arzi-draft-page', version: 1, setId: null, setName: null, fromSet: {}, own: {} }
    : { kind: 'arzi-draft-page', version: 1, setId: draft.setId, setName: draft.setName,
      fromSet: cloneValues(draft.fromSet), own: cloneValues(draft.own) }
  if (GUARDED_KEYS.has(key as string) || !PAGE_VALUE_KEYS.includes(key)) return base
  const own = base.own as Record<string, unknown>
  if (value === undefined) delete own[key]
  else own[key] = isRecord(value) ? { ...value } : value
  return base
}

// -- the matter body ---------------------------------------------------------------------------------------------

export const readDraftPageSettings: ReadDraftPageSettingsFn = (matter) => {
  const body = matter as unknown as Record<string, unknown>
  const raw = readField(body, DRAFT_PAGE_SETTINGS_KEY)
  if (!isRecord(raw)) return null
  if (readField(raw, 'kind') !== 'arzi-draft-page' || readField(raw, 'version') !== 1) return null
  const setId = readField(raw, 'setId')
  const setName = readField(raw, 'setName')
  const draft: DraftPageSettings = {
    kind: 'arzi-draft-page', version: 1,
    setId: typeof setId === 'string' ? setId : null,
    setName: typeof setName === 'string' ? setName : null,
    fromSet: readPageValues(readField(raw, 'fromSet')),
    own: readPageValues(readField(raw, 'own')),
  }
  return draft
}

export const withDraftPageSettings: WithDraftPageSettingsFn = (matter, settings) => {
  const body = { ...(matter as unknown as Record<string, unknown>) } as unknown as MatterBodyV1 & Record<string, unknown>
  if (settings === null) {
    delete body[DRAFT_PAGE_SETTINGS_KEY]
    return body
  }
  const stored: DraftPageSettings = {
    kind: 'arzi-draft-page', version: 1, setId: settings.setId, setName: settings.setName,
    fromSet: cloneValues(settings.fromSet), own: cloneValues(settings.own),
  }
  body[DRAFT_PAGE_SETTINGS_KEY] = stored
  return body
}
