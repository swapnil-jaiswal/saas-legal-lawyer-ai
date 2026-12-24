// A whole field of text by sound, and the forms of one word (piece S4B-2). Pure.
// The decisions behind these rules are in hindiSoundTypes.ts.
import { applyNumeralScript } from './devanagari'
import { hindiSoundWord } from './hindiSound'
import type {
  ConvertHindiSoundFn,
  HindiSoundDigits,
  HindiSoundEditFn,
  HindiSoundOptions,
  HindiWordChoice,
  HindiWordChoiceId,
  HindiWordChoicesFn,
} from './hindiSoundTypes'

// A mask or a placeholder is short. A run longer than this is read as a bracket that was never closed, so it is copied
// as it was typed instead of swallowing the rest of the field.
const MAX_PROTECTED_RUN = 200

// The letters, the digits and the dots of a name and of an address, read by walking the field once: no run here is
// looked for again from every place of the field, so a long field costs one pass and not the square of it.
const NAME_CHAR = /[A-Za-z0-9_.-]/
const EMAIL_CHAR = /[A-Za-z0-9._%+-]/
const DOMAIN_CHAR = /[A-Za-z0-9-]/
const LATIN_LETTERS = /^[A-Za-z]+$/
const ANY_CAPITAL = /[A-Z]/
const ASCII_DIGIT = /[0-9]/
const ANY_LETTER = /[A-Za-z]/
const FILE_ENDINGS: readonly string[] = ['docx', 'doc', 'pdf', 'txt', 'rtf', 'odt', 'xlsx', 'csv', 'png', 'jpg', 'jpeg']
const LONGEST_ENDING = 4
const MAX_EMAIL = 254

const isSpaceChar = (char: string): boolean => /\s/.test(char)

const webAddressRun = (text: string, index: number): number => {
  const head = text.slice(index, index + 8).toLowerCase()
  const scheme = head.startsWith('https://') ? 8 : head.startsWith('http://') ? 7 : head.startsWith('www.') ? 4 : 0
  if (scheme === 0) return 0
  let cursor = index + scheme
  while (cursor < text.length) {
    const char = text.charAt(cursor)
    if (isSpaceChar(char) || '[]{}<>"\')'.includes(char)) break
    cursor += 1
  }
  return cursor - index
}

// A file name is a name run whose last dot carries one of the endings the contract names. Only a dot at the very end of
// the run can do that, and no ending is longer than four letters.
const fileNameRun = (text: string, index: number): number => {
  if (!NAME_CHAR.test(text.charAt(index))) return 0
  if (index > 0 && NAME_CHAR.test(text.charAt(index - 1))) return 0
  const dots: number[] = []
  let cursor = index
  while (cursor < text.length && NAME_CHAR.test(text.charAt(cursor))) {
    if (text.charAt(cursor) === '.') dots.push(cursor)
    cursor += 1
  }
  for (let at = dots.length - 1; at >= 0; at -= 1) {
    const dot = dots[at] ?? -1
    const length = cursor - dot - 1
    if (dot < 0 || length < 2 || length > LONGEST_ENDING) continue
    if (FILE_ENDINGS.includes(text.slice(dot + 1, cursor).toLowerCase())) return dot + 1 + length - index
  }
  return 0
}

// An address is one local part, an @, and a domain of at least one dot with a two letter ending.
const emailRun = (text: string, index: number): number => {
  if (!EMAIL_CHAR.test(text.charAt(index))) return 0
  if (index > 0 && EMAIL_CHAR.test(text.charAt(index - 1))) return 0
  let cursor = index
  while (cursor < text.length && cursor - index <= MAX_EMAIL && EMAIL_CHAR.test(text.charAt(cursor))) cursor += 1
  if (text.charAt(cursor) !== '@') return 0
  cursor += 1
  let dots = 0
  let label = ''
  while (cursor < text.length && cursor - index <= MAX_EMAIL) {
    const char = text.charAt(cursor)
    if (DOMAIN_CHAR.test(char)) label += char
    else if (char === '.' && label !== '' && DOMAIN_CHAR.test(text.charAt(cursor + 1))) {
      dots += 1
      label = ''
    } else break
    cursor += 1
  }
  if (dots < 1 || !/^[A-Za-z]{2,}$/.test(label)) return 0
  return cursor - index
}

