// The forms, words and endings read from the case register's people. Pure functions, no clock and no storage.
// A whole form (two words or more) is searched as it stands; a single word is searched with the advocate's choice,
// and a word with no choice is asked. A found piece is the original text with its offsets, without its ending, which
// is returned apart.
import { compareForm } from './masking'
import { isOrdinaryHindiWord } from './hindiOrdinaryWords'

export interface FormsPerson {
  id: string
  name: string
  aliases?: readonly string[]
  /** A visible party: their own full name stays readable and gives no row. */
  visible?: boolean
}

export interface Piece {
  textIndex: number
  start: number
  end: number
  text: string
  ending: string
  endingStart: number | null
  endingEnd: number | null
  personId: string
  kind: 'form' | 'word'
}

export interface Row {
  personId: string
  word: string
  sentences: string[]
  /** How many times the word stands in each shown sentence. */
  sentenceCounts?: number[]
  /** The whole sentence behind each shown one: a long sentence is shown in parts, and its key needs every word. */
  wholeSentences?: string[]
  /** Longer words that begin with this hidden word (जानकी for जान). */
  joined: string[]
  /** The same longer words exactly as they stand in the texts, every spelling once. */
  joinedAsTyped?: string[]
}

export interface FindResult {
  hide: Piece[]
  rows: Row[]
}

// The closed list of endings a name may carry. जी may be followed by one more ending (जी ने, जी को ...).
export const ENDINGS: readonly string[] = [
  'ने', 'को', 'का', 'के', 'की', 'से', 'में', 'पर', 'तक', 'जी', 'द्वारा', 'भी', 'ही', "'s", 'ji',
]

const TITLES = new Set([
  'shri', 'shree', 'sri', 'smt', 'shrimati', 'mr', 'mrs', 'ms', 'dr', 'adv', 'advocate',
  'श्री', 'श्रीमती', 'सुश्री', 'डॉ', 'कुमारी',
])

const COMPANY_ENDINGS = new Set([
  'pvt', 'ltd', 'llp', 'limited', 'private', 'co', 'inc', 'corp', 'corporation', 'company',
  'opc', 'plc', 'pte', 'प्रा', 'लि',
])

const NUKTA_LETTERS: Readonly<Record<string, string>> = {
  '\u0958': 'क', '\u0959': 'ख', '\u095A': 'ग', '\u095B': 'ज', '\u095C': 'ड', '\u095D': 'ढ',
  '\u095E': 'फ', '\u095F': 'य', '\u0929': 'न', '\u0931': 'र', '\u0934': 'ळ',
}

const APOSTROPHES = new Set(['\u2018', '\u2019', '\u02bc', '`', '\u00b4', "'"])
const MARK_RE = /\p{M}/u
const TOKEN_CHAR_RE = /[\p{L}\p{M}\p{N}]/u
const DIGIT_CHAR_RE = /\p{N}/u
const LETTER_MARK_RE = /[\p{L}\p{M}]/u
const WORD_FORBIDDEN_RE = /[\p{L}\p{N}\p{M}]/u

interface Folded { norm: string; fStart: Int32Array; fEnd: Int32Array }

const isInvisibleCode = (cp: number): boolean =>
  cp === 0x034F || cp === 0x180E || cp === 0x00AD || cp === 0x200B || cp === 0xFEFF ||
  (cp >= 0xFE00 && cp <= 0xFE0F) || (cp >= 0xE0100 && cp <= 0xE01EF) ||
  (cp >= 0x200C && cp <= 0x200F) || (cp >= 0x202A && cp <= 0x202E) || (cp >= 0x2060 && cp <= 0x206F)

const isJoiningInvisible = (cp: number): boolean =>
  cp === 0x034F || cp === 0x200C || cp === 0x200D || cp === 0x2060 ||
  (cp >= 0xFE00 && cp <= 0xFE0F) || (cp >= 0xE0100 && cp <= 0xE01EF) ||
  (cp >= 0x200E && cp <= 0x200F) || (cp >= 0x202A && cp <= 0x202E) || (cp >= 0x2066 && cp <= 0x2069)

// Folds each base and its marks by NFKC, keeping the original span of every folded character.
const foldClusters = (text: string): Folded => {
  const n = text.length
  if (!/[\u0080-\uffff]/u.test(text)) {
    let norm = text.toLowerCase()
    if (text.includes('`')) norm = norm.replace(/`/g, "'")
    const fStart = new Int32Array(n)
    const fEnd = new Int32Array(n)
    for (let k = 0; k < n; k++) { fStart[k] = k; fEnd[k] = k + 1 }
    return { norm, fStart, fEnd }
  }
  let cap = n * 2 + 16
  let fStart = new Int32Array(cap)
  let fEnd = new Int32Array(cap)
  const parts: string[] = []
  let outLen = 0
  const ensure = (need: number): void => {
    if (outLen + need <= fStart.length) return
    while (cap < outLen + need) cap *= 2
    const nextStart = new Int32Array(cap)
    nextStart.set(fStart.subarray(0, outLen))
    const nextEnd = new Int32Array(cap)
    nextEnd.set(fEnd.subarray(0, outLen))
    fStart = nextStart
    fEnd = nextEnd
  }
  const emit = (out: string, a: number, b: number): void => {
    if (out === '') return
    ensure(out.length)
    parts.push(out)
    for (let k = 0; k < out.length; k++) { fStart[outLen] = a; fEnd[outLen] = b; outLen++ }
  }
  let i = 0
  while (i < n) {
    const code = text.charCodeAt(i)
    if (code < 0x80) {
      const nextCode = i + 1 < n ? text.charCodeAt(i + 1) : 0
      const nextIsMark = i + 1 < n && nextCode >= 0x0300 && MARK_RE.test(text[i + 1] as string)
      if (!nextIsMark) {
        const runStart = i
        while (i < n) {
          const c = text.charCodeAt(i)
          if (c >= 0x80) break
          if (i + 1 < n) {
            const nc = text.charCodeAt(i + 1)
            if (nc >= 0x0300 && MARK_RE.test(text[i + 1] as string)) break
          }
          i++
        }
        let run = text.slice(runStart, i).toLowerCase()
        if (run.includes('`')) run = run.replace(/`/g, "'")
        ensure(run.length)
        parts.push(run)
        for (let k = 0; k < run.length; k++) {
          fStart[outLen] = runStart + k
          fEnd[outLen] = runStart + k + 1
          outLen++
        }
        continue
      }
    }
    const cp = text.codePointAt(i) as number
    const ch = String.fromCodePoint(cp)
    const width = ch.length
    if (cp === 0x00AD) {
      let j = i + width
      while (j < n && (text[j] === ' ' || text[j] === '\t')) j++
      if (j < n && (text[j] === '\n' || text[j] === '\r')) emit('-', i, i + width)
      i += width
      continue
    }
    if (cp === 0x200B || cp === 0xFEFF) { emit(' ', i, i + width); i += width; continue }
    if (!MARK_RE.test(ch) && isInvisibleCode(cp)) { i += width; continue }
    let cluster = ch
    let j = i + width
    while (j < n) {
      const c2 = text.codePointAt(j) as number
      if (c2 === 0x00AD) break
      const ch2 = String.fromCodePoint(c2)
      if (MARK_RE.test(ch2) || isJoiningInvisible(c2)) { cluster += ch2; j += ch2.length; continue }
      break
    }
    const endOrig = j
    const normalized = cluster.normalize('NFKC')
    for (const outCh of normalized) {
      const cpo = outCh.codePointAt(0) as number
      if (cpo === 0x200B || cpo === 0xFEFF) { emit(' ', i, endOrig); continue }
      if (cpo === 0x00AD) continue
      if (isInvisibleCode(cpo)) continue
      const mapped: string | undefined = NUKTA_LETTERS[outCh]
      let base = mapped !== undefined ? mapped : outCh
      if (base === '\u093C') continue
      if (APOSTROPHES.has(base)) base = "'"
      emit(base.toLowerCase(), i, endOrig)
    }
    i = j
  }
  return { norm: parts.join(''), fStart, fEnd }
}

