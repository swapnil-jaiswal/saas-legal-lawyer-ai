// S3A-1-RULES. Contract: annexureRuleFormat.ts. The named rule sets of a court, the dismissals of one draft and the
// one function the screen calls. Pure: ids and times come in, nothing is read from a store here, nothing throws on
// stored data. Every warning carries the rule it came from, a catalogue key and its parameters: no sentence is here.
import {
  ANNEXURE_DISMISSED_KEY, ANNEXURE_RULE_IDS, ANNEXURE_RULE_SPECS, ANNEXURE_RULES_KIND, ANNEXURE_RULES_VERSION,
  MAX_ANNEXURE_RULE_SETS, MAX_ANNEXURE_SET_NAME, defaultAnnexureRuleSettings,
} from './annexureRuleFormat'
import type {
  AnnexureRuleLibrary, AnnexureRuleSet, AnnexureRuleSetting, AnnexureRuleSpec, AnnexureWarning,
  AnnexureWarningsFn, ClearCourtRulesFn, CourtRuleSettingsFn, ParseAnnexureRuleLibraryFn, PutCourtRulesFn,
  ReadAnnexureDismissalsFn, SetAnnexureDismissedFn,
} from './annexureRuleFormat'
import type { IsoDateTime } from './types'
import type * as M from './matter'
import { annexureNumberWarnings } from './annexureNumberChecks'
import { annexurePageWarnings } from './annexurePageChecks'
import { annexureContentWarnings, annexureRecordsOf } from './annexureContentChecks'

const SPECS: ReadonlyMap<string, AnnexureRuleSpec> = new Map(ANNEXURE_RULE_SPECS.map((spec) => [spec.id, spec]))

// -- reading stored data without trusting it -----------------------------------------------------------------------

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** A key of the stored object itself. The prototype is never consulted, so "constructor" and "__proto__" read as absent. */
const own = (holder: unknown, key: string): unknown =>
  isRecord(holder) && Object.prototype.hasOwnProperty.call(holder, key) ? holder[key] : undefined

/** A key written on the object itself, safe for any name, including "__proto__". */
const put = (holder: Record<string, string>, key: string, value: string): void => {
  Object.defineProperty(holder, key, { value, enumerable: true, writable: true, configurable: true })
}

const copyDefaults = (defaults: unknown): Record<string, string> => {
  const copy: Record<string, string> = {}
  if (!isRecord(defaults)) return copy
  for (const key of Object.keys(defaults)) {
    const value = own(defaults, key)
    if (typeof value === 'string') put(copy, key, value)
  }
  return copy
}

const timeOf = (set: AnnexureRuleSet): number => {
  const at = Date.parse(set.updatedAt)
  return Number.isNaN(at) ? 0 : at
}

// -- a rule setting ------------------------------------------------------------------------------------------------

/** The value a setting may carry for this rule: `null` where the rule takes none, the default where a stored one is unusable. */
const valueOf = (spec: AnnexureRuleSpec, value: unknown): number | null => {
  if (spec.valueMin === null || spec.valueMax === null) return null
  if (typeof value !== 'number' || !Number.isInteger(value)) return spec.valueDefault
  if (value < spec.valueMin || value > spec.valueMax) return spec.valueDefault
  return value
}

/** One stored setting: a known rule, a real boolean, and a value the rule's limits allow. Anything else is dropped. */
const readSetting = (raw: unknown): AnnexureRuleSetting | null => {
  const id = own(raw, 'id')
  if (typeof id !== 'string') return null
  const spec = SPECS.get(id)
  if (spec === undefined) return null
  const enabled = own(raw, 'enabled')
  if (typeof enabled !== 'boolean') return null
  const value = own(raw, 'value')
  if (spec.valueMin === null || spec.valueMax === null) {
    // A rule that takes no value stores none: a number here cannot be honoured, so the setting is dropped.
    if (value !== null && value !== undefined) return null
    return { id: spec.id, enabled, value: null }
  }
  if (typeof value !== 'number' || !Number.isInteger(value)) return null
  if (value < spec.valueMin || value > spec.valueMax) return null
  return { id: spec.id, enabled, value }
}