const digitRun = (text: string, index: number): number => {
  if (!ASCII_DIGIT.test(text.charAt(index))) return 0
  let cursor = index
  while (cursor < text.length && ASCII_DIGIT.test(text.charAt(cursor))) cursor += 1
  // The ending of an ordinal belongs to the number in front of it, so "1st", "2nd", "3rd" and "10th" stay as typed
  // and no letter of them is ever read as a word of its own. A word that goes on after the ending ("1star") is a word.
  const ending = /^(?:st|nd|rd|th)/i.exec(text.slice(cursor, cursor + 2))
  if (ending !== null && !/[A-Za-z]/.test(text.charAt(cursor + ending[0].length))) cursor += ending[0].length
  return cursor - index
}

// A shorthand of the law: groups of one or two letters joined by a slash or a full stop, as "u/s", "r/w" and "w.e.f.".
// The advocate writes these as they are written in a court, so they are copied as typed and never read by sound.
const SHORTHAND = /^[A-Za-z]{1,2}(?:[./][A-Za-z]{1,2})+\.?/
// What stands before the slash of a shorthand that is still being typed: u/s, r/w, s/o, d/o, w/o, c/o, a/c, m/s, v/s.
// Two Hindi words joined by a slash ("ka/ki") are read by sound as before.
const SHORTHAND_START = /^[ursdwcamv]$/i

const shorthandRun = (text: string, index: number): number => {
  if (!/[A-Za-z]/.test(text.charAt(index))) return 0
  // Only a run that starts a word: the letters of a longer word are never read as a shorthand.
  if (index > 0 && NAME_CHAR.test(text.charAt(index - 1))) return 0
  const found = SHORTHAND.exec(text.slice(index))
  if (found === null) return 0
  // A run a letter carries on from is a word ("u/something"), so the shorthand is not read out of it.
  if (/[A-Za-z0-9]/.test(text.charAt(index + found[0].length))) return 0
  return found[0].length
}

// The bracket of a placeholder or a mask, with the place where its run would end. A run that never closes, or that runs
// across a line break or another bracket, is not a run: the bracket is then only a character of a word.
const pairedRun = (text: string, index: number, open: string, close: string): number => {
  let cursor = index + open.length
  const limit = Math.min(text.length, index + MAX_PROTECTED_RUN)
  while (cursor < limit) {
    if (text.startsWith(close, cursor)) return cursor + close.length - index
    const char = text.charAt(cursor)
    if (text.startsWith(open, cursor) || char === '\n' || char === '\r') return 0
    cursor += 1
  }
  return 0
}

// The length of the run that is copied exactly as it is typed, or zero when the field holds a word here. The longest
// run wins, so a mask is read before the placeholder inside it and an address before the word it starts with.
const protectedRunAt = (text: string, index: number): number => {
  const mask = text.startsWith('[[', index) ? pairedRun(text, index, '[[', ']]') : 0
  const square = text.charAt(index) === '[' && text.charAt(index + 1) !== '[' ? pairedRun(text, index, '[', ']') : 0
  const brace = text.charAt(index) === '{' ? pairedRun(text, index, '{', '}') : 0
  return Math.max(
    mask,
    square,
    brace,
    webAddressRun(text, index),
    emailRun(text, index),
    fileNameRun(text, index),
    shorthandRun(text, index),
    digitRun(text, index),
  )
}

const onlyDigits = (run: string): boolean => run !== '' && !/[^0-9]/.test(run)

// One word of the field: only the letters of a mixed word turn into Devanagari, the stops and the marks around them are
// copied as they were typed and a bar becomes a danda. A word with a capital letter is kept whole as typed, including
// the lower-case part after an apostrophe ("Hon'ble"), so no part of it is half converted.
const convertWord = (word: string, digits: HindiSoundDigits): string => {
  if (ASCII_DIGIT.test(word)) {
    if (ANY_LETTER.test(word)) return word;
    return applyNumeralScript(word, digits);
  }
  if (ANY_CAPITAL.test(word)) return word.replace(/\|/g, '।');
  const parts = word.match(/[A-Za-z]+|[^A-Za-z]+/g) ?? [];
  let out = '';
  for (const part of parts) {
    if (LATIN_LETTERS.test(part)) out += hindiSoundWord(part);
    else out += part.replace(/\|/g, '।');
  }
  return out;
}