/** compareForm plus nukta removed: the same result for composed and decomposed nukta letters. */
export function foldName(text: string): string {
  return compareForm(foldClusters(text).norm)
}

const ENDING_SET = new Set(ENDINGS.map((ending) => foldName(ending)))
const ENDINGS_BY_LENGTH = [...ENDINGS].sort((a, b) => b.length - a.length)

const isAsciiSingle = (word: string): boolean => word.length === 1 && word >= 'a' && word <= 'z'

const isTokenAt = (norm: string, at: number): boolean => {
  if (at >= norm.length) return false
  const code = norm.charCodeAt(at)
  if (code < 0x80) return (code >= 97 && code <= 122) || (code >= 65 && code <= 90) || (code >= 48 && code <= 57)
  const ch = String.fromCodePoint(norm.codePointAt(at) as number)
  return TOKEN_CHAR_RE.test(ch)
}

const isLetterAt = (norm: string, at: number): boolean => {
  if (at < 0 || at >= norm.length) return false
  const code = norm.charCodeAt(at)
  if (code < 0x80) return (code >= 97 && code <= 122) || (code >= 65 && code <= 90)
  const ch = String.fromCodePoint(norm.codePointAt(at) as number)
  return LETTER_MARK_RE.test(ch)
}

interface FormPart { words: string[]; initials: boolean[] }

const splitFoldedWords = (folded: string): FormPart => {
  const words: string[] = []
  let pos = 0
  while (pos < folded.length) {
    if (!isTokenAt(folded, pos)) { pos++; continue }
    const start = pos
    pos++
    while (pos < folded.length) {
      if (isTokenAt(folded, pos)) { pos++; continue }
      if (folded[pos] === "'" && isTokenAt(folded, pos + 1)) { pos++; continue }
      break
    }
    words.push(folded.slice(start, pos))
  }
  const merged: string[] = []
  const initials: boolean[] = []
  let i = 0
  while (i < words.length) {
    const word = words[i] as string
    if (isAsciiSingle(word)) {
      let j = i
      let run = ''
      while (j < words.length && isAsciiSingle(words[j] as string)) { run += words[j] as string; j++ }
      merged.push(run)
      initials.push(j - i >= 2)
      i = j
    } else {
      merged.push(word)
      initials.push(false)
      i++
    }
  }
  return { words: merged, initials }
}

const letterCount = (word: string): number => {
  let count = 0
  for (const ch of word) if (LETTER_MARK_RE.test(ch)) count++
  return count
}

// A form written without any whitespace is one word, even with a dot or hyphen inside it; a form with whitespace
// keeps the words it is written with.
const formWords = (raw: string): FormPart => {
  const folded = foldClusters(raw).norm
  const own = folded.trim()
  if (!/\s/u.test(raw) && own !== '' && !/\s/u.test(own)) return { words: [own], initials: [false] }
  return splitFoldedWords(compareForm(folded))
}

const formsOf = (person: FormsPerson): string[] => {
  const raw = [person.name, ...(Array.isArray(person.aliases) ? person.aliases : [])]
  return raw.filter((one): one is string => typeof one === 'string')
}

const offeredFromParts = (partList: readonly FormPart[]): { words: string[]; notLookedForAlone: string[] } => {
  const words: string[] = []
  const notLookedForAlone: string[] = []
  const add = (list: string[], value: string): void => { if (!list.includes(value)) list.push(value) }
  for (const parsed of partList) {
    const parts = parsed.words
    if (parts.length === 0) continue
    const company = parts.some((part) => COMPANY_ENDINGS.has(part))
    for (const part of parts) {
      if (company) { add(notLookedForAlone, part); continue }
      if (TITLES.has(part) || ENDING_SET.has(part) || COMPANY_ENDINGS.has(part)) { add(notLookedForAlone, part); continue }
      if (letterCount(part) < 2) { add(notLookedForAlone, part); continue }
      add(words, part)
    }
  }
  return { words, notLookedForAlone }
}

/** The single words of a person's forms, and the words left out of word choices. */
export function wordsOfForms(person: FormsPerson): { words: string[]; notLookedForAlone: string[] } {
  return offeredFromParts(formsOf(person).map(formWords))
}

interface Token { word: string; ns: number; ne: number; os: number; oe: number }

interface Unit {
  word: string
  n: number[] | null
  os: number[] | null
  oe: number[] | null
  baseNorm: number
  starts: number[] | null
  startNorm: number
  endNorm: number
  startOrig: number
  endOrig: number
  multiToken: boolean
  firstTokenLen: number
  firstTokenSingle: boolean
}

const unitN = (unit: Unit, i: number): number => unit.n === null ? unit.baseNorm + i : unit.n[i] as number
const unitOs = (ft: FoldedText, unit: Unit, i: number): number =>
  unit.os === null ? ft.fStart[unit.baseNorm + i] as number : unit.os[i] as number
const unitOe = (ft: FoldedText, unit: Unit, i: number): number =>
  unit.oe === null ? ft.fEnd[unit.baseNorm + i] as number : unit.oe[i] as number

interface FoldedText {
  norm: string
  fStart: Int32Array
  fEnd: Int32Array
  tokens: Token[]
  units: Unit[]
}

