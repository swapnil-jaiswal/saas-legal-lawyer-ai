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
// - Reph (र्) is typed as `-` AFTER the syllable (`kma-` -> कर्म), then moved in front of it.
// - Conjunct keys: & = ज्ञ, ~ = त्र, > = क्त, x = क्ष् (xa = क्ष), E = श्र्, w = द्ध, V = द्य, W = द्व.
// - . = । (danda) after anything other than a digit; a digit keeps a plain full stop, and a second
//   full stop right after a freshly typed danda replaces it with a plain full stop.
// - , = ़ (nukta) directly after a letter that takes one; everywhere else it is a plain comma, and
//   a second comma after a nukta leaves the plain letter with a plain comma.
// Keys not listed (digits, spaces, Devanagari letter already in the field, other symbols) pass through as typed.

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
  'य': '\u095F',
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

// Removes the nukta at the end of the emitted pieces, keeping a trailing halant where one is there.
// Returns true when a nukta (precomposed or combining) was removed.
const stripNuktaAtEnd = (out: string[]): boolean => {
  let end = out.length
  if (end === 0) return false
  if (out[end - 1] === HALANT) end -= 1
  if (end === 0) return false
  const last = out[end - 1] ?? ''
  const base = NUKTA_BASE_BY_PRECOMPOSED[last]
  if (base !== undefined) {
    out[end - 1] = base
    return true
  }
  if (last === NUKTA_SIGN && end >= 2) {
    out.splice(end - 1, 1)
    return true
  }
  return false
}

// Longest token first, read once at module load; each token is itself a list of code points.
const TOKENS: readonly { keys: readonly string[]; value: string }[] = Object.entries(SHUSHA_KEYS)
  .sort((a, b) => Array.from(b[0]).length - Array.from(a[0]).length)
  .map(([key, value]) => ({ keys: Array.from(key), value }))

const startsWith = (cps: readonly string[], index: number, token: readonly string[]): boolean => {
  if (index + token.length > cps.length) return false
  for (let k = 0; k < token.length; k += 1) if (cps[index + k] !== token[k]) return false
  return true
}

// Maps each keystroke token to its Devanagari piece, stepping by whole code points.
const mapKeys = (keys: string): string[] => {
  const cps = Array.from(keys)
  const out: string[] = []
  let index = 0
  let lastDandaTyped = false
  while (index < cps.length) {
    const cp = cps[index] ?? ''
    if (cp === ',') {
      if (stripNuktaAtEnd(out)) {
        out.push(',')
      } else {
        const previous = out[out.length - 1]
        const precomposed = previous === undefined ? undefined : NUKTA_PRECOMPOSED_BY_BASE[previous]
        if (precomposed !== undefined) out[out.length - 1] = precomposed
        else out.push(',')
      }
      lastDandaTyped = false
      index += 1
      continue
    }
    if (cp === '.') {
      const previous = out[out.length - 1]
      if (lastDandaTyped === true && previous === '।') {
        out[out.length - 1] = '.'
        lastDandaTyped = false
      } else if (previous !== undefined && isDigit(previous)) {
        out.push('.')
        lastDandaTyped = false
      } else {
        out.push('।')
        lastDandaTyped = true
      }
      index += 1
      continue
    }
    lastDandaTyped = false
    let matched = false
    for (const token of TOKENS) {
      if (startsWith(cps, index, token.keys)) {
        out.push(...Array.from(token.value))
        index += token.keys.length
        matched = true
        break
      }
    }
    if (matched === false) {
      out.push(cp)
      index += 1
    }
  }
  return out
}

const replaceSeq = (cps: readonly string[], from: readonly string[], to: readonly string[]): string[] => {
  if (from.length === 0) return [...cps]
  const out: string[] = []
  let index = 0
  while (index < cps.length) {
    if (startsWith(cps, index, from)) {
      out.push(...to)
      index += from.length
    } else {
      out.push(cps[index] ?? '')
      index += 1
    }
  }
  return out
}

