// Page lines: a page number, a continuation line or a short running title set in capitals.
const DIGIT = '[0-9\\u0966-\\u096f]'
// A page word (page, pg, p, पृष्ठ, पृ, पेज) and a number word (no, संख्या, सं, नं), each with an optional stop, colon or dash.
const PAGE_NUMBER_LINE = new RegExp(
  '^(?:[-\\u2013(\\[]\\s*)?'
  + '(?:(?:page|pg|p|पृष्ठ|पृ|पेज)(?:\\s*[.:\\-\\u2013]+)?\\s*)?'
  + '(?:(?:nos?|संख्या|सं|नं)(?:\\s*[.:]+)?\\s*)?'
  + `${DIGIT}{1,4}(?:\\s*(?:of|\\/)\\s*${DIGIT}{1,4})?(?:\\s*\\.)?(?:\\s*[-\\u2013)\\]])?$`,
  'iu'
)
// A continuation line: "Contd", "Contd... 12", "Contd on page 12", "क्रमशः", "P.T.O.".
const CONTD_LINE = new RegExp(
  `^(?:contd\\.*(?:\\s*(?:on\\s+)?(?:[-\\u2013]\\s*)?(?:page\\s*)?${DIGIT}{1,4})?|क्रमशः\\.*|p\\.?\\s?t\\.?\\s?o\\.?)$`,
  'iu'
)
const PAGE_LINE_MAX = 80
const RUNNING_TITLE_WORDS = 8

/** True when a whole line is a page number, a page word with its number or a continuation line. */
export const isPageNumberLine = (line: string): boolean => {
  const trimmed = line.trim().replace(/\s+/gu, ' ')
  if (trimmed === '' || trimmed.length > PAGE_LINE_MAX) return false
  return PAGE_NUMBER_LINE.test(trimmed) || CONTD_LINE.test(trimmed)
}

/** True when a whole line is a short running title set in capitals. */
export const isRunningTitle = (line: string): boolean => {
  const trimmed = line.trim().replace(/\s+/gu, ' ')
  if (trimmed === '' || trimmed.length > PAGE_LINE_MAX) return false
  // A script with no capitals (Devanagari) gives no such sign, and a mask token or a Latin abbreviation inside a Hindi
  // line is no running title: the capitals rule reads cased letters only.
  const title = trimmed.replace(/\[\[[A-Z]+_\d+\]\]/gu, ' ').replace(/\s+/gu, ' ').trim()
  if (/\p{Lo}/u.test(title)) return false
  return title === title.toUpperCase() && title.split(' ').length <= RUNNING_TITLE_WORDS && /\p{Lu}/u.test(title)
}

/** True when a whole line is a page line of a court paper: a page number line or a running title. */
export const isPageLine = (line: string): boolean => isPageNumberLine(line) || isRunningTitle(line)

/**
 * Replaces each page number line of a text (and, with titles, each running title too), leaving its line breaks in
 * place.
 */
export const replacePageLines = (text: string, titles: boolean, replacement = ' '): string => {
  if (text === '') return text
  const test = titles ? isPageLine : isPageNumberLine
  return text.split('\n').map((line) => (test(line) ? replacement : line)).join('\n')
}
