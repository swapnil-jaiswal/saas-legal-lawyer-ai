// Hindi typing with the Shusha legacy keyboard layout, as keystrokes -> Unicode Devanagari (piece p8-shusha).
// Pure: no storage, no DOM, no account, nothing leaves the browser. Loops step by whole code points.
//
// Sources for the mapping below (read and cross-checked against the Shusha font itself, Shusha.ttf,
// which was rendered key by key with PIL to confirm the shift keys, matras and conjuncts):
// 1. Shusha <-> Unicode converter (Anunad Singh, Narayan Prasad), mirrored at
//    https://github.com/sanskrit-coders/tech_hindi_font_converters/blob/master/Shusha-to-Unicode-to-Shusha%20Converter13.html
//    and published at https://techwelkin.com/tools/shusha-unicode-shusha-font-converter/
// 2. Shusha font (Harsh Kumar), public domain, downloaded from
//    https://indiatyping.com/font/font/Shusha.zip
// 3. Unicode -> Shusha ASCII converter, cross-check for the base letters:
//    https://github.com/hargup/unicode_to_shusha/blob/master/convert.py
//
// How the layout works, in the cited mapping's own terms:
// - Base keys hold full letters (k = क) or half letters (g = ग्); the full letter of a half key is
//   typed with a following `a` (ga = ग, ba = ब, na = न). Shift keys hold the second series
//   (K = ख, G = घ्, B = भ्, T = ट, z = ठ, D = ड, Z = ढ).
// - Matras: a = ा, I = ी, u = ु, U = ू, R = ृ, o = े, O = ै, ao = ो, aO = ौ, M = ं, Ð = ँ, ^ = ॅ.
// - The short i matra is typed BEFORE the consonant it follows (`ik` -> कि) and then moved
//   behind the consonant cluster: i is written past one consonant and every following halant
//   chain (`ist` -> स्ति).
// - Reph (र्) is typed as `-` AFTER a Shusha-key syllable (`kma-` -> कर्म), then moved in front of it.
//   A `-` that did not move as a reph (in a date or existing text) stays a plain hyphen.
// - Conjunct keys: & = ज्ञ, ~ = त्र, > = क्त, x = क्ष् (xa = क्ष), E = श्र्, w = द्ध, V = द्य, W = द्व.
// - . = । (danda) after a letter; after a digit or at the field start it stays a plain full stop,
//   and a second full stop right after a freshly typed danda replaces it with a plain full stop.
// - , = ़ (nukta) directly after a letter typed with Shusha keys that takes one; everywhere else it is
//   a plain comma, and a second comma after a nukta typed with keys leaves the plain letter with a comma.
// - A token that starts with a digit is left alone except for its danda, so dates, fractions,
//   comma groups and sections keep their '-' '/' '.' ',' between digits (both digit sets).
// Existing Unicode Devanagari and keys not listed (quotes, spaces, other symbols) pass through as typed.
// Only code points produced by Shusha keys take part in the nukta, short-i, reph and tidy rules.

/** The public sources the mapping was taken from. */
export const SHUSHA_SOURCES: readonly string[] = [
  'https://github.com/sanskrit-coders/tech_hindi_font_converters/blob/master/Shusha-to-Unicode-to-Shusha%20Converter13.html',
  'https://techwelkin.com/tools/shusha-unicode-shusha-font-converter/',
  'https://indiatyping.com/font/font/Shusha.zip',
  'https://github.com/hargup/unicode_to_shusha/blob/master/convert.py',
]

