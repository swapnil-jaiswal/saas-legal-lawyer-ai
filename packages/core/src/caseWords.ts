// C4-2: the one function that writes register words into a paper. Waits for PR 98. No other code may do it.
// Names: every hidden person of the case whose name, alias, surname-only form or Hindi form stands in the words put
// comes along as a hidden word on the paper, with every spelling known of that person, so no paper of the case can
// send a hidden name. masking.ts is imported and never edited; the people list is read through hiddenPeople.
import type { CaseItemLink, CaseMatter, CasePerson, CaseStamp, CaseVersion, EntryContent, EntryKind } from './caseTypes'
import type { ChronologyEntry, Fact, MatterBodyV1, Party } from './matter'
import type { CasePaperState } from './caseTypes'
import { HIDDEN_WORD_DESCRIPTION } from './hiddenWords'
import { buildMaskMapFromParties, compareForm, findUnmasked, isCommonWord, mask, visibleNameParts } from './masking'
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
// One word-boundary rule for every matcher here: Unicode letters, marks and digits make a word, so a danda, a
// comma, a bracket, a quote or a dash beside a word never hides it.
const WORD_EDGE_BEFORE = '(?<![\\p{L}\\p{M}\\p{N}])'
const WORD_EDGE_AFTER = '(?![\\p{L}\\p{M}\\p{N}])'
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
  const pattern = new RegExp(`${WORD_EDGE_BEFORE}${body}${WORD_EDGE_AFTER}`, 'giu')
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
// Ordinary legal and English words of a body's name are never a standalone hidden alias: "State", "Bank" and
// "India" in "State Bank of India" would otherwise be masked in every later paper of the case.
const COMMON_NAME_WORDS: ReadonlySet<string> = new Set((
  'state states bank banks india indian union government govt company companies limited ltd liability llp co pvt '
  + 'corporation corporations authority authorities commission commissions commissioner board boards council councils '
  + 'ministry ministries department departments directorate bureau insurance assurance insurer university universities '
  + 'institute institutes institution institutions committee committees society societies trust trusts municipal '
  + 'municipality panchayat police tribunal tribunals court courts bench judge judges justice high supreme district '
  + 'sessions act acts code codes rule rules order orders section sections regulation regulations schedule article '
  + 'articles petitioner petitioners respondent respondents applicant applicants opposite party parties plaintiff '
  + 'plaintiffs defendant defendants person persons public private national central general chief principal vice '
  + 'senior junior deputy additional joint assistant head officer officers office offices branch branches division '
  + 'divisions regional zonal secretary director inspector collector tehsildar registrar treasury magistrate nagar '
  + 'village tehsil pargana thana station road street colony '
  + 'enterprise enterprises trader traders industry industries associate associates firm firms partnership '
  + 'एंटरप्राइजेज एंटरप्राइज़ेज एंटरप्राइज़ ट्रेडर्स ट्रेडर इंडस्ट्रीज इंडस्ट्री इण्डस्ट्रीज एसोसिएट्स एसोसिएट '
  + 'कंपनी कम्पनी लिमिटेड प्राइवेट एलएलपी उद्योग व्यापार व्यापारी फर्म कंपनियां'
).trim().split(/\s+/u).map(compareForm))
const letterCount = (word: string): number => Array.from(word).filter((char) => /\p{L}/u.test(char)).length
const isStandaloneNameWord = (word: string): boolean => {
  const key = compareForm(word)
  return letterCount(word) >= 2 && key !== '' && !NAME_STOP_WORDS.has(key) && !isCommonWord(word)
    && !COMMON_NAME_WORDS.has(key)
}
const personNameWords = (person: CasePerson): string[] => {
  const words: string[] = []
  const seen = new Set<string>()
  for (const raw of [person.name, ...aliasesOf(person)]) {
    if (typeof raw !== 'string') continue
    for (const match of raw.matchAll(WORD_IN_NAME)) {
      const word = match[0]
      const key = compareForm(word)
      if (key === '' || !isStandaloneNameWord(word) || seen.has(key)) continue
      seen.add(key)
      words.push(word)
    }
  }
  return words
}

