// Word choices and confirmed spellings for the people of a case. Pure; stored beside the case record.
import { isIsoDateTime } from './drafts'
import { foldName } from './caseNameForms'
import type { CaseRecord } from './caseTypes'
import type { PaperLeaves } from './caseNameDecisions'
import type { IsoDateTime } from './types'

export type WordChoice = 'hide' | 'ask'
export interface WordChoiceMark { choice: WordChoice; at: IsoDateTime }
/** The advocate went through this person's spellings, under the name (folded) the person had then. `seen`: the proposed
 *  spellings (folded) that were on screen, so one that turns up later asks for a new check. */
export interface SpellingsMark { at: IsoDateTime; name: string; seen?: string[] }
export interface PersonNameChoices { words: Record<string, WordChoiceMark>; confirmedAliases: string[]; checked?: SpellingsMark }
export interface CaseNameChoices {
  caseId: string
  people: Record<string, PersonNameChoices>
  papers?: Record<string, PaperLeaves>
}

const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const hasOwn = (value: object, key: string): boolean => Object.prototype.hasOwnProperty.call(value, key)

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/** A plain object whose own keys may be any word or id, '__proto__' included. */
const dictOf = <T>(entries: Iterable<readonly [string, T]>): Record<string, T> =>
  Object.fromEntries([...entries].sort(([a], [b]) => byText(a, b)))

const ITEM_KEYS: readonly string[] = ['caseId', 'people', 'papers']
const PERSON_KEYS: readonly string[] = ['words', 'confirmedAliases', 'checked']
const MARK_KEYS: readonly string[] = ['choice', 'at']

const textOf = (value: unknown): string => {
  if (value === undefined) return 'undefined'
  try {
    const text = JSON.stringify(value)
    return text === undefined ? String(value) : text
  } catch {
    return String(value)
  }
}

// Fields other than the known ones are carried as they came. A field held on both sides with different
// values settles the same way whichever side is given first.
const mergeExtra = (
  left: Record<string, unknown>,
  right: Record<string, unknown>,
  known: readonly string[],
): Record<string, unknown> => {
  const entries = new Map<string, unknown>()
  for (const source of [left, right]) {
    for (const key of Object.keys(source)) {
      if (known.includes(key)) continue
      if (!entries.has(key)) { entries.set(key, source[key]); continue }
      if (textOf(source[key]) > textOf(entries.get(key))) entries.set(key, source[key])
    }
  }
  return dictOf(entries)
}

const MAX_TIME = '9999-12-31T23:59:59.999Z'
const MAX_MS = Date.parse(MAX_TIME)
const CLOCK_SKEW_MS = 5 * 60 * 1000

const isTime = (value: unknown): value is IsoDateTime => {
  if (typeof value !== 'string' || !isIsoDateTime(value)) return false
  return !Number.isNaN(Date.parse(value))
}

const readMark = (value: unknown): WordChoiceMark | null => {
  if (!isPlain(value)) return null
  if (!hasOwn(value, 'choice') || !hasOwn(value, 'at')) return null
  const choice = value.choice
  const at = value.at
  if (choice !== 'hide' && choice !== 'ask') return null
  if (!isTime(at)) return null
  return { ...value, choice, at } as unknown as WordChoiceMark
}

const withMarkExtras = (primary: WordChoiceMark, other: WordChoiceMark): WordChoiceMark => ({
  ...mergeExtra(
    primary as unknown as Record<string, unknown>,
    other as unknown as Record<string, unknown>,
    MARK_KEYS,
  ),
  choice: primary.choice,
  at: primary.at,
}) as unknown as WordChoiceMark

