// Marks that travel with text read from a page field in a .docx. They are private-use characters: ordinary document
// text can never hold one (the .docx reader drops every private-use character that is not part of a known symbol),
// and the final Word check leaves the text between the marks out of its comparison. Only the check's own reader keeps
// the marks; every other import strips them, so imported text is exactly what it was before.
export const PAGE_MARK_OPEN = '\uE000'
export const PAGE_MARK_CLOSE = '\uE001'

export const stripPageMarks = (text: string): string =>
  text.split(PAGE_MARK_OPEN).join('').split(PAGE_MARK_CLOSE).join('')

// What a page number looks like in an index page column or a page field result: digits or Hindi digits (a page of a
// filing has at most three digits; a longer figure is an amount or a year), a roman numeral, a range (12-15, 12 to 15)
// or a list (12, 15), with an optional "p.", "pp." or "पृ." before it. The whole text of the marked line has to be
// one of these, so a date, an amount, a citation or words are never read as a page number.
const DIGIT = '[0-9\\u0966-\\u096F]'
const ROMAN = '(?=[ivxlcdm])m{0,3}(?:cm|cd|d?c{0,3})(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})'
const PAGE_ATOM = `(?:${DIGIT}{1,3}|${ROMAN})`
const PAGE_RANGE = `${PAGE_ATOM}(?:\\s*(?:[-\\u2013]|to)\\s*${PAGE_ATOM})?`
const PAGE_SHAPE = new RegExp(
  `^\\s*(?:(?:pp?\\.?|\\u092A\\u0943\\.?)\\s*)?${PAGE_RANGE}(?:\\s*,\\s*${PAGE_RANGE})*\\s*\\.?\\s*$`,
  'iu',
)

const isPageShape = (text: string): boolean => PAGE_SHAPE.test(text)

// The reader wraps a page field result or an index page cell in the marks above; this turns each marked run, line by
// line, into marks around page-number-shaped text only (or drops the run when it is no page number). Adjacent marked
// chunks are joined first, so a number split across runs is still read whole.
export const markPageNumbers = (text: string): string => {
  if (!text.includes(PAGE_MARK_OPEN) && !text.includes(PAGE_MARK_CLOSE)) return text
  return text.split('\n').map((line) => {
    if (!line.includes(PAGE_MARK_OPEN) && !line.includes(PAGE_MARK_CLOSE)) return line
    let depth = 0
    let out = ''
    let run = ''
    let runMarked = false
    const flush = (): void => {
      if (run === '') return
      out += runMarked && isPageShape(run) ? `${PAGE_MARK_OPEN}${run}${PAGE_MARK_CLOSE}` : run
      run = ''
    }
    for (const ch of line) {
      if (ch === PAGE_MARK_OPEN) { depth += 1; continue }
      if (ch === PAGE_MARK_CLOSE) { if (depth > 0) depth -= 1; continue }
      const nowMarked = depth > 0
      if (nowMarked !== runMarked) { flush(); runMarked = nowMarked }
      run += ch
    }
    flush()
    return out
  }).join('\n')
}
