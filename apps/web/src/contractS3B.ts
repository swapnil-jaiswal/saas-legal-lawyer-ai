// Props of the "one PDF for e-filing" screen (stream S3B). Planner-owned: no piece edits this file.
// Decisions: packages/core/src/pdfJoinFormat.ts. Every word comes through `t` (catalogue area pdf_join); a label, a
// description and a file are the advocate's own data and travel as they are.
import type { Annexure } from '@arzi/core/matter'
import type { DeviceClass, FilingSettings, JoinInput, JoinOutput, SourceFacts } from '@arzi/core/pdfJoinFormat'
import type { T } from './contractNext'

/**
 * features/export/PdfJoinPanel.tsx (S3B-5): the panel on the Export tab. Closed by default, so a saved screenshot and
 * every existing browser test stay where they are.
 *
 * Reading a file is a prop with a real default (export/pdfRead.ts) and so is joining (export/pdfJoin.ts), so a test
 * can stand in for both and the picture and join steps are tested in a real browser by e2e/pdfJoin.spec.ts.
 *
 * The files are held in the panel's own memory only. Nothing here uploads, stores or logs a file, a name or a page.
 */
export interface PdfJoinPanelProps {
  t: T
  /** The draft's annexures in the index order, as the matter holds them. Their labels are the court's, not ours. */
  annexures: readonly Annexure[]
  /** The stored settings of this draft, or null when it has none. */
  settings: FilingSettings | null
  /** The whole new settings, or null for "this draft uses none of this". */
  onChange(next: FilingSettings | null): void
  /** The draft's own name, for the name of a separate file. Data. */
  draftTitle: string
  /** Save one made file: the same browser download the Word file uses. */
  save(fileName: string, bytes: Uint8Array): void
  /** The reader of one file. The real one by default. */
  read?(key: string, name: string, type: string, bytes: Uint8Array): Promise<SourceFacts>
  /** The joiner. The real one by default. */
  join?(input: JoinInput): Promise<readonly JoinOutput[]>
  /** The device the memory budget is measured against. The panel reads the window width by default. */
  device?: DeviceClass
}

/** export/pdfRead.ts (S3B-3): one file in, its facts out. pdf-lib and pdfjs are imported inside, never at the top. */
export type ReadSource = PdfJoinPanelProps['read']

/** export/pdfJoin.ts (S3B-4): the parts in order in, the made files out. pdf-lib is imported inside. */
export type JoinSources = PdfJoinPanelProps['join']