// ---- Devanagari spellings of a hidden person's Latin word --------------------------------------------------------
const LATIN_WORD = /^[A-Za-z]+$/u
const DEVANAGARI = /[\u0900-\u097F]/u
const HALANT = '\u094D'
// A Persian or Urdu sound may be written plain, with a nukta or with the precomposed nukta letter: z is
// ज, ज़ or ज़, and likewise for f, q, kh and gh.
const nuktaForms = (plain: string, precomposed: string): readonly string[] =>
  [plain, `${plain}\u093C`, precomposed]
const ROMAN_CONSONANT: Readonly<Record<string, readonly string[]>> = {
  chh: ['\u091B'], ksh: ['\u0915\u094D\u0937'], gy: ['\u091C\u094D\u091E'],
  kh: nuktaForms('\u0916', '\u0959'), gh: nuktaForms('\u0918', '\u095A'),
  ch: ['\u091A'], jh: ['\u091D'], th: ['\u0925', '\u0920'], dh: ['\u0927'], ph: ['\u092B'], bh: ['\u092D'],
  sh: ['\u0936', '\u0937'], k: ['\u0915'], g: ['\u0917'], c: ['\u091A'], j: ['\u091C'],
  z: nuktaForms('\u091C', '\u095B'),
  t: ['\u091F', '\u0924'], d: ['\u0921', '\u0926'], n: ['\u0928', '\u0923'], p: ['\u092A'], b: ['\u092C'],
  m: ['\u092E'], y: ['\u092F'], r: ['\u0930'], l: ['\u0932'], v: ['\u0935'], w: ['\u0935'], s: ['\u0938'],
  h: ['\u0939'], f: nuktaForms('\u092B', '\u095E'), q: nuktaForms('\u0915', '\u0958'), x: ['\u0915\u094D\u0938'],
}
const ROMAN_VOWEL_SIGN: Readonly<Record<string, readonly string[]>> = {
  a: ['', '\u093E'], aa: ['\u093E'], i: ['\u093F', '\u0940'], ee: ['\u0940'], ii: ['\u0940'], u: ['\u0941', '\u0942'],
  oo: ['\u0942'], uu: ['\u0942'], e: ['\u0947', ''], ai: ['\u0948'], o: ['\u094B', '\u094C'], au: ['\u094C'],
}
const ROMAN_VOWEL_FREE: Readonly<Record<string, readonly string[]>> = {
  a: ['\u0905', '\u0906'], aa: ['\u0906'], i: ['\u0907', '\u0908'], ee: ['\u0908'], ii: ['\u0908'],
  u: ['\u0909', '\u090A'], oo: ['\u090A'], uu: ['\u090A'], e: ['\u090F'], ai: ['\u0910'],
  o: ['\u0913', '\u0914'], au: ['\u0914'],
}
interface RomanToken { kind: 'consonant' | 'vowel' | 'other'; roman: string }
const tokenAt = (word: string, index: number): RomanToken | undefined => {
  for (let length = 4; length > 0; length -= 1) {
    const part = word.slice(index, index + length)
    if (part.length !== length) continue
    if (ROMAN_CONSONANT[part] !== undefined) return { kind: 'consonant', roman: part }
    if (ROMAN_VOWEL_SIGN[part] !== undefined) return { kind: 'vowel', roman: part }
  }
  return index < word.length ? { kind: 'other', roman: word.charAt(index) } : undefined
}
const romanTokens = (word: string): RomanToken[] => {
  const tokens: RomanToken[] = []
  let index = 0
  while (index < word.length) {
    const token = tokenAt(word, index)
    if (token === undefined) break
    tokens.push(token)
    index += token.roman.length
  }
  return tokens
}
const MAX_DEV_VARIANTS = 128
// Every likely Devanagari reading of one Latin word: ambiguous sounds (t/d/n, short or long a) give the variants a
// name may be written with, so "Tandakar" also hides "टंडाकर" and "Rao" hides "राव".
const variantListCache = new Map<string, string[]>()
const devanagariVariantList = (word: string): string[] => {
  const cached = variantListCache.get(word)
  if (cached !== undefined) return cached
  const lower = word.toLowerCase()
  const variants = new Set<string>()
  const render = (tokens: readonly RomanToken[]): string[] => {
    let out: string[] = ['']
    tokens.forEach((token, index) => {
      const next = tokens[index + 1]
      const previous = tokens[index - 1]
      let options: readonly string[]
      if (token.kind === 'consonant') {
        const letters = ROMAN_CONSONANT[token.roman] ?? [token.roman]
        if (next !== undefined && next.kind === 'consonant') {
          const joined = letters.map((letter) => letter + HALANT)
          const bare = letters
          options = (token.roman === 'n' || token.roman === 'm') && index > 0
            ? ['\u0902', ...joined, ...bare] : [...joined, ...bare]
        } else {
          options = letters
        }
      } else if (token.kind === 'vowel') {
        options = previous !== undefined && previous.kind === 'consonant'
          ? (ROMAN_VOWEL_SIGN[token.roman] ?? [token.roman])
          : (ROMAN_VOWEL_FREE[token.roman] ?? [token.roman])
      } else {
        options = [token.roman]
      }
      const grown: string[] = []
      for (const base of out) {
        for (const option of options) {
          if (grown.length >= MAX_DEV_VARIANTS) break
          grown.push(base + option)
        }
      }
      out = grown
    })
    return out
  }
  if (lower.endsWith('ao') && lower.length > 2) {
    for (const stem of render(romanTokens(lower.slice(0, -2)))) variants.add(stem + '\u093E\u0935')
  }
  for (const reading of render(romanTokens(lower))) variants.add(reading)
  const out = [...variants]
  variantListCache.set(word, out)
  return out
}
const readingsCache = new Map<string, string[][][]>()
// One Devanagari reading of a Latin word is a list of token options, matched position by position against a
// Devanagari word: no cross product of all readings, so a long name such as "Chandratandakar" is never cut off.
const devanagariReadings = (word: string): string[][][] => {
  const cached = readingsCache.get(word)
  if (cached !== undefined) return cached
  const out = devanagariReadingsCompute(word)
  readingsCache.set(word, out)
  return out
}
const devanagariReadingsCompute = (word: string): string[][][] => {
  if (!LATIN_WORD.test(word)) return []
  const lower = word.toLowerCase()
  const tokens = romanTokens(lower)
  if (tokens.length === 0) return []
  const readingOf = (list: readonly RomanToken[]): string[][] => list.map((token, index) => {
    const next = list[index + 1]
    const previous = list[index - 1]
    if (token.kind === 'consonant') {
      const letters = ROMAN_CONSONANT[token.roman] ?? [token.roman]
      if (next !== undefined && next.kind === 'consonant') {
        const joined = letters.map((letter) => letter + HALANT)
        const bare = letters
        return (token.roman === 'n' || token.roman === 'm') && index > 0
          ? ['\u0902', ...joined, ...bare] : [...joined, ...bare]
      }
      return [...letters]
    }
    if (token.kind === 'vowel') {
      return previous !== undefined && previous.kind === 'consonant'
        ? [...(ROMAN_VOWEL_SIGN[token.roman] ?? [token.roman])]
        : [...(ROMAN_VOWEL_FREE[token.roman] ?? [token.roman])]
    }
    return [token.roman]
  })
  const readings = [readingOf(tokens)]
  if (lower.endsWith('ao') && lower.length > 2) {
    const stemTokens = romanTokens(lower.slice(0, -2))
    if (stemTokens.length > 0) readings.push([...readingOf(stemTokens), ['\u093E\u0935']])
  }
  return readings
}
const matchesReading = (candidate: string, reading: readonly (readonly string[])[]): boolean => {
  let positions = new Set<number>([0])
  for (const options of reading) {
    const next = new Set<number>()
    for (const position of positions) {
      for (const option of options) {
        if (candidate.startsWith(option, position)) next.add(position + option.length)
      }
    }
    if (next.size === 0) return false
    positions = next
  }
  return positions.has(candidate.length)
}
const devanagariMatches = (candidate: string, latinWord: string): boolean => {
  if (candidate === '' || !LATIN_WORD.test(latinWord)) return false
  return devanagariReadings(latinWord).some((reading) => matchesReading(candidate, reading))
}
const TEXT_WORD = /[\p{L}\p{M}\p{N}]+/gu
const devanagariSpellingsIn = (text: string, word: string): string[] => {
  if (text === '' || !LATIN_WORD.test(word)) return []
  const out: string[] = []
  for (const match of text.matchAll(TEXT_WORD)) {
    const found = match[0]
    if (devanagariMatches(found, word) && !out.includes(found)) out.push(found)
  }
  return out
}
const spellingCache = new Map<string, string[]>()
const devanagariSpellingsOf = (word: string): string[] => {
  const cached = spellingCache.get(word)
  if (cached !== undefined) return cached
  if (!LATIN_WORD.test(word)) {
    spellingCache.set(word, [])
    return []
  }
  const out = devanagariVariantList(word).filter((dev) => {
    const key = compareForm(dev)
    return key !== '' && isStandaloneNameWord(dev)
  })
  spellingCache.set(word, out)
  return out
}
// ---- Other Devanagari spellings of one Devanagari word ---------------------------------------------------------
// A sound written with or without a nukta or with its precomposed letter (ज, ज़, ज़) is one sound, and an anusvara is
// another way of writing the nasal and halant before a consonant (कं, कम्). Each spelling of a registered Devanagari
// name brings the others along, so a hidden person is hidden whichever way the paper spells the name.
const NUKTA_GROUPS: readonly (readonly string[])[] = [
  ['\u091C', '\u091C\u093C', '\u095B'], ['\u0915', '\u0915\u093C', '\u0958'],
  ['\u0916', '\u0916\u093C', '\u0959'], ['\u0917', '\u0917\u093C', '\u095A'],
  ['\u092B', '\u092B\u093C', '\u095E'], ['\u0921', '\u0921\u093C', '\u095C'],
  ['\u0922', '\u0922\u093C', '\u095D'], ['\u092F', '\u092F\u093C', '\u095F'],
]
const NUKTA_ALTERNATIVES: ReadonlyMap<string, readonly string[]> = new Map(
  NUKTA_GROUPS.flatMap((group) => group.map((form) => [form, group] as const)))