// The short i matra: i moves past one consonant, then past every following halant + consonant,
// and only then becomes ि. `ist` -> स्ति; `ik` -> कि; `ihndI` -> हिन्दी.
const moveShortI = (cps: string[]): string[] => {
  const out: string[] = []
  let index = 0
  while (index < cps.length) {
    if (cps[index] === 'i' && index + 1 < cps.length && IS_CONS.has(cps[index + 1] ?? '')) {
      let cursor = index + 2
      while (
        cursor + 1 < cps.length &&
        cps[cursor] === HALANT &&
        IS_CONS.has(cps[cursor + 1] ?? '')
      ) {
        cursor += 2
      }
      for (let k = index + 1; k < cursor; k += 1) out.push(cps[k] ?? '')
      out.push('ि')
      index = cursor
      continue
    }
    // Any other short i (a lone i or one not followed by a consonant) becomes the matra here.
    if (cps[index] === 'i') {
      out.push('ि')
      index += 1
      continue
    }
    out.push(cps[index] ?? '')
    index += 1
  }
  return out
}

// Reph: `-` after a syllable moves in front of the consonant (or consonant cluster) and becomes र्.
// One linear pass for each of the two moves: no array is rebuilt per '-' marker.
const moveReph = (cps: string[]): string[] => {
  // consonant + matras + '-' -> '-' + consonant + matras.
  // Each '-' is judged against the code points before it, so a '-' after another '-' stays put.
  const phase1: string[] = []
  for (let index = 0; index < cps.length; index += 1) {
    const cp = cps[index] ?? ''
    if (cp === '-') {
      let back = index - 1
      while (back >= 0 && VOWEL_SIGNS.has(cps[back] ?? '')) back -= 1
      if (back >= 0 && IS_CONS.has(cps[back] ?? '')) {
        let start = phase1.length - 1
        while (start >= 0 && VOWEL_SIGNS.has(phase1[start] ?? '')) start -= 1
        if (start >= 0 && IS_CONS.has(phase1[start] ?? '')) {
          const tail = phase1.slice(start)
          phase1.length = start
          phase1.push('-')
          for (const piece of tail) phase1.push(piece)
          continue
        }
      }
    }
    phase1.push(cp)
  }
  // consonant+halant chain + '-' -> '-' + chain.
  const phase2: string[] = []
  for (let index = 0; index < phase1.length; index += 1) {
    const cp = phase1[index] ?? ''
    if (cp === '-' && index >= 2 && phase1[index - 1] === HALANT && IS_CONS.has(phase1[index - 2] ?? '')) {
      let start = index - 2
      while (start >= 2 && phase1[start - 1] === HALANT && IS_CONS.has(phase1[start - 2] ?? '')) start -= 2
      const chain = phase1.slice(start, index)
      phase2.length -= chain.length
      phase2.push('-')
      for (const piece of chain) phase2.push(piece)
      continue
    }
    phase2.push(cp)
  }
  const out: string[] = []
  for (const cp of phase2) {
    if (cp === '-') {
      out.push('र', HALANT)
    } else {
      out.push(cp)
    }
  }
  return out
}

// Space before a matra goes away; a nasal before a matra moves after it; a second matra after a matra is dropped.
// Linear passes: each pass builds the result once instead of splicing the array in place.
const tidyMatras = (cps: string[]): string[] => {
  // ( +)(vowel sign) -> vowel sign
  const withoutSpace: string[] = []
  let index = 0
  while (index < cps.length) {
    const cp = cps[index] ?? ''
    if (cp === ' ') {
      let end = index
      while (end < cps.length && cps[end] === ' ') end += 1
      if (end < cps.length && VOWEL_SIGNS.has(cps[end] ?? '')) {
        index = end
        continue
      }
      for (let k = index; k < end; k += 1) withoutSpace.push(' ')
      index = end
      continue
    }
    withoutSpace.push(cp)
    index += 1
  }
  // (nasal)(vowel sign) -> vowel sign + nasal
  const work = withoutSpace
  index = 0
  while (index + 1 < work.length) {
    if (NASAL.has(work[index] ?? '') && VOWEL_SIGNS.has(work[index + 1] ?? '')) {
      const nasal = work[index] ?? ''
      const sign = work[index + 1] ?? ''
      work[index] = sign
      work[index + 1] = nasal
    }
    index += 1
  }
  // (matra or nasal)(vowel sign) -> first only
  const out: string[] = []
  for (const cp of work) {
    const previous = out[out.length - 1] ?? ''
    if (MATRA_OR_NASAL.has(previous) && VOWEL_SIGNS.has(cp)) continue
    out.push(cp)
  }
  return out
}

/**
 * A whole field or word of Shusha keystrokes turned into Unicode Devanagari.
 * Never throws; characters that are not Shusha keys pass through as typed.
 */