/** Keystroke token -> Devanagari piece. Longest token wins, so `ga` is read before `g`. */
export const SHUSHA_KEYS: Readonly<Record<string, string>> = {
  'AaO': 'औ',
  'Aa^': 'ऑ',
  'Aao': 'ओ',
  'ga,': 'ग़',
  'ja,': 'ज़',
  ',D': 'ड़',
  'Aa': 'आ',
  'D,': 'ड़',
  'F,': 'फ़्',
  'K,': 'ख़',
  'Z,': 'ढ़',
  '[-': 'ई',
  'aO': 'ौ',
  'ao': 'ो',
  'eo': 'ऐ',
  'f,': 'फ़',
  'j,': 'ज़्',
  'k,': 'क़',
  '!': 'ॐ',
  '#': 'ख्',
  '$': 'रू',
  '%': 'त्',
  '&': 'ज्ञ',
  '(': 'ह्य',
  ')': 'हृ',
  '*': 'ह्',
  '+': 'ट्ट',
  ',': '़',
  '.': '।',
  '/': '्र',
  ':': 'ः',
  ';': 'ऌ',
  '<': 'त्त्',
  '=': 'ङ',
  '>': 'क्त',
  '?': 'ऋ',
  '@': 'क्',
  'A': 'अ',
  'B': 'भ्',
  'C': 'छ',
  'D': 'ड',
  'E': 'श्र्',
  'F': 'फ्',
  'G': 'घ्',
  'H': 'ञ्',
  'I': 'ी',
  'J': 'झ्',
  'K': 'ख',
  'L': 'ळ',
  'M': 'ं',
  'N': 'ण्',
  'O': 'ै',
  'P': 'प्',
  'Q': 'ध्',
  'R': 'ृ',
  'S': 'श्',
  'T': 'ट',
  'U': 'ू',
  'V': 'द्य',
  'W': 'द्व',
  'X': 'श्',
  'Y': 'ष्',
  'Z': 'ढ',
  '[': 'इ',
  '\\': '्',
  ']': 'उ',
  '^': 'ॅ',
  '_': 'द्द',
  '`': '्र',
  'a': 'ा',
  'b': 'ब्',
  'c': 'च्',
  'd': 'द',
  'e': 'ए',
  'f': 'फ',
  'g': 'ग्',
  'h': 'ह',
  'j': 'ज्',
  'k': 'क',
  'l': 'ल्',
  'm': 'म्',
  'n': 'न्',
  'o': 'े',
  'p': 'प',
  'q': 'थ्',
  'r': 'र',
  's': 'स्',
  't': 'त',
  'u': 'ु',
  'v': 'व्',
  'w': 'द्ध',
  'x': 'क्ष्',
  'y': 'य्',
  'z': 'ठ',
  '{': 'ठ्ठ',
  '|': 'ऽ',
  '}': 'ऊ',
  '~': 'त्र',
  '¡': '{',
  '£': '}',
  '¤': '[',
  '¥': ']',
  '³': '(',
  '´': ')',
  '¸': ',',
  '¹': '–',
  'º': '़',
  'À': '/',
  'Â': ';',
  'É': 'रु',
  'Ë': 'क्र',
  'Ì': 'कृ',
  'Í': 'फ्र',
  'Î': 'फृ',
  'Ï': 'श्',
  'Ð': 'ँ',
  'Ñ': '!',
  'Ó': 'ख़',
  'Ô': 'फ़',
  'œ': 'ह्र',
  'š': 'ई',
  'Ÿ': 'जि',}

// The Unicode cleanups the cited converter applies after the keys are mapped (in this order).
const POST: readonly (readonly [string, string])[] = [
  ['्ा', ''],
  ['्ो', 'े'],
  ['्ौ', 'ै'],
  ['अो', 'ओ'],
  ['अा', 'आ'],
  ['आै', 'औ'],
  ['आे', 'ओ'],
  ['ाो', 'ो'],
  ['ाॅ', 'ॉ'],
  ['ॅा', 'ॉ'],
  ['ाे', 'ो'],
  ['ेा', 'ो'],
  ['ाै', 'ौ'],
  ['ैा', 'ौ'],
  ['््', '्'],
  ['ॅं', 'ँ'],
  ['ंॅ', 'ँ'],
]