// A later instant wins and a tie is hide. An ask stamped far ahead of this clock never beats a hide.
const pickMark = (x: WordChoiceMark, y: WordChoiceMark, now = Date.now()): WordChoiceMark => {
  const tx = Date.parse(x.at)
  const ty = Date.parse(y.at)
  let primary: WordChoiceMark
  let other: WordChoiceMark
  if (tx > ty) { primary = x; other = y }
  else if (ty > tx) { primary = y; other = x }
  else if (x.choice === 'hide') { primary = x; other = y }
  else if (y.choice === 'hide') { primary = y; other = x }
  else if (x.at >= y.at) { primary = x; other = y }
  else { primary = y; other = x }
  if (primary.choice === 'ask' && Date.parse(primary.at) > now + CLOCK_SKEW_MS && other.choice === 'hide') {
    return withMarkExtras(other, primary)
  }
  return withMarkExtras(primary, other)
}

const readChecked = (value: unknown): SpellingsMark | null => {
  if (!isPlain(value) || !hasOwn(value, 'at') || !hasOwn(value, 'name')) return null
  if (!isTime(value.at) || typeof value.name !== 'string' || value.name === '') return null
  const { seen: rawSeen, ...rest } = value
  const seen = Array.isArray(rawSeen) ? rawSeen.filter((one): one is string => typeof one === 'string' && one !== '') : null
  return { ...rest, at: value.at, name: value.name, ...(seen === null ? {} : { seen }) }
}

/** Two devices: the later check wins. At the same instant the choice does not depend on which side is given first. */
const pickChecked = (x: SpellingsMark | undefined, y: SpellingsMark | undefined): SpellingsMark | undefined => {
  if (x === undefined || y === undefined) return x ?? y
  const apart = Date.parse(x.at) - Date.parse(y.at)
  if (apart !== 0) return apart > 0 ? x : y
  return textOf(x) >= textOf(y) ? x : y
}

const readPerson = (value: unknown): PersonNameChoices | null => {
  if (!isPlain(value)) return null
  if (!hasOwn(value, 'words') || !isPlain(value.words)) return null
  const rawWords = value.words
  const words = new Map<string, WordChoiceMark>()
  for (const rawKey of Object.keys(rawWords)) {
    const mark = readMark(rawWords[rawKey])
    if (mark === null) continue
    const word = foldName(rawKey)
    if (word === '') continue
    const seen = words.get(word)
    words.set(word, seen === undefined ? mark : pickMark(seen, mark))
  }
  const rawAliases = hasOwn(value, 'confirmedAliases') ? value.confirmedAliases : []
  const confirmedAliases: string[] = []
  if (Array.isArray(rawAliases)) {
    for (const alias of rawAliases) {
      if (typeof alias === 'string' && alias.trim() !== '' && !confirmedAliases.includes(alias)) {
        confirmedAliases.push(alias)
      }
    }
  }
  // A damaged list of spellings reads as an empty one, so the person's word choices are still kept.
  const { checked: rawChecked, ...rest } = value
  const checked = readChecked(rawChecked)
  return { ...rest, words: dictOf(words), confirmedAliases, ...(checked === null ? {} : { checked }) } as unknown as PersonNameChoices
}

const readLeaves = (value: unknown): PaperLeaves | null => {
  if (!isPlain(value)) return null
  const leaves = new Map<string, string[]>()
  for (const word of Object.keys(value)) {
    if (word === '') continue
    const keys = value[word]
    if (!Array.isArray(keys)) continue
    const good = keys.filter((key): key is string => typeof key === 'string')
    const seen = new Set([...good, ...(leaves.get(word) ?? [])])
    leaves.set(word, [...seen].sort((a, b) => byText(a, b)))
  }
  return dictOf(leaves)
}

const readPapers = (value: unknown): Record<string, PaperLeaves> => {
  const papers = new Map<string, PaperLeaves>()
  if (!isPlain(value)) return dictOf(papers)
  for (const matterId of Object.keys(value)) {
    if (matterId.trim() === '') continue
    const leaves = readLeaves(value[matterId])
    if (leaves !== null) papers.set(matterId, leaves)
  }
  return dictOf(papers)
}

/** The item when its case id and people table can be read, else null. A damaged mark, person or paper is
 *  dropped on its own, so one bad entry never empties the whole item; other keys are kept as they came. */