const NASAL_HALANT: readonly string[] = ['\u092E\u094D', '\u0928\u094D', '\u0923\u094D']
const MAX_SCRIPT_VARIANTS = 64
const nuktaVariantList = (word: string): string[] => {
  let out: string[] = ['']
  let at = 0
  while (at < word.length) {
    let piece = word.charAt(at)
    at += 1
    if (at < word.length && word.charAt(at) === '\u093C') { piece += '\u093C'; at += 1 }
    const options = NUKTA_ALTERNATIVES.get(piece) ?? [piece]
    const grown: string[] = []
    for (const base of out) {
      for (const option of options) {
        if (grown.length >= MAX_SCRIPT_VARIANTS) break
        grown.push(base + option)
      }
    }
    out = grown
  }
  return out
}
const anusvaraVariantList = (word: string): string[] => {
  const out = new Set<string>([word])
  const queue = [word]
  while (queue.length > 0 && out.size < MAX_SCRIPT_VARIANTS) {
    const current = queue.shift() as string
    const nexts: string[] = []
    const anusvara = current.indexOf('\u0902')
    if (anusvara >= 0) {
      for (const nasal of NASAL_HALANT) nexts.push(current.slice(0, anusvara) + nasal + current.slice(anusvara + 1))
    }
    for (const nasal of NASAL_HALANT) {
      const at = current.indexOf(nasal)
      if (at > 0) { nexts.push(current.slice(0, at) + '\u0902' + current.slice(at + nasal.length)); break }
    }
    for (const next of nexts) {
      if (out.has(next) || out.size >= MAX_SCRIPT_VARIANTS) continue
      out.add(next)
      queue.push(next)
    }
  }
  return [...out]
}
const scriptVariantCache = new Map<string, string[]>()
const scriptVariantsOf = (word: string): string[] => {
  const held = scriptVariantCache.get(word)
  if (held !== undefined) return held
  const out: string[] = []
  const seen = new Set<string>()
  for (const withNukta of nuktaVariantList(word)) {
    for (const variant of anusvaraVariantList(withNukta)) {
      if (seen.has(variant) || out.length >= MAX_SCRIPT_VARIANTS) continue
      seen.add(variant)
      out.push(variant)
    }
  }
  scriptVariantCache.set(word, out)
  return out
}
// A Devanagari word with its nukta forms reduced to the plain letter and its nasal and halant to the anusvara: two
// words with one key are two spellings of the same sound.
const canonicalDevanagari = (word: string): string => {
  let out = ''
  let at = 0
  while (at < word.length) {
    let piece = word.charAt(at)
    at += 1
    if (at < word.length && word.charAt(at) === '\u093C') { piece += '\u093C'; at += 1 }
    const group = NUKTA_ALTERNATIVES.get(piece)
    out += group !== undefined ? (group[0] as string) : piece
  }
  for (const nasal of NASAL_HALANT) out = out.split(nasal).join('\u0902')
  return out
}
const sameDevanagari = (one: string, two: string): boolean =>
  compareForm(one) === compareForm(two)
  || (DEVANAGARI.test(one) && DEVANAGARI.test(two) && canonicalDevanagari(one) === canonicalDevanagari(two))