export const shushaToUnicode = (keys: string): string => {
  if (typeof keys !== 'string' || keys === '') return ''
  let cps = mapKeys(keys)
  for (const [from, to] of POST) {
    cps = replaceSeq(cps, Array.from(from), Array.from(to))
  }
  cps = moveShortI(cps)
  cps = moveReph(cps)
  cps = tidyMatras(cps)
  return cps.join('')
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
}

const isSpace = (cp: string): boolean => cp === ' ' || cp === '\t' || cp === '\n' || cp === '\r'

/**
 * One typing step over a field. Only the part typed since `base` is read, and only the words
 * the advocate has finished (followed by a space or a line break) are converted; the word the
 * caret still touches stays as typed until it ends or `final` is true. Spaces and line breaks
 * are kept exactly as typed.
 */
export const shushaCommit = (
  text: string,
  base: string,
  caret: number,
  options?: ShushaCommitOptions,
): ShushaTyped => {
  const field = typeof text === 'string' ? text : ''
  const beforeText = typeof base === 'string' ? base : ''
  const limit = Math.min(field.length, beforeText.length)
  let start = 0
  while (start < limit && field.charAt(start) === beforeText.charAt(start)) start += 1
  let end = field.length
  let back = beforeText.length
  while (end > start && back > start && field.charAt(end - 1) === beforeText.charAt(back - 1)) {
    end -= 1
    back -= 1
  }
  const final = options?.final === true
  const rawCaret = typeof caret === 'number' && Number.isFinite(caret) ? Math.trunc(caret) : field.length
  const place = rawCaret < 0 ? 0 : rawCaret > field.length ? field.length : rawCaret

  const fieldCps = Array.from(field)
  // code unit offset -> code point index
  const unitToCp: number[] = new Array(field.length + 1).fill(0)
  {
    let u = 0
    for (let c = 0; c < fieldCps.length; c += 1) {
      const len = (fieldCps[c] ?? '').length
      for (let k = 0; k < len; k += 1) unitToCp[u + k] = c
      u += len
    }
    unitToCp[field.length] = fieldCps.length
  }
  const startCp = unitToCp[start] ?? 0
  const endCp = unitToCp[end] ?? fieldCps.length
  const placeCp = unitToCp[place] ?? fieldCps.length

  const out: string[] = []
  let outLen = 0
  let mapped = -1
  let index = 0
  while (index < fieldCps.length) {
    const cp = fieldCps[index] ?? ''
    if (isSpace(cp)) {
      if (mapped < 0 && placeCp === index) mapped = outLen
      out.push(cp)
      outLen += cp.length
      index += 1
      continue
    }
    let wordEnd = index + 1
    while (wordEnd < fieldCps.length && isSpace(fieldCps[wordEnd] ?? '') === false) wordEnd += 1
    const word = fieldCps.slice(index, wordEnd).join('')
    const typedHere = index >= startCp && wordEnd <= endCp
    const ended = wordEnd === fieldCps.length ? final : true
    const at = index
    const lenCp = wordEnd - index
    if (typedHere && ended) {
      const converted = shushaToUnicode(word)
      if (mapped < 0 && placeCp >= at && placeCp <= at + lenCp) {
        const inside = fieldCps.slice(at, placeCp).join('')
        mapped = outLen + shushaToUnicode(inside).length
      }
      out.push(converted)
      outLen += converted.length
    } else {
      if (mapped < 0 && placeCp >= at && placeCp <= at + lenCp) {
        mapped = outLen + fieldCps.slice(at, placeCp).join('').length
      }
      out.push(word)
      outLen += word.length
    }
    index = wordEnd
  }
  if (mapped < 0) mapped = outLen
  const result = out.join('')
  return { text: result, caret: mapped, changed: result !== field }
}

/** Converts the whole field and keeps the caret before the same text (the switch's convert button). */
export const shushaEdit = (text: string, caret: number): ShushaTyped => {
  const field = typeof text === 'string' ? text : ''
  const raw = typeof caret === 'number' && Number.isFinite(caret) ? Math.trunc(caret) : 0
  const place = raw < 0 ? 0 : raw > field.length ? field.length : raw
  const converted = shushaToUnicode(field)
  return {
    text: converted,
    caret: shushaToUnicode(field.slice(0, place)).length,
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