// An address being typed (an email with an @, a scheme, www., or a bare domain) is copied exactly as typed: while the
// advocate is still typing its first dot or its first letter of the domain, the punctuation rules must not read it by
// sound.
const ADDRESS_WORD = /@|^https?[:/]|^https?$|^www\./i
const DOMAIN_WORD = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+$/
// A bare domain ends in one of these: a dot between two ordinary words ("hai.kal", "shri.ram") is not an address.
const DOMAIN_ENDINGS: ReadonlySet<string> = new Set([
  'com', 'net', 'org', 'in', 'co', 'io', 'dev', 'gov', 'nic', 'edu', 'info', 'biz', 'me', 'xyz', 'online', 'site',
  'uk', 'us', 'au', 'ca', 'eu', 'ai', 'tv', 'ru', 'ly', 'gl', 'shop', 'top', 'link', 'click', 'bank', 'cc', 'tk',
  'gg', 'live', 'store', 'cloud', 'travel',
])
const bareDomain = (word: string): string => {
  const pathAt = word.search(/[/?#]/)
  const head = pathAt < 0 ? word : word.slice(0, pathAt)
  return head.replace(/[.,;:!?()[\]{}<>"'’”“…·•*]+$/u, '')
}
const isAddressWord = (word: string): boolean => {
  if (ADDRESS_WORD.test(word)) return true
  const bare = bareDomain(word)
  return DOMAIN_WORD.test(bare) && DOMAIN_ENDINGS.has(bare.slice(bare.lastIndexOf('.') + 1).toLowerCase())
}

export const convertHindiSound: ConvertHindiSoundFn = (text, options) => {
  if (typeof text !== 'string' || text === '') return ''
  const digits: HindiSoundDigits = options?.digits ?? 'latin'
  let out = ''
  let cursor = 0
  while (cursor < text.length) {
    const run = protectedRunAt(text, cursor)
    if (run > 0) {
      const kept = text.slice(cursor, cursor + run)
      out += onlyDigits(kept) ? applyNumeralScript(kept, digits) : kept
      cursor += run
      continue
    }
    const char = text.charAt(cursor)
    if (isSpaceChar(char)) {
      out += char
      cursor += 1
      continue
    }
    // A word runs to the next space or to the next run that is copied exactly.
    let end = cursor + 1
    while (end < text.length && !isSpaceChar(text.charAt(end)) && protectedRunAt(text, end) === 0) end += 1
    out += convertWord(text.slice(cursor, end), digits)
    cursor = end
  }
  return out
}

// ---- typing, word by word (piece S4B-FIN) ---------------------------------------------------------------------
//
// Why this is separate from hindiSoundEdit above: converting the whole field at every key press reads a half-typed
// word as well, so "nyayalaya" typed one letter at a time came out नयअयअलअयअ. The advocate expects the word to stay
// as it is typed until it is finished, and only then to turn into Devanagari. So a typing step converts the words the
// advocate has just ended (a space, a sign of punctuation, Enter, or leaving the field), never the word the caret
// still touches, and never the text that stood in the field before the switch was turned on.

/** A sign of punctuation ends a word as surely as a space does. */
const PUNCTUATION = /[.,;:!?|()[\]{}<>"'’”“\-–—/\\…·•*]/

const isWordEnd = (char: string): boolean => char !== '' && (isSpaceChar(char) || PUNCTUATION.test(char))

/** The text a typing step gives, the caret, and whether anything changed. */
export interface HindiSoundTyped {
  text: string
  caret: number
  changed: boolean
}

export interface HindiSoundTypedOptions extends HindiSoundOptions {
  /** The advocate is leaving the field (or asking for it): the word the caret touches is converted as well. */
  final?: boolean
  /**
   * The length in code units of the run the advocate just typed, ending at the caret (from event.data, a whole word
   * in one event too). When it is given the run is exactly the text before the caret, never read from `base`.
   */
  typed?: number
  /** Where that typed run ends in the field (default: the caret). A caret moved after typing never extends the run. */
  runEnd?: number
}

/**
 * The part of `text` that the advocate typed since `base`, as the run ending at `caret`: everything after the caret
 * must still be the unchanged suffix of `base`, and the prefix is the common prefix capped at the base suffix. Text
 * that stood in the field before is never read as a word: it stays exactly as it was, even when the caret is put in
 * the middle of it.
 */
const typedRegion = (
  text: string,
  base: string,
  caret: number,
  typed?: number,
  runEnd?: number,
): readonly [number, number] => {
  const place = caret
  if (typeof typed === 'number' && Number.isFinite(typed) && typed >= 0) {
    const end = typeof runEnd === 'number' && Number.isFinite(runEnd)
      ? Math.min(Math.max(Math.trunc(runEnd), 0), text.length)
      : place
    return [Math.max(0, end - Math.trunc(typed)), end]
  }
  const suffixLen = text.length - place
  if (suffixLen > base.length) return [place, place]
  if (text.slice(place) !== base.slice(base.length - suffixLen)) return [place, place]
  const baseSuffixStart = base.length - suffixLen
  let start = 0
  const limit = Math.min(place, baseSuffixStart)
  while (start < limit && text.charAt(start) === base.charAt(start)) start += 1
  return [start, place]
}

/**
 * One typing step: every word the advocate has ended since the last conversion turns into Devanagari, the word the
 * caret still touches stays as it was typed, and everything else is left exactly as it is. The caret is the length of
 * the converted text that stands before it.
 */
export const hindiSoundCommit = (
  text: string,
  base: string,
  caret: number,
  options?: HindiSoundTypedOptions,
): HindiSoundTyped => {
  const field = typeof text === 'string' ? text : ''
  const digits: HindiSoundDigits = options?.digits ?? 'latin'
  const final = options?.final === true
  const before = typeof caret === 'number' && !Number.isNaN(caret) ? Math.floor(caret) : field.length
  const place = before < 0 ? 0 : before > field.length ? field.length : before
  const [start, end] = typedRegion(field, typeof base === 'string' ? base : '', place, options?.typed, options?.runEnd)

  let out = ''
  let mapped = -1
  let index = 0

  // Appends `written` for the source chunk [at, at + length). Records the caret when the chunk holds it: `inside` maps
  // an offset of the source to an offset of what was written. A converted word is shorter or longer than the letters
  // typed, so the caret is measured on the output.
  const emit = (written: string, at: number, length: number, inside?: (offset: number) => number): void => {
    if (mapped < 0 && place >= at && place <= at + length) {
      mapped = out.length + (inside ?? ((offset: number) => offset))(place - at)
    }
    out += written
  }

  while (index < field.length) {
    const run = protectedRunAt(field, index)
    if (run > 0) {
      const kept = field.slice(index, index + run)
      const typedHere = index >= start && index + run <= end
      emit(typedHere && onlyDigits(kept) ? applyNumeralScript(kept, digits) : kept, index, run)
      index += run
      continue
    }
    const char = field.charAt(index)
    if (isWordEnd(char)) {
      const typedHere = index >= start && index < end
      emit(typedHere && char === '|' ? '।' : char, index, 1)
      index += 1
      continue
    }
    // A word runs to the next space or the next run that is copied exactly, as in convertHindiSound.
    let wordEnd = index + 1
    while (wordEnd < field.length && !isSpaceChar(field.charAt(wordEnd)) && protectedRunAt(field, wordEnd) === 0) {
      wordEnd += 1
    }
    const word = field.slice(index, wordEnd)
    const typedHere = index >= start && wordEnd <= end
    // A word typed just before existing text (or a line break) is not ended by the text after it: only a space,
    // punctuation or leaving the field ends it.
    const ended = final || (wordEnd !== field.length && (place < index || place > wordEnd))
    if (typedHere && isAddressWord(word)) {
      // An address typed one key at a time stays exactly as typed, from its first letter to its last.
      emit(word, index, word.length)
    } else if (typedHere && ended) {
      emit(convertWord(word, digits), index, word.length, (offset) => convertWord(word.slice(0, offset), digits).length)
    } else if (typedHere) {
      // The word touches the caret, so it stays as typed. A sign of punctuation inside it ends the part before it,
      // though: "kal," turns into "कल," and the letters typed after the stop keep waiting. A dot or a hyphen does not
      // end the word until a space or leaving the field: "a name, a dot, a surname and the at sign" and "a name with a hyphen" stay whole
      // while they are being typed, and "example.com" stays a bare domain.
      let cut = -1
      for (let at = word.length - 1; at >= 0; at -= 1) {
        const char = word.charAt(at)
        if (char === '.' || char === '-') continue
        // "u/" may yet be "u/s": a slash after such a letter waits for the rest, or the letter before it is read
        // as a word and the shorthand of the law is gone before it is typed.
        if (char === '/' && SHORTHAND_START.test(word.slice(0, at))) continue
        if (isWordEnd(char)) {
          cut = at
          break
        }
      }
      if (cut < 0) {
        emit(word, index, word.length)
      } else {
        const endedPart = word.slice(0, cut + 1)
        emit(convertWord(endedPart, digits), index, endedPart.length, (offset) =>
          convertWord(endedPart.slice(0, offset), digits).length)
        emit(word.slice(cut + 1), index + cut + 1, word.length - cut - 1)
      }
    } else {
      emit(word, index, word.length)
    }
    index = wordEnd
  }

  if (mapped < 0) mapped = out.length
  return { text: out, caret: mapped, changed: out !== field }
}

export const hindiSoundEdit: HindiSoundEditFn = (text, caret, options) => {
  const field = typeof text === 'string' ? text : ''
  const before = typeof caret === 'number' && !Number.isNaN(caret) ? Math.floor(caret) : 0
  const place = before < 0 ? 0 : before > field.length ? field.length : before
  return {
    text: convertHindiSound(field, options),
    caret: convertHindiSound(field.slice(0, place), options).length,
  }
}

// The marks of Devanagari that stand beside a consonant: a vowel sign, a halant, an anusvara, a chandrabindu, a visarga
// and a nukta.
const NUKTA = '\u093C'
const HALANT = '\u094D'
const ANUSVARA = '\u0902'
const CHANDRABINDU = '\u0901'
const LONG_AA = '\u093E'
const CONSONANT = /[\u0915-\u0939\u0958-\u095F]/
const isConsonant = (char: string): boolean => CONSONANT.test(char)
const isVowelSign = (char: string): boolean =>
  (char >= '\u093E' && char <= '\u094C') || char === '\u0962' || char === '\u0963'
const isMark = (char: string): boolean =>
  isVowelSign(char) || char === HALANT || char === ANUSVARA || char === CHANDRABINDU || char === '\u0903' ||
  char === NUKTA

const replaceLast = (text: string, target: string, replacement: string): string => {
  const at = text.lastIndexOf(target)
  return at < 0 ? text : text.slice(0, at) + replacement + text.slice(at + target.length)
}

const finalConsonant = (word: string): number => {
  for (let index = word.length - 1; index >= 0; index -= 1) if (isConsonant(word.charAt(index))) return index
  return -1
}

// Every short a after a consonant, but not the short a of the last consonant: that one is the short a a word keeps.
const longForm = (word: string): string => {
  const last = finalConsonant(word)
  if (last < 0) return word
  let out = ''
  for (let index = 0; index < word.length; index += 1) {
    const char = word.charAt(index)
    out += char
    if (!isConsonant(char) || index >= last) continue
    if (word.charAt(index + 1) === NUKTA) {
      out += NUKTA
      index += 1
    }
    const next = word.charAt(index + 1)
    if (next === '' || !isMark(next)) out += LONG_AA
  }
  return out
}

// A final consonant with a halant, its short a taken away.
const halantForm = (word: string): string => {
  const last = finalConsonant(word)
  if (last < 0) return word
  const next = word.charAt(last + 1)
  if (next === NUKTA) return word.slice(0, last + 2) + HALANT
  if (next === '') return word + HALANT
  if (isVowelSign(next)) return word.slice(0, last) + HALANT + word.slice(last + 2)
  return word
}

// The last consonant and its short a given up for a nasal mark.
const nasalForm = (word: string, mark: string): string => {
  const last = finalConsonant(word)
  if (last <= 0) return word
  const next = word.charAt(last + 1)
  if (next === NUKTA) return word.slice(0, last) + mark
  return next === '' ? word.slice(0, last) + mark : word
}

// The nukta of a z, a q and an f is written on the letter that reads that sound.
const nuktaForm = (word: string, roman: string): string => {
  let out = word
  if (roman.includes('z')) out = replaceLast(out, 'ज', 'ज' + NUKTA)
  if (roman.includes('q')) out = replaceLast(out, 'क', 'क' + NUKTA)
  if (roman.includes('f')) out = replaceLast(out, 'फ', 'फ' + NUKTA)
  return out
}

const RETROFLEX: readonly (readonly [string, string])[] = [
  ['त', 'ट'],
  ['थ', 'ठ'],
  ['द', 'ड'],
  ['ध', 'ढ'],
  ['न', 'ण'],
]

const retroflexForm = (word: string, roman: string): string => {
  if (!/[tdn]/.test(roman)) return word
  let out = word
  for (const [from, to] of RETROFLEX) out = out.split(from).join(to)
  return out
}

export const hindiWordChoices: HindiWordChoicesFn = (roman) => {
  const typed = typeof roman === 'string' ? roman : ''
  const asTyped = hindiSoundWord(typed)
  const choices: HindiWordChoice[] = [{ id: 'as_typed', devanagari: asTyped }]
  // A word the scheme leaves alone has no other form to offer.
  if (asTyped === typed) return choices
  const forms: readonly (readonly [HindiWordChoiceId, string])[] = [
    ['long', longForm(asTyped)],
    ['halant', halantForm(asTyped)],
    ['anusvara', nasalForm(asTyped, ANUSVARA)],
    ['chandrabindu', nasalForm(asTyped, CHANDRABINDU)],
    ['nukta', nuktaForm(asTyped, typed)],
    ['retroflex', retroflexForm(asTyped, typed)],
  ]
  const seen = new Set<string>([asTyped])
  for (const [id, devanagari] of forms) {
    if (devanagari === '' || seen.has(devanagari)) continue
    seen.add(devanagari)
    choices.push({ id, devanagari })
  }
  return choices
}
