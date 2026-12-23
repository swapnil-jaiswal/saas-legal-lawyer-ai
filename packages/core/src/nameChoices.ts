// Word choices and confirmed spellings for the people of a case. Pure; stored beside the case record.
import { isIsoDateTime } from './drafts'
import type { CaseRecord } from './caseTypes'
import type { IsoDateTime } from './types'

export type WordChoice = 'hide' | 'ask'
export interface WordChoiceMark { choice: WordChoice; at: IsoDateTime }
export interface PersonNameChoices { words: Record<string, WordChoiceMark>; confirmedAliases: string[] }
export interface CaseNameChoices { caseId: string; people: Record<string, PersonNameChoices> }

const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isMark = (value: unknown): value is WordChoiceMark => {
  if (!isPlain(value)) return false
  const keys = Object.keys(value)
  if (keys.length !== 2 || !keys.includes('choice') || !keys.includes('at')) return false
  return (value.choice === 'hide' || value.choice === 'ask') && isIsoDateTime(value.at)
}

const isPerson = (value: unknown): value is PersonNameChoices => {
  if (!isPlain(value)) return false
  const keys = Object.keys(value)
  if (keys.length !== 2 || !keys.includes('words') || !keys.includes('confirmedAliases')) return false
  if (!isPlain(value.words) || !Object.values(value.words).every(isMark)) return false
  return Array.isArray(value.confirmedAliases) && value.confirmedAliases.every((one) => typeof one === 'string')
}

/** The item when every field has its shape, else null (an unreadable item is read as every word 'ask'). */
export const readNameChoices = (value: unknown): CaseNameChoices | null => {
  try {
    if (!isPlain(value)) return null
    const keys = Object.keys(value)
    if (keys.length !== 2 || !keys.includes('caseId') || !keys.includes('people')) return null
    if (typeof value.caseId !== 'string' || value.caseId.trim() === '') return null
    if (!isPlain(value.people)) return null
    for (const person of Object.values(value.people)) {
      if (!isPerson(person)) return null
    }
    return value as unknown as CaseNameChoices
  } catch {
    return null
  }
}

export const emptyNameChoices = (caseId: string): CaseNameChoices => ({ caseId, people: {} })

const copyItem = (item: CaseNameChoices): CaseNameChoices =>
  JSON.parse(JSON.stringify(item)) as CaseNameChoices

/** A lost, empty or unreadable item leaves every word as 'ask', never as 'hide' and never as nothing to hide. */
export const wordChoiceOf = (
  item: CaseNameChoices | null | undefined,
  personId: string,
  word: string,
): WordChoice => {
  const read = readNameChoices(item)
  return read?.people[personId]?.words[word]?.choice ?? 'ask'
}

/** The given time when it is later than the old one, else the millisecond just after the old one. Same rule as
 *  casePapers.ts laterThan and useCaseRegister.ts laterAt: a stored future stamp is kept, and no clock is read. */
const laterThan = (at: string, old: string | undefined): string => {
  if (old === undefined || at > old) return at
  const past = Date.parse(old)
  return Number.isNaN(past) ? at : new Date(past + 1).toISOString()
}

const withPerson = (
  item: CaseNameChoices,
  personId: string,
  change: (person: PersonNameChoices) => PersonNameChoices,
): CaseNameChoices => {
  const current = item.people[personId] ?? { words: {}, confirmedAliases: [] }
  return { caseId: item.caseId, people: { ...item.people, [personId]: change(current) } }
}

export const withWordChoice = (
  item: CaseNameChoices | null | undefined,
  personId: string,
  word: string,
  choice: WordChoice,
  at: IsoDateTime,
): CaseNameChoices => {
  const base = readNameChoices(item) ?? emptyNameChoices(item?.caseId ?? '')
  return withPerson(base, personId, (person) => {
    const old = person.words[word]?.at
    const words = { ...person.words, [word]: { choice, at: laterThan(at, old) } }
    return { ...person, words }
  })
}

export const withConfirmedAlias = (
  item: CaseNameChoices | null | undefined,
  personId: string,
  alias: string,
): CaseNameChoices => {
  const base = readNameChoices(item) ?? emptyNameChoices(item?.caseId ?? '')
  return withPerson(base, personId, (person) => ({
    ...person,
    confirmedAliases: person.confirmedAliases.includes(alias)
      ? person.confirmedAliases
      : [...person.confirmedAliases, alias].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
  }))
}

const sorted = <T>(map: Record<string, T>): Record<string, T> =>
  Object.fromEntries(Object.keys(map).sort().map((key) => [key, map[key] as T]))

/** Two devices: the union of confirmed aliases; for each word the later choice wins, on a tie 'hide'. */
export const mergeNameChoices = (
  a: CaseNameChoices | null | undefined,
  b: CaseNameChoices | null | undefined,
): CaseNameChoices => {
  const left = readNameChoices(a)
  const right = readNameChoices(b)
  const caseId = left?.caseId ?? right?.caseId ?? ''
  const ids = new Set([...Object.keys(left?.people ?? {}), ...Object.keys(right?.people ?? {})])
  const people: Record<string, PersonNameChoices> = {}
  for (const id of [...ids].sort()) {
    const one = left?.people[id]
    const two = right?.people[id]
    const aliases = [...new Set([...(one?.confirmedAliases ?? []), ...(two?.confirmedAliases ?? [])])]
      .sort((x, y) => (x < y ? -1 : x > y ? 1 : 0))
    const words: Record<string, WordChoiceMark> = {}
    const wordKeys = new Set([...Object.keys(one?.words ?? {}), ...Object.keys(two?.words ?? {})])
    for (const word of wordKeys) {
      const x = one?.words[word]
      const y = two?.words[word]
      if (x === undefined) words[word] = { ...y as WordChoiceMark }
      else if (y === undefined) words[word] = { ...x }
      else if (x.at > y.at) words[word] = { ...x }
      else if (y.at > x.at) words[word] = { ...y }
      else words[word] = { choice: x.choice === 'hide' || y.choice === 'hide' ? 'hide' : 'ask', at: x.at }
    }
    people[id] = { words: sorted(words), confirmedAliases: aliases }
  }
  return { caseId, people }
}

/** The confirmed spellings joined into each person's existing aliases. No key is added or removed. */
export const withConfirmedAliases = (record: CaseRecord, choices: CaseNameChoices | null | undefined): CaseRecord => {
  const read = readNameChoices(choices)
  if (read === null || record.deleted) return record
  let changed = false
  const people = record.people.map((person) => {
    const confirmed = read.people[person.id]?.confirmedAliases ?? []
    const missing = confirmed.filter((alias) => alias !== person.name && !person.aliases.includes(alias))
    if (missing.length === 0) return person
    changed = true
    return { ...person, aliases: [...person.aliases, ...missing].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)) }
  })
  return changed ? { ...record, people } : record
}

/** A deleted case empties its item; a live one keeps what is stored. */
export const nameChoicesOfRecord = (
  record: CaseRecord,
  item: CaseNameChoices | null | undefined,
): CaseNameChoices => {
  if (record.deleted) return emptyNameChoices(record.id)
  return readNameChoices(item) ?? emptyNameChoices(record.id)
}

export { copyItem }