/** Every rule once, in catalogue order, a rule the list does not name on with its shipped default. */
const completeSettings = (settings: readonly AnnexureRuleSetting[]): AnnexureRuleSetting[] => {
  const byRule = new Map<string, AnnexureRuleSetting>()
  for (const setting of settings) {
    if (SPECS.has(setting.id) && !byRule.has(setting.id)) byRule.set(setting.id, setting)
  }
  return ANNEXURE_RULE_IDS.map((id) => {
    const spec = SPECS.get(id) as AnnexureRuleSpec
    const found = byRule.get(id)
    if (found === undefined) return { id, enabled: true, value: spec.valueDefault }
    return { id, enabled: found.enabled === true, value: valueOf(spec, found.value) }
  })
}

// -- the library ---------------------------------------------------------------------------------------------------

const setName = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null
  const name = raw.trim()
  if (name === '' || name.length > MAX_ANNEXURE_SET_NAME) return null
  return name
}

const nameKey = (name: string): string => name.trim().toLowerCase()

const emptyLibrary = (): AnnexureRuleLibrary => ({
  kind: ANNEXURE_RULES_KIND, version: ANNEXURE_RULES_VERSION, sets: [], defaults: {},
})

const readSet = (raw: unknown): { set: AnnexureRuleSet | null; dropped: number } => {
  if (!isRecord(raw)) return { set: null, dropped: 1 }
  const id = own(raw, 'id')
  const name = setName(own(raw, 'name'))
  const updatedAt = own(raw, 'updatedAt')
  if (typeof id !== 'string' || id.trim() === '' || name === null) return { set: null, dropped: 1 }
  if (typeof updatedAt !== 'string' || updatedAt.trim() === '') return { set: null, dropped: 1 }
  const settingsRaw = own(raw, 'settings')
  const settings: AnnexureRuleSetting[] = []
  const seen = new Set<string>()
  let dropped = 0
  if (settingsRaw !== undefined && !Array.isArray(settingsRaw)) {
    dropped += 1
  } else if (Array.isArray(settingsRaw)) {
    for (const entry of settingsRaw) {
      const setting = readSetting(entry)
      if (setting === null) { dropped += 1; continue }
      if (seen.has(setting.id)) { dropped += 1; continue }
      seen.add(setting.id)
      settings.push(setting)
    }
  }
  return { set: { id, name, settings, updatedAt: updatedAt as IsoDateTime }, dropped }
}

export const parseAnnexureRuleLibrary: ParseAnnexureRuleLibraryFn = (raw) => {
  if (!isRecord(raw)) return { library: emptyLibrary(), dropped: 1 }
  if (own(raw, 'kind') !== ANNEXURE_RULES_KIND) return { library: emptyLibrary(), dropped: 1 }
  if (own(raw, 'version') !== ANNEXURE_RULES_VERSION) return { library: emptyLibrary(), dropped: 1 }

  const sets: AnnexureRuleSet[] = []
  const ids = new Set<string>()
  const names = new Set<string>()
  let dropped = 0
  const setsRaw = own(raw, 'sets')
  const entries = Array.isArray(setsRaw) ? setsRaw : []
  if (setsRaw !== undefined && !Array.isArray(setsRaw)) dropped += 1
  for (const entry of entries) {
    const read = readSet(entry)
    dropped += read.dropped
    if (read.set === null) continue
    const key = nameKey(read.set.name)
    if (ids.has(read.set.id) || names.has(key)) { dropped += 1; continue }
    if (sets.length >= MAX_ANNEXURE_RULE_SETS) { dropped += 1; continue }
    ids.add(read.set.id)
    names.add(key)
    sets.push(read.set)
  }

  // A default naming a set that did not survive is dropped. It is the store's own consequence, not a dropped entry.
  const defaults: Record<string, string> = {}
  const defaultsRaw = own(raw, 'defaults')
  if (isRecord(defaultsRaw)) {
    for (const court of Object.keys(defaultsRaw)) {
      const setId = own(defaultsRaw, court)
      if (typeof setId !== 'string' || !ids.has(setId)) continue
      if (court.trim() === '') continue
      put(defaults, court, setId)
    }
  } else if (defaultsRaw !== undefined) {
    dropped += 1
  }

  return { library: { kind: ANNEXURE_RULES_KIND, version: ANNEXURE_RULES_VERSION, sets, defaults }, dropped }
}

// -- the rules in force for a court --------------------------------------------------------------------------------

export const courtRuleSettings: CourtRuleSettingsFn = (library, courtId) => {
  const court = typeof courtId === 'string' ? courtId.trim() : ''
  const setId = own(library === null || library === undefined ? null : library.defaults, court)
  if (typeof setId !== 'string') return defaultAnnexureRuleSettings()
  const sets = Array.isArray(library.sets) ? library.sets : []
  const set = sets.find((candidate) => candidate !== null && typeof candidate === 'object' && candidate.id === setId)
  if (set === undefined || !Array.isArray(set.settings)) return defaultAnnexureRuleSettings()
  return completeSettings(set.settings)
}