// Precomposed nukta letters (U+0958-U+095F) are emitted by the key map, while the literal above holds
// the decomposed forms; both are consonants to the short-i and reph reordering.
const CONS = 'कखगघङचछजझञटठडढणतथदधनपफबभमयरलळवशषसहक़ख़ग़ज़ड़ढ़फ़\u0958\u0959\u095A\u095B\u095C\u095D\u095E\u095F'
const IS_CONS = new Set(Array.from(CONS))
const VOWEL_SIGNS = new Set(Array.from('ािीुूृेैोौ'))
const MATRA_OR_NASAL = new Set(Array.from('ािीुूृेैोौंँ'))
const NASAL = new Set(Array.from('ंँ॰'))
const HALANT = '्'
const NUKTA_SIGN = '\u093C'

// Letters that take a nukta in this layout have both a precomposed code point (U+0958-U+095F) and a
// decomposed base + nukta form. NUKTA_BASE_BY_PRECOMPOSED lets a second comma take the nukta back off.
const NUKTA_PRECOMPOSED_BY_BASE: Readonly<Record<string, string>> = {
  'क': '\u0958',
  'ख': '\u0959',
  'ग': '\u095A',
  'ज': '\u095B',
  'ड': '\u095C',
  'ढ': '\u095D',
  'फ': '\u095E',
}
const NUKTA_BASE_BY_PRECOMPOSED: Readonly<Record<string, string>> = {
  '\u0958': 'क',
  '\u0959': 'ख',
  '\u095A': 'ग',
  '\u095B': 'ज',
  '\u095C': 'ड',
  '\u095D': 'ढ',
  '\u095E': 'फ',
  '\u095F': 'य',
}

const isDigit = (cp: string): boolean => (cp >= '0' && cp <= '9') || (cp >= '०' && cp <= '९')

const isDevanagari = (cp: string): boolean => {
  const code = cp.codePointAt(0) ?? 0
  return code >= 0x0900 && code <= 0x097f
}

// A full stop is a danda only after a letter (Devanagari or a letter left in a digit-led token).
const isLetterBeforeDanda = (cp: string): boolean =>
  (isDevanagari(cp) && cp !== '।' && cp !== '॥' && isDigit(cp) === false) || /^[A-Za-z]$/.test(cp)

// Each emitted code point remembers whether it came from a Shusha key, so existing Devanagari
// text in the same word is never touched by the nukta, reph, short-i or cleanup rules.
interface Piece {
  cp: string
  key: boolean
  reph?: boolean
}

// Removes the nukta at the end of the emitted pieces, keeping a trailing halant where one is there.
// Only a nukta typed with Shusha keys is removed, never one that was already in the field.
const stripNuktaAtEnd = (out: Piece[]): boolean => {
  let end = out.length
  if (end === 0) return false
  if (out[end - 1]?.cp === HALANT) end -= 1
  if (end === 0) return false
  const last = out[end - 1]
  if (last === undefined || last.key !== true) return false
  const base = NUKTA_BASE_BY_PRECOMPOSED[last.cp]
  if (base !== undefined) {
    last.cp = base
    return true
  }
  if (last.cp === NUKTA_SIGN && end >= 2) {
    out.splice(end - 1, 1)
    return true
  }
  return false
}

// Longest token first, read once at module load; each token is itself a list of code points.
const TOKENS: readonly { keys: readonly string[]; value: string }[] = Object.entries(SHUSHA_KEYS)
  .sort((a, b) => Array.from(b[0]).length - Array.from(a[0]).length)
  .map(([key, value]) => ({ keys: Array.from(key), value }))

const TOKENS_BY_FIRST = new Map<string, { keys: readonly string[]; value: string }[]>()
for (const token of TOKENS) {
  const first = token.keys[0]
  if (first === undefined) continue
  const list = TOKENS_BY_FIRST.get(first)
  if (list === undefined) TOKENS_BY_FIRST.set(first, [token])
  else list.push(token)
}

const startsWith = (cps: readonly string[], index: number, token: readonly string[]): boolean => {
  if (index + token.length > cps.length) return false
  for (let k = 0; k < token.length; k += 1) if (cps[index + k] !== token[k]) return false
  return true
}