const hyphenLineGap = (gap: string): boolean => /^[ \t]*[-\u2010\u2011][ \t]*\r?\n[\s]*$/u.test(gap)
const lineBreakGap = (gap: string): boolean => /^[ \t]*\r?\n[\s]*$/u.test(gap)
const spaceGap = (gap: string): boolean => /^\s+$/u.test(gap)
const wordGap = (gap: string): boolean =>
  gap.length > 0 && (gap.length <= 6 || gap.replace(/\s+/gu, ' ').length <= 6) && !WORD_FORBIDDEN_RE.test(gap)

const foldText = (text: string): FoldedText => {
  const folded = foldClusters(text)
  const { norm, fStart, fEnd } = folded
  const tokens: Token[] = []
  let i = 0
  while (i < norm.length) {
    if (!isTokenAt(norm, i)) { i++; continue }
    const ns = i
    i++
    while (i < norm.length) {
      if (isTokenAt(norm, i)) { i++; continue }
      if (norm[i] === "'") {
        if (isTokenAt(norm, i + 1)) { i++; continue }
      }
      break
    }
    const ne = i
    tokens.push({ word: norm.slice(ns, ne), ns, ne, os: fStart[ns] as number, oe: fEnd[ne - 1] as number })
  }
  const units: Unit[] = []
  let ti = 0
  while (ti < tokens.length) {
    const group: Token[] = [tokens[ti] as Token]
    ti++
    while (ti < tokens.length) {
      const prev = group[group.length - 1] as Token
      const next = tokens[ti] as Token
      if (hyphenLineGap(norm.slice(prev.ne, next.ns))) { group.push(next); ti++ } else break
    }
    const firstToken = group[0] as Token
    const firstTokenLen = firstToken.word.length
    if (group.length === 1) {
      units.push({
        word: firstToken.word, n: null, os: null, oe: null, baseNorm: firstToken.ns, starts: null,
        startNorm: firstToken.ns,
        endNorm: firstToken.ne,
        startOrig: firstToken.os,
        endOrig: firstToken.oe,
        multiToken: false,
        firstTokenLen,
        firstTokenSingle: firstTokenLen === 1 && isAsciiSingle(firstToken.word),
      })
      continue
    }
    const totalLen = group.reduce((sum, tok) => sum + tok.word.length, 0)
    const n: number[] = new Array(totalLen)
    const os: number[] = new Array(totalLen)
    const oe: number[] = new Array(totalLen)
    const starts: number[] = []
    let word = ''
    let at = 0
    for (const tok of group) {
      starts.push(word.length)
      word += tok.word
      for (let k = 0; k < tok.word.length; k++) {
        const pos = tok.ns + k
        n[at] = pos
        os[at] = fStart[pos] as number
        oe[at] = fEnd[pos] as number
        at++
      }
    }
    units.push({
      word, n, os, oe, baseNorm: n[0] as number, starts,
      startNorm: n[0] as number,
      endNorm: (n[n.length - 1] as number) + 1,
      startOrig: os[0] as number,
      endOrig: oe[oe.length - 1] as number,
      multiToken: true,
      firstTokenLen,
      firstTokenSingle: firstTokenLen === 1 && isAsciiSingle(firstToken.word),
    })
  }
  return { norm, fStart, fEnd, tokens, units }
}

interface MatchEnd { endUi: number; endCi: number; endNorm: number; endOrig: number }

const atTokenStart = (unit: Unit, ci: number): boolean =>
  unit.starts === null ? ci === 0 : unit.starts.includes(ci)

const matchFrom = (ft: FoldedText, target: string, startUi: number, startCi: number): MatchEnd | null => {
  const units = ft.units
  let consumed = 0
  let ui = startUi
  let ci = startCi
  let guard = 0
  const allowLine = atTokenStart(units[ui] as Unit, ci)
  let limit = (units[ui] as Unit).word.length
  while (consumed < target.length) {
    if (++guard > 128) return null
    const unit = units[ui]
    if (unit === undefined) return null
    const len = Math.min(unit.word.length, limit)
    let j = ci
    while (j < len && consumed < target.length && unit.word[j] === target[consumed]) { j++; consumed++ }
    if (consumed === target.length) {
      return {
        endUi: ui, endCi: j,
        endNorm: unitN(unit, j - 1) + 1,
        endOrig: unitOe(ft, unit, j - 1),
      }
    }
    if (j < unit.word.length) return null
    const nextUnit = units[ui + 1]
    if (nextUnit === undefined) return null
    const gap = ft.norm.slice(unit.endNorm, nextUnit.startNorm)
    const single = unit.word.length === 1 && isAsciiSingle(unit.word) && ci === 0
    const nextSingle = nextUnit.word.length === 1 && isAsciiSingle(nextUnit.word)
    const canInitial = single && wordGap(gap) && (nextSingle || nextUnit.firstTokenSingle)
    const canLine = allowLine && lineBreakGap(gap)
    if (!canInitial && !canLine) return null
    if (canInitial && !nextSingle) limit = nextUnit.firstTokenLen
    else limit = nextUnit.word.length
    ui++
    ci = 0
  }
  return null
}

const nextFormStart = (ft: FoldedText, m: MatchEnd): { ui: number; ci: number } | null => {
  const unit = ft.units[m.endUi] as Unit
  if (m.endCi < unit.word.length) {
    if (!atTokenStart(unit, m.endCi)) return null
    const gap = ft.norm.slice(unitN(unit, m.endCi - 1) + 1, unitN(unit, m.endCi))
    if (!wordGap(gap) && !hyphenLineGap(gap)) return null
    return { ui: m.endUi, ci: m.endCi }
  }
  const nextIdx = m.endUi + 1
  const nextUnit = ft.units[nextIdx]
  if (nextUnit === undefined) return null
  const gap = ft.norm.slice(m.endNorm, nextUnit.startNorm)
  if (nextUnit.word === 'जी' && spaceGap(gap)) {
    const after = ft.units[nextIdx + 1]
    if (after !== undefined && spaceGap(ft.norm.slice(nextUnit.endNorm, after.startNorm))) {
      return { ui: nextIdx + 1, ci: 0 }
    }
  }
  if (!wordGap(gap)) return null
  return { ui: nextIdx, ci: 0 }
}

const parseEndingSequence = (suffix: string): string[] | null => {
  let pos = 0
  const out: string[] = []
  while (pos < suffix.length) {
    if (out.length >= 2) return null
    const rest = suffix.slice(pos)
    let matched: string | null = null
    for (const ending of ENDINGS_BY_LENGTH) {
      if (rest.startsWith(ending)) { matched = ending; break }
    }
    if (matched === null && rest.startsWith("'")) {
      const after = rest.slice(1)
      for (const ending of ENDINGS_BY_LENGTH) {
        if (ending === "'s") continue
        if (after.startsWith(ending)) { matched = `'${ending}`; break }
      }
    }
    if (matched === null) return null
    out.push(matched)
    pos += matched.length
  }
  return out.length > 0 ? out : null
}

