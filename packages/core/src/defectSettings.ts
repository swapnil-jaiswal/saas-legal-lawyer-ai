// The advocate's own registry-defect settings: the checks they add themselves and the built-in checks they switch
// off. Kept on this device like the page sets and the annexure rules (localStorage), never sent to the relay or a
// model, and carried in the encrypted backup file. Every function is pure except the parse/serialize pair: ids come
// in, nothing here reads storage, and damaged stored data is dropped entry by entry and never throws.
import type { DefectCheck } from './courtFormat'

export const DEFECT_SETTINGS_KIND = 'arzi-defect-checks' as const
export const DEFECT_SETTINGS_VERSION = 1 as const
export const DEFECT_SETTINGS_STORAGE_KEY = 'arzi.defectChecks' as const

/** A tick of one own check in the pre-download checklist carries this prefix, so it never collides with a built-in. */
export const OWN_DEFECT_TICK_PREFIX = 'own_defect:' as const

export const MAX_OWN_DEFECT_CHECKS = 100 as const
export const MAX_OWN_TITLE = 120 as const
export const MAX_OWN_DESCRIPTION = 2000 as const
// Far above the shipped built-in checks, and still bounded so a damaged or hostile list cannot be kept whole.
export const MAX_DISABLED_BUILT_INS = 200 as const

/** One check the advocate wrote: a short title and a plain-text description. */
export interface OwnDefectCheck {
  id: string
  title: string
  description: string
  enabled: boolean
}

/** The saved settings: the advocate's own checks, in the order they were added, and the built-in ids switched off. */
export interface DefectSettings {
  kind: typeof DEFECT_SETTINGS_KIND
  version: typeof DEFECT_SETTINGS_VERSION
  own: OwnDefectCheck[]
  disabledBuiltIn: string[]
}

export interface OwnCheckInput {
  id: string
  title: string
  description: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

// Plain text: control characters dropped (one code point at a time), trimmed, with a readable length limit.
const stripControls = (value: string): string => {
  let out = ''
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0
    if (code === 0x09 || code === 0x0A || code === 0x0D) {
      out += ch
    } else if (code > 0x1F && code !== 0x7F) {
      out += ch
    }
  }
  return out
}

const cleanDescription = (value: string): string => stripControls(value).trim()

// Plain text: no control characters, trimmed, with a readable length limit. Returns null when the text is empty or
// too long, so a damaged or oversized entry is dropped rather than saved back.
const cleanText = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null
  // Line breaks in a short title become spaces so a title stays one line.
  const cleaned = stripControls(value).replace(/[\r\n\t]+/g, ' ').trim()
  if (cleaned === '' || cleaned.length > max) return null
  return cleaned
}

const cleanId = (value: unknown): string | null => {
  if (typeof value !== 'string') return null
  return ID_PATTERN.test(value) ? value : null
}

export const emptyDefectSettings = (): DefectSettings => ({
  kind: DEFECT_SETTINGS_KIND,
  version: DEFECT_SETTINGS_VERSION,
  own: [],
  disabledBuiltIn: [],
})

/** A stored value read strictly: every entry must be sound, or the value is not settings at all. */
export const isValidDefectSettings = (raw: unknown): raw is DefectSettings => {
  if (!isRecord(raw)) return false
  if (raw.kind !== DEFECT_SETTINGS_KIND || raw.version !== DEFECT_SETTINGS_VERSION) return false
  if (!Array.isArray(raw.own) || !Array.isArray(raw.disabledBuiltIn)) return false
  if (raw.own.length > MAX_OWN_DEFECT_CHECKS) return false
  const ids = new Set<string>()
  for (const entry of raw.own) {
    if (!isRecord(entry)) return false
    const id = cleanId(entry.id)
    if (id === null || ids.has(id)) return false
    ids.add(id)
    if (cleanText(entry.title, MAX_OWN_TITLE) === null) return false
    if (typeof entry.description !== 'string' || entry.description.length > MAX_OWN_DESCRIPTION) return false
    if (typeof entry.enabled !== 'boolean') return false
  }
  if (raw.disabledBuiltIn.length > MAX_DISABLED_BUILT_INS) return false
  const off = new Set<string>()
  for (const id of raw.disabledBuiltIn) {
    if (typeof id !== 'string' || id.trim() === '' || off.has(id)) return false
    off.add(id)
  }
  return true
}

/**
 * Stored text read tolerantly: the whole value is settings only when its kind and version are right; every damaged
 * own entry and every non-text id is dropped on its own, and the rest is kept.
 */