// Adds a typed full stop, or a danda after a letter. The return value says a danda was just typed.
const pushDot = (out: Piece[], lastDandaTyped: boolean): boolean => {
  const previous = out[out.length - 1]?.cp
  if (lastDandaTyped === true && previous === '।') {
    out[out.length - 1] = { cp: '.', key: true }
    return false
  }
  if (previous === undefined || isDigit(previous) || isLetterBeforeDanda(previous) === false) {
    out.push({ cp: '.', key: true })
    return false
  }
  out.push({ cp: '।', key: true })
  return true
}

// Maps each keystroke token to its Devanagari piece, stepping by whole code points.
// A token that starts with a digit is left alone except for its danda, so dates, fractions,
// Indian comma groups and sections such as 12/A or 5-B keep their characters.
const mapKeys = (keys: string): Piece[] => {
  const cps = Array.from(keys)
  const out: Piece[] = []
  let index = 0
  let lastDandaTyped = false
  while (index < cps.length) {
    const cp = cps[index] ?? ''
    if (isSpace(cp)) {
      out.push({ cp, key: false })
      lastDandaTyped = false
      index += 1
      continue
    }
    let tokenEnd = index + 1
    while (tokenEnd < cps.length && isSpace(cps[tokenEnd] ?? '') === false) tokenEnd += 1
    const digitStart = isDigit(cp)
    if (digitStart) {
      for (let j = index; j < tokenEnd; j += 1) {
        const current = cps[j] ?? ''
        if (current === '.') {
          lastDandaTyped = pushDot(out, lastDandaTyped)
        } else {
          out.push({ cp: current, key: false })
          lastDandaTyped = false
        }
      }
      index = tokenEnd
      continue
    }
    let hasDevanagari = false
    for (let j = index; j < tokenEnd; j += 1) {
      if (isDevanagari(cps[j] ?? '')) {
        hasDevanagari = true
        break
      }
    }
    let j = index
    while (j < tokenEnd) {
      const current = cps[j] ?? ''
      if (current === ',') {
        if (stripNuktaAtEnd(out)) {
          out.push({ cp: ',', key: true })
        } else {
          const previous = out[out.length - 1]
          if (previous !== undefined && previous.key === true) {
            const precomposed = NUKTA_PRECOMPOSED_BY_BASE[previous.cp]
            if (precomposed !== undefined) previous.cp = precomposed
            else out.push({ cp: ',', key: true })
          } else {
            out.push({ cp: ',', key: true })
          }
        }
        lastDandaTyped = false
        j += 1
        continue
      }
      if (current === '.') {
        lastDandaTyped = pushDot(out, lastDandaTyped)
        j += 1
        continue
      }
      if (current === '-') {
        const prevDigit = j > 0 && isDigit(cps[j - 1] ?? '')
        const nextDigit = j + 1 < tokenEnd && isDigit(cps[j + 1] ?? '')
        out.push({ cp: '-', key: prevDigit && nextDigit ? false : true })
        lastDandaTyped = false
        j += 1
        continue
      }
      if (current === '/') {
        const prevDigit = j > 0 && isDigit(cps[j - 1] ?? '')
        const nextDigit = j + 1 < tokenEnd && isDigit(cps[j + 1] ?? '')
        if (prevDigit && nextDigit) {
          out.push({ cp: '/', key: false })
          lastDandaTyped = false
          j += 1
          continue
        }
        if (hasDevanagari) {
          out.push({ cp: '/', key: false })
          lastDandaTyped = false
          j += 1
          continue
        }
      }
      lastDandaTyped = false
      let matched = false
      const candidates = TOKENS_BY_FIRST.get(current)
      if (candidates !== undefined) {
        for (const token of candidates) {
          if (j + token.keys.length <= tokenEnd && startsWith(cps, j, token.keys)) {
            for (const piece of Array.from(token.value)) out.push({ cp: piece, key: true })
            j += token.keys.length
            matched = true
            break
          }
        }
      }
      if (matched === false) {
        out.push({ cp: current, key: current === 'i' })
        j += 1
      }
    }
    index = tokenEnd
  }
  return out
}