const storedName = (name: string, courtId: string): string => {
  const trimmed = typeof name === 'string' ? name.trim() : ''
  if (trimmed !== '') return trimmed.slice(0, MAX_ANNEXURE_SET_NAME)
  // A blank name would never be read back: the court id keeps the set readable rather than losing the advocate's work.
  return String(courtId).trim().slice(0, MAX_ANNEXURE_SET_NAME)
}

/** The set to give up so the library never grows past its maximum: the oldest one no other court relies on. */
const evictionIndex = (sets: readonly AnnexureRuleSet[], defaults: Readonly<Record<string, string>>,
  courtId: string, keepId: string): number => {
  const otherCourts = new Set<string>()
  for (const court of Object.keys(defaults)) {
    if (court === courtId) continue
    const used = own(defaults, court)
    if (typeof used === 'string') otherCourts.add(used)
  }
  const all = sets.map((set, index) => ({ set, index }))
  const free = all.filter((entry) => entry.set.id !== keepId && !otherCourts.has(entry.set.id))
  const spare = free.length > 0 ? free : all.filter((entry) => entry.set.id !== keepId)
  const pool = spare.length > 0 ? spare : all
  pool.sort((a, b) => timeOf(a.set) - timeOf(b.set) || a.index - b.index)
  return (pool[0] as { index: number }).index
}

export const putCourtRules: PutCourtRulesFn = (library, courtId, name, settings, setId, now) => {
  const court = typeof courtId === 'string' ? courtId.trim() : ''
  const id = typeof setId === 'string' ? setId.trim() : ''
  if (court === '' || id === '') return { ...library, sets: Array.isArray(library.sets) ? library.sets : [] }
  const name_ = storedName(name, court)
  const key = nameKey(name_)
  const settings_ = completeSettings(Array.isArray(settings) ? settings : [])
  const sets = Array.isArray(library.sets) ? library.sets.slice() : []
  const defaults = copyDefaults(library.defaults)

  const byName = sets.findIndex((set) => nameKey(set.name) === key)
  const byId = byName >= 0 ? -1 : sets.findIndex((set) => set.id === id)
  const at = byName >= 0 ? byName : byId
  const entry: AnnexureRuleSet = { id, name: name_, settings: settings_, updatedAt: now }

  if (at >= 0) {
    const replaced = sets[at] as AnnexureRuleSet
    sets[at] = entry
    for (const other of Object.keys(defaults)) {
      if (own(defaults, other) === replaced.id) put(defaults, other, id)
    }
  } else {
    sets.push(entry)
  }

  if (sets.length > MAX_ANNEXURE_RULE_SETS) {
    const gone = sets[evictionIndex(sets, defaults, court, id)] as AnnexureRuleSet
    const kept = sets.filter((set) => set !== gone)
    sets.length = 0
    sets.push(...kept)
    for (const other of Object.keys(defaults)) {
      if (own(defaults, other) === gone.id) delete defaults[other]
    }
  }

  const surviving = new Set(sets.map((set) => set.id))
  const keptDefaults: Record<string, string> = {}
  for (const other of Object.keys(defaults)) {
    const used = own(defaults, other)
    if (typeof used !== 'string' || !surviving.has(used)) continue
    if (other === court) continue
    put(keptDefaults, other, used)
  }
  put(keptDefaults, court, id)

  return { ...library, kind: ANNEXURE_RULES_KIND, version: ANNEXURE_RULES_VERSION, sets, defaults: keptDefaults }
}

export const clearCourtRules: ClearCourtRulesFn = (library, courtId) => {
  const defaults = copyDefaults(library === null || library === undefined ? null : library.defaults)
  const court = typeof courtId === 'string' ? courtId.trim() : ''
  if (court !== '' && Object.prototype.hasOwnProperty.call(defaults, court)) delete defaults[court]
  return { ...library, sets: Array.isArray(library.sets) ? library.sets : [], defaults }
}

// -- the dismissals of one draft -----------------------------------------------------------------------------------

export const readAnnexureDismissals: ReadAnnexureDismissalsFn = (m) => {
  const raw = own(m, ANNEXURE_DISMISSED_KEY)
  if (!Array.isArray(raw)) return []
  const keys: string[] = []
  const seen = new Set<string>()
  for (const entry of raw) {
    if (typeof entry !== 'string' || entry === '') continue
    if (seen.has(entry)) continue
    seen.add(entry)
    keys.push(entry)
  }
  return keys
}