const endingBare = (ending: string): string => ending === "'s" ? "'s" : ending.startsWith("'") ? ending.slice(1) : ending
const endingIsKi = (ending: string): boolean => endingBare(ending) === 'की'
const endingIsPlain = (ending: string): boolean =>
  !endingIsKi(ending) && (ending === "'s" || ENDING_SET.has(ending) || ENDING_SET.has(endingBare(ending)))
// की, जी and ji can also be the end of another name (जानकी for जान, Ramji for ram), so a short or ordinary stem with
// one of them joined gives a row instead of a silent piece.
const endingIsNameLike = (ending: string): boolean => {
  const bare = endingBare(ending)
  return bare === 'की' || bare === 'जी' || bare === 'ji'
}
const stemIsNameLike = (stem: string): boolean => /^[a-z]+$/u.test(stem) ? stem.length <= 4 : isOrdinaryHindiWord(stem)

interface EndingResult {
  ending: string
  endingStart: number | null
  endingEnd: number | null
  endings: string[]
}

const collectEnding = (ft: FoldedText, text: string, m: MatchEnd): EndingResult | null => {
  const unit = ft.units[m.endUi] as Unit
  const remainder = unit.word.slice(m.endCi)
  const endings: string[] = []
  let attachedStartOrig: number | null = null
  if (remainder !== '') {
    const parsed = parseEndingSequence(remainder)
    if (parsed === null) return null
    for (const one of parsed) endings.push(one)
    attachedStartOrig = unitOs(ft, unit, m.endCi)
  }
  let afterNorm = unit.endNorm
  let nextIdx = m.endUi + 1
  let sepStartOrig: number | null = null
  let sepEndOrig: number | null = null
  while (endings.length < 2) {
    const nu = ft.units[nextIdx]
    if (nu === undefined) break
    if (!spaceGap(ft.norm.slice(afterNorm, nu.startNorm))) break
    if (!ENDING_SET.has(nu.word)) break
    if (sepStartOrig === null) sepStartOrig = nu.startOrig
    sepEndOrig = nu.endOrig
    endings.push(nu.word)
    afterNorm = nu.endNorm
    nextIdx++
  }
  if (endings.length === 0) return { ending: '', endingStart: null, endingEnd: null, endings }
  const endingStart = attachedStartOrig !== null ? attachedStartOrig : sepStartOrig
  const endingEnd = sepEndOrig !== null ? sepEndOrig : unit.endOrig
  if (endingStart === null || endingEnd === null) {
    return { ending: '', endingStart: null, endingEnd: null, endings: [] }
  }
  return { ending: text.slice(endingStart, endingEnd), endingStart, endingEnd, endings }
}

interface FoundSpan {
  start: number
  end: number
  ending: string
  endingStart: number | null
  endingEnd: number | null
}

const findFormAt = (ft: FoldedText, text: string, words: string[], startUi: number, startCi: number): FoundSpan | null => {
  let posUi = startUi
  let posCi = startCi
  let last: MatchEnd | null = null
  for (let wi = 0; wi < words.length; wi++) {
    const target = words[wi] as string
    const m = matchFrom(ft, target, posUi, posCi)
    if (m === null) return null
    if (wi === words.length - 1) { last = m; break }
    const next = nextFormStart(ft, m)
    if (next === null) return null
    posUi = next.ui
    posCi = next.ci
    last = m
  }
  if (last === null) return null
  const ending = collectEnding(ft, text, last)
  if (ending === null) return null
  const unit = ft.units[startUi] as Unit
  return {
    start: unitOs(ft, unit, startCi),
    end: last.endOrig,
    ending: ending.ending,
    endingStart: ending.endingStart,
    endingEnd: ending.endingEnd,
  }
}

interface Occurrence { startUi: number; startCi: number; endUi: number; endCi: number }

interface TrieNode { next: Map<string, TrieNode>; ids: number[] }

const makeNode = (): TrieNode => ({ next: new Map<string, TrieNode>(), ids: [] })

const buildTrie = (targets: readonly string[]): TrieNode => {
  const root = makeNode()
  for (let id = 0; id < targets.length; id++) {
    let node = root
    for (const ch of targets[id] as string) {
      let child = node.next.get(ch)
      if (child === undefined) { child = makeNode(); node.next.set(ch, child) }
      node = child
    }
    node.ids.push(id)
  }
  return root
}

const scanOccurrences = (ft: FoldedText, root: TrieNode, count: number): Array<Occurrence[] | undefined> => {
  const occ: Array<Occurrence[] | undefined> = Array.from({ length: count }, () => undefined)
  const addOcc = (id: number, one: Occurrence): void => {
    const list = occ[id]
    if (list === undefined) occ[id] = [one]
    else list.push(one)
  }
  for (let u0 = 0; u0 < ft.units.length; u0++) {
    const first = ft.units[u0] as Unit
    const allowLine = (ci: number): boolean => atTokenStart(first, ci)
    for (let s0 = 0; s0 < first.word.length; s0++) {
      let node = root
      let ui = u0
      let ci = s0
      let steps = 0
      let limit = first.word.length
      const allow = allowLine(s0)
      while (steps++ < 128) {
        const unit = ft.units[ui]
        if (unit === undefined) break
        const w = unit.word
        const len = Math.min(w.length, limit)
        let j = ci
        let stop = false
        while (j < len) {
          const nxt = node.next.get(w[j] as string)
          if (nxt === undefined) { stop = true; break }
          node = nxt
          j++
          if (node.ids.length > 0) {
            for (const id of node.ids) {
              addOcc(id, { startUi: u0, startCi: s0, endUi: ui, endCi: j })
            }
          }
        }
        if (stop || node.next.size === 0) break
        if (j < w.length) break
        const nextUnit = ft.units[ui + 1]
        if (nextUnit === undefined) break
        const gap = ft.norm.slice(unit.endNorm, nextUnit.startNorm)
        const single = w.length === 1 && isAsciiSingle(w) && ci === 0
        const nextSingle = nextUnit.word.length === 1 && isAsciiSingle(nextUnit.word)
        const canInitial = single && wordGap(gap) && (nextSingle || nextUnit.firstTokenSingle)
        const canLine = allow && lineBreakGap(gap)
        if (!canInitial && !canLine) break
        if (canInitial && !nextSingle) limit = nextUnit.firstTokenLen
        else limit = nextUnit.word.length
        ui++
        ci = 0
      }
    }
  }
  return occ
}