const replaceSeq = (pieces: readonly Piece[], from: readonly string[], to: readonly string[]): Piece[] => {
  if (from.length === 0) return [...pieces]
  const out: Piece[] = []
  let index = 0
  while (index < pieces.length) {
    let matches = index + from.length <= pieces.length
    if (matches === true) {
      for (let k = 0; k < from.length; k += 1) {
        const piece = pieces[index + k]
        if (piece === undefined || piece.key !== true || piece.cp !== from[k]) {
          matches = false
          break
        }
      }
    }
    if (matches) {
      for (const cp of to) out.push({ cp, key: true })
      index += from.length
    } else {
      out.push(pieces[index] as Piece)
      index += 1
    }
  }
  return out
}

// The short i matra: i moves past one consonant, then past every following halant + consonant,
// and only then becomes ि. `ist` -> स्ति; `ik` -> कि; `ihndI` -> हिन्दी.
const moveShortI = (pieces: Piece[]): Piece[] => {
  const out: Piece[] = []
  let index = 0
  while (index < pieces.length) {
    const piece = pieces[index] as Piece
    const next = pieces[index + 1]
    if (
      piece.cp === 'i' &&
      piece.key === true &&
      next !== undefined &&
      next.key === true &&
      IS_CONS.has(next.cp)
    ) {
      let cursor = index + 2
      while (cursor + 1 < pieces.length) {
        const halant = pieces[cursor]
        const consonant = pieces[cursor + 1]
        if (
          halant === undefined ||
          consonant === undefined ||
          halant.key !== true ||
          consonant.key !== true ||
          halant.cp !== HALANT ||
          IS_CONS.has(consonant.cp) === false
        ) {
          break
        }
        cursor += 2
      }
      for (let k = index + 1; k < cursor; k += 1) out.push(pieces[k] as Piece)
      out.push({ cp: 'ि', key: true })
      index = cursor
      continue
    }
    // Any other short i (a lone i or one not followed by a consonant) becomes the matra here.
    if (piece.cp === 'i' && piece.key === true) {
      out.push({ cp: 'ि', key: true })
      index += 1
      continue
    }
    out.push(piece)
    index += 1
  }
  return out
}

// Reph: `-` after a syllable moves in front of the consonant (or consonant cluster) and becomes र्.
// Only markers that actually moved become र्; a hyphen in dates or existing text stays '-'.
const moveReph = (pieces: Piece[]): Piece[] => {
  // consonant + matras + '-' -> '-' + consonant + matras.
  // Each '-' is judged against the code points before it, so a '-' after another '-' stays put.
  const phase1: Piece[] = []
  for (let index = 0; index < pieces.length; index += 1) {
    const piece = pieces[index] as Piece
    if (piece.cp === '-' && piece.key === true) {
      let back = index - 1
      while (back >= 0 && pieces[back]?.key === true && VOWEL_SIGNS.has((pieces[back] as Piece).cp)) back -= 1
      if (back >= 0 && pieces[back]?.key === true && IS_CONS.has((pieces[back] as Piece).cp)) {
        let start = phase1.length - 1
        while (start >= 0 && phase1[start]?.key === true && VOWEL_SIGNS.has((phase1[start] as Piece).cp)) start -= 1
        if (start >= 0 && phase1[start]?.key === true && IS_CONS.has((phase1[start] as Piece).cp)) {
          const tail = phase1.slice(start)
          phase1.length = start
          phase1.push({ cp: '-', key: true, reph: true })
          for (const item of tail) phase1.push(item)
          continue
        }
      }
    }
    phase1.push(piece)
  }
  // consonant+halant chain + '-' -> '-' + chain.
  const phase2: Piece[] = []
  for (let index = 0; index < phase1.length; index += 1) {
    const piece = phase1[index] as Piece
    const before = phase1[index - 1]
    const beforeTwo = phase1[index - 2]
    if (
      piece.cp === '-' &&
      piece.key === true &&
      index >= 2 &&
      before !== undefined &&
      beforeTwo !== undefined &&
      before.key === true &&
      beforeTwo.key === true &&
      before.cp === HALANT &&
      IS_CONS.has(beforeTwo.cp)
    ) {
      let start = index - 2
      while (start >= 2) {
        const halant = phase1[start - 1]
        const consonant = phase1[start - 2]
        if (
          halant === undefined ||
          consonant === undefined ||
          halant.key !== true ||
          consonant.key !== true ||
          halant.cp !== HALANT ||
          IS_CONS.has(consonant.cp) === false
        ) {
          break
        }
        start -= 2
      }
      const chain = phase1.slice(start, index)
      phase2.length -= chain.length
      phase2.push({ cp: '-', key: true, reph: true })
      for (const item of chain) phase2.push(item)
      continue
    }
    phase2.push(piece)
  }
  const out: Piece[] = []
  for (const piece of phase2) {
    if (piece.cp === '-' && piece.key === true && piece.reph === true) {
      out.push({ cp: 'र', key: true })
      out.push({ cp: HALANT, key: true })
    } else {
      out.push(piece)
    }
  }
  return out
}