export const parseDefectSettings = (raw: unknown): DefectSettings => {
  if (!isRecord(raw) || raw.kind !== DEFECT_SETTINGS_KIND || raw.version !== DEFECT_SETTINGS_VERSION) {
    return emptyDefectSettings()
  }
  const own: OwnDefectCheck[] = []
  const seen = new Set<string>()
  if (Array.isArray(raw.own)) {
    for (const entry of raw.own) {
      if (own.length >= MAX_OWN_DEFECT_CHECKS) break
      if (!isRecord(entry)) continue
      const id = cleanId(entry.id)
      const title = cleanText(entry.title, MAX_OWN_TITLE)
      if (id === null || title === null || seen.has(id)) continue
      if (typeof entry.description !== 'string' || entry.description.length > MAX_OWN_DESCRIPTION) continue
      if (typeof entry.enabled !== 'boolean') continue
      const description = cleanDescription(entry.description)
      seen.add(id)
      own.push({ id, title, description, enabled: entry.enabled })
    }
  }
  const disabledBuiltIn: string[] = []
  const off = new Set<string>()
  if (Array.isArray(raw.disabledBuiltIn)) {
    for (const id of raw.disabledBuiltIn) {
      if (disabledBuiltIn.length >= MAX_DISABLED_BUILT_INS) break
      if (typeof id !== 'string') continue
      const trimmed = id.trim()
      if (trimmed === '' || off.has(trimmed)) continue
      off.add(trimmed)
      disabledBuiltIn.push(trimmed)
    }
  }
  return { kind: DEFECT_SETTINGS_KIND, version: DEFECT_SETTINGS_VERSION, own, disabledBuiltIn }
}

/** Serialises settings for storage or a backup in one fixed shape. */
export const serializeDefectSettings = (settings: DefectSettings): string => JSON.stringify(settings)

const copy = (settings: DefectSettings): DefectSettings => ({
  kind: DEFECT_SETTINGS_KIND,
  version: DEFECT_SETTINGS_VERSION,
  own: settings.own.map((entry) => ({ ...entry })),
  disabledBuiltIn: [...settings.disabledBuiltIn],
})

/** Adds one own check at the end. A blank, overlong or duplicated id leaves the settings unchanged. */
export const addOwnCheck = (settings: DefectSettings, input: OwnCheckInput): DefectSettings => {
  if (settings.own.length >= MAX_OWN_DEFECT_CHECKS) return copy(settings)
  const id = cleanId(input.id)
  const title = cleanText(input.title, MAX_OWN_TITLE)
  if (id === null || title === null) return copy(settings)
  if (input.description.length > MAX_OWN_DESCRIPTION) return copy(settings)
  if (settings.own.some((entry) => entry.id === id)) return copy(settings)
  const description = cleanDescription(input.description)
  return { ...copy(settings), own: [...settings.own.map((entry) => ({ ...entry })), { id, title, description, enabled: true }] }
}

/** Edits the title, the description or both of one own check. A blank or overlong title leaves it as it was. */
export const editOwnCheck = (
  settings: DefectSettings,
  id: string,
  patch: { title?: string; description?: string },
): DefectSettings => {
  const next = copy(settings)
  const entry = next.own.find((check) => check.id === id)
  if (entry === undefined) return next
  if (patch.title !== undefined) {
    const title = cleanText(patch.title, MAX_OWN_TITLE)
    if (title === null) return copy(settings)
    entry.title = title
  }
  if (patch.description !== undefined) {
    if (patch.description.length > MAX_OWN_DESCRIPTION) return copy(settings)
    entry.description = cleanDescription(patch.description)
  }
  return next
}

export const setOwnCheckEnabled = (settings: DefectSettings, id: string, enabled: boolean): DefectSettings => {
  const next = copy(settings)
  const entry = next.own.find((check) => check.id === id)
  if (entry !== undefined) entry.enabled = enabled
  return next
}

export const deleteOwnCheck = (settings: DefectSettings, id: string): DefectSettings => ({
  ...copy(settings),
  own: settings.own.filter((entry) => entry.id !== id).map((entry) => ({ ...entry })),
})

/** Switches one built-in check on or off. Turning off records its id; turning on forgets it. */
export const setBuiltInEnabled = (settings: DefectSettings, id: string, enabled: boolean): DefectSettings => {
  const next = copy(settings)
  const trimmed = id.trim()
  if (trimmed === '') return next
  const off = next.disabledBuiltIn.filter((value) => value !== trimmed)
  if (!enabled) off.push(trimmed)
  return { ...next, disabledBuiltIn: off }
}

export const isBuiltInEnabled = (settings: DefectSettings, id: string): boolean =>
  !settings.disabledBuiltIn.includes(id)

/** Own checks the advocate switched on, in the order they were added. */
export const enabledOwnChecks = (settings: DefectSettings): OwnDefectCheck[] =>
  settings.own.filter((entry) => entry.enabled).map((entry) => ({ ...entry }))

/** The built-in checks in their shipped order, leaving out the ones switched off. Built-in entries stay unchanged. */
export const activeBuiltInDefects = (
  settings: DefectSettings,
  builtIn: readonly DefectCheck[],
): DefectCheck[] => builtIn.filter((check) => isBuiltInEnabled(settings, check.id))

/** The stable tick id an own check uses in a matter's filing checks. */
export const ownDefectTickId = (id: string): string => `${OWN_DEFECT_TICK_PREFIX}${id}`

/** True for a tick id that belongs to an own check (the caller still checks the id is one this device knows). */
export const isOwnDefectTickId = (value: string): boolean => {
  if (!value.startsWith(OWN_DEFECT_TICK_PREFIX)) return false
  return ID_PATTERN.test(value.slice(OWN_DEFECT_TICK_PREFIX.length))
}
