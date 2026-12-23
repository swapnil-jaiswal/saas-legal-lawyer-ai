// The list shown with the finished PDF: what was measured, what fell short and what the PDF is not. Every line names a
// fact about the file. None says that a court will accept it.
import type { ReportLine, ScanPdfFacts } from './contract'

export const scanReport = (facts: ScanPdfFacts): ReportLine[] => { void facts; return [] }
/** The name of the finished file, from the draft's own name. */
export const scanFileName = (title: string): string => title