/** Devanagari words of a Latin name or alias, and the other spellings of a name written in that script. */
export const devanagariWordsOfName = (raw: string): string[] => {
  if (typeof raw !== 'string') return []
  const out: string[] = []
  for (const match of raw.matchAll(WORD_IN_NAME)) {
    const word = match[0]
    const candidates = DEVANAGARI.test(word) ? scriptVariantsOf(word) : devanagariSpellingsOf(word)
    for (const candidate of candidates) {
      if (!isStandaloneNameWord(candidate) || out.includes(candidate)) continue
      out.push(candidate)
    }
  }
  return out
}

interface VisibleProtection {
  names: string[]
  exclusiveKeys: Set<string>
  sharedKeys: Set<string>
  exclusiveLatin: Set<string>
  sharedLatin: Set<string>
  exclusiveDevanagari: Set<string>
  sharedDevanagari: Set<string>
}
// A word reads the same in either script when one is Latin and the other its Devanagari reading, or both are
// Devanagari in another nukta or anusvara spelling.
const formsMatch = (one: string, two: string): boolean => {
  if (compareForm(one) === compareForm(two)) return true
  if (LATIN_WORD.test(one) && DEVANAGARI.test(two)) return devanagariMatches(two, one)
  if (DEVANAGARI.test(one) && LATIN_WORD.test(two)) return devanagariMatches(one, two)
  if (DEVANAGARI.test(one) && DEVANAGARI.test(two)) return sameDevanagari(one, two)
  return false
}
// A shared word stays readable only where the visible party's own full name stands around it in a text.
const shieldedByVisible = (protection: VisibleProtection, raw: string, texts: readonly string[]): boolean => {
  let seen = false
  for (const text of texts) {
    if (typeof text !== 'string' || text === '') continue
    const tokens = [...text.matchAll(TEXT_WORD)].map((match) => match[0])
    if (tokens.length === 0) continue
    const covered = new Array<boolean>(tokens.length).fill(false)
    for (const name of protection.names) {
      const words = [...name.matchAll(TEXT_WORD)].map((match) => match[0])
      if (words.length === 0) continue
      for (let at = 0; at + words.length <= tokens.length; at += 1) {
        let all = true
        for (let k = 0; k < words.length; k += 1) {
          if (!formsMatch(words[k] as string, tokens[at + k] as string)) { all = false; break }
        }
        if (all) for (let k = 0; k < words.length; k += 1) covered[at + k] = true
      }
    }
    for (let at = 0; at < tokens.length; at += 1) {
      if (!formsMatch(raw, tokens[at] as string)) continue
      seen = true
      if (covered[at] !== true) return false
    }
  }
  return seen
}
// A visible party's own name stays readable, in either script and in every part, except that a name a hidden person
// also carries is not protected (hiding wins), and a word shared with a hidden person stays readable only where the
// visible party's own full name stands around it.
const visibleProtectionOf = (parties: readonly Party[], hidden: readonly CasePerson[]): VisibleProtection => {
  const hiddenFullKeys = new Set<string>()
  const hiddenWords: string[] = []
  const addHidden = (raw: string, full: boolean): void => {
    if (typeof raw !== 'string' || raw === '') return
    const key = compareForm(raw)
    if (full && key !== '') hiddenFullKeys.add(key)
    for (const match of raw.matchAll(WORD_IN_NAME)) hiddenWords.push(match[0])
  }
  for (const person of hidden) {
    addHidden(person.name, true)
    for (const alias of aliasesOf(person)) addHidden(alias, false)
  }
  for (const party of Array.isArray(parties) ? parties : []) {
    if (party === null || typeof party !== 'object' || party.hidden !== true) continue
    addHidden(party.name, true)
    for (const alias of Array.isArray(party.aliases) ? party.aliases : []) addHidden(alias, false)
  }
  const sharedWord = (word: string): boolean =>
    hiddenWords.some((other) => formsMatch(word, other))
  const names: string[] = []
  const exclusiveKeys = new Set<string>()
  const sharedKeys = new Set<string>()
  const exclusiveLatin = new Set<string>()
  const sharedLatin = new Set<string>()
  const exclusiveDevanagari = new Set<string>()
  const sharedDevanagari = new Set<string>()
  const addWord = (word: string): void => {
    const key = compareForm(word)
    if (key === '') return
    const shared = sharedWord(word)
    if (DEVANAGARI.test(word)) {
      (shared ? sharedDevanagari : exclusiveDevanagari).add(canonicalDevanagari(word))
    } else if (LATIN_WORD.test(word)) {
      (shared ? sharedLatin : exclusiveLatin).add(word)
    }
    (shared ? sharedKeys : exclusiveKeys).add(key)
  }
  for (const party of Array.isArray(parties) ? parties : []) {
    if (party === null || typeof party !== 'object' || party.hidden === true) continue
    for (const raw of [party.name, ...(Array.isArray(party.aliases) ? party.aliases : [])]) {
      if (typeof raw !== 'string' || raw === '') continue
      const key = compareForm(raw)
      if (key === '') continue
      if (hiddenFullKeys.has(key)) continue
      names.push(raw)
      const rawWords = [...raw.matchAll(WORD_IN_NAME)].map((match) => match[0])
      if (rawWords.length > 1) exclusiveKeys.add(key)
      for (const word of rawWords) addWord(word)
      for (const dev of devanagariWordsOfName(raw)) addWord(dev)
    }
  }
  return { names, exclusiveKeys, sharedKeys, exclusiveLatin, sharedLatin, exclusiveDevanagari, sharedDevanagari }
}
const isProtectedWord = (protection: VisibleProtection, raw: string, texts: readonly string[]): boolean => {
  if (typeof raw !== 'string') return false
  const key = compareForm(raw)
  if (key === '') return false
  if (protection.exclusiveKeys.has(key)) return true
  let shared = protection.sharedKeys.has(key)
  const folded = fold(raw)
  if (!shared && folded !== '') {
    for (const match of folded.matchAll(TEXT_WORD)) {
      const token = match[0]
      for (const latin of protection.exclusiveLatin) if (devanagariMatches(token, latin)) return true
      if (DEVANAGARI.test(token) && protection.exclusiveDevanagari.has(canonicalDevanagari(token))) return true
      for (const latin of protection.sharedLatin) if (devanagariMatches(token, latin)) shared = true
      if (DEVANAGARI.test(token) && protection.sharedDevanagari.has(canonicalDevanagari(token))) shared = true
    }
  }
  return shared && shieldedByVisible(protection, raw, texts)
}