interface Interval { s: number; e: number }

class IntervalIndex {
  private readonly starts: number[] = []
  private readonly ends: number[] = []

  constructor(intervals: readonly Interval[]) {
    const sorted = intervals.filter((one) => one.e > one.s).sort((a, b) => a.s - b.s)
    let curS = -1
    let curE = -1
    for (const one of sorted) {
      if (curE > curS && one.s <= curE) {
        if (one.e > curE) curE = one.e
      } else {
        if (curE > curS) { this.starts.push(curS); this.ends.push(curE) }
        curS = one.s
        curE = one.e
      }
    }
    if (curE > curS) { this.starts.push(curS); this.ends.push(curE) }
  }

  overlaps(s: number, e: number): boolean {
    let lo = 0
    let hi = this.starts.length - 1
    let idx = -1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if ((this.starts[mid] as number) <= s) { idx = mid; lo = mid + 1 } else hi = mid - 1
    }
    if (idx >= 0 && (this.ends[idx] as number) > s) return true
    if (idx + 1 < this.starts.length && (this.starts[idx + 1] as number) < e) return true
    return false
  }
}

interface SentenceBounds { starts: number[]; ends: number[] }

const buildBounds = (text: string): SentenceBounds => {
  const starts: number[] = []
  const ends: number[] = []
  const n = text.length
  let s = 0
  let i = 0
  while (i < n) {
    const ch = text[i] as string
    const dotBreak = ch === '.' && (i + 1 >= n || /[\s"'”’)\]}»]/u.test(text[i + 1] as string))
    if (ch === '!' || ch === '?' || ch === '।' || ch === '॥' || ch === '\n' || dotBreak) {
      const e = i + (ch === '\n' ? 0 : 1)
      starts.push(s)
      ends.push(e)
      s = i + 1
    }
    i++
  }
  starts.push(s)
  ends.push(n)
  return { starts, ends }
}

const sentenceIndexAt = (bounds: SentenceBounds, pos: number): number => {
  let lo = 0
  let hi = bounds.ends.length - 1
  let idx = bounds.ends.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if ((bounds.ends[mid] as number) > pos) { idx = mid; hi = mid - 1 } else lo = mid + 1
  }
  return idx
}

const MAX_SHOWN = 300

interface Mention { start: number; end: number }

/** The sentence as it stands, without the spaces at its ends. */
const wholeSentence = (text: string, bounds: SentenceBounds, idx: number): string =>
  text.slice(bounds.starts[idx] as number, bounds.ends[idx] as number).trim()

/** A sentence up to MAX_SHOWN characters is shown whole. Of a longer one, a part round every mention is shown. */
const shownSentence = (text: string, bounds: SentenceBounds, idx: number, mentions: readonly Mention[]): string => {
  const whole = wholeSentence(text, bounds, idx)
  if (whole.length <= MAX_SHOWN || mentions.length === 0) return whole
  const s = bounds.starts[idx] as number
  const e = Math.max(bounds.ends[idx] as number, ...mentions.map((one) => one.end))
  const side = mentions.length === 1 ? MAX_SHOWN / 2 : MAX_SHOWN / 3
  const parts: Mention[] = []
  for (const one of [...mentions].sort((a, b) => a.start - b.start)) {
    let from = Math.max(s, one.start - side)
    let to = Math.min(e, one.end + side)
    // A part never begins or ends inside a word.
    while (from > s && from < one.start && !/\s/u.test(text[from - 1] as string)) from++
    while (to < e && to > one.end && !/\s/u.test(text[to] as string)) to--
    const last = parts[parts.length - 1]
    if (last !== undefined && from <= last.end + 1) last.end = Math.max(last.end, to)
    else parts.push({ start: from, end: to })
  }
  return parts.map((part) => text.slice(part.start, part.end).trim()).join(' … ')
}

const isDigitAt = (norm: string, at: number): boolean => {
  if (at < 0 || at >= norm.length) return false
  const ch = norm[at] as string
  return DIGIT_CHAR_RE.test(ch)
}

const isAlnumAt = (norm: string, at: number): boolean => {
  if (at < 0 || at >= norm.length) return false
  const code = norm.charCodeAt(at)
  if (code < 0x80) return (code >= 48 && code <= 57) || (code >= 97 && code <= 122)
  const ch = String.fromCodePoint(norm.codePointAt(at) as number)
  return /[\p{L}\p{M}\p{N}]/u.test(ch)
}

const CHUNK_STOP = new Set([' ', '\t', '\n', '\r', '\u00a0', ',', ';', ':', '!', '?', '(', ')', '[', ']', '{', '}', '<', '>', '"', "'", '`', '|', '।', '॥', '\u2018', '\u2019', '\u201c', '\u201d'])
const isChunkChar = (ch: string): boolean => !CHUNK_STOP.has(ch) && !/\s/u.test(ch)

const chunkAround = (text: string, start: number, end: number): string => {
  let l = start
  while (l > 0 && isChunkChar(text[l - 1] as string)) l--
  let r = end
  while (r < text.length && isChunkChar(text[r] as string)) r++
  return text.slice(l, r)
}

const isEmailChunk = (chunk: string): boolean => {
  const trimmed = chunk.replace(/[.,;:]+$/u, '')
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(trimmed)
}

const isFileNameChunk = (chunk: string): boolean => {
  const trimmed = chunk.replace(/[.,;:]+$/u, '')
  if (trimmed === '') return false
  return /\.[\p{L}\p{N}]{2,6}$/u.test(trimmed) && trimmed.lastIndexOf('.') > 0
}

const isEmailOrFile = (text: string, start: number, end: number): boolean => {
  const chunk = chunkAround(text, start, end)
  return isEmailChunk(chunk) || isFileNameChunk(chunk)
}

const occInfo = (ft: FoldedText, occ: Occurrence): {
  startOrig: number; endOrig: number; startNorm: number; endNorm: number
  atStart: boolean; borderBefore: boolean; borderAfter: boolean
  letterBefore: boolean; letterAfter: boolean
} => {
  const su = ft.units[occ.startUi] as Unit
  const eu = ft.units[occ.endUi] as Unit
  const startNorm = unitN(su, occ.startCi)
  const endNorm = unitN(eu, occ.endCi - 1) + 1
  return {
    startOrig: unitOs(ft, su, occ.startCi),
    endOrig: unitOe(ft, eu, occ.endCi - 1),
    startNorm,
    endNorm,
    atStart: atTokenStart(su, occ.startCi),
    borderBefore: isDigitAt(ft.norm, startNorm - 1),
    borderAfter: isDigitAt(ft.norm, endNorm),
    letterBefore: isLetterAt(ft.norm, startNorm - 1),
    letterAfter: isLetterAt(ft.norm, endNorm),
  }
}

const alnumRunAt = (ft: FoldedText, startNorm: number, endNorm: number): [number, number] => {
  let l = startNorm
  while (l > 0 && isAlnumAt(ft.norm, l - 1)) l--
  let r = endNorm
  while (r < ft.norm.length && isAlnumAt(ft.norm, r)) r++
  return [l, r]
}

const choiceKeyForms = (key: string): string[] => {
  const out: string[] = []
  const clusters = foldClusters(key).norm
  const folded = compareForm(clusters).trim()
  if (folded !== '') out.push(folded)
  const own = clusters.trim()
  if (own !== '' && own !== folded) out.push(own)
  return out
}

const foldedChoices = (personId: string, choices: Readonly<Record<string, Readonly<Record<string, 'hide' | 'ask'>> | undefined>>): Map<string, 'hide' | 'ask'> => {
  const out = new Map<string, 'hide' | 'ask'>()
  const raw = choices[personId]
  if (raw === undefined || raw === null) return out
  for (const key of Object.keys(raw)) {
    const value = raw[key]
    if (value !== 'hide' && value !== 'ask') continue
    for (const folded of choiceKeyForms(key)) {
      const before = out.get(folded)
      if (before === 'hide') continue
      out.set(folded, value === 'hide' ? 'hide' : (before === undefined ? 'ask' : before))
    }
  }
  return out
}

const isTitleOrEnding = (word: string): boolean => TITLES.has(word) || ENDING_SET.has(word)

interface MarkedOcc {
  normStart: number
  normEnd: number
  startOrig: number
  endOrig: number
  atStart: boolean
  borderBefore: boolean
  borderAfter: boolean
  endUi: number
  endCi: number
}

const isPlainWord = (word: string): boolean => /^[\p{L}\p{M}\p{N}']+$/u.test(word)

const unitPosAt = (ft: FoldedText, normPos: number): { ui: number; ci: number } | null => {
  let lo = 0
  let hi = ft.units.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const unit = ft.units[mid] as Unit
    if (normPos < unit.startNorm) hi = mid - 1
    else if (normPos >= unit.endNorm) lo = mid + 1
    else {
      let a = 0
      let b = unit.word.length - 1
      while (a <= b) {
        const m = (a + b) >> 1
        const p = unitN(unit, m)
        if (p === normPos) return { ui: mid, ci: m }
        if (p < normPos) a = m + 1
        else b = m - 1
      }
      return null
    }
  }
  return null
}

// A one-word form with a mark inside (A.B., Mira-Rao) is matched in its own spelling on the folded text.
const scanMarkedText = (ft: FoldedText, target: string): MarkedOcc[] => {
  const out: MarkedOcc[] = []
  if (target === '') return out
  let from = 0
  while (from <= ft.norm.length - target.length) {
    const at = ft.norm.indexOf(target, from)
    if (at < 0) break
    from = at + 1
    const end = at + target.length
    if (at > 0 && isLetterAt(ft.norm, at - 1)) continue
    if (end < ft.norm.length && isLetterAt(ft.norm, end)) continue
    const pos = unitPosAt(ft, end - 1)
    out.push({
      normStart: at,
      normEnd: end,
      startOrig: ft.fStart[at] as number,
      endOrig: ft.fEnd[end - 1] as number,
      atStart: true,
      borderBefore: isDigitAt(ft.norm, at - 1),
      borderAfter: isDigitAt(ft.norm, end),
      endUi: pos !== null && unitN(ft.units[pos.ui] as Unit, pos.ci) === end - 1 ? pos.ui : -1,
      endCi: pos !== null && unitN(ft.units[pos.ui] as Unit, pos.ci) === end - 1 ? pos.ci + 1 : -1,
    })
  }
  return out
}

/** Find the pieces of the texts for the whole forms and for every word marked hide or ask. */
export function findPieces(
  texts: readonly string[],
  people: readonly FormsPerson[],
  choices: Readonly<Record<string, Readonly<Record<string, 'hide' | 'ask'>> | undefined>>,
  /** The texts as typed, when some marks of `texts` were read as spaces: same lengths, and what is shown. */
  asTyped: readonly string[] = texts,
): FindResult {
  const folded = texts.map((text) => foldText(text))

  const formEntries: { personId: string; visible: boolean; words: string[] }[] = []
  const allNameWords = new Set<string>()
  const personParts = new Map<string, FormPart[]>()
  const personInitials = new Map<string, Set<string>>()
  for (const person of people) {
    const partList: FormPart[] = []
    const initialsSet = new Set<string>()
    for (const raw of formsOf(person)) {
      const parsed = formWords(raw)
      partList.push(parsed)
      let words = parsed.words
      for (let i = 0; i < words.length; i++) {
        const word = words[i] as string
        allNameWords.add(word)
        if (parsed.initials[i] === true) initialsSet.add(word)
      }
      if (person.visible === true) {
        while (words.length > 1 && TITLES.has(foldName(words[0] as string))) words = words.slice(1)
      }
      if (words.length >= 2) formEntries.push({ personId: person.id, visible: person.visible === true, words })
    }
    personParts.set(person.id, partList)
    personInitials.set(person.id, initialsSet)
  }

  const wordTargets: string[] = []
  const targetIndex = new Map<string, number>()
  const addTarget = (target: string): number => {
    const known = targetIndex.get(target)
    if (known !== undefined) return known
    const id = wordTargets.length
    wordTargets.push(target)
    targetIndex.set(target, id)
    return id
  }
  for (const entry of formEntries) addTarget(entry.words[0] as string)
  // Only a hidden person's words are looked for alone: a visible party's own words are never a question.
  const asked = people.filter((person) => person.visible !== true)
  const personWords = new Map<string, string[]>()
  const markedWords = new Set<string>()
  for (const person of asked) {
    const words = offeredFromParts(personParts.get(person.id) ?? []).words
    personWords.set(person.id, words)
    for (const word of words) {
      addTarget(word)
      if (!isPlainWord(word)) markedWords.add(word)
    }
  }
  const trie = buildTrie(wordTargets)

  const occurrences: Array<Array<Occurrence[] | undefined>> = []
  for (const ft of folded) occurrences.push(scanOccurrences(ft, trie, wordTargets.length))
  const markedOccurrences: Array<Map<string, MarkedOcc[]>> = []
  for (const ft of folded) {
    const map = new Map<string, MarkedOcc[]>()
    for (const word of markedWords) map.set(word, scanMarkedText(ft, word))
    markedOccurrences.push(map)
  }

  const beforeNameWords = new Set<string>()
  for (const ft of folded) {
    for (let i = 0; i + 1 < ft.tokens.length; i++) {
      const a = ft.tokens[i] as Token
      const b = ft.tokens[i + 1] as Token
      if (!allNameWords.has(b.word) || isTitleOrEnding(b.word)) continue
      const gap = ft.norm.slice(a.ne, b.ns)
      if (wordGap(gap) || spaceGap(gap)) beforeNameWords.add(a.word)
    }
  }

  const hide: Piece[] = []
  const rows: Row[] = []
  const seenPieces = new Set<string>()
  const visibleLists: Interval[][] = texts.map(() => [])
  const formPieceLists: Interval[][] = texts.map(() => [])
  const wordPieceLists: Interval[][] = texts.map(() => [])

  const pushPiece = (piece: Piece): void => {
    const key = `${piece.textIndex}|${piece.start}|${piece.end}|${piece.kind}`
    if (seenPieces.has(key)) return
    seenPieces.add(key)
    hide.push(piece)
  }

  // Whole forms.
  for (const entry of formEntries) {
    const id = targetIndex.get(entry.words[0] as string) as number
    for (let ti = 0; ti < texts.length; ti++) {
      const list = occurrences[ti]?.[id]
      if (list === undefined) continue
      const text = texts[ti] as string
      const ft = folded[ti] as FoldedText
      const seenStarts = new Set<string>()
      for (const occ of list) {
        const su = ft.units[occ.startUi] as Unit
        if (!atTokenStart(su, occ.startCi)) continue
        const key = `${occ.startUi}:${occ.startCi}`
        if (seenStarts.has(key)) continue
        seenStarts.add(key)
        const found = findFormAt(ft, text, entry.words, occ.startUi, occ.startCi)
        if (found === null) continue
        if (entry.visible) {
          visibleLists[ti]?.push({ s: found.start, e: found.end })
        } else {
          formPieceLists[ti]?.push({ s: found.start, e: found.end })
          pushPiece({
            textIndex: ti, start: found.start, end: found.end, text: text.slice(found.start, found.end),
            ending: found.ending, endingStart: found.endingStart, endingEnd: found.endingEnd,
            personId: entry.personId, kind: 'form',
          })
        }
      }
    }
  }

  const visibleIndex = visibleLists.map((list) => new IntervalIndex(list))
  const formPieceIndex = formPieceLists.map((list) => new IntervalIndex(list))

  const kiUncertain = (ft: FoldedText, occ: Occurrence, joinedWord: string, endings: string[]): boolean => {
    const eu = ft.units[occ.endUi] as Unit
    if (eu.multiToken) return true
    if (endings.length !== 1) return true
    if (allNameWords.has(joinedWord)) return true
    if (beforeNameWords.has(joinedWord)) return true
    const su = ft.units[occ.startUi] as Unit
    if (occ.startUi !== occ.endUi || su !== eu) return true
    return false
  }

  const tryWordPiece = (personId: string, word: string, ti: number, occ: Occurrence): void => {
    const text = texts[ti] as string
    const ft = folded[ti] as FoldedText
    const info = occInfo(ft, occ)
    if (!info.atStart) return
    if (info.borderBefore || info.borderAfter) return
    const eu = ft.units[occ.endUi] as Unit
    const remainder = eu.word.slice(occ.endCi)
    const m: MatchEnd = { endUi: occ.endUi, endCi: occ.endCi, endNorm: info.endNorm, endOrig: info.endOrig }
    const endRes = collectEnding(ft, text, m)
    if (endRes === null) return
    if (remainder !== '' && endRes.endings.some(endingIsKi)) {
      const joinedWord = eu.word.slice(occ.startCi)
      if (kiUncertain(ft, occ, joinedWord, endRes.endings)) return
    }
    if (remainder !== '' && endRes.endings.some(endingIsNameLike) && stemIsNameLike(word)) return
    if (visibleIndex[ti]?.overlaps(info.startOrig, info.endOrig) === true) return
    if (formPieceIndex[ti]?.overlaps(info.startOrig, info.endOrig) === true) return
    wordPieceLists[ti]?.push({ s: info.startOrig, e: info.endOrig })
    pushPiece({
      textIndex: ti, start: info.startOrig, end: info.endOrig,
      text: text.slice(info.startOrig, info.endOrig),
      ending: endRes.ending, endingStart: endRes.endingStart, endingEnd: endRes.endingEnd,
      personId, kind: 'word',
    })
  }

  // Word pieces: one pass per word for every person sharing it.
  const hidersByWord = new Map<string, string[]>()
  for (const person of asked) {
    const words = personWords.get(person.id) ?? []
    const chosen = foldedChoices(person.id, choices)
    for (const word of words) {
      if (chosen.get(word) !== 'hide') continue
      const list = hidersByWord.get(word)
      if (list === undefined) hidersByWord.set(word, [person.id])
      else list.push(person.id)
    }
  }
  const tryMarkedPiece = (personId: string, word: string, ti: number, occ: MarkedOcc): void => {
    const text = texts[ti] as string
    const ft = folded[ti] as FoldedText
    if (occ.borderBefore || occ.borderAfter) return
    if (isEmailOrFile(text, occ.startOrig, occ.endOrig)) return
    if (visibleIndex[ti]?.overlaps(occ.startOrig, occ.endOrig) === true) return
    if (formPieceIndex[ti]?.overlaps(occ.startOrig, occ.endOrig) === true) return
    let endRes: EndingResult = { ending: '', endingStart: null, endingEnd: null, endings: [] }
    if (occ.endUi >= 0) {
      const m: MatchEnd = { endUi: occ.endUi, endCi: occ.endCi, endNorm: occ.normEnd, endOrig: occ.endOrig }
      const collected = collectEnding(ft, text, m)
      if (collected !== null) endRes = collected
    }
    wordPieceLists[ti]?.push({ s: occ.startOrig, e: occ.endOrig })
    pushPiece({
      textIndex: ti, start: occ.startOrig, end: occ.endOrig,
      text: text.slice(occ.startOrig, occ.endOrig),
      ending: endRes.ending, endingStart: endRes.endingStart, endingEnd: endRes.endingEnd,
      personId, kind: 'word',
    })
  }
  for (const [word, hiders] of hidersByWord) {
    const personId = hiders[0] as string
    const id = targetIndex.get(word)
    if (id === undefined) continue
    if (!isPlainWord(word)) {
      for (let ti = 0; ti < texts.length; ti++) {
        const list = markedOccurrences[ti]?.get(word)
        if (list === undefined) continue
        for (const occ of list) tryMarkedPiece(personId, word, ti, occ)
      }
      continue
    }
    for (let ti = 0; ti < texts.length; ti++) {
      const list = occurrences[ti]?.[id]
      if (list === undefined) continue
      for (const occ of list) tryWordPiece(personId, word, ti, occ)
    }
  }

  const allPieceLists = texts.map((_, ti) => [...(formPieceLists[ti] ?? []), ...(wordPieceLists[ti] ?? [])])
  const pieceIndex = allPieceLists.map((list) => new IntervalIndex(list))
  const boundsCache: Array<SentenceBounds | undefined> = texts.map(() => undefined)
  const getBounds = (ti: number): SentenceBounds => {
    const known = boundsCache[ti]
    if (known !== undefined) return known
    const built = buildBounds(texts[ti] as string)
    boundsCache[ti] = built
    return built
  }

  // Rows for every word marked ask or hide: computed once per word, given to every person who has it.
  const rowWordSet = new Set<string>()
  for (const person of asked) {
    const ownInitials = personInitials.get(person.id)
    const words = personWords.get(person.id) ?? []
    const initialsOnly = words.length > 0 && words.every((word) => ownInitials?.has(word) === true)
    for (const word of words) {
      if (ownInitials?.has(word) === true && !initialsOnly) continue
      rowWordSet.add(word)
    }
  }
  const wordResults = new Map<string, Required<Omit<Row, 'personId' | 'word'>>>()
  for (const word of rowWordSet) {
    const id = targetIndex.get(word)
    if (id === undefined) continue
    const places = new Map<string, { ti: number; idx: number; mentions: Mention[] }>()
    const noteMention = (ti: number, start: number, end: number): void => {
      const idx = sentenceIndexAt(getBounds(ti), start)
      const key = `${ti}:${idx}`
      const held = places.get(key)
      if (held === undefined) places.set(key, { ti, idx, mentions: [{ start, end }] })
      else held.mentions.push({ start, end })
    }
    const joined: string[] = []
    const joinedSet = new Set<string>()
    const joinedAsTyped: string[] = []
    const addJoined = (value: string, typed: string): void => {
      if (value === '' || value === word) return
      if (typed !== '' && !joinedAsTyped.includes(typed)) joinedAsTyped.push(typed)
      if (joinedSet.has(value)) return
      joinedSet.add(value)
      joined.push(value)
    }
    const addRun = (ft: FoldedText, text: string, startNorm: number, endNorm: number): void => {
      const [l, r] = alnumRunAt(ft, startNorm, endNorm)
      addJoined(ft.norm.slice(l, r), text.slice(ft.fStart[l] as number, ft.fEnd[r - 1] as number))
    }
    const marked = !isPlainWord(word)
    for (let ti = 0; ti < texts.length; ti++) {
      const text = asTyped[ti] as string
      const ft = folded[ti] as FoldedText
      if (marked) {
        const list = markedOccurrences[ti]?.get(word)
        if (list === undefined) continue
        for (const occ of list) {
          if (pieceIndex[ti]?.overlaps(occ.startOrig, occ.endOrig) === true) continue
          if (visibleIndex[ti]?.overlaps(occ.startOrig, occ.endOrig) === true) continue
          if (occ.borderBefore || occ.borderAfter) addRun(ft, text, occ.normStart, occ.normEnd)
          noteMention(ti, occ.startOrig, occ.endOrig)
        }
        continue
      }
      const list = occurrences[ti]?.[id]
      if (list === undefined) continue
      for (const occ of list) {
        const info = occInfo(ft, occ)
        const inEmailOrFile = !info.atStart && isEmailOrFile(text, info.startOrig, info.endOrig)
        const contained = info.borderBefore || info.borderAfter || info.letterBefore || info.letterAfter || inEmailOrFile
        if (!info.atStart && !contained) continue
        // A word of three letters or more gives a row inside any longer token, whatever stands in front of it.
        if (!info.atStart && letterCount(word) < 3 && !(info.borderBefore || info.borderAfter || inEmailOrFile)) continue
        if (pieceIndex[ti]?.overlaps(info.startOrig, info.endOrig) === true) continue
        if (visibleIndex[ti]?.overlaps(info.startOrig, info.endOrig) === true) continue
        const eu = ft.units[occ.endUi] as Unit
        let plainEnding = false
        let endingWord: string | null = null
        if (info.atStart) {
          const remainder = eu.word.slice(occ.endCi)
          if (remainder !== '') {
            const parsed = parseEndingSequence(remainder)
            if (parsed !== null) {
              const nameLikeJoin = parsed.some(endingIsNameLike) && stemIsNameLike(word)
              if (parsed.every(endingIsPlain) && !nameLikeJoin) plainEnding = true
              else endingWord = occ.startUi === occ.endUi ? eu.word.slice(occ.startCi) : eu.word
            } else {
              endingWord = occ.startUi === occ.endUi ? eu.word.slice(occ.startCi) : eu.word
            }
          }
        }
        if (!plainEnding) {
          const su = ft.units[occ.startUi] as Unit
          if (endingWord !== null) addJoined(endingWord, text.slice(info.startOrig, eu.endOrig))
          else if (info.borderBefore || info.borderAfter) addRun(ft, text, info.startNorm, info.endNorm)
          else if (!info.atStart) {
            const unitWord = occ.startUi === occ.endUi ? eu.word : `${su.word}${eu.word}`
            addJoined(unitWord, text.slice(su.startOrig, eu.endOrig))
          }
        }
        noteMention(ti, info.startOrig, info.endOrig)
      }
    }
    const wholeSentences: string[] = []
    const sentences: string[] = []
    const sentenceCounts: number[] = []
    for (const { ti, idx, mentions } of places.values()) {
      const shown = shownSentence(asTyped[ti] as string, getBounds(ti), idx, mentions)
      if (shown === '') continue
      wholeSentences.push(wholeSentence(asTyped[ti] as string, getBounds(ti), idx))
      sentences.push(shown)
      sentenceCounts.push(mentions.length)
    }
    if (sentences.length > 0) wordResults.set(word, { sentences, sentenceCounts, wholeSentences, joined, joinedAsTyped })
  }
  for (const person of asked) {
    const words = personWords.get(person.id) ?? []
    const ownInitials = personInitials.get(person.id)
    const initialsOnly = words.length > 0 && words.every((word) => ownInitials?.has(word) === true)
    for (const word of words) {
      if (ownInitials?.has(word) === true && !initialsOnly) continue
      const result = wordResults.get(word)
      if (result === undefined) continue
      rows.push({ personId: person.id, word, ...result })
    }
  }

  hide.sort((a, b) => a.textIndex - b.textIndex || a.start - b.start || a.personId.localeCompare(b.personId))
  return { hide, rows }
}
