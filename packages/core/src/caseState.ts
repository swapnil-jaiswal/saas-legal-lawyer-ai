// C2a-1: reading stored versions. Pure, never throws on damaged data. Contract: caseTypes.ts.
import type { CaseEntry, CaseRecord, CaseVersion, Change, EntryContent, EntryState, EntrySource, Standing } from './caseTypes'
import { isIsoDate, isIsoDateTime } from './drafts'

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const hasExactKeys = (value: Record<string, unknown>, keys: readonly string[]): boolean => {
  const actual = Object.keys(value)
  return actual.length === keys.length && keys.every((key) => Object.prototype.hasOwnProperty.call(value, key))
}

const isString = (value: unknown): value is string => typeof value === 'string'

const isDateOrNull = (value: unknown): boolean => value === null || isIsoDate(value)

const canonicalJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (isPlainObject(value)) {
    const keys = Object.keys(value).sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

const STANDINGS: readonly Standing[] = ['ours', 'admitted', 'other_side_says', 'disputed']
const REASONS: readonly string[] = ['corrected', 'later', 'varied_by_order', 'withdrawn']
const FINALITIES: readonly string[] = ['interim', 'final', 'not_known']
const ORDER_STATES: readonly string[] = ['in_force', 'stayed', 'modified', 'set_aside', 'not_known']

const isStanding = (value: unknown): value is Standing => isString(value) && STANDINGS.includes(value as Standing)

const isBy = (value: unknown, standing: Standing): boolean => {
  if (standing === 'admitted' || standing === 'other_side_says') {
    if (!isPlainObject(value) || !hasExactKeys(value, ['who', 'where'])) return false
    if (!isString(value.who) || !isString(value.where)) return false
    if (value.who.trim() === '') return false
    if (standing === 'admitted' && value.where.trim() === '') return false
    return true
  }
  return value === null
}

const isEntrySource = (value: unknown): value is EntrySource => {
  if (!isPlainObject(value)) return false
  if (value.kind === 'paper') {
    return hasExactKeys(value, ['kind', 'draftId', 'title']) && isString(value.draftId) && isString(value.title)
  }
  if (value.kind === 'typed') {
    return hasExactKeys(value, ['kind', 'document', 'date', 'paragraph', 'page'])
      && isString(value.document) && isDateOrNull(value.date) && isString(value.paragraph) && isString(value.page)
  }
  return false
}

const isEntryContent = (value: unknown): value is EntryContent => {
  if (!isPlainObject(value)) return false
  if (value.kind === 'fact') {
    return hasExactKeys(value, ['kind', 'text', 'asOn']) && isString(value.text) && isDateOrNull(value.asOn)
  }
  if (value.kind === 'date') {
    return hasExactKeys(value, ['kind', 'text', 'date', 'dateText', 'asOn'])
      && isString(value.text) && isDateOrNull(value.date) && isString(value.dateText) && isDateOrNull(value.asOn)
  }
  if (value.kind === 'order') {
    return hasExactKeys(value, ['kind', 'text', 'court', 'date', 'reference', 'finality', 'state'])
      && isString(value.text) && isString(value.court) && isDateOrNull(value.date) && isString(value.reference)
      && isString(value.finality) && FINALITIES.includes(value.finality)
      && isString(value.state) && ORDER_STATES.includes(value.state)
  }
  return false
}

/** The version when every field is of the contract's shape, else null. Unknown extra keys make it null as well. */
export const readVersion = (value: unknown): CaseVersion | null => {
  try {
    if (!isPlainObject(value)) return null
    if (!hasExactKeys(value, ['id', 'content', 'standing', 'by', 'source', 'reason', 'after', 'approvedAt', 'device'])) return null
    if (!isString(value.id)) return null
    if (!isEntryContent(value.content)) return null
    if (!isStanding(value.standing)) return null
    if (!isBy(value.by, value.standing)) return null
    if (!isEntrySource(value.source)) return null
    if (value.reason !== null && !(isString(value.reason) && REASONS.includes(value.reason))) return null
    if (!Array.isArray(value.after) || !value.after.every((id) => isString(id))) return null
    if (value.reason === null ? value.after.length !== 0 : value.after.length === 0) return null
    if (!isIsoDateTime(value.approvedAt)) return null
    if (!isString(value.device)) return null
    return value as unknown as CaseVersion
  } catch {
    return null
  }
}

const isStampedString = (value: unknown): boolean =>
  isPlainObject(value)
  && hasExactKeys(value, ['value', 'at', 'device'])
  && isString(value.value) && isIsoDateTime(value.at) && isString(value.device)

const isPerson = (value: unknown): boolean => {
  if (!isPlainObject(value)) return false
  if (!hasExactKeys(value, ['id', 'name', 'aliases', 'kind', 'hide'])) return false
  if (!isString(value.id) || !isString(value.name)) return false
  if (!Array.isArray(value.aliases) || !value.aliases.every((alias) => isString(alias))) return false
  if (value.kind !== 'party' && value.kind !== 'word') return false
  return Array.isArray(value.hide)
}

const isPaper = (value: unknown): boolean => {
  if (!isPlainObject(value)) return false
  if (!hasExactKeys(value, ['draftId', 'title', 'purpose', 'filed'])) return false
  if (!isString(value.draftId)) return false
  if (!isStampedString(value.title)) return false
  if (value.purpose !== null && !isStampedString(value.purpose)) return false
  return Array.isArray(value.filed)
}

const isEntry = (value: unknown): boolean => {
  if (!isPlainObject(value)) return false
  if (!hasExactKeys(value, ['id', 'versions'])) return false
  return isString(value.id) && Array.isArray(value.versions)
}

/** A new write needs an id with a non-space character. Records written by an earlier build with an empty or
 *  whitespace id still open through readCaseRecord, so stored data and old backups are not lost. */
export const isNewCaseId = (id: unknown): id is string => isString(id) && id.trim() !== ''

/** The record with its outer shape checked, or null when it is not a case record at all. Versions stay as received.
 *  Any string id opens: the empty-id refusal is for new writes (isNewCaseId), never for data already written. */
export const readCaseRecord = (value: unknown): CaseRecord | null => {
  try {
    if (!isPlainObject(value)) return null
    if (!hasExactKeys(value, ['schemaVersion', 'id', 'name', 'people', 'entries', 'papers', 'deleted'])) return null
    if (value.schemaVersion !== 1) return null
    if (!isString(value.id)) return null
    if (!isStampedString(value.name)) return null
    if (typeof value.deleted !== 'boolean') return null
    if (!Array.isArray(value.people) || !value.people.every(isPerson)) return null
    if (!Array.isArray(value.entries) || !value.entries.every(isEntry)) return null
    if (!Array.isArray(value.papers) || !value.papers.every(isPaper)) return null
    return value as unknown as CaseRecord
  } catch {
    return null
  }
}

/** Same words, dates and particulars: the comparison behind "identical content". */
export const sameContent = (a: EntryContent, b: EntryContent): boolean => {
  try {
    if (!isPlainObject(a) || !isPlainObject(b)) return false
    if (a.kind !== b.kind) return false
    if (a.kind === 'fact') {
      const x = a as Record<string, unknown>
      const y = b as Record<string, unknown>
      return x.text === y.text && x.asOn === y.asOn
    }
    if (a.kind === 'date') {
      const x = a as Record<string, unknown>
      const y = b as Record<string, unknown>
      return x.text === y.text && x.date === y.date && x.dateText === y.dateText && x.asOn === y.asOn
    }
    if (a.kind === 'order') {
      const x = a as Record<string, unknown>
      const y = b as Record<string, unknown>
      return x.text === y.text && x.court === y.court && x.date === y.date && x.reference === y.reference
        && x.finality === y.finality && x.state === y.state
    }
    return false
  } catch {
    return false
  }
}

const byId = <T extends { id: string }>(a: T, b: T): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

const hasCircle = (versions: readonly CaseVersion[]): boolean => {
  const parents = new Map(versions.map((version) => [version.id, version.after]))
  const state = new Map<string, 0 | 1 | 2>()
  const visit = (id: string): boolean => {
    const current = state.get(id) ?? 0
    if (current === 1) return true
    if (current === 2) return false
    state.set(id, 1)
    for (const parent of parents.get(id) ?? []) {
      if (visit(parent)) return true
    }
    state.set(id, 2)
    return false
  }
  for (const version of versions) {
    if (visit(version.id)) return true
  }
  return false
}

/** unreadable: any version unreadable, a parent missing, a circle, an id twice with different content, or no version.
 *  Two versions in force with identical content, standing, by and reason count as one, and two withdrawals as one:
 *  the one with the smaller id is shown. */
export const entryState = (entry: CaseEntry): EntryState => {
  try {
    if (!isPlainObject(entry)) return { kind: 'unreadable' }
    const rawVersions: unknown = (entry as unknown as Record<string, unknown>).versions
    if (!Array.isArray(rawVersions) || rawVersions.length === 0) return { kind: 'unreadable' }
    const read: CaseVersion[] = []
    for (const raw of rawVersions) {
      const version = readVersion(raw)
      if (version === null) return { kind: 'unreadable' }
      read.push(version)
    }
    const unique = new Map<string, CaseVersion>()
    for (const version of read) {
      const held = unique.get(version.id)
      if (held !== undefined) {
        if (canonicalJson(held) !== canonicalJson(version)) return { kind: 'unreadable' }
        continue
      }
      unique.set(version.id, version)
    }
    const versions = [...unique.values()]
    for (const version of versions) {
      for (const parent of version.after) {
        if (!unique.has(parent)) return { kind: 'unreadable' }
      }
    }
    if (hasCircle(versions)) return { kind: 'unreadable' }

    const followed = new Set<string>()
    for (const version of versions) {
      for (const parent of version.after) followed.add(parent)
    }
    const inForce = versions.filter((version) => !followed.has(version.id)).sort(byId)

    if (inForce.length === 1) {
      const only = inForce[0]!
      return only.reason === 'withdrawn' ? { kind: 'withdrawn', version: only } : { kind: 'usable', version: only }
    }

    const withdrawn = inForce.filter((version) => version.reason === 'withdrawn')
    const edits = inForce.filter((version) => version.reason !== 'withdrawn')
    const groups: CaseVersion[] = []
    if (withdrawn.length > 0) groups.push(withdrawn[0]!)
    for (const candidate of edits) {
      const same = groups.find((group) => group.reason !== 'withdrawn'
        && sameContent(group.content, candidate.content)
        && group.standing === candidate.standing
        && canonicalJson(group.by) === canonicalJson(candidate.by)
        && group.reason === candidate.reason)
      if (same === undefined) groups.push(candidate)
    }
    groups.sort(byId)
    if (groups.length === 1) {
      const only = groups[0]!
      return only.reason === 'withdrawn' ? { kind: 'withdrawn', version: only } : { kind: 'usable', version: only }
    }
    return { kind: 'conflict', versions: groups }
  } catch {
    return { kind: 'unreadable' }
  }
}

/** The changes no other change follows, in id order. */
export const changesInForce = <T>(changes: readonly Change<T>[]): Change<T>[] => {
  try {
    if (!Array.isArray(changes)) return []
    const followed = new Set<string>()
    for (const change of changes) {
      if (change === null || typeof change !== 'object' || !Array.isArray(change.after)) continue
      for (const parent of change.after) {
        if (typeof parent === 'string' && parent !== change.id) followed.add(parent)
      }
    }
    const held = new Map<string, Change<T>>()
    for (const change of changes) {
      if (change === null || typeof change !== 'object' || !isString(change.id)) continue
      if (!held.has(change.id)) held.set(change.id, change)
    }
    return [...held.values()].filter((change) => !followed.has(change.id)).sort(byId)
  } catch {
    return []
  }
}
