// The forms, words and endings read from the case register's people. Pure functions, no clock and no storage.
// A whole form (two words or more) is searched as it stands; a single word is searched only when the advocate's
// choice marks it hide or ask. A found piece is the original text with its offsets, without the ending, which is
// returned apart. Known limit: a single word marked hide is not joined with a Devanagari ending, because a longer
// word beginning with it (जानकी for जान) is given as a row for the advocate to decide.
import { compareForm } from './masking'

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
  /** Longer words that begin with this hidden word (जानकी for जान). */
  joined: string[]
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

const APOSTROPHES = new Set(['\u2018', '\u2019', '\u02bc', '`', '\u00b4'])
const isJoiner = (ch: string): boolean => {
  const code = ch.codePointAt(0) as number
  return code === 0x200b || code === 0x200c || code === 0x200d || code === 0x2060 || code === 0xfeff || code === 0x00ad
}

/** compareForm plus nukta removed: the same result for composed and decomposed nukta letters. */
export function foldName(text: string): string {
  const composed = text.normalize('NFC')
  let out = ''
  for (const ch of composed) {
    const mapped = NUKTA_LETTERS[ch]
    if (mapped !== undefined) { out += mapped; continue }
    if (ch === '\u093C') continue
    out += ch
  }
  return compareForm(out)
}

const ENDING_SET = new Set(ENDINGS.map(foldName))