// Space before a matra goes away; a nasal before a matra moves after it; a second matra after a matra is dropped.
// Only pieces typed as Shusha keys are tidied, so existing Devanagari text stays as typed.
const tidyMatras = (pieces: Piece[]): Piece[] => {
  // ( +)(vowel sign) -> vowel sign
  const withoutSpace: Piece[] = []
  let index = 0
  while (index < pieces.length) {
    const piece = pieces[index] as Piece
    if (piece.cp === ' ') {
      let end = index
      while (end < pieces.length && (pieces[end] as Piece).cp === ' ') end += 1
      const after = pieces[end]
      if (after !== undefined && after.key === true && VOWEL_SIGNS.has(after.cp)) {
        index = end
        continue
      }
      for (let k = index; k < end; k += 1) withoutSpace.push(pieces[k] as Piece)
      index = end
      continue
    }
    withoutSpace.push(piece)
    index += 1
  }
  // (nasal)(vowel sign) -> vowel sign + nasal
  const work = withoutSpace
  index = 0
  while (index + 1 < work.length) {
    const first = work[index] as Piece
    const second = work[index + 1] as Piece
    if (
      first.key === true &&
      second.key === true &&
      NASAL.has(first.cp) &&
      VOWEL_SIGNS.has(second.cp)
    ) {
      work[index] = { cp: second.cp, key: true }
      work[index + 1] = { cp: first.cp, key: true }
    }
    index += 1
  }
  // (typed matra or nasal)(typed vowel sign) -> first only: an existing Devanagari matra is kept as typed
  const out: Piece[] = []
  for (let at = 0; at < work.length; at += 1) {
    const piece = work[at] as Piece
    if (piece.key === true && VOWEL_SIGNS.has(piece.cp)) {
      const previous = out[out.length - 1]
      if (previous !== undefined && previous.key === true && MATRA_OR_NASAL.has(previous.cp)) continue
      const next = work[at + 1]
      if (next !== undefined && next.key === true && VOWEL_SIGNS.has(next.cp)) continue
    }
    out.push(piece)
  }
  return out
}

/**
 * A whole field or word of Shusha keystrokes turned into Unicode Devanagari.
 * Never throws; characters that are not Shusha keys pass through as typed.
 */
export const shushaToUnicode = (keys: string): string => {
  if (typeof keys !== 'string' || keys === '') return ''
  let pieces = mapKeys(keys)
  for (const [from, to] of POST) {
    pieces = replaceSeq(pieces, Array.from(from), Array.from(to))
  }
  pieces = moveShortI(pieces)
  pieces = moveReph(pieces)
  pieces = tidyMatras(pieces)
  return pieces.map((piece) => piece.cp).join('')
}

/** One typing step (finished words only) or the whole field on request. */
export interface ShushaTyped {
  readonly text: string
  readonly caret: number
  readonly changed: boolean
}

export interface ShushaCommitOptions {
  /** The advocate left the field (or asked to convert): the word the caret touches is converted too. */
  readonly final?: boolean
  /** The step is a key typed in (insertText), not a deletion or the app setting the field. */
  readonly insert?: boolean
}

