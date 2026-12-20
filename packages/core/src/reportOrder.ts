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

/**
 * Orders the citations inside one text (for example an authority's citation field that carries more than one
 * citation). Text with fewer than two citations is returned exactly as given.
 */
export const orderCitationText = (text: string,
  order: readonly CitationReport[] = REPORT_ORDER_DEFAULT): string => {
  if (typeof text !== 'string' || text === '') return typeof text === 'string' ? text : ''
  const found = findCitations(text)
  if (found.length < 2) return text
  // Reorder only the borrowed citation spans in place: every word, separator and bracket around and between them
  // stays exactly where the advocate wrote it.
  const ordered = orderCitations(found.map((span) => span.text), order)
  let out = ''
  let cursor = 0
  found.forEach((span, index) => {
    out += text.slice(cursor, span.start) + (ordered[index] ?? span.text)
    cursor = span.end
  })
  return out + text.slice(cursor)
}
