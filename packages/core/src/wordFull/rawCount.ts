// The separate, very simple counter of a part's character data. It knows nothing of element names, so the reader
// cannot check itself: it strips comments, processing instructions and tags by pattern, unwraps CDATA, decodes the
// five references and the numeric ones, and counts what is left, except runs made only of white space that hold a
// line end (the layout between tags). See types.ts for the contract.
import type { RawTextCount } from './types'
import { decodeEntities, decodeXmlBytes } from './xmlScan'

// One pattern for everything that is markup: a comment, an instruction, a doctype (with its optional bracketed
// body), a CDATA section (its content kept as it stands), or a tag whose `>` may not sit inside a quoted value.
const MARKUP = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE(?:[^>[\]]|\[[\s\S]*?\])*>|<!\[CDATA\[([\s\S]*?)\]\]>|<(?:[^>"']|"[^"]*"|'[^']*')*>/gi

const WHITE_ONLY = /^[ \t\r\n]*$/
const LINE_END = /[\r\n]/

// Characters between two pieces of markup. A run of only white space that holds a line end is layout, not text,
// and so is white space outside the root (before the first tag or after the last).
const betweenCount = (between: string, atStart: boolean, atEnd: boolean): number => {
  if (between.length === 0) return 0
  if (WHITE_ONLY.test(between) && (LINE_END.test(between) || atStart || atEnd)) return 0
  return decodeEntities(between).length
}

export const rawTextCount: RawTextCount = (bytes) => {
  const decoded = decodeXmlBytes(bytes)
  if (decoded === null) return null
  const xml = decoded.text
  let total = 0
  let last = 0
  let sawMarkup = false
  MARKUP.lastIndex = 0
  let match = MARKUP.exec(xml)
  while (match !== null) {
    if (match.index > last) total += betweenCount(xml.slice(last, match.index), !sawMarkup, false)
    sawMarkup = true
    if (match[0].startsWith('<![CDATA[')) total += (match[1] ?? '').length
    last = match.index + match[0].length
    match = MARKUP.exec(xml)
  }
  if (last < xml.length) total += betweenCount(xml.slice(last), !sawMarkup, true)
  return total
}
