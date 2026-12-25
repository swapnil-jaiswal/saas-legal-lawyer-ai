// Hindi letters by sound: the rule table and one word of them (piece S4B-1). Pure.
// The table and the scheme's words are data; the decisions behind them are in hindiSoundTypes.ts.
import { knownHindiWord } from './hindiSoundKnownWords'
import type { HindiSoundScheme, HindiSoundSchemeRow, HindiSoundWordFn } from './hindiSoundTypes'

// U+094D joins two consonants; U+0964 is the danda of a full stop.
const HALANT = '\u094D'
const DANDA = '\u0964'
// The long aa a ya takes inside a word (न्याय), and the vowel sign of the short i (कि).
const AA_SIGN = '\u093E'

// A word of small letters and bars only. Anything else (a capital, a digit, a stop, an address mark, Devanagari, a
// control character) means the whole word stays as it was typed, so a name, a citation and a file name are never
// turned into Devanagari by accident.
const ONE_WORD = /^[a-z|]+$/

// The consonants, the longest sound first. A pair of English letters that stand for one sound is one entry, so the
// reading of a word never depends on the order the table is written in. Two spellings of one sound share a letter
// (c with ch, z with j, f with ph, q with k, w with v), which keeps the table small.
const CONSONANT: Readonly<Record<string, string>> = {
  chh: '\u091B', // छ
  ksh: '\u0915\u094D\u0937', // क्ष
  gy: '\u091C\u094D\u091E', // ज्ञ
  kh: '\u0916', // ख
  gh: '\u0918', // घ
  ch: '\u091A', // च
  jh: '\u091D', // झ
  th: '\u0925', // थ
  dh: '\u0927', // ध
  ph: '\u092B', // फ
  bh: '\u092D', // भ
  sh: '\u0936', // श
  k: '\u0915',
  g: '\u0917',
  c: '\u091A',
  j: '\u091C',
  t: '\u0924',
  d: '\u0926',
  n: '\u0928',
  p: '\u092A',
  b: '\u092C',
  m: '\u092E',
  y: '\u092F',
  r: '\u0930',
  l: '\u0932',
  v: '\u0935',
  w: '\u0935',
  s: '\u0938',
  h: '\u0939',
  f: '\u092B',
  z: '\u091C',
  q: '\u0915',
  x: '\u0915\u094D\u0938', // क्स
}

// One whole syllable the table reads in one piece, so no letter can be pulled out of it. The honorific shri is श्री
// with its long ee; read letter by letter it would come out short.
const SYLLABLE: Readonly<Record<string, string>> = {
  shri: '\u0936\u094D\u0930\u0940', // श्री
}

// The vowels: the letter a vowel stands for on its own, and the sign it leaves on the consonant before it. The short
// a leaves no sign, because every consonant already carries it. The two spellings of a long sound (ee with ii, oo
// with uu) are the same vowel.
interface VowelShape {
  readonly free: string
  readonly sign: string
}

const VOWEL: Readonly<Record<string, VowelShape>> = {
  a: { free: '\u0905', sign: '' }, // अ
  aa: { free: '\u0906', sign: '\u093E' }, // आ
  i: { free: '\u0907', sign: '\u093F' }, // इ
  ee: { free: '\u0908', sign: '\u0940' }, // ई
  ii: { free: '\u0908', sign: '\u0940' }, // ई
  u: { free: '\u0909', sign: '\u0941' }, // उ
  oo: { free: '\u090A', sign: '\u0942' }, // ऊ
  uu: { free: '\u090A', sign: '\u0942' }, // ऊ
  e: { free: '\u090F', sign: '\u0947' }, // ए
  ai: { free: '\u0910', sign: '\u0948' }, // ऐ
  o: { free: '\u0913', sign: '\u094B' }, // ओ
  au: { free: '\u0914', sign: '\u094C' }, // औ
}

// The longest sound the table holds. The scan tries this length first, then the shorter ones, so a sound is always
// read from the longest key that fits.
const LONGEST = 4

type Kind = 'consonant' | 'vowel' | 'syllable' | 'stop' | 'raw'

interface SoundToken {
  readonly kind: Kind
  readonly roman: string
}

/** The one sound that starts at `index`, longest first. */
const soundAt = (roman: string, index: number): SoundToken | undefined => {
  for (let length = LONGEST; length > 0; length -= 1) {
    const part = roman.slice(index, index + length)
    if (part.length !== length) continue
    if (SYLLABLE[part] !== undefined) return { kind: 'syllable', roman: part }
    if (CONSONANT[part] !== undefined) return { kind: 'consonant', roman: part }
    if (VOWEL[part] !== undefined) return { kind: 'vowel', roman: part }
  }
  return undefined
}

/** The sounds of a word, one walk from left to right. */
const soundsOf = (roman: string): readonly SoundToken[] => {
  const tokens: SoundToken[] = []
  let index = 0
  while (index < roman.length) {
    const character = roman.charAt(index)
    if (character === '|') {
      tokens.push({ kind: 'stop', roman: character })
      index += 1
      continue
    }
    const sound = soundAt(roman, index)
    if (sound === undefined) {
      // Every character passed the small letter check, so this is a letter the table does not read. It is kept, not
      // dropped, so no part of a word is ever lost.
      tokens.push({ kind: 'raw', roman: character })
      index += 1
      continue
    }
    tokens.push(sound)
    index += sound.roman.length
  }
  return tokens
}