export const readNameChoices = (value: unknown): CaseNameChoices | null => {
  try {
    if (!isPlain(value)) return null
    if (!hasOwn(value, 'caseId') || typeof value.caseId !== 'string' || value.caseId.trim() === '') return null
    if (!hasOwn(value, 'people') || !isPlain(value.people)) return null
    const rawPeople = value.people
    const people = new Map<string, PersonNameChoices>()
    for (const id of Object.keys(rawPeople)) {
      if (id === '') continue
      const person = readPerson(rawPeople[id])
      if (person !== null) people.set(id, person)
    }
    const item = { ...value, caseId: value.caseId, people: dictOf(people) } as Record<string, unknown>
    if (hasOwn(value, 'papers')) {
      if (isPlain(value.papers)) item.papers = readPapers(value.papers)
      else delete item.papers
    }
    return item as unknown as CaseNameChoices
  } catch {
    return null
  }
}

export const emptyNameChoices = (caseId: string): CaseNameChoices => ({ caseId, people: {} })

const copyItem = (item: CaseNameChoices): CaseNameChoices =>
  JSON.parse(JSON.stringify(item)) as CaseNameChoices

const personOfItem = (item: CaseNameChoices, personId: string): PersonNameChoices | undefined => {
  if (!hasOwn(item.people, personId)) return undefined
  return item.people[personId]
}

/** A lost, empty or unreadable item leaves every word as 'ask', never as 'hide' and never as nothing to hide. */
export const wordChoiceOf = (
  item: CaseNameChoices | null | undefined,
  personId: string,
  word: string,
): WordChoice => {
  const read = readNameChoices(item)
  if (read === null || typeof personId !== 'string' || typeof word !== 'string') return 'ask'
  const person = personOfItem(read, personId)
  if (person === undefined) return 'ask'
  const key = foldName(word)
  if (key === '' || !hasOwn(person.words, key)) return 'ask'
  return person.words[key]!.choice
}

/** The given time when it is later than the old one, else the millisecond just after the old one, never past
 *  the last four-digit year. Same rule as casePapers.ts laterThan: a stored future stamp is kept, no clock is read. */
const laterThan = (at: string, old: string | undefined): string => {
  if (old === undefined) return at
  const past = Date.parse(old)
  if (Number.isNaN(past)) return at
  if (Date.parse(at) > past) return at
  const next = Math.min(past + 1, MAX_MS)
  if (next === MAX_MS) return MAX_TIME
  return new Date(next).toISOString()
}

const baseFor = (item: CaseNameChoices | null | undefined, caseId: string | undefined): CaseNameChoices => {
  const read = readNameChoices(item)
  if (read !== null && caseId !== undefined && caseId !== read.caseId) {
    throw new TypeError('The item is of another case')
  }
  const id = read?.caseId ?? caseId
  if (typeof id !== 'string' || id.trim() === '') throw new TypeError('A word choice needs a case id')
  return read ?? emptyNameChoices(id)
}

const withPerson = (
  item: CaseNameChoices,
  personId: string,
  change: (person: PersonNameChoices) => PersonNameChoices,
): CaseNameChoices => {
  const current = personOfItem(item, personId) ?? { words: {}, confirmedAliases: [] }
  const people = new Map<string, PersonNameChoices>(Object.entries(item.people))
  people.set(personId, change(current))
  return { ...item, people: dictOf(people) }
}

export const withWordChoice = (
  item: CaseNameChoices | null | undefined,
  personId: string,
  word: string,
  choice: WordChoice,
  at: IsoDateTime,
  caseId?: string,
): CaseNameChoices => {
  if (choice !== 'hide' && choice !== 'ask') throw new TypeError('A word choice is hide or ask')
  if (!isTime(at)) throw new TypeError('A word choice needs a valid time')
  if (typeof personId !== 'string' || personId === '') throw new TypeError('A word choice needs a person id')
  const folded = typeof word === 'string' ? foldName(word) : ''
  if (folded === '') throw new TypeError('A word choice needs a word')
  const base = baseFor(item, caseId)
  return withPerson(base, personId, (person) => {
    const old = hasOwn(person.words, folded) ? person.words[folded] : undefined
    const words = new Map<string, WordChoiceMark>(Object.entries(person.words))
    const kept = old === undefined
      ? {}
      : mergeExtra(old as unknown as Record<string, unknown>, {}, MARK_KEYS)
    words.set(folded, { ...kept, choice, at: laterThan(at, old?.at) } as unknown as WordChoiceMark)
    return { ...person, words: dictOf(words) }
  })
}