export const setAnnexureDismissed: SetAnnexureDismissedFn = (m, key, dismissed) => {
  const body: Record<string, unknown> = isRecord(m) ? { ...m } : {}
  if (typeof key !== 'string' || key === '') return body as unknown as M.MatterBodyV1
  const current = readAnnexureDismissals(m)
  const next = dismissed
    ? (current.includes(key) ? current.slice() : [...current, key])
    : current.filter((held) => held !== key)
  Object.defineProperty(body, ANNEXURE_DISMISSED_KEY, { value: next, enumerable: true, writable: true, configurable: true })
  return body as unknown as M.MatterBodyV1
}

// -- the one function the screen calls -----------------------------------------------------------------------------

interface RuleState { on: boolean; value: number | null }

const ruleStateOf = (settings: readonly AnnexureRuleSetting[]): Map<string, RuleState> => {
  const state = new Map<string, RuleState>()
  for (const spec of ANNEXURE_RULE_SPECS) state.set(spec.id, { on: true, value: spec.valueDefault })
  const seen = new Set<string>()
  for (const setting of Array.isArray(settings) ? settings : []) {
    if (!isRecord(setting)) continue
    const id = own(setting, 'id')
    if (typeof id !== 'string' || seen.has(id)) continue
    const spec = SPECS.get(id)
    if (spec === undefined) continue
    seen.add(id)
    const on = own(setting, 'enabled')
    state.set(id, { on: typeof on === 'boolean' ? on : true, value: valueOf(spec, own(setting, 'value')) })
  }
  return state
}

const warningOrder = new Map<string, number>(ANNEXURE_RULE_IDS.map((id, index) => [id, index]))

export const annexureWarnings: AnnexureWarningsFn = (m, template, format, settings, dismissed) => {
  const records = annexureRecordsOf(m)
  const found: AnnexureWarning[] = [
    ...annexureNumberWarnings(m, template, format),
    ...annexurePageWarnings(m, records),
    ...annexureContentWarnings(m, records),
  ]

  const state = ruleStateOf(settings)
  const dismissedKeys = new Set((Array.isArray(dismissed) ? dismissed : []).filter((key) => typeof key === 'string'))

  const on = found.filter((warning) => {
    const rule: RuleState | undefined = state.get(warning.id)
    return rule !== undefined && rule.on
  })

  // The gaps the advocate allows: the missing-number warnings stand or fall together.
  const skipped = on.filter((warning) => warning.id === 'number_skipped')
  const allowed = (state.get('number_skipped') as RuleState).value
  const tooManyGaps = allowed === null || skipped.length > allowed
  const kept = on.filter((warning) => dismissedKeys.has(warning.key) === false)
    .filter((warning) => warning.id !== 'number_skipped' || tooManyGaps)

  const listOrder = new Map<string, number>()
  if (Array.isArray(m.annexures)) {
    m.annexures.forEach((entry, index) => {
      if (entry === null || typeof entry !== 'object') return
      const id = (entry as { id?: unknown }).id
      if (typeof id === 'string' && !listOrder.has(id)) listOrder.set(id, index)
    })
  }
  const rankOf = (id: string | null): number => (id === null ? -1 : listOrder.get(id) ?? -1)

  return kept.slice().sort((a, b) => {
    const byRule = (warningOrder.get(a.id) ?? 0) - (warningOrder.get(b.id) ?? 0)
    if (byRule !== 0) return byRule
    const leftRank = rankOf(a.annexureId)
    const rightRank = rankOf(b.annexureId)
    if (leftRank !== rightRank) return leftRank - rightRank
    const left = a.annexureId ?? ''
    const right = b.annexureId ?? ''
    if (left !== right) return left < right ? -1 : 1
    if (a.key === b.key) return 0
    return a.key < b.key ? -1 : 1
  })
}

/** The rules in force for the court of a template, from a library the caller read. */
export const rulesFor = (library: AnnexureRuleLibrary, template: { id: string }): readonly AnnexureRuleSetting[] =>
  courtRuleSettings(library, template.id)

/** Kept so a caller never builds a warning by hand: the key of a warning. */
export const warningKey = (id: string, annexureId: string | null, detail: string | number | null): string =>
  `${id}|${annexureId ?? '-'}|${detail === null ? '' : String(detail)}`

export type { AnnexureWarning }
