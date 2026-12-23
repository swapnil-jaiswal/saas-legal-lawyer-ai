// C2a-2: two copies of one case into one. Pure; no clock, no limit. Contract: caseTypes.ts, decisions 3 to 5.
import { CASE_ENTRIES_MAX, CASE_VERSIONS_MAX } from './caseTypes'
import type { CaseEntry, CasePaper, CasePerson, CaseRecord, Stamped } from './caseTypes'

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

// JSON with every object's keys sorted, as caseState.ts does, so equal data gives equal text. Lists are sorted too
// only when their order is not data (sameCaseRecord); the merge keeps list order fixed by sorting by id instead.
const canonicalJson = (value: unknown, sortLists: boolean): string => {
  if (Array.isArray(value)) {
    const items = value.map((item) => canonicalJson(item, sortLists))
    return `[${(sortLists ? items.sort(compareText) : items).join(',')}]`
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>
    // An undefined value is not stored (asStored drops it), so it is not part of a record's text either.
    const keys = Object.keys(record).filter((key) => record[key] !== undefined).sort(compareText)
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key], sortLists)}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

// The id of a stored item, or '' for a damaged one, so that it still has a place in the order.
const idOf = (value: unknown): string => {
  const id = value !== null && typeof value === 'object' ? (value as { id?: unknown }).id : undefined
  return typeof id === 'string' ? id : ''
}

// What the stored shape holds: no key whose value is undefined and no undefined list item (it becomes null), so a
// kept item equals its own JSON round trip whatever the order the two sides were merged in.
const clean = <T>(value: T): T => {
  if (value === undefined) return null as T
  return JSON.parse(JSON.stringify(value)) as T
}

// Every distinct item of the lists, once, sorted by id and then by its text. An item that only one side holds is kept
// as received, damaged or not and two items with one id but different text are both kept.
const unionOf = <T>(lists: readonly (readonly T[])[]): T[] => {
  const seen = new Map<string, T>()
  for (const list of lists) {
    for (const item of list) {
      const kept = clean(item)
      const text = canonicalJson(kept, false)
      if (!seen.has(text)) seen.set(text, kept)
    }
  }
  return [...seen]
    .sort(([textA, itemA], [textB, itemB]) => compareText(idOf(itemA), idOf(itemB)) || compareText(textA, textB))
    .map(([, item]) => item)
}

const groupBy = <T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> => {
  const groups = new Map<string, T[]>()
  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item])
  return groups
}

// The later stamp wins: ISO text sorts by time, then the greater device, then the greater value (caseTypes.ts, decision 4).
const stampOrder = (a: Stamped<string>, b: Stamped<string>): number =>
  compareText(a.at, b.at) || compareText(a.device, b.device) || compareText(a.value, b.value)

const latest = <T extends Stamped<string>>(stamps: readonly T[]): T => stamps.reduce((best, one) => (stampOrder(one, best) > 0 ? one : best))

const mergeEntries = (a: readonly CaseEntry[], b: readonly CaseEntry[]): CaseEntry[] => {
  const groups = groupBy([...a, ...b], (entry) => entry.id)
  return [...groups.keys()].sort(compareText).map((id) => ({ id, versions: unionOf((groups.get(id) ?? []).map((entry) => entry.versions)) }))
}

// One person id, one row. The name is the greater of the names and every other name becomes an alias, so no spelling
// is lost. A party beats a word, so a name never drops from the parties on one device's say-so.
const mergePeople = (a: readonly CasePerson[], b: readonly CasePerson[]): CasePerson[] => {
  const groups = groupBy([...a, ...b], (person) => person.id)
  return [...groups.keys()].sort(compareText).map((id) => {
    const same = groups.get(id) ?? []
    const name = same.map((person) => person.name).reduce((best, one) => (compareText(one, best) > 0 ? one : best))
    const aliases = [...new Set([...same.flatMap((person) => person.aliases), ...same.map((person) => person.name)])]
      .filter((alias) => alias !== name)
      .sort(compareText)
    const kind = same.some((person) => person.kind === 'party') ? 'party' : 'word'
    return { id, name, aliases, kind, hide: unionOf(same.map((person) => person.hide)) }
  })
}

const mergePapers = (a: readonly CasePaper[], b: readonly CasePaper[]): CasePaper[] => {
  const groups = groupBy([...a, ...b], (paper) => paper.draftId)
  return [...groups.keys()].sort(compareText).map((draftId) => {
    const same = groups.get(draftId) ?? []
    // An undefined purpose is the contract's null: it names no purpose, and a stored paper keeps the null.
    const purposes = same.map((paper) => paper.purpose)
      .filter((purpose): purpose is Stamped<string> => purpose !== null && purpose !== undefined)
    return {
      draftId,
      title: latest(same.map((paper) => paper.title)),
      purpose: purposes.length > 0 ? latest(purposes) : null,
      filed: unionOf(same.map((paper) => paper.filed)),
    }
  })
}

/** Union of entries, versions, people, papers and changes by id, each list in id order, so the result is the same in
 *  any order and merging twice changes nothing. The same version id with different content: both are kept, ordered by
 *  their sorted-key JSON. Throws TypeError when the ids of the two cases differ. */
export const mergeCaseRecords = (a: CaseRecord, b: CaseRecord): CaseRecord => {
  if (a.id !== b.id) throw new TypeError('The two copies are not of one case')
  const name = clean(latest([a.name, b.name]))
  // A deleted case stays deleted and holds no words; its name keeps only the later stamp, with no value.
  if (a.deleted || b.deleted) {
    return { schemaVersion: 1, id: a.id, name: { value: '', at: name.at, device: name.device }, people: [], entries: [], papers: [], deleted: true }
  }
  return {
    schemaVersion: 1,
    id: a.id,
    name,
    people: mergePeople(a.people, b.people),
    entries: mergeEntries(a.entries, b.entries),
    papers: mergePapers(a.papers, b.papers),
    deleted: false,
  }
}
/** Same data whatever the order of keys and lists: nothing to write or upload. */
export const sameCaseRecord = (a: CaseRecord, b: CaseRecord): boolean => canonicalJson(a, true) === canonicalJson(b, true)
export interface CaseOverLimit { entries: number; longest: number }
/** The counts when the case is past CASE_ENTRIES_MAX or an entry is past CASE_VERSIONS_MAX, else null. */
export const caseOverLimit = (record: CaseRecord): CaseOverLimit | null => {
  const longest = record.entries.reduce((most, entry) => Math.max(most, entry.versions.length), 0)
  return record.entries.length > CASE_ENTRIES_MAX || longest > CASE_VERSIONS_MAX ? { entries: record.entries.length, longest } : null
}