export const withConfirmedAlias = (
  item: CaseNameChoices | null | undefined,
  personId: string,
  alias: string,
  caseId?: string,
): CaseNameChoices => {
  if (typeof personId !== 'string' || personId === '') throw new TypeError('A confirmed alias needs a person id')
  if (typeof alias !== 'string') throw new TypeError('A confirmed alias is a string')
  const base = baseFor(item, caseId)
  if (alias.trim() === '') return base
  return withPerson(base, personId, (person) => ({
    ...person,
    confirmedAliases: person.confirmedAliases.includes(alias)
      ? person.confirmedAliases
      : [...person.confirmedAliases, alias],
  }))
}

/** Marks the person's spellings as checked under the name the person has now. */
export const withSpellingsChecked = (
  item: CaseNameChoices | null | undefined,
  person: { id: string; name: string },
  at: IsoDateTime,
  caseId?: string,
  seen?: readonly string[],
): CaseNameChoices => {
  if (!isTime(at)) throw new TypeError('A check needs a valid time')
  if (typeof person.id !== 'string' || person.id === '') throw new TypeError('A check needs a person id')
  const name = typeof person.name === 'string' ? foldName(person.name) : ''
  if (name === '') throw new TypeError('A check needs a name')
  const words = seen === undefined ? {} : { seen: [...new Set(seen.map(foldName).filter((one) => one !== ''))].sort(byText) }
  return withPerson(baseFor(item, caseId), person.id, (held) =>
    ({ ...held, checked: { at: laterThan(at, held.checked?.at), name, ...words } }))
}

/** True while the spellings were checked under this very name: a person renamed since is to be checked again. `shown`:
 *  the spellings proposed now; one that was not seen at the check asks for a new one. */
export const spellingsChecked = (
  item: CaseNameChoices | null | undefined,
  person: { id: string; name: string },
  shown: readonly string[] = [],
): boolean => {
  const read = readNameChoices(item)
  const checked = read === null ? undefined : personOfItem(read, person.id)?.checked
  if (checked === undefined || typeof person.name !== 'string' || checked.name !== foldName(person.name)) return false
  const seen = new Set(checked.seen ?? [])
  return shown.every((one) => foldName(one) === '' || seen.has(foldName(one)))
}

/** Two devices: the union of confirmed aliases; for each word the later choice wins, on a tie 'hide'.
 *  Two items of different cases are refused. */