/** The help table: what an advocate types, and what the scheme gives for it. */
const ROWS: readonly HindiSoundSchemeRow[] = [
  { typed: 'nyayalaya', result: '\u0928\u094D\u092F\u093E\u092F\u093E\u0932\u092F' },
  { typed: 'yatra', result: '\u092F\u093E\u0924\u094D\u0930\u093E' },
  { typed: 'laya', result: '\u0932\u092F' },
  { typed: 'kal', result: '\u0915\u0932' },
  { typed: 'raam', result: '\u0930\u093E\u092E' },
  { typed: 'ki', result: '\u0915\u093F' },
  { typed: 'ek', result: '\u090F\u0915' },
  { typed: 'aam', result: '\u0906\u092E' },
  { typed: 'khel', result: '\u0916\u0947\u0932' },
  { typed: 'ghar', result: '\u0918\u0930' },
  { typed: 'chal', result: '\u091A\u0932' },
  { typed: 'chhah', result: '\u091B\u0939' },
  { typed: 'jal', result: '\u091C\u0932' },
  { typed: 'jhalak', result: '\u091D\u0932\u0915' },
  { typed: 'tal', result: '\u0924\u0932' },
  { typed: 'thak', result: '\u0925\u0915' },
  { typed: 'din', result: '\u0926\u093F\u0928' },
  { typed: 'dhan', result: '\u0927\u0928' },
  { typed: 'pustak', result: '\u092A\u0941\u0938\u094D\u0924\u0915' },
  { typed: 'phir', result: '\u092B\u093F\u0930' },
  { typed: 'badal', result: '\u092C\u0926\u0932' },
  { typed: 'bhaav', result: '\u092D\u093E\u0935' },
  { typed: 'madad', result: '\u092E\u0926\u0926' },
  { typed: 'guru', result: '\u0917\u0941\u0930\u0941' },
  { typed: 'seva', result: '\u0938\u0947\u0935' },
  { typed: 'shrama', result: '\u0936\u094D\u0930\u092E' },
  { typed: 'shri', result: '\u0936\u094D\u0930\u0940' },
  { typed: 'kshetra', result: '\u0915\u094D\u0937\u0947\u0924\u094D\u0930' },
  { typed: 'gyaan', result: '\u091C\u094D\u091E\u093E\u0928' },
  { typed: '|', result: DANDA },
  { typed: 'Kal', result: 'Kal' },
]

/** The scheme in plain words with the small table the help panel shows. */
export const HINDI_SOUND_SCHEME: HindiSoundScheme = {
  id: 'arzi-sound-v1',
  name: 'Arzi sound key',
  about: ['consonants', 'vowels', 'join', 'end', 'ya', 'english', 'danda'],
  rows: ROWS,
}

/** Whether the word opens with the long ya (य + ा), which the last bare a of the word then follows. */
const opensWithLongYa = (tokens: readonly SoundToken[]): boolean => {
  const first = tokens[0]
  const second = tokens[1]
  return (
    first !== undefined &&
    second !== undefined &&
    first.kind === 'consonant' &&
    first.roman === 'y' &&
    second.kind === 'vowel' &&
    second.roman === 'a' &&
    tokens.length > 2
  )
}

/**
 * One word by the table above. A consonant before another consonant takes a halant, a vowel after a consonant is its
 * sign, a consonant at the end of the word keeps the short a, and a ya inside a word takes the long aa (a ya at the
 * end stays short). One walk, so a long word costs one pass.
 */
export const hindiSoundWord: HindiSoundWordFn = (roman) => {
  if (!ONE_WORD.test(roman)) return roman
  const known = knownHindiWord(roman)
  if (known !== null) return known
  const tokens = soundsOf(roman)
  const longYatra = opensWithLongYa(tokens)
  let out = ''
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    if (token === undefined) continue
    if (token.kind === 'stop') {
      out += DANDA
      continue
    }
    if (token.kind === 'raw') {
      out += token.roman
      continue
    }
    if (token.kind === 'syllable') {
      out += SYLLABLE[token.roman] ?? token.roman
      continue
    }
    if (token.kind === 'consonant') {
      out += CONSONANT[token.roman] ?? token.roman
      const next = tokens[index + 1]
      if (next !== undefined && next.kind === 'consonant') out += HALANT
      continue
    }
    const previous = tokens[index - 1]
    const shape = VOWEL[token.roman]
    if (shape === undefined) {
      out += token.roman
      continue
    }
    if (previous === undefined || previous.kind !== 'consonant') {
      out += shape.free
      continue
    }
    // The one rule that makes nyayalaya work: a ya that is not the last sound of the word carries the long aa. It is
    // not generalised to any other letter or place. The bare a that closes a word which opened with that long ya is
    // long too (yatra is यात्रा); a ya at the end of a word stays short (laya is लय).
    const longYa = previous.roman === 'y' && token.roman === 'a' && index + 1 < tokens.length
    const lastBareA = longYatra && previous.roman !== 'y' && index + 1 === tokens.length && token.roman === 'a'
    out += longYa || lastBareA ? AA_SIGN : shape.sign
  }
  return out
}
