// The names the name check finds in Devanagari text (piece S4-FIN). Pure, local only, never sent anywhere.
//
// Why this file exists: the name check of the workspace (suggestNames in masking.ts) offers every run of two or more
// capitalised words, because a Latin name is a capitalised word. Devanagari has no capitals at all, so a name typed
// with the Hindi by sound switch turns into letters that check cannot see, and the advocate is no longer told that the
// name is missing from the parties list. That is the one thing the switch must not cost, so a Devanagari run is
// offered the same way a capitalised one is.
//
// The rule, and why it is shaped this way:
// 1. A run is two to four Devanagari words with nothing but spaces between them, as the Latin check reads a run.
// 2. A word of the everyday Hindi of a petition (a postposition, a verb, a court word) is not part of a name. A run
//    that holds one is not offered at all: a paragraph of Hindi prose therefore suggests nothing, where a looser rule
//    would offer every pair of adjacent words.
// 3. A word of one letter names nobody, so it ends a run as surely as punctuation does.
// 4. A missed real name is worse than an extra suggestion (the rule the Latin check states too): only the words named
//    below are refused, and every other Devanagari word is read as part of a name.
import { compareForm } from '@arzi/core/masking'
import { HINDI_COMMON_WORDS, isMostlyName, isOrdinaryHindiWord, isOrdinaryWordAndName } from '@arzi/core/hindiOrdinaryWords'

/** A word of the everyday language of a petition: it is never part of a name. */
const COMMON: ReadonlySet<string> = new Set(HINDI_COMMON_WORDS.map(compareForm))

/** The Hindi months, in both common spellings. Beside a number a month is part of a date, never of a name. */
const MONTHS: ReadonlySet<string> = new Set(['जनवरी', 'फ़रवरी', 'फरवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त',
  'सितंबर', 'सितम्बर', 'अक्टूबर', 'अक्तूबर', 'नवंबर', 'नवम्बर', 'दिसंबर', 'दिसम्बर'].map(compareForm))
const HOLDS_DIGIT = /\p{Nd}/u

const DEVANAGARI_WORD = /^[\p{Script=Devanagari}\p{M}]+$/u
const ONE_WORD = /^[\p{Script=Devanagari}\p{M}]$/u
const SPACE_BETWEEN = /^[ \t\u00A0]+$/u
const LONGEST_RUN = 4

/** Bounded phrases of ordinary prose that read as two name words: the phrase is a boundary, not a dropped run. */
const PHRASES: ReadonlySet<string> = new Set(['गुरु पूर्णिमा', 'गुरु पर्व', 'मंगल पर्व'].map(compareForm))

/** True when the text of a word is Devanagari letters and their marks, holds no digit (२०३१ is a year), and is not a common or ordinary word of a petition. */
const isNameWord = (word: string): boolean =>
  DEVANAGARI_WORD.test(word) && HOLDS_DIGIT.test(word) === false && ONE_WORD.test(word) === false
  && COMMON.has(compareForm(word)) === false && (isOrdinaryHindiWord(word) === false || isOrdinaryWordAndName(word))

/**
 * The runs of Devanagari words that may be names, in the order they stand in the text. A run of one word is not a
 * name here, as in the Latin check: a name of one word has to be added by hand, and a wrong guess costs the advocate
 * more than a missed suggestion of one word.
 */
export const suggestHindiNames = (text: string): string[] => {
  const source = typeof text === 'string' ? text : ''
  const suggested: string[] = []
  const seen = new Set<string>()
  let run: string[] = []
  let runEnd = 0

  const flush = (): void => {
    const words = run
    run = []
    if (words.length < 2) return
    // A bounded phrase of ordinary prose is consumed as a boundary; the name words on either side of it keep their
    // own run instead of being dropped with the phrase.
    const segments: string[][] = []
    let segment: string[] = []
    for (let i = 0; i < words.length; i += 1) {
      const pair = i + 1 < words.length ? `${compareForm(words[i]!)} ${compareForm(words[i + 1]!)}` : ''
      if (PHRASES.has(pair)) {
        if (segment.length > 0) segments.push(segment)
        segment = []
        i += 1
        continue
      }
      segment.push(words[i]!)
    }
    if (segment.length > 0) segments.push(segment)
    for (const part of segments) {
      if (part.length < 2) continue
    // Words that are ordinary as well as names (मूल रूप) name nobody without one word that is mostly or only a name.
      if (part.every(isOrdinaryWordAndName) && !part.some(isMostlyName)) continue
      const name = part.join(' ')
      const key = compareForm(name)
      if (key === '' || seen.has(key)) continue
      seen.add(key)
      suggested.push(name)
    }
  }

  const words = [...source.matchAll(/\S+/gu)]
  const isNumber = (at: number): boolean => HOLDS_DIGIT.test(words[at]?.[0] ?? '')
  for (const [index, match] of words.entries()) {
    const word = match[0]
    const at = match.index ?? 0
    const dateMonth = MONTHS.has(compareForm(word)) && (isNumber(index - 1) || isNumber(index + 1))
    if (isNameWord(word) === false || dateMonth) {
      flush()
      continue
    }
    const joined = source.slice(runEnd, at)
    if (run.length > 0 && SPACE_BETWEEN.test(joined) === false) flush()
    run.push(word)
    runEnd = at + word.length
    if (run.length === LONGEST_RUN) flush()
  }
  flush()
  return suggested
}
