// Order of law reports: the advocate's preferred order for a judgment that carries more than one citation.
// Defaults to SCC, SCC OnLine, LiveLaw, AIR, ADJ, ACJ, RD, ARC and neutral citations last.
import { citationReport, findCitations } from './citations'
import type { CitationReport } from './citations'

/** The default order of law reports, in the order shown and printed. */
export const REPORT_ORDER_DEFAULT: readonly CitationReport[] = Object.freeze([
  'SCC', 'SCC OnLine', 'LiveLaw', 'AIR', 'ADJ', 'ACJ', 'RD', 'ARC', 'neutral',
] as const)

const KNOWN: ReadonlySet<string> = new Set(REPORT_ORDER_DEFAULT)

/** A safe report order: known reports only, once each, and any report left out goes at its default place. */
export const normalizeReportOrder = (value: unknown): CitationReport[] => {
  const out: CitationReport[] = []
  if (Array.isArray(value)) {
    for (const entry of value) {
      if (typeof entry === 'string' && KNOWN.has(entry) && !out.includes(entry as CitationReport)) {
        out.push(entry as CitationReport)
      }
    }
  }
  for (const report of REPORT_ORDER_DEFAULT) {
    if (!out.includes(report)) out.push(report)
  }
  return out
}

const ranksOf = (order: readonly CitationReport[]): ReadonlyMap<CitationReport, number> =>
  new Map(normalizeReportOrder(order).map((report, index) => [report, index] as const))

/**
 * Orders separate citations by the report each names. A stable sort: citations of the same report keep their
 * relative order, and a citation of no known report goes after every listed report.
 */
export const orderCitations = (citations: readonly string[],
  order: readonly CitationReport[] = REPORT_ORDER_DEFAULT): string[] => {
  if (!Array.isArray(citations)) return []
  const ranks = ranksOf(order)
  const unknownRank = ranks.size
  return citations
    .map((citation, index) => {
      const report = citationReport(citation)
      const rank = report === null ? unknownRank : (ranks.get(report) ?? unknownRank)
      return { citation, index, rank }
    })
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.citation)
}

// Only a separator the advocate uses between parallel citations of one judgment. Anything else between two
// citations (a word, a bracket, a slash, a dash, a footnote mark) means they may not belong together.
const PARALLEL_GAP = /^\s*[;,=]\s*$/
// Whitespace and closing punctuation may stand round the run; no other text may.
const RUN_EDGE = /^[\s.;,]*$/

/**
 * Orders the citations inside one text (for example an authority's citation field that carries more than one
 * citation). Only a field that is nothing but one run of parallel citations is reordered: two or more citations of
 * different reports, each separated from the next only by ";" "," or "=". A field with prose before, between or after
 * the citations, a repeated report (the citations may be of different judgments) or any other separator is returned
 * exactly as typed, so a citation never moves onto another case's words.
 */
export const orderCitationText = (text: string,
  order: readonly CitationReport[] = REPORT_ORDER_DEFAULT): string => {
  if (typeof text !== 'string' || text === '') return typeof text === 'string' ? text : ''
  const found = findCitations(text)
  const first = found[0]
  const last = found[found.length - 1]
  if (found.length < 2 || first === undefined || last === undefined) return text
  if (!RUN_EDGE.test(text.slice(0, first.start)) || !RUN_EDGE.test(text.slice(last.end))) return text
  const seen = new Set<CitationReport>()
  let previous: typeof first | null = null
  for (const span of found) {
    if (previous !== null && !PARALLEL_GAP.test(text.slice(previous.end, span.start))) return text
    previous = span
    const report = citationReport(span.text)
    if (report !== null) {
      if (seen.has(report)) return text
      seen.add(report)
    }
  }
  // Swap only the citation spans: the separators and the edges stay where the advocate wrote them.
  const ordered = orderCitations(found.map((span) => span.text), order)
  let out = ''
  let cursor = 0
  found.forEach((span, index) => {
    out += text.slice(cursor, span.start) + (ordered[index] ?? span.text)
    cursor = span.end
  })
  return out + text.slice(cursor)
}