const wordsOfText = (folded: string): string[] =>
  folded.split(/[^\p{L}\p{M}\p{N}']+/u).map((part) => part.replace(/^'+|'+$/gu, '')).filter((part) => part !== '')

const letterCount = (word: string): number => {
  let count = 0
  for (const ch of word) if (/\p{L}/u.test(ch)) count++
  return count
}

/** The single words of a person's forms, and the words left out of word choices. */
export function wordsOfForms(person: FormsPerson): { words: string[]; notLookedForAlone: string[] } {
  const words: string[] = []
  const notLookedForAlone: string[] = []
  const add = (list: string[], value: string): void => { if (!list.includes(value)) list.push(value) }
  const forms = [person.name, ...(Array.isArray(person.aliases) ? person.aliases : [])]
  for (const raw of forms) {
    if (typeof raw !== 'string') continue
    const parts = wordsOfText(foldName(raw))
    if (parts.length === 0) continue
    const company = parts.some((part) => COMPANY_ENDINGS.has(part))
    for (const part of parts) {
      if (company) { add(notLookedForAlone, part); continue }
      if (TITLES.has(part) || ENDING_SET.has(part) || COMPANY_ENDINGS.has(part)) { add(notLookedForAlone, part); continue }
      if (letterCount(part) < 2) continue
      add(words, part)
    }
  }
  return { words, notLookedForAlone }
}

interface Token { word: string; ns: number; ne: number; os: number; oe: number }

interface FoldedText {
  norm: string
  start: number[]
  end: number[]
  tokens: Token[]
  index: Map<string, number[]>
  prefixes: Map<string, number[]>
}

const isLetterOrMark = (ch: string): boolean => /[\p{L}\p{M}\p{N}]/u.test(ch)

const foldText = (text: string): FoldedText => {
  let norm = ''
  const start: number[] = []
  const end: number[] = []
  let i = 0
  while (i < text.length) {
    const code = text.codePointAt(i) as number
    const ch = String.fromCodePoint(code)
    const next = i + ch.length
    if (isJoiner(ch) || ch === '\u093C') { i = next; continue }
    let base = NUKTA_LETTERS[ch] ?? ch
    if (APOSTROPHES.has(base)) base = "'"
    const lower = base.toLowerCase()
    for (let k = 0; k < lower.length; k++) { start.push(i); end.push(next) }
    norm += lower
    i = next
  }
  const tokens: Token[] = []
  let pos = 0
  while (pos < norm.length) {
    const cp = norm.codePointAt(pos) as number
    const ch = String.fromCodePoint(cp)
    if (!isLetterOrMark(ch)) { pos += ch.length; continue }
    const ns = pos
    pos += ch.length
    while (pos < norm.length) {
      const c2 = String.fromCodePoint(norm.codePointAt(pos) as number)
      if (isLetterOrMark(c2)) { pos += c2.length; continue }
      if (c2 === "'") {
        const after = pos + 1 < norm.length ? String.fromCodePoint(norm.codePointAt(pos + 1) as number) : ''
        if (isLetterOrMark(after)) { pos += 1; continue }
      }
      break
    }
    const ne = pos
    tokens.push({ word: norm.slice(ns, ne), ns, ne, os: start[ns] as number, oe: end[ne - 1] as number })
  }
  const index = new Map<string, number[]>()
  const prefixes = new Map<string, number[]>()
  const push = (map: Map<string, number[]>, key: string, at: number): void => {
    const list = map.get(key)
    if (list === undefined) map.set(key, [at])
    else if (list[list.length - 1] !== at) list.push(at)
  }
  for (let t = 0; t < tokens.length; t++) {
    const tok = tokens[t] as Token
    push(index, tok.word, t)
    const limit = Math.min(tok.word.length, 64)
    for (let len = 2; len <= limit; len++) push(prefixes, tok.word.slice(0, len), t)
  }
  for (let t = 0; t + 1 < tokens.length; t++) {
    const a = tokens[t] as Token
    const b = tokens[t + 1] as Token
    if (hyphenLineGap(norm.slice(a.ne, b.ns))) {
      const joined = a.word + b.word
      push(index, joined, t)
      const limit = Math.min(joined.length, 64)
      for (let len = 2; len <= limit; len++) push(prefixes, joined.slice(0, len), t)
    }
  }
  return { norm, start, end, tokens, index, prefixes }
}

const hyphenLineGap = (gap: string): boolean => /^[ \t]*[-\u2010\u2011][ \t]*\r?\n[ \t]*$/u.test(gap)
const wordGap = (gap: string): boolean => /^[\s\u0964]+$/u.test(gap)
const spaceGap = (gap: string): boolean => /^\s+$/u.test(gap)

const isEnding = (word: string): boolean => ENDING_SET.has(word)

const suffixIsEnding = (suffix: string, allowDevanagari: boolean): boolean => {
  if (isEnding(suffix)) return allowDevanagari || suffix === "'s" || suffix === 'ji'
  if (suffix.startsWith('जी')) {
    const rest = suffix.slice('जी'.length)
    return allowDevanagari && rest !== '' && isEnding(rest)
  }
  return false
}

interface Matched { nextTok: number; endNorm: number; endOrig: number; hasEnding: boolean }
interface EndingInfo { ending: string; endingStart: number | null; endingEnd: number | null }

const origOf = (ft: FoldedText, normPos: number): number => ft.end[normPos - 1] as number

const matchWordAt = (ft: FoldedText, idx: number, target: string, isLast: boolean,
  allowDevanagariEnding: boolean): Matched | null => {
  const tokens = ft.tokens
  const tok = tokens[idx]
  if (tok === undefined) return null
  if (tok.word === target) {
    return { nextTok: idx + 1, endNorm: tok.ne, endOrig: tok.oe, hasEnding: false }
  }
  if (isLast && tok.word.startsWith(target) && tok.word.length > target.length) {
    const suffix = tok.word.slice(target.length)
    if (suffixIsEnding(suffix, allowDevanagariEnding)) {
      const endNorm = tok.ns + target.length
      return { nextTok: idx + 1, endNorm, endOrig: origOf(ft, endNorm), hasEnding: true }
    }
    return null
  }
  if (tok.word.length < target.length && target.startsWith(tok.word)) {
    let j = idx
    let combined = tok.word
    while (j + 1 < tokens.length) {
      const next = tokens[j + 1] as Token
      if (!hyphenLineGap(ft.norm.slice((tokens[j] as Token).ne, next.ns))) break
      j++
      combined += next.word
      if (combined === target) {
        const endTok = tokens[j] as Token
        return { nextTok: j + 1, endNorm: endTok.ne, endOrig: endTok.oe, hasEnding: false }
      }
      if (isLast && combined.startsWith(target)) {
        const suffix = combined.slice(target.length)
        if (suffixIsEnding(suffix, allowDevanagariEnding)) {
          const endNorm = tok.ns + target.length
          return { nextTok: j + 1, endNorm, endOrig: origOf(ft, endNorm), hasEnding: true }
        }
        return null
      }
      if (!target.startsWith(combined)) return null
    }
  }
  return null
}

const separatedEnding = (ft: FoldedText, text: string, nextTok: number, prevEndNorm: number): EndingInfo & { nextTok: number } | null => {
  const tok = ft.tokens[nextTok]
  if (tok === undefined) return null
  if (!spaceGap(ft.norm.slice(prevEndNorm, tok.ns))) return null
  let combinedWord = tok.word
  if (!isEnding(combinedWord) && combinedWord.startsWith('जी')) {
    const rest = combinedWord.slice('जी'.length)
    if (rest !== '' && isEnding(rest)) combinedWord = rest
    else return null
  } else if (!isEnding(combinedWord)) return null
  let last: Token = tok
  let next = nextTok + 1
  if (combinedWord === 'जी' || combinedWord === 'ji') {
    const after = ft.tokens[next]
    if (after !== undefined && spaceGap(ft.norm.slice(tok.ne, after.ns)) && isEnding(after.word)) {
      last = after
      next = next + 1
    }
  }
  return {
    ending: text.slice(tok.os, last.oe),
    endingStart: tok.os,
    endingEnd: last.oe,
    nextTok: next,
  }
}

interface Span { textIndex: number; start: number; end: number }

interface Found { span: Span; text: string; ending: string; endingStart: number | null; endingEnd: number | null }

const findFormInText = (ft: FoldedText, text: string, textIndex: number, words: string[]): Found[] => {
  const out: Found[] = []
  const first = words[0] as string
  const candidates = ft.index.get(first)
  if (candidates === undefined) return out
  const seen = new Set<number>()
  for (const cand of candidates) {
    if (seen.has(cand)) continue
    seen.add(cand)
    let idx = cand
    let endNorm = -1
    let endOrig = -1
    let hasEnding = false
    let ok = true
    for (let wi = 0; wi < words.length; wi++) {
      const isLast = wi === words.length - 1
      const tok = ft.tokens[idx]
      if (tok === undefined) { ok = false; break }
      const matched = matchWordAt(ft, idx, words[wi] as string, isLast, true)
      if (matched === null) { ok = false; break }
      idx = matched.nextTok
      endNorm = matched.endNorm
      endOrig = matched.endOrig
      hasEnding = matched.hasEnding
      if (!isLast) {
        const nextTok = ft.tokens[idx]
        if (nextTok === undefined || !wordGap(ft.norm.slice(endNorm, nextTok.ns))) { ok = false; break }
      }
    }
    if (!ok) continue
    const firstTok = ft.tokens[cand] as Token
    let ending: EndingInfo = { ending: '', endingStart: null, endingEnd: null }
    if (!hasEnding) {
      const sep = separatedEnding(ft, text, idx, endNorm)
      if (sep !== null) ending = sep
    } else {
      ending = { ending: text.slice(endOrig, ft.tokens[idx - 1]!.oe), endingStart: endOrig, endingEnd: (ft.tokens[idx - 1] as Token).oe }
    }
    out.push({
      span: { textIndex, start: firstTok.os, end: endOrig },
      text: text.slice(firstTok.os, endOrig),
      ending: ending.ending,
      endingStart: ending.endingStart,
      endingEnd: ending.endingEnd,
    })
  }
  return out
}

const findWordInText = (ft: FoldedText, text: string, textIndex: number, word: string): Found[] => {
  const out: Found[] = []
  const candidates = ft.prefixes.get(word) ?? ft.index.get(word)
  if (candidates === undefined) return out
  const seen = new Set<number>()
  for (const cand of candidates) {
    if (seen.has(cand)) continue
    seen.add(cand)
    const matched = matchWordAt(ft, cand, word, true, false)
    if (matched === null) continue
    const tok = ft.tokens[cand] as Token
    let ending: EndingInfo = { ending: '', endingStart: null, endingEnd: null }
    if (matched.hasEnding) {
      ending = { ending: text.slice(matched.endOrig, ft.tokens[matched.nextTok - 1]!.oe), endingStart: matched.endOrig, endingEnd: (ft.tokens[matched.nextTok - 1] as Token).oe }
    } else {
      const sep = separatedEnding(ft, text, matched.nextTok, matched.endNorm)
      if (sep !== null) ending = sep
    }
    out.push({
      span: { textIndex, start: tok.os, end: matched.endOrig },
      text: text.slice(tok.os, matched.endOrig),
      ending: ending.ending,
      endingStart: ending.endingStart,
      endingEnd: ending.endingEnd,
    })
  }
  return out
}

const sentenceAt = (text: string, pos: number): string => {
  const stops = '.!?।\n'
  let s = pos
  while (s > 0 && !stops.includes(text[s - 1] as string)) s--
  while (s < text.length && /\s/u.test(text[s] as string)) s++
  let e = pos
  while (e < text.length && !stops.includes(text[e] as string)) e++
  if (e < text.length && text[e] !== '\n') e++
  return text.slice(s, e).trim()
}

const overlaps = (a: Span, b: Span): boolean =>
  a.textIndex === b.textIndex && a.start < b.end && b.start < a.end

const spansOverlap = (span: Span, list: readonly Span[]): boolean => list.some((one) => overlaps(span, one))

/** Find the pieces of the texts for the whole forms and for every word marked hide or ask. */
export function findPieces(
  texts: readonly string[],
  people: readonly FormsPerson[],
  choices: Readonly<Record<string, Readonly<Record<string, 'hide' | 'ask'>> | undefined>>,
): FindResult {
  const folded = texts.map((text) => foldText(text))
  const hide: Piece[] = []
  const rows: Row[] = []
  const seenPieces = new Set<string>()
  const wholeFormSpans: Span[] = []
  const visibleSpans: Span[] = []

  const pushPiece = (piece: Piece): void => {
    const key = `${piece.personId}|${piece.textIndex}|${piece.start}|${piece.end}|${piece.kind}`
    if (seenPieces.has(key)) return
    seenPieces.add(key)
    hide.push(piece)
  }

  for (const person of people) {
    const forms = [person.name, ...(Array.isArray(person.aliases) ? person.aliases : [])]
      .filter((raw): raw is string => typeof raw === 'string')
    const wholeForms = forms.map((raw) => wordsOfText(foldName(raw))).filter((words) => words.length >= 2)

    if (person.visible === true) {
      for (const words of wholeForms) {
        texts.forEach((text, ti) => {
          for (const found of findFormInText(folded[ti] as FoldedText, text, ti, words)) visibleSpans.push(found.span)
        })
      }
      for (const raw of forms) {
        const words = wordsOfText(foldName(raw))
        if (words.length !== 1) continue
        texts.forEach((text, ti) => {
          for (const found of findWordInText(folded[ti] as FoldedText, text, ti, words[0] as string)) visibleSpans.push(found.span)
        })
      }
      continue
    }

    for (const words of wholeForms) {
      texts.forEach((text, ti) => {
        for (const found of findFormInText(folded[ti] as FoldedText, text, ti, words)) {
          wholeFormSpans.push(found.span)
          pushPiece({
            textIndex: found.span.textIndex, start: found.span.start, end: found.span.end, text: found.text,
            ending: found.ending, endingStart: found.endingStart, endingEnd: found.endingEnd,
            personId: person.id, kind: 'form',
          })
        }
      })
    }
  }

  for (const person of people) {
    const personChoices = choices[person.id]
    if (personChoices === undefined) continue
    const allowed = new Set(wordsOfForms(person).words)
    for (const [choiceKey, choice] of Object.entries(personChoices)) {
      const word = foldName(choiceKey)
      if (choice !== 'hide' && choice !== 'ask') continue
      if (person.visible !== true && !allowed.has(word)) continue
      if (choice === 'hide') {
        texts.forEach((text, ti) => {
          for (const found of findWordInText(folded[ti] as FoldedText, text, ti, word)) {
            if (spansOverlap(found.span, wholeFormSpans) || spansOverlap(found.span, visibleSpans)) continue
            pushPiece({
              textIndex: found.span.textIndex, start: found.span.start, end: found.span.end, text: found.text,
              ending: found.ending, endingStart: found.endingStart, endingEnd: found.endingEnd,
              personId: person.id, kind: 'word',
            })
          }
        })
        const sentences: string[] = []
        const joined: string[] = []
        texts.forEach((text, ti) => {
          const ft = folded[ti] as FoldedText
          const candidates = ft.prefixes.get(word)
          if (candidates === undefined) return
          for (const cand of candidates) {
            const tok = ft.tokens[cand] as Token
            if (tok.word.length <= word.length || !tok.word.startsWith(word)) continue
            const span: Span = { textIndex: ti, start: tok.os, end: tok.oe }
            if (spansOverlap(span, wholeFormSpans) || spansOverlap(span, visibleSpans)) continue
            if (!joined.includes(tok.word)) joined.push(tok.word)
            const sentence = sentenceAt(text, tok.os)
            if (sentence !== '' && !sentences.includes(sentence)) sentences.push(sentence)
          }
        })
        if (sentences.length > 0) rows.push({ personId: person.id, word, sentences, joined })
      } else {
        const sentences: string[] = []
        texts.forEach((text, ti) => {
          for (const found of findWordInText(folded[ti] as FoldedText, text, ti, word)) {
            if (spansOverlap(found.span, wholeFormSpans) || spansOverlap(found.span, visibleSpans)) continue
            const sentence = sentenceAt(text, found.span.start)
            if (sentence !== '' && !sentences.includes(sentence)) sentences.push(sentence)
          }
        })
        if (sentences.length > 0) rows.push({ personId: person.id, word, sentences, joined: [] })
      }
    }
  }

  hide.sort((a, b) => a.textIndex - b.textIndex || a.start - b.start || a.personId.localeCompare(b.personId))
  return { hide, rows }
}
