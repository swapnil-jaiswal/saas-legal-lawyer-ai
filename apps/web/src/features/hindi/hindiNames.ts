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

/** A word of the everyday language of a petition: it is never part of a name. */
const COMMON: ReadonlySet<string> = new Set([
  // Postpositions, pronouns, conjunctions and the little verbs a sentence is built with.
  'का', 'की', 'के', 'को', 'में', 'से', 'पर', 'और', 'या', 'कि', 'जो', 'तो', 'भी', 'ही', 'यह', 'ये', 'वह', 'वे', 'इस',
  'उस', 'इन', 'उन', 'है', 'हैं', 'था', 'थी', 'थे', 'गया', 'गयी', 'गए', 'किया', 'कर', 'करने', 'करता', 'करती', 'हुआ',
  'हुई', 'हुए', 'नहीं', 'लिए', 'साथ', 'बाद', 'पहले', 'द्वारा', 'तक', 'सभी', 'कुछ', 'अपने', 'अपनी', 'अपना', 'जाता',
  'जाती', 'रहा', 'रही', 'रहे', 'रहें', 'दिया', 'दी', 'लेकिन', 'अतः', 'तथा', 'अथवा', 'एवं', 'जब', 'तब', 'क्योंकि',
  'अनुसार', 'ने', 'कहा', 'कही', 'उपस्थित', 'समक्ष', 'गई', 'हो', 'होता', 'होती', 'होने', 'अन्य', 'प्रति', 'विरुद्ध',
  'संबंध', 'सम्बंध', 'मामले', 'मामला', 'द्वारा', 'अंतर्गत', 'विषय', 'संख्या', 'नाम', 'पता', 'उम्र', 'वर्ष', 'पुत्र',
  'पुत्री', 'पत्नी', 'पति',
  // The words of the court that stand beside a name without naming anybody.
  'न्यायालय', 'अदालत', 'आदेश', 'याचिका', 'याची', 'वादी', 'वाद', 'प्रतिवादी', 'अधिवक्ता', 'अधिकारी', 'न्यायाधीश',
  'न्यायिक', 'फैसला', 'सुनवाई', 'शपथ', 'गवाह', 'गवाही', 'साक्षी', 'साक्ष्य', 'प्रार्थना', 'आवेदन', 'अभिलेख', 'दस्तावेज',
  'तारीख', 'दिन', 'माह', 'साल', 'स्थान', 'नगर', 'जिला', 'तहसील', 'थाना', 'चौकी', 'पुलिस', 'राज्य', 'सरकार', 'कानून',
  'धारा', 'नियम', 'अधिनियम', 'विधि', 'विधान', 'मन्त्री', 'केन्द्रीय', 'वकालत', 'वकील', 'मुकदमा', 'अभियुक्त', 'आरोपी',
  'आरोप', 'बयान', 'अनुरोध', 'निवेदन', 'प्रस्तुत', 'प्रभाव', 'तथ्य', 'पत्र', 'जवाब', 'सवाल', 'उत्तर', 'प्रश्न',
])

/** The Hindi months, in both common spellings. Beside a number a month is part of a date, never of a name. */
const MONTHS: ReadonlySet<string> = new Set(['जनवरी', 'फ़रवरी', 'फरवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त',
  'सितंबर', 'सितम्बर', 'अक्टूबर', 'अक्तूबर', 'नवंबर', 'नवम्बर', 'दिसंबर', 'दिसम्बर'].map(compareForm))
const HOLDS_DIGIT = /\p{Nd}/u

const DEVANAGARI_WORD = /^[\p{Script=Devanagari}\p{M}]+$/u
const ONE_WORD = /^[\p{Script=Devanagari}\p{M}]$/u
const SPACE_BETWEEN = /^[ \t\u00A0]+$/u
const LONGEST_RUN = 4

/** True when the text of a word is Devanagari letters and their marks, holds no digit (२०३१ is a year), and is not a common word of a petition. */
const isNameWord = (word: string): boolean =>
  DEVANAGARI_WORD.test(word) && HOLDS_DIGIT.test(word) === false && ONE_WORD.test(word) === false && COMMON.has(compareForm(word)) === false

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
    const name = words.join(' ')
    const key = compareForm(name)
    if (key === '' || seen.has(key)) return
    seen.add(key)
    suggested.push(name)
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