const isSpace = (cp: string): boolean => cp === ' ' || cp === '\t' || cp === '\n' || cp === '\r'

/** Where the run typed since `base` sits in `text`, when the caret ends that run. */
export interface ShushaRun {
  readonly ok: boolean
  /** Code unit offset where the typed run starts in `text`. */
  readonly start: number
  /** Code unit offset just after the typed run in `text` (the caret). */
  readonly end: number
}

/**
 * Finds the run typed since `base` that ends at `caret`. Returns ok false when the base no longer
 * matches the field on both sides of one run ending at the caret, or when the whole field was
 * replaced instead of one selection.
 */
export const shushaTypedRun = (text: string, base: string, caret: number, final = false, insert = false): ShushaRun => {
  const field = typeof text === 'string' ? text : ''
  const beforeText = typeof base === 'string' ? base : ''
  const rawCaret = typeof caret === 'number' && Number.isFinite(caret) ? Math.trunc(caret) : field.length
  const place = rawCaret < 0 ? 0 : rawCaret > field.length ? field.length : rawCaret
  if (field === beforeText) return { ok: false, start: place, end: place }
  // The run ends at the caret, so everything after the caret must be the unchanged suffix of base.
  const suffixLen = field.length - place
  if (suffixLen > beforeText.length) return { ok: false, start: place, end: place }
  if (field.slice(place) !== beforeText.slice(beforeText.length - suffixLen)) {
    return { ok: false, start: place, end: place }
  }
  const baseSuffixStart = beforeText.length - suffixLen
  // Common prefix of field and base, never running past the base suffix or the caret. Capping at
  // baseSuffixStart keeps a typed key that matches the next existing character from being read as
  // part of the old text (typing `B` before `Beta` is a run of `B`, not an unchanged `B`).
  let start = 0
  const limit = Math.min(place, baseSuffixStart)
  while (start < limit && field.charAt(start) === beforeText.charAt(start)) start += 1
  const end = place
  const typed = field.slice(start, end)
  const removed = beforeText.slice(start, baseSuffixStart)
  if (typed.length === 0) {
    // A key typed over a selection whose first letter equals the old first letter: the common prefix swallows the
    // typed key, so the run is that one key at the caret. A deletion types nothing and the app setting the field is
    // never read.
    if (insert === true && final === false && removed.length > 0 && place > 0) {
      return { ok: true, start: place - 1, end: place }
    }
    return { ok: false, start, end: start }
  }
  // A whole-field replacement is the app changing the text, not keys typed over a selection. One typed character over
  // a selection is the advocate's own key while typing (the rest of the word follows on its own input events); on
  // leaving the field it is the app setting the field to one character, which is never read.
  const singleKey = Array.from(typed).length === 1
  if (removed.length > 0 && start === 0 && suffixLen === 0 && (singleKey === false || final === true)) {
    return { ok: false, start, end }
  }
  return { ok: true, start, end }
}

// Converts the finished words inside one typed run; a trailing unfinished word stays as typed.
// A word inside the run is finished by its own space or line break; the trailing word is
// finished only when the edit itself is final.
const convertRun = (run: string, final: boolean): string => {
  const cps = Array.from(run)
  const out: string[] = []
  let index = 0
  while (index < cps.length) {
    const cp = cps[index] ?? ''
    if (isSpace(cp)) {
      out.push(cp)
      index += 1
      continue
    }
    let wordEnd = index + 1
    while (wordEnd < cps.length && isSpace(cps[wordEnd] ?? '') === false) wordEnd += 1
    const word = cps.slice(index, wordEnd).join('')
    const ended = wordEnd === cps.length ? final : true
    out.push(ended ? shushaToUnicode(word) : word)
    index = wordEnd
  }
  return out.join('')
}

/**
 * One typing step over a field. Only the run typed since `base`, ending at the caret, is read.
 * Everything before and after that run stays character for character. Only the words the advocate
 * has finished (followed by a space or a line break) are converted; the word the caret still
 * touches stays as typed until it ends or `final` is true. If the base no longer matches on both
 * sides of the run, nothing is converted.
 */
