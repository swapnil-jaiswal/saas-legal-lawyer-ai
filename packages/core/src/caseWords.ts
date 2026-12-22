// C4-2: the one function that writes register words into a paper. Waits for PR 98. No other code may do it.
// Names: every hidden person of the case whose name, alias, surname-only form or Hindi form stands in the words put
// comes along as a hidden word on the paper, with every spelling known of that person, so no paper of the case can
// send a hidden name. masking.ts is imported and never edited; the people list is read through hiddenPeople.
import type { CaseItemLink, CaseMatter, CasePerson, CaseStamp, CaseVersion, EntryContent, EntryKind } from './caseTypes'
import type { ChronologyEntry, Fact, MatterBodyV1, Party } from './matter'
import type { CasePaperState } from './caseTypes'
import { HIDDEN_WORD_DESCRIPTION } from './hiddenWords'
import { buildMaskMapFromParties, compareForm, findUnmasked, mask, visibleNameParts } from './masking'
import { hiddenPeople } from './casePeople'
import { paperStateOf, withPaperState } from './caseMembership'
import { HINDI_COMMON_WORDS } from './hindiOrdinaryWords'

export interface WordsToPut {
  entryId: string; version: CaseVersion
  /** date is allowed for an order: a row of dates with the order's date and text. */
  as: 'fact' | 'date' | 'impugned_order'
  /** The item of the paper whose words are replaced, or null to add a new one. */
  replaces: string | null
}
export interface PutResult { matter: CaseMatter; items: { entryId: string; itemId: string }[]; hiddenAdded: string[] }

const aliasesOf = (person: CasePerson): string[] =>
  (Array.isArray(person.aliases) ? person.aliases : []).filter((raw): raw is string => typeof raw === 'string')

const fold = (text: string): string => text.replace(/\s+/gu, ' ').trim()

