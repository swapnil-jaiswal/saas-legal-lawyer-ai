// What the case's names mean for one request of one paper: the pieces to hide, the exact words to leave, and the
// words the advocate still has to decide. Pure: no clock, no storage and no network.
import type { CasePerson } from './caseTypes'
import { hiddenPeople } from './casePeople'
import { ENDINGS, findPieces, foldName, wordsOfForms, type FormsPerson } from './caseNameForms'
import { readNameChoices, type CaseNameChoices } from './nameChoices'
import type { Party } from './matter'

/** One word the advocate has to decide for this paper, with every sentence it stands in. */
export interface OpenNameWord {
  /** Folded word; the key of the row. */
  word: string
  /** The word as it first stands in the texts. */
  shown: string
  /** Names of the hidden people it may be; two or more when they share it. */
  people: string[]
  /** The visible party whose alias it also is, or null. */
  visibleParty: string | null
  sentences: string[]
  /** How many times the word stands in each shown sentence, when known. */
  sentenceCounts?: number[]
  /** Longer words that begin with it, as they stand. */
  joined: string[]
  /** A place the last check refused, shown with "Hide these words here". */
  place?: string
}

/** The words left readable in this paper: folded word to the keys of the sentences they were left in. */
export type PaperLeaves = Record<string, string[]>

export interface NameDecision {
  /** Exact pieces to hide, without their endings. */
  hide: string[]
  /** Exact words that masking and the last check skip. */
  leave: string[]
  /** Empty when the request may go. */
  open: OpenNameWord[]
}

export interface NameDecisionInput {
  texts: readonly string[]
  people: readonly CasePerson[]
  parties: readonly Party[]
  choices: CaseNameChoices | null
  leaves: PaperLeaves
}