export const mergeNameChoices = (
  a: CaseNameChoices | null | undefined,
  b: CaseNameChoices | null | undefined,
): CaseNameChoices => {
  const left = readNameChoices(a)
  const right = readNameChoices(b)
  if (left !== null && right !== null && left.caseId !== right.caseId) {
    throw new TypeError('Two word-choice items of different cases are not merged')
  }
  const caseId = left?.caseId ?? right?.caseId
  if (caseId === undefined) throw new TypeError('A word-choice merge needs a case id')
  const ids = new Set([...Object.keys(left?.people ?? {}), ...Object.keys(right?.people ?? {})])
  const people = new Map<string, PersonNameChoices>()
  for (const id of ids) {
    const one = left === null ? undefined : personOfItem(left, id)
    const two = right === null ? undefined : personOfItem(right, id)
    const aliases: string[] = []
    for (const alias of [...(one?.confirmedAliases ?? []), ...(two?.confirmedAliases ?? [])]) {
      if (alias.trim() !== '' && !aliases.includes(alias)) aliases.push(alias)
    }
    const words = new Map<string, WordChoiceMark>()
    const wordKeys = new Set([...Object.keys(one?.words ?? {}), ...Object.keys(two?.words ?? {})])
    for (const word of wordKeys) {
      const x = one !== undefined && hasOwn(one.words, word) ? one.words[word] : undefined
      const y = two !== undefined && hasOwn(two.words, word) ? two.words[word] : undefined
      if (x === undefined && y !== undefined) words.set(word, { ...y })
      else if (y === undefined && x !== undefined) words.set(word, { ...x })
      else if (x !== undefined && y !== undefined) words.set(word, pickMark(x, y))
    }
    const extras = mergeExtra(
      (one ?? {}) as unknown as Record<string, unknown>,
      (two ?? {}) as unknown as Record<string, unknown>,
      PERSON_KEYS,
    )
    const checked = pickChecked(one?.checked, two?.checked)
    people.set(id, { ...extras, words: dictOf(words), confirmedAliases: aliases, ...(checked === undefined ? {} : { checked }) } as unknown as PersonNameChoices)
  }
  const extras = mergeExtra(
    (left ?? {}) as unknown as Record<string, unknown>,
    (right ?? {}) as unknown as Record<string, unknown>,
    ITEM_KEYS,
  )
  const merged = { ...extras, caseId, people: dictOf(people) } as unknown as CaseNameChoices
  if (left?.papers !== undefined || right?.papers !== undefined) {
    merged.papers = mergePapers(left?.papers, right?.papers)
  }
  return merged
}

const mergePapers = (
  a: Record<string, PaperLeaves> | undefined,
  b: Record<string, PaperLeaves> | undefined,
): Record<string, PaperLeaves> => {
  const out = new Map<string, PaperLeaves>()
  const matterIds = new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])
  for (const matterId of matterIds) {
    const left = a !== undefined && hasOwn(a, matterId) ? a[matterId]! : {}
    const right = b !== undefined && hasOwn(b, matterId) ? b[matterId]! : {}
    const leaves = new Map<string, string[]>()
    const words = new Set([...Object.keys(left), ...Object.keys(right)])
    for (const word of words) {
      const lk = hasOwn(left, word) ? left[word] ?? [] : []
      const rk = hasOwn(right, word) ? right[word] ?? [] : []
      const keys = [...new Set([...lk, ...rk])].sort((x, y) => byText(x, y))
      leaves.set(word, keys)
    }
    out.set(matterId, dictOf(leaves))
  }
  return dictOf(out)
}

/** The confirmed spellings joined into each person's existing aliases: the existing order stays, new ones go
 *  after. No key is added or removed. */
export const withConfirmedAliases = (record: CaseRecord, choices: CaseNameChoices | null | undefined): CaseRecord => {
  const read = readNameChoices(choices)
  if (read !== null && read.caseId !== record.id) throw new TypeError('The item is of another case than the record')
  if (read === null || record.deleted) return record
  let changed = false
  const people = record.people.map((person) => {
    const confirmed = personOfItem(read, person.id)?.confirmedAliases ?? []
    const missing = confirmed.filter(
      (alias) => alias.trim() !== '' && alias !== person.name && !person.aliases.includes(alias),
    )
    if (missing.length === 0) return person
    changed = true
    return { ...person, aliases: [...person.aliases, ...missing] }
  })
  return changed ? { ...record, people } : record
}

/** A deleted case empties its item; a live one keeps what is stored. An item of another case is refused. */
export const nameChoicesOfRecord = (
  record: CaseRecord,
  item: CaseNameChoices | null | undefined,
): CaseNameChoices => {
  const read = readNameChoices(item)
  if (read !== null && read.caseId !== record.id) throw new TypeError('The item is of another case than the record')
  // A deleted case empties its item, whatever the item held.
  if (record.deleted) return emptyNameChoices(record.id)
  return read ?? emptyNameChoices(record.id)
}

export { copyItem }