export const shushaCommit = (
  text: string,
  base: string,
  caret: number,
  options?: ShushaCommitOptions,
): ShushaTyped => {
  const field = typeof text === 'string' ? text : ''
  const rawCaret = typeof caret === 'number' && Number.isFinite(caret) ? Math.trunc(caret) : field.length
  const place = rawCaret < 0 ? 0 : rawCaret > field.length ? field.length : rawCaret
  const final = options?.final === true
  const run = shushaTypedRun(field, base, caret, final, options?.insert === true)
  if (run.ok === false) return { text: field, caret: place, changed: false }
  const typed = field.slice(run.start, run.end)
  const converted = convertRun(typed, final)
  if (converted === typed) return { text: field, caret: place, changed: false }
  const result = field.slice(0, run.start) + converted + field.slice(run.end)
  return { text: result, caret: run.start + converted.length, changed: result !== field }
}

// Beside Hindi that is already Unicode, a word of Devanagari, digits and plain punctuation alone is that Hindi, not
// Shusha keys: "(क)", "डॉ." and a lone "?" stay. A word with an English letter or one of Shusha's own extended
// characters ("É", "³") is still read as typed keys.
// The rupee sign, the bullet, the ellipsis and the two joiners are no Shusha keys either.
const PLAIN = '\\u200C-\\u200D\\u0021-\\u0040\\u005B-\\u0060\\u007B-\\u007E\\u20B9\\u2022\\u2026'
const NO_KEY_WORD = new RegExp('(?<!\\S)((?=\\S*[\\u0900-\\u097F])'
  + `[\\u0900-\\u097F${PLAIN}\\u2013\\u2014\\u2018\\u2019\\u201C\\u201D]+|[${PLAIN}]+)(?!\\S)`)

/** Converts the whole field and keeps the caret before the same text (the switch's convert button). */
export const shushaEdit = (text: string, caret: number): ShushaTyped => {
  const field = typeof text === 'string' ? text : ''
  const raw = typeof caret === 'number' && Number.isFinite(caret) ? Math.trunc(caret) : 0
  const place = raw < 0 ? 0 : raw > field.length ? field.length : raw
  const pieces = field.split(/[\u0900-\u097F]/.test(field) ? NO_KEY_WORD : /(?!)/)
  let converted = ''
  let caretAt = 0
  let from = 0
  pieces.forEach((piece, at) => {
    const convert = (part: string): string => (at % 2 === 1 ? part : shushaToUnicode(part))
    if (place > from) caretAt = converted.length + convert(piece.slice(0, place - from)).length
    converted += convert(piece)
    from += piece.length
  })
  return {
    text: converted,
    caret: caretAt,
    changed: converted !== field,
  }
}

/** A short help table for the toggle, every row checked against the cited mapping. */
export const SHUSHA_HELP_ROWS: readonly { reading: string; keys: string; result: string }[] = [
  { reading: 'kitab', keys: 'iktaba', result: shushaToUnicode('iktaba') },
  { reading: 'nyayalaya', keys: 'nyaayaalaya', result: shushaToUnicode('nyaayaalaya') },
  { reading: 'prarthana patra', keys: 'Praqa-naa p~', result: shushaToUnicode('Praqa-naa p~') },
  { reading: 'rama', keys: 'rama', result: shushaToUnicode('rama') },
  { reading: 'karma', keys: 'kma-', result: shushaToUnicode('kma-') },
  { reading: 'kshetra', keys: 'xao~', result: shushaToUnicode('xao~') },
]

/** The four comma and full stop rules shown under the key chart; the catalogue holds their words. */
export const SHUSHA_RULE_IDS: readonly string[] = ['comma', 'comma_again', 'fullstop', 'fullstop_again']

/** The mode as the toggle shows it. */
export const SHUSHA_SCHEME = {
  id: 'arzi-shusha-v1' as const,
  name: 'Shusha keys',
  rows: SHUSHA_HELP_ROWS,
  rules: SHUSHA_RULE_IDS,
  sources: SHUSHA_SOURCES,
}
