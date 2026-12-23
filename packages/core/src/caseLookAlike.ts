// C3a-2: items that look the same. It only points; it never merges. Comparison form: compareForm of masking.ts.
import type { CaseRecord, EntryContent, EntryState } from './caseTypes'
import { entryState } from './caseState'
import { compareForm } from './masking'

/** The comparison key of one content: kind plus the words, or for a date the date and its event. */
const keyOf = (content: EntryContent): string => {
  if (content.kind === 'date') return `date\u0000${content.date ?? ''}\u0000${compareForm(content.text)}`
  return `${content.kind}\u0000${compareForm(content.text)}`
}

/** The readable contents of an entry in force. An unreadable entry has none. */
const contentsOf = (state: EntryState): EntryContent[] => {
  if (state.kind === 'unreadable') return []
  if (state.kind === 'conflict') return state.versions.map((version) => version.content)
  return [state.version.content]
}

const sortedIds = (ids: Iterable<string>): string[] => [...new Set(ids)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))

/** The ids of the readable entries of the same kind with the same words, or for a date the same date and event. */
export const lookAlikesOf = (content: EntryContent, record: CaseRecord): string[] => {
  const key = keyOf(content)
  const found: string[] = []
  for (const entry of record.entries) {
    const state = entryState(entry)
    if (contentsOf(state).some((held) => keyOf(held) === key)) found.push(entry.id)
  }
  return sortedIds(found)
}

/** Every pair in the record, each once, smaller id first. Run after a merge. Withdrawn entries are left out. */
export const lookAlikePairs = (record: CaseRecord): [string, string][] => {
  const groups = new Map<string, Set<string>>()
  for (const entry of record.entries) {
    const state = entryState(entry)
    if (state.kind === 'withdrawn' || state.kind === 'unreadable') continue
    for (const content of contentsOf(state)) {
      const key = keyOf(content)
      const ids = groups.get(key)
      if (ids === undefined) groups.set(key, new Set([entry.id]))
      else ids.add(entry.id)
    }
  }
  const pairs = new Map<string, [string, string]>()
  for (const ids of groups.values()) {
    const list = sortedIds(ids)
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const pair: [string, string] = [list[i]!, list[j]!]
        pairs.set(`${pair[0]}\u0000${pair[1]}`, pair)
      }
    }
  }
  return [...pairs.values()].sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)
    : a[0] < b[0] ? -1 : 1))
}