/** The key of one sentence: spacing folded, never the sentence itself. */
export const sentenceKeyOf = (sentence: string): string => {
  const folded = foldName(typeof sentence === 'string' ? sentence : '')
  let hash = 0x811c9dc5
  for (const ch of folded) {
    hash ^= ch.codePointAt(0) as number
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

const wordsOfFolded = (folded: string): string[] =>
  folded.split(/[^\p{L}\p{M}\p{N}']+/u).map((part) => part.replace(/^'+|'+$/gu, '')).filter((part) => part !== '')

interface RawToken { orig: string; folded: string; start: number; end: number }

const tokensOf = (text: string): RawToken[] => {
  const out: RawToken[] = []
  const pattern = /[\p{L}\p{M}\p{N}']+/gu
  for (const match of text.matchAll(pattern)) {
    const rawMatch = match[0] as string
    const leading = rawMatch.match(/^'+/) ? (rawMatch.match(/^'+/) as RegExpMatchArray)[0].length : 0
    const trailingMatch = rawMatch.match(/'+$/)
    const trailing = trailingMatch ? trailingMatch[0].length : 0
    const raw = rawMatch.slice(leading, rawMatch.length - trailing)
    if (raw === '') continue
    const start = (match.index ?? 0) + leading
    out.push({ orig: raw, folded: foldName(raw), start, end: start + raw.length })
  }
  return out
}

const ENDING_FOLDED = new Set(ENDINGS.map(foldName))
const JI_FOLDED = foldName('जी')
const suffixIsEnding = (suffix: string): boolean => {
  if (ENDING_FOLDED.has(suffix)) return true
  if (suffix.startsWith(JI_FOLDED)) {
    const rest = suffix.slice(JI_FOLDED.length)
    return rest !== '' && ENDING_FOLDED.has(rest)
  }
  return false
}

const DOTTED_GAP = /^[\s\u00a0._/\-\u200b\ufeff]+$/u

/** Dotted forms such as initials read as one name: the stops between their words are read as spaces. */
const blankDottedFormDots = (texts: readonly string[], people: readonly FormsPerson[]): string[] => {
  const dotted: string[][] = []
  for (const person of people) {
    for (const raw of [person.name, ...(Array.isArray(person.aliases) ? person.aliases : [])]) {
      if (typeof raw !== 'string' || !raw.includes('.')) continue
      if (!/\s/u.test(raw)) continue
      const words = wordsOfFolded(foldName(raw))
      if (words.length >= 2) dotted.push(words)
    }
  }
  if (dotted.length === 0) return [...texts]
  return texts.map((text) => {
    const tokens = tokensOf(text)
    if (tokens.length === 0) return text
    const spans: [number, number][] = []
    for (const words of dotted) {
      for (let idx = 0; idx + words.length <= tokens.length; idx += 1) {
        const first = tokens[idx] as RawToken
        if (first.folded !== words[0]) continue
        let ok = true
        for (let k = 1; k < words.length; k += 1) {
          const prev = tokens[idx + k - 1] as RawToken
          const tok = tokens[idx + k] as RawToken
          if (!DOTTED_GAP.test(text.slice(prev.end, tok.start))) { ok = false; break }
          const word = words[k] as string
          const isLast = k === words.length - 1
          if (tok.folded === word) continue
          if (isLast && tok.folded.startsWith(word) && suffixIsEnding(tok.folded.slice(word.length))) continue
          ok = false
          break
        }
        if (!ok) continue
        spans.push([first.start, (tokens[idx + words.length - 1] as RawToken).end])
      }
    }
    if (spans.length === 0) return text
    const chars = text.split('')
    for (const [start, end] of spans) {
      for (let i = start; i < end; i += 1) if (chars[i] === '.') chars[i] = ' '
    }
    return chars.join('')
  })
}

const originalsOf = (tokens: readonly RawToken[][], folded: string): string[] => {
  const out: string[] = []
  for (const list of tokens) {
    for (const tok of list) {
      if (tok.folded === folded && !out.includes(tok.orig)) out.push(tok.orig)
    }
  }
  return out
}

const firstStanding = (tokens: readonly RawToken[][], folded: string, forms: readonly string[]): string => {
  for (const list of tokens) {
    for (const tok of list) {
      if (tok.folded === folded) return tok.orig
    }
  }
  for (const form of forms) {
    for (const tok of tokensOf(form)) {
      if (tok.folded === folded) return tok.orig
    }
  }
  return folded
}

const visiblePartyOf = (word: string, parties: readonly Party[], visiblePeople: readonly CasePerson[]): string | null => {
  for (const party of parties) {
    if (party === null || typeof party !== 'object' || party.hidden === true) continue
    for (const raw of [party.name, ...(Array.isArray(party.aliases) ? party.aliases : [])]) {
      if (typeof raw !== 'string' || raw === '') continue
      const folded = foldName(raw)
      if (folded === word || wordsOfFolded(folded).includes(word)) return party.name
    }
  }
  for (const person of visiblePeople) {
    for (const raw of [person.name, ...(Array.isArray(person.aliases) ? person.aliases : [])]) {
      if (typeof raw !== 'string' || raw === '') continue
      const folded = foldName(raw)
      if (folded === word || wordsOfFolded(folded).includes(word)) return person.name
    }
  }
  return null
}

/** The hidden parties of the matter hide these single words already, so no row is shown for them. */
const alreadyHiddenWords = (parties: readonly Party[]): Set<string> => {
  const out = new Set<string>()
  for (const party of parties) {
    if (party === null || typeof party !== 'object' || party.hidden !== true) continue
    for (const raw of [party.name, ...(Array.isArray(party.aliases) ? party.aliases : [])]) {
      if (typeof raw !== 'string') continue
      const folded = foldName(raw)
      const words = wordsOfFolded(folded)
      if (words.length === 1) out.add(words[0] as string)
      if (folded !== '' && !folded.includes(' ')) out.add(folded)
    }
  }
  return out
}

/** The exact words of the paper's hidden entries: a row whose longer word is one of them is already hidden. */
const hiddenExactWords = (parties: readonly Party[]): Set<string> => {
  const out = new Set<string>()
  for (const party of parties) {
    if (party === null || typeof party !== 'object' || party.hidden !== true) continue
    for (const raw of [party.name, ...(Array.isArray(party.aliases) ? party.aliases : [])]) {
      if (typeof raw !== 'string') continue
      const folded = foldName(raw).trim()
      if (folded !== '') out.add(folded)
    }
  }
  return out
}

const choicesOf = (people: readonly CasePerson[], raw: CaseNameChoices | null | undefined): Record<string, Record<string, 'hide' | 'ask'>> => {
  const read = readNameChoices(raw)
  const out: Record<string, Record<string, 'hide' | 'ask'>> = {}
  for (const person of people) {
    const marks = read?.people[person.id]?.words ?? {}
    const given = new Map<string, 'hide' | 'ask'>()
    for (const [key, mark] of Object.entries(marks)) {
      const folded = foldName(key)
      if (folded !== '' && (mark.choice === 'hide' || mark.choice === 'ask')) given.set(folded, mark.choice)
    }
    const one: Record<string, 'hide' | 'ask'> = {}
    for (const word of wordsOfForms({ id: person.id, name: person.name, aliases: person.aliases }).words) {
      one[word] = given.get(word) ?? 'ask'
    }
    out[person.id] = one
  }
  return out
}

export const decideNames = (input: NameDecisionInput): NameDecision => {
  const texts = Array.isArray(input.texts) ? input.texts.filter((text): text is string => typeof text === 'string') : []
  const people = Array.isArray(input.people) ? input.people : []
  const parties = Array.isArray(input.parties) ? input.parties : []
  const hidden = hiddenPeople(people)
  const hiddenIds = new Set(hidden.map((person) => person.id))
  const visiblePeople = people.filter((person) => !hiddenIds.has(person.id))

  const formsPeople: FormsPerson[] = []
  for (const person of hidden) {
    formsPeople.push({ id: person.id, name: person.name, aliases: Array.isArray(person.aliases) ? person.aliases : [], visible: false })
  }
  for (const person of visiblePeople) {
    formsPeople.push({ id: person.id, name: person.name, aliases: Array.isArray(person.aliases) ? person.aliases : [], visible: true })
  }
  for (const party of parties) {
    if (party === null || typeof party !== 'object' || party.hidden === true) continue
    formsPeople.push({ id: `party:${party.id}`, name: party.name, aliases: Array.isArray(party.aliases) ? party.aliases : [], visible: true })
  }

  const choices = choicesOf(hidden, input.choices)
  const matchTexts = blankDottedFormDots(texts, formsPeople)
  const found = findPieces(matchTexts, formsPeople, choices)
  const hide: string[] = []
  const hideSeen = new Set<string>()
  for (const piece of found.hide) {
    const source = texts[piece.textIndex] ?? ''
    let end = piece.end
    while (end < source.length && source[end] === '\u093C') end += 1
    const exact = source.slice(piece.start, end)
    if (typeof exact === 'string' && exact !== '' && !hideSeen.has(exact)) {
      hideSeen.add(exact)
      hide.push(exact)
    }
  }

  let tokenCache: RawToken[][] | null = null
  const tokens = (): RawToken[][] => {
    if (tokenCache === null) tokenCache = texts.map((text) => tokensOf(text))
    return tokenCache
  }
  let hiddenTokenCache: RawToken[][] | null = null
  const hiddenTokens = (): RawToken[][] => {
    if (hiddenTokenCache === null) hiddenTokenCache = hidden.map((person) => tokensOf(person.name))
    return hiddenTokenCache
  }
  const alreadyHidden = alreadyHiddenWords(parties)
  const hiddenJoined = hiddenExactWords(parties)
  const personById = new Map(hidden.map((person) => [person.id, person] as const))
  const leaves: PaperLeaves = input.leaves ?? {}

  interface Group {
    word: string
    people: string[]
    sentences: string[]
    sentenceCounts: Map<string, number>
    joined: string[]
    personIds: string[]
    ask: boolean
    hideJoined: boolean
  }
  const groups = new Map<string, Group>()
  for (const row of found.rows) {
    if (alreadyHidden.has(row.word) && row.joined.length === 0) continue
    const joined = row.joined.filter((one) => !hiddenJoined.has(foldName(one).trim()))
    if (row.joined.length > 0 && joined.length === 0) continue
    let group = groups.get(row.word)
    if (group === undefined) {
      group = { word: row.word, people: [], sentences: [], sentenceCounts: new Map(), joined: [], personIds: [], ask: false, hideJoined: false }
      groups.set(row.word, group)
    }
    const person = personById.get(row.personId)
    if (person !== undefined && !group.people.includes(person.name)) group.people.push(person.name)
    if (!group.personIds.includes(row.personId)) group.personIds.push(row.personId)
    if (choices[row.personId]?.[row.word] === 'hide') group.hideJoined = true
    else group.ask = true
    for (let si = 0; si < row.sentences.length; si += 1) {
      const sentence = row.sentences[si] as string
      if (!group.sentences.includes(sentence)) group.sentences.push(sentence)
      const count = row.sentenceCounts?.[si] ?? 1
      const held = group.sentenceCounts.get(sentence) ?? 0
      if (count > held) group.sentenceCounts.set(sentence, count)
    }
    for (const joinedOne of joined) if (!group.joined.includes(joinedOne)) group.joined.push(joinedOne)
  }

  const open: OpenNameWord[] = []
  const leave: string[] = []
  for (const word of [...groups.keys()].sort()) {
    const group = groups.get(word) as Group
    const leftKeys = new Set(leaves[word] ?? [])
    const closed = group.sentences.length > 0 && group.sentences.every((sentence) => leftKeys.has(sentenceKeyOf(sentence)))
    if (!closed) {
      const joinedShown: string[] = []
      for (const joined of group.joined) {
        const standing = originalsOf(tokens(), joined)
        if (standing.length === 0) {
          if (!joinedShown.includes(joined)) joinedShown.push(joined)
        } else {
          for (const one of standing) if (!joinedShown.includes(one)) joinedShown.push(one)
        }
      }
      const forms: string[] = []
      for (const id of group.personIds) {
        const person = personById.get(id)
        if (person !== undefined) forms.push(person.name, ...(Array.isArray(person.aliases) ? person.aliases : []))
      }
      open.push({
        word,
        shown: firstStanding([...tokens(), ...hiddenTokens()], word, forms),
        people: group.people,
        visibleParty: visiblePartyOf(word, parties, visiblePeople),
        sentences: group.sentences,
        sentenceCounts: group.sentences.map((sentence) => group.sentenceCounts.get(sentence) ?? 1),
        joined: joinedShown,
      })
      continue
    }
    if (group.hideJoined) {
      for (const joined of group.joined) {
        for (const orig of originalsOf(tokens(), joined)) if (!leave.includes(orig)) leave.push(orig)
      }
    }
    if (group.ask && !group.hideJoined) {
      for (const list of tokens()) {
        for (const tok of list) {
          if (tok.folded === word) { if (!leave.includes(tok.orig)) leave.push(tok.orig); continue }
          if (tok.folded.startsWith(word)) {
            const suffix = tok.folded.slice(word.length)
            if (suffix === "'s" || suffix === 'ji') { if (!leave.includes(tok.orig)) leave.push(tok.orig) }
          }
        }
      }
    }
  }

  leave.sort()
  return { hide, leave, open }
}

/** Leave: every shown sentence of the word is kept as a key; a new sentence opens the word again. */
export const withLeave = (leaves: PaperLeaves, open: OpenNameWord): PaperLeaves => {
  const base = leaves ?? {}
  const keys = new Set(base[open.word] ?? [])
  for (const sentence of Array.isArray(open.sentences) ? open.sentences : []) {
    const key = sentenceKeyOf(sentence)
    if (key !== '') keys.add(key)
  }
  return { ...base, [open.word]: [...keys].sort() }
}