// The words of a name as the guard compares them (carried from newPaperParties.ts, the rule of carryParties), so a
// spelling split by a comma or a line end is found in the text.
const LOOSE_JOINER = '[\\u200b-\\u200d\\u2060\\ufeff\\u00ad]*'
const LOOSE_SEPARATOR = '[^\\p{L}\\p{N}]+'
const escapeForRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
const guardWords = (name: string): string[] =>
  name.normalize('NFC').replace(/[\u200c-\u200d\u2060\u00ad]/gu, '')
    .replace(/['\u2018\u2019\u02bc`\u00b4]/gu, "'")
    .replace(/[\s\u00a0._/\-\u200b\ufeff]+/gu, ' ').trim().split(' ').filter((word) => word !== '')

/** The spellings of one name that stand in a text with any non-letter run or joiner between its words and that the
 *  masker left in place. */
const missedSpellings = (text: string, masked: string, name: string): string[] => {
  const words = guardWords(name)
  if (words.length === 0) return []
  const body = words.map((word) => Array.from(word).map(escapeForRegExp).join(LOOSE_JOINER)).join(LOOSE_SEPARATOR)
  const pattern = new RegExp(`(?<![\\p{L}\\p{M}])${body}(?![\\p{L}\\p{M}])`, 'giu')
  return [...text.matchAll(pattern)].filter((match) => masked.includes(match[0]))
    .map((match) => match[0].replace(/\s+/gu, ' ').trim())
}

const partyShapeOf = (person: CasePerson): Party =>
  ({ id: person.id, role: 'other_person', order: 0, name: person.name, aliases: aliasesOf(person), description: '' })

const ownKeysOf = (person: CasePerson): string[] => {
  const keys: string[] = []
  for (const raw of [person.name, ...aliasesOf(person)]) {
    const key = compareForm(typeof raw === 'string' ? raw : '')
    if (key !== '' && !keys.includes(key)) keys.push(key)
  }
  return keys
}

const partyKeys = (parties: readonly Party[]): Set<string> => {
  const keys = new Set<string>()
  for (const party of parties) {
    for (const raw of [party.name, ...(Array.isArray(party.aliases) ? party.aliases : [])]) {
      const key = compareForm(typeof raw === 'string' ? raw : '')
      if (key !== '') keys.add(key)
    }
  }
  return keys
}

// A hidden person's own words are hidden on their own too, even short ones ("Rao", a surname of three letters) that
// visibleNameParts leaves out: a later "Rao appeared" must hide. Two letters at least, and never a stop word or a title,
// so a common word of the drafts is not hidden for nothing.
const NAME_STOP_WORDS: ReadonlySet<string> = new Set([
  'of', 'and', 'the', 'for', 'at', 'in', 'on', 'to', 'by', 'from', 'with', 'as', 'is', 'was', 'are', 'were', 'be',
  'been', 'being', 'has', 'have', 'had', 'it', 'its', 'this', 'that', 'these', 'those', 'he', 'she', 'they', 'his',
  'her', 'their', 'him', 'them', 'we', 'you', 'i', 'a', 'an', 'or', 'not', 'no', 'but', 'so', 'than', 'then', 'when',
  'where', 'which', 'who', 'whom', 'whose', 'will', 'shall', 'may', 'must', 'can', 'could', 'would', 'should', 'do',
  'does', 'did', 'done', 'if', 'me', 'my', 'us', 'our', 'your', 'up', 'out', 'per', 'via', 'vs', 'mr', 'mrs', 'ms',
  'dr', 'shri', 'shree', 'sri', 'smt', 'prof', 'adv', 'advocate', 'justice', 'late', 'kumari', 'sr', 'jr', 'son',
  'daughter', 'wife', 'husband', 'widow', 'through', ...HINDI_COMMON_WORDS,
].map(compareForm))
const WORD_IN_NAME = /\p{L}[\p{L}\p{M}]*/gu
const letterCount = (word: string): number => Array.from(word).filter((char) => /\p{L}/u.test(char)).length
const personNameWords = (person: CasePerson): string[] => {
  const words: string[] = []
  const seen = new Set<string>()
  for (const raw of [person.name, ...aliasesOf(person)]) {
    if (typeof raw !== 'string') continue
    for (const match of raw.matchAll(WORD_IN_NAME)) {
      const word = match[0]
      const key = compareForm(word)
      if (key === '' || letterCount(word) < 2 || NAME_STOP_WORDS.has(key) || seen.has(key)) continue
      seen.add(key)
      words.push(word)
    }
  }
  return words
}
const holdsWord = (text: string, word: string): boolean => {
  const key = compareForm(word)
  if (key === '') return false
  const hay = ` ${compareForm(text).replace(/'s\b/gu, '')} `
  return hay.includes(` ${key} `)
}

/** The aliases a hidden word for this person carries when the person is named in the texts, else null. Every known
 *  spelling comes along: the person's own aliases, the names the mask map reads out of their fields, the spellings the
 *  guard reads that mask() missed, the single words left visible in the text (surname-only, first-name-only), and the
 *  single words of the person's names so a later request that uses one alone still hides it. Too much hidden is safe;
 *  one hidden spelling readable is not. */
const hiddenAliasesFor = (person: CasePerson, texts: readonly string[]): string[] | null => {
  const shape = partyShapeOf(person)
  const map = buildMaskMapFromParties([shape])
  const words = personNameWords(person)
  let named = false
  const extra: string[] = []
  for (const text of texts) {
    if (typeof text !== 'string' || text === '') continue
    const found = findUnmasked(text, map)
    const masked = mask(text, map)
    if (found.length > 0 || masked !== text) named = true
    if (words.some((word) => holdsWord(text, word))) named = true
    for (const original of found) extra.push(...missedSpellings(text, masked, original))
    for (const part of visibleNameParts(masked, [shape])) { extra.push(part.word); named = true }
  }
  if (!named) return null
  const aliases: string[] = []
  const held = new Set<string>()
  const nameKey = compareForm(person.name)
  if (nameKey !== '') held.add(nameKey)
  const keep = (raw: string): void => {
    if (typeof raw !== 'string') return
    const key = compareForm(raw)
    if (key === '' || held.has(key)) return
    held.add(key)
    aliases.push(fold(raw))
  }
  for (const alias of aliasesOf(person)) keep(alias)
  for (const entry of map.entries) keep(entry.original)
  for (const raw of extra) keep(raw)
  for (const part of visibleNameParts([person.name, ...aliasesOf(person)].join(' '), [shape])) keep(part.word)
  for (const word of words) keep(word)
  return aliases
}

const textsOfContent = (content: EntryContent): string[] => {
  if (content.kind === 'fact') return [content.text]
  if (content.kind === 'date') return [content.text, content.dateText]
  return [content.text]
}

/** Adds the words as confirmed items (source 'advocate', no quote, no basis), writes their links into caseRegister and,
 *  in the same step, brings every hidden person of the case whose name stands in those words and is on no party of the
 *  paper, as a hidden word (the rule of carryParties, newPaperParties.ts). The matter given is never changed. */
export const putRegisterWords = (matter: CaseMatter, items: readonly WordsToPut[], people: readonly CasePerson[],
  stamp: CaseStamp): PutResult => {
  const base = matter as MatterBodyV1
  const state: CasePaperState = paperStateOf(base as Record<string, unknown>) ?? { version: 1, state: 'in', links: [] }
  const facts: Fact[] = Array.isArray(base.facts) ? [...base.facts] : []
  const chronology: ChronologyEntry[] = Array.isArray(base.chronology) ? [...base.chronology] : []
  let impugnedOrder = base.impugnedOrder ?? null
  const links: CaseItemLink[] = [...state.links]
  const placed: { entryId: string; itemId: string }[] = []
  const texts: string[] = []

  for (const one of items) {
    const { entryId, version, as, replaces } = one
    const content = version.content
    // The paper slot the words go into, never the kind of the register content: an order placed as a date row is a
    // date row on the paper, and 'order' names only the impugned-order slot.
    const itemKind: EntryKind = content.kind === 'fact' ? 'fact' : content.kind === 'date' ? 'date'
      : (as === 'impugned_order' ? 'order' : 'date')
    let itemId: string
    if (content.kind === 'fact') {
      texts.push(...textsOfContent(content))
      const at = replaces === null ? -1 : facts.findIndex((fact) => fact.id === replaces)
      if (at >= 0) {
        itemId = replaces as string
        const { carriedFrom: _carried, ...rest } = facts[at] as Fact
        facts[at] = { ...rest, text: content.text, source: 'advocate', status: 'confirmed', quote: null }
      } else {
        itemId = stamp.newId()
        facts.push({ id: itemId, text: content.text, source: 'advocate', status: 'confirmed', quote: null,
          createdAt: stamp.at })
      }
    } else if (content.kind === 'date') {
      texts.push(...textsOfContent(content))
      const dateText = content.dateText !== '' ? content.dateText : content.date ?? ''
      const at = replaces === null ? -1 : chronology.findIndex((row) => row.id === replaces)
      if (at >= 0) {
        itemId = replaces as string
        const { carriedFrom: _carried, proposedBy: _proposed, ...rest } = chronology[at] as ChronologyEntry
        chronology[at] = { ...rest, date: content.date, dateText, event: content.text, quote: null, status: 'confirmed' }
      } else {
        itemId = stamp.newId()
        chronology.push({ id: itemId, date: content.date, dateText, event: content.text, factIds: [], annexureId: null,
          quote: null, status: 'confirmed' })
      }
    } else {
      texts.push(...textsOfContent(content))
      if (as === 'impugned_order') {
        impugnedOrder = { text: content.text, date: content.date, authority: content.court, reference: content.reference }
        itemId = 'order'
      } else {
        const dateText = content.date ?? ''
        const at = replaces === null ? -1 : chronology.findIndex((row) => row.id === replaces)
        if (at >= 0) {
          itemId = replaces as string
          const { carriedFrom: _carried, proposedBy: _proposed, ...rest } = chronology[at] as ChronologyEntry
          chronology[at] = { ...rest, date: content.date, dateText, event: content.text, quote: null, status: 'confirmed' }
        } else {
          itemId = stamp.newId()
          chronology.push({ id: itemId, date: content.date, dateText, event: content.text, factIds: [], annexureId: null,
            quote: null, status: 'confirmed' })
        }
      }
    }
    placed.push({ entryId, itemId })
    const link: CaseItemLink = { itemKind, itemId, entryId, versionId: version.id, words: content, direction: 'taken',
      at: stamp.at, decision: null, declined: null }
    const linked = links.findIndex((held) => held.itemKind === itemKind && held.itemId === itemId)
    if (linked >= 0) links[linked] = link
    else links.push(link)
  }

  const parties: Party[] = Array.isArray(base.parties) ? [...base.parties] : []
  const covered = partyKeys(parties)
  let nextOrder = parties.reduce((highest, party) => Math.max(highest, party.order), 0) + 1
  const hiddenAdded: string[] = []
  for (const person of hiddenPeople(people)) {
    const own = ownKeysOf(person)
    if (own.length > 0 && own.every((key) => covered.has(key))) continue
    const aliases = hiddenAliasesFor(person, texts)
    if (aliases === null) continue
    parties.push({ id: stamp.newId(), role: 'other_person', order: nextOrder, name: person.name, aliases,
      description: HIDDEN_WORD_DESCRIPTION, hidden: true })
    nextOrder += 1
    hiddenAdded.push(person.name)
    for (const key of own) covered.add(key)
  }

  const next = withPaperState(base, { ...state, links })
  const nextMatter = { ...(next as Record<string, unknown>), facts, chronology, impugnedOrder, parties } as unknown as CaseMatter
  return { matter: nextMatter, items: placed, hiddenAdded }
}

/** The guard before a request: the case's names that stand in the outgoing texts and are not on the paper's list are
 *  added as hidden words. The same matter object back, and added empty, when the paper holds no caseRegister. */
export const withCaseNames = (matter: CaseMatter, texts: readonly string[], people: readonly CasePerson[],
  newId: () => string, extraHidden: readonly string[] = []): { matter: CaseMatter; added: string[] } => {
  const base = matter as MatterBodyV1
  if (paperStateOf(base as Record<string, unknown>) === null) return { matter, added: [] }
  const parties: Party[] = Array.isArray(base.parties) ? [...base.parties] : []
  const covered = partyKeys(parties)
  let nextOrder = parties.reduce((highest, party) => Math.max(highest, party.order), 0) + 1
  const added: string[] = []
  for (const person of hiddenPeople(people)) {
    const own = ownKeysOf(person)
    if (own.length > 0 && own.every((key) => covered.has(key))) continue
    const aliases = hiddenAliasesFor(person, texts)
    if (aliases === null) continue
    parties.push({ id: newId(), role: 'other_person', order: nextOrder, name: person.name, aliases,
      description: HIDDEN_WORD_DESCRIPTION, hidden: true })
    nextOrder += 1
    added.push(person.name)
    for (const key of own) covered.add(key)
  }
  // Words the caller's detector found that no person of the list spells (a Devanagari run for a Latin name): hidden
  // whole as a word on the paper. A word already on the paper's list is left as it is.
  for (const raw of extraHidden) {
    if (typeof raw !== 'string') continue
    const phrase = fold(raw)
    const key = compareForm(phrase)
    if (key === '' || covered.has(key)) continue
    covered.add(key)
    parties.push({ id: newId(), role: 'other_person', order: nextOrder, name: phrase, aliases: [],
      description: HIDDEN_WORD_DESCRIPTION, hidden: true })
    nextOrder += 1
    added.push(phrase)
  }
  if (added.length === 0) return { matter, added: [] }
  return { matter: { ...(base as Record<string, unknown>), parties } as unknown as CaseMatter, added }
}