/** The aliases a hidden word for this person carries when the person is named in the texts, else null. Every known
 *  spelling comes along: the person's own aliases, the names the mask map reads out of their fields, the spellings the
 *  guard reads that mask() missed, the single words left visible in the text (surname-only, first-name-only), the
 *  Devanagari spellings of a Latin word and the other Devanagari spellings of a Devanagari word, and the single words
 *  of the person's names so a later request that uses one alone still hides it. Too much hidden is safe; one hidden
 *  spelling readable is not. A visible party's name, or any part of it that no hidden person shares, is never hidden. */
const hiddenAliasesFor = (person: CasePerson, texts: readonly string[], parties: readonly Party[],
  hidden: readonly CasePerson[]): string[] | null => {
  const protection = visibleProtectionOf(parties, hidden)
  const shape = partyShapeOf(person)
  const map = buildMaskMapFromParties([shape])
  const words = personNameWords(person)
  const scriptWords = [...new Set(words.flatMap((word) => devanagariWordsOfName(word)))]
  const knownWords = [...new Set([...words, ...scriptWords])].filter((word) => !isProtectedWord(protection, word, texts))
  const knownLatinKeys = new Set<string>()
  const knownDevanagariKeys = new Set<string>()
  for (const word of knownWords) {
    if (DEVANAGARI.test(word)) knownDevanagariKeys.add(canonicalDevanagari(word))
    else knownLatinKeys.add(compareForm(word))
  }
  const namesInText = (text: string): boolean => {
    const clean = text.normalize('NFC').replace(/[\u200c-\u200d\u2060\u00ad]/gu, '')
    for (const match of clean.matchAll(TEXT_WORD)) {
      const token = match[0]
      if (DEVANAGARI.test(token)) {
        if (knownDevanagariKeys.has(canonicalDevanagari(token))) return true
      } else if (knownLatinKeys.has(compareForm(token))) return true
    }
    return false
  }
  const latinWords = words.filter((word) => LATIN_WORD.test(word))
  let named = false
  const extra: string[] = []
  for (const text of texts) {
    if (typeof text !== 'string' || text === '') continue
    const found = findUnmasked(text, map)
    const masked = mask(text, map)
    if (found.length > 0 || masked !== text) named = true
    if (namesInText(text)) named = true
    for (const original of found) extra.push(...missedSpellings(text, masked, original))
    for (const part of visibleNameParts(masked, [shape])) {
      if (!isStandaloneNameWord(part.word) || isProtectedWord(protection, part.word, texts)) continue
      extra.push(part.word)
      named = true
    }
    for (const word of latinWords) {
      for (const match of devanagariSpellingsIn(text, word)) {
        if (isProtectedWord(protection, match, texts)) continue
        extra.push(match)
        named = true
      }
    }
  }
  if (!named) return null
  const aliases: string[] = []
  const held = new Set<string>()
  const nameKey = compareForm(person.name)
  if (nameKey !== '') held.add(nameKey)
  const keep = (raw: string): void => {
    if (typeof raw !== 'string' || isProtectedWord(protection, raw, texts)) return
    const key = compareForm(raw)
    if (key === '' || held.has(key)) return
    if (!key.includes(' ') && COMMON_NAME_WORDS.has(key)) return
    held.add(key)
    aliases.push(fold(raw))
  }
  for (const alias of aliasesOf(person)) keep(alias)
  for (const entry of map.entries) keep(entry.original)
  for (const raw of extra) keep(raw)
  for (const part of visibleNameParts([person.name, ...aliasesOf(person)].join(' '), [shape])) keep(part.word)
  for (const word of words) keep(word)
  for (const word of scriptWords) keep(word)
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
    // A legacy 'order' link on a chronology row (itemKind 'order', id not 'order') is the date-row slot, so replacing
    // the row replaces that link instead of leaving two links on one row.
    const linked = links.findIndex((held) => (held.itemKind === itemKind && held.itemId === itemId)
      || (itemKind === 'date' && itemId !== 'order' && held.itemId === itemId
        && (held.itemKind === 'date' || held.itemKind === 'order')))
    if (linked >= 0) links[linked] = link
    else links.push(link)
  }

  const parties: Party[] = Array.isArray(base.parties) ? [...base.parties] : []
  const covered = partyKeys(parties)
  let nextOrder = parties.reduce((highest, party) => Math.max(highest, party.order), 0) + 1
  const hiddenAdded: string[] = []
  const hidden = hiddenPeople(people)
  for (const person of hidden) {
    const own = ownKeysOf(person)
    // A person already on the paper may still have a further alias (a short surname) that the words now carry.
    const aliases = hiddenAliasesFor(person, texts, parties, hidden)
    if (aliases === null) continue
    const allCovered = own.length > 0 && own.every((key) => covered.has(key))
    const fresh = aliases.filter((alias) => !covered.has(compareForm(alias)))
    if (allCovered && fresh.length === 0) continue
    parties.push({ id: stamp.newId(), role: 'other_person', order: nextOrder, name: person.name,
      aliases: allCovered ? fresh : aliases, description: HIDDEN_WORD_DESCRIPTION, hidden: true })
    nextOrder += 1
    hiddenAdded.push(person.name)
    for (const key of own) covered.add(key)
    for (const alias of fresh) covered.add(compareForm(alias))
  }

  const next = withPaperState(base, { ...state, links })
  const nextMatter = { ...(next as Record<string, unknown>), facts, chronology, impugnedOrder, parties } as unknown as CaseMatter
  return { matter: nextMatter, items: placed, hiddenAdded }
}

