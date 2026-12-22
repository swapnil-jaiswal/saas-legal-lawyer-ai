// Page lines: a page number, a continuation line or a short running title set in capitals.
const DIGIT = '[0-9\\u0966-\\u096f]'
const PAGE_NUMBER_LINE = new RegExp(
  `^\\s*(?:[-\\u2013(\\[]\\s*)?(?:(?:page|pg\\.?|p\\.?|पृष्ठ|पेज)\\.?\\s*)?(?:(?:no\\.?|संख्या)\\s*)?${DIGIT}{1,4}(?:\\s*(?:of|\\/)\\s*${DIGIT}{1,4})?\\s*(?:[-\\u2013)\\]]\\s*)?$`,
  'iu'
)
const CONTD_LINE = new RegExp(
  `^\\s*contd\\.*(?:\\s*(?:[-\\u2013]\\s*)?(?:page\\s*)?${DIGIT}{1,4})?\\s*$`,
  'iu'
)
const RUNNING_TITLE_MAX = 80
const RUNNING_TITLE_WORDS = 8

/** True when a whole line is a page line of a court paper. */
export const isPageLine = (line: string): boolean => {
  const trimmed = line.trim()
  if (trimmed === '') return false
  if (PAGE_NUMBER_LINE.test(trimmed) || CONTD_LINE.test(trimmed)) return true
  // A running title is set in capitals. A script with no capitals (Devanagari) gives no such sign, and a mask token or a
  // Latin abbreviation inside a Hindi line is no running title: the capitals rule reads cased letters only.
  const title = trimmed.replace(/\[\[[A-Z]+_\d+\]\]/gu, ' ').replace(/\s+/gu, ' ').trim()
  if (/\p{Lo}/u.test(title)) return false
  return title.length <= RUNNING_TITLE_MAX && title === title.toUpperCase()
    && title.split(/\s+/u).length <= RUNNING_TITLE_WORDS && /\p{Lu}/u.test(title)
}

/** Replaces each page line of a text, leaving its line breaks in place. */
export const replacePageLines = (text: string, replacement = ' '): string => {
  if (text === '') return text
  return text.split('\n').map((line) => (isPageLine(line) ? replacement : line)).join('\n')
}
