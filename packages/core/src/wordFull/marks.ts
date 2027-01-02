// The marks put on top of an item: dates, amounts, citations, bare numbers, hidden text and small
// changes. Dates, amounts and citations are found in the whole paragraph text and then tied to the
// item's own unequal tokens, so a changed digit inside a date is still a date.
import type { ItemMark, Piece } from './types'
import type { Side, Span, Token } from './tokens'

export type Range = readonly [number, number]

const DIGIT = '[0-9\u0966-\u096F]'
const FIG = `[0-9\u0966-\u096F][0-9\u0966-\u096F,]*(?:\\.[0-9\u0966-\u096F]+)?`
const MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December'
const REPORTER = 'SCC\\s+OnLine|SCC|SCR|AIR|CrLJ|All\\s+LJ|ALJ|INSC'

const DATE_PATTERNS: readonly RegExp[] = [
  new RegExp(`${DIGIT}{1,2}[./-]${DIGIT}{1,2}[./-]${DIGIT}{4}`, 'gu'),
  new RegExp(`${DIGIT}{4}[./-]${DIGIT}{1,2}[./-]${DIGIT}{1,2}`, 'gu'),
  new RegExp(`${DIGIT}{1,2}\\s+(?:${MONTHS})\\s+${DIGIT}{4}`, 'giu'),
  new RegExp(`(?:${MONTHS})\\s+${DIGIT}{1,2},?\\s+${DIGIT}{4}`, 'giu'),
]

const AMOUNT_PATTERNS: readonly RegExp[] = [
  new RegExp(`(?:Rs\\.?|₹|INR|रुपये|रु\\.?)\\s*${FIG}`, 'gu'),
  new RegExp(`${FIG}\\s*(?:lakhs?|crores?|लाख|करोड़|करोड)`, 'giu'),
]

const CITATION_PATTERNS: readonly RegExp[] = [
  new RegExp(`[(\\[]\\s*${DIGIT}{4}\\s*[)\\]]\\s*${DIGIT}+\\s*(?:${REPORTER})`, 'gu'),
  new RegExp(`AIR\\s+${DIGIT}{4}\\s+[A-Za-z][A-Za-z.]*\\s+${DIGIT}+`, 'gu'),
  new RegExp(`MANU\\/[^\\s/]+\\/[^\\s/]+\\/${DIGIT}{4}`, 'gu'),
]

const spansOf = (text: string, patterns: readonly RegExp[], type: Span['type'], out: Span[]): void => {
  for (const pattern of patterns) {
    pattern.lastIndex = 0
    let match = pattern.exec(text)
    while (match !== null) {
      out.push({ type, start: match.index, end: match.index + match[0].length })
      if (match[0].length === 0) pattern.lastIndex += 1
      match = pattern.exec(text)
    }
  }
}

export const spansOfParagraph = (side: Side, para: number): Span[] => {
  const cached = side.spanCache[para]
  if (cached !== undefined) return cached
  const text = side.paraTexts[para] ?? ''
  const out: Span[] = []
  spansOf(text, DATE_PATTERNS, 'date', out)
  spansOf(text, AMOUNT_PATTERNS, 'amount', out)
  spansOf(text, CITATION_PATTERNS, 'citation', out)
  side.spanCache[para] = out
  return out
}

const tokenList = (side: Side, ranges: readonly Range[]): Token[] => {
  const out: Token[] = []
  for (const range of ranges) {
    for (let i = range[0]; i < range[1]; i += 1) {
      const tok = side.tokens[i]
      if (tok !== undefined) out.push(tok)
    }
  }
  return out
}

const isDigit = (ch: string): boolean => /[0-9\u0966-\u096F]/.test(ch)

const mapQuotes = (text: string): string =>
  text.replace(/[\u2018\u2019']/g, "'").replace(/[\u201C\u201D"]/g, '"')

const isSmallSpace = (tok: Token): boolean =>
  tok.kind === 'text' && /^[ \u00A0\u202F\u2009]+$/.test(tok.text)

export const computeMarks = (
  dSide: Side,
  dRanges: readonly Range[],
  fSide: Side,
  fRanges: readonly Range[],
  dPieces: readonly Piece[],
  fPieces: readonly Piece[],
): ItemMark[] => {
  const found = new Set<ItemMark>()
  const dTokens = tokenList(dSide, dRanges)
  const fTokens = tokenList(fSide, fRanges)
  const sides: { side: Side; tokens: Token[] }[] = [
    { side: dSide, tokens: dTokens },
    { side: fSide, tokens: fTokens },
  ]
  for (const entry of sides) {
    for (const tok of entry.tokens) {
      const spans = spansOfParagraph(entry.side, tok.para)
      const tokStart = tok.paraStart
      const tokEnd = tokStart + tok.text.length
      for (const span of spans) {
        if (tokStart < span.end && tokEnd > span.start) {
          if (span.type === 'date') found.add('date')
          else if (span.type === 'amount') found.add('amount')
          else found.add('citation')
        }
      }
      let uncovered = false
      for (let at = 0; at < tok.text.length; at += 1) {
        const ch = tok.text[at]
        if (ch === undefined || !isDigit(ch)) continue
        const global = tokStart + at
        const covered = spans.some((span) => span.start <= global && global < span.end)
        if (!covered) { uncovered = true; break }
      }
      if (uncovered) found.add('number')
    }
  }

  for (const piece of dPieces) if (piece.mark?.hidden === true) found.add('hidden')
  for (const piece of fPieces) if (piece.mark?.hidden === true) found.add('hidden')

  const all = [...dTokens, ...fTokens]
  if (all.length > 0 && all.every(isSmallSpace)) found.add('small')
  const dText = dTokens.map((tok) => tok.text).join('')
  const fText = fTokens.map((tok) => tok.text).join('')
  if ((dText.length > 0 || fText.length > 0) && mapQuotes(dText) === mapQuotes(fText)) found.add('small')

  const order: readonly ItemMark[] = ['date', 'amount', 'citation', 'number', 'hidden', 'small']
  return order.filter((mark) => found.has(mark))
}