/** The Devanagari runs from a detector that belong to a hidden person and to no visible party: a hidden person's
 *  derived words match every word of the run, while a visible party's own name in Devanagari is never hidden. */
export const devanagariRunsForHidden = (runs: readonly string[], people: readonly CasePerson[],
  parties: readonly Party[]): string[] => {
  const hiddenPhrases = new Set<string>()
  const hiddenWords = new Set<string>()
  const addHidden = (raw: string): void => {
    if (typeof raw !== 'string') return
    const key = compareForm(raw)
    if (key !== '') hiddenPhrases.add(key)
    for (const word of devanagariWordsOfName(raw)) hiddenWords.add(compareForm(word))
  }
  for (const person of hiddenPeople(people)) {
    addHidden(person.name)
    for (const alias of aliasesOf(person)) addHidden(alias)
  }
  const visiblePhrases = new Set<string>()
  const visibleWords = new Set<string>()
  const addVisible = (raw: string): void => {
    if (typeof raw !== 'string') return
    const key = compareForm(raw)
    if (key !== '') visiblePhrases.add(key)
    for (const word of devanagariWordsOfName(raw)) visibleWords.add(compareForm(word))
  }
  for (const party of Array.isArray(parties) ? parties : []) {
    if (party === null || typeof party !== 'object' || party.hidden === true) continue
    addVisible(party.name)
    for (const alias of Array.isArray(party.aliases) ? party.aliases : []) addVisible(alias)
  }
  const out: string[] = []
  for (const raw of Array.isArray(runs) ? runs : []) {
    if (typeof raw !== 'string') continue
    const phrase = fold(raw)
    const key = compareForm(phrase)
    if (key === '') continue
    const words = phrase.split(/\s+/u).map(compareForm).filter((word) => word !== '')
    if (visiblePhrases.has(key) || (words.length > 0 && words.every((word) => visibleWords.has(word)))) continue
    if (hiddenPhrases.has(key) || (words.length > 0 && words.every((word) => hiddenWords.has(word)))) out.push(phrase)
  }
  return out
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
  const hidden = hiddenPeople(people)
  for (const person of hidden) {
    const own = ownKeysOf(person)
    // A person already on the paper may still have a further alias (a short surname) that the texts now carry.
    const aliases = hiddenAliasesFor(person, texts, parties, hidden)
    if (aliases === null) continue
    const allCovered = own.length > 0 && own.every((key) => covered.has(key))
    const fresh = aliases.filter((alias) => !covered.has(compareForm(alias)))
    if (allCovered && fresh.length === 0) continue
    parties.push({ id: newId(), role: 'other_person', order: nextOrder, name: person.name,
      aliases: allCovered ? fresh : aliases, description: HIDDEN_WORD_DESCRIPTION, hidden: true })
    nextOrder += 1
    added.push(person.name)
    for (const key of own) covered.add(key)
    for (const alias of fresh) covered.add(compareForm(alias))
  }
  // Words the caller's detector found: only a Devanagari run that matches a hidden person is hidden, never a visible
  // party's own name and never an unrelated Devanagari run. A word already on the paper's list is left as it is.
  for (const raw of devanagariRunsForHidden(extraHidden, people, parties)) {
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
