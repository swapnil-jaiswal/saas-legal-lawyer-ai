// Web contract of "Prepare scans for filing". Lead-owned: no piece edits this file. Decisions: @arzi/core/scans/contract.
// pdf-lib and pdfjs-dist are imported inside the functions that use them, never at the top of a file, so the first
// page load carries neither.
import type { BuiltScan, ChosenPage, GreyPlane, OpenedScan, PageEdits, ScanColour, ScanOptions, ScanPage } from '@arzi/core/scans/contract'
import type { T } from '../contractNext'

/** The bytes of a canvas: red, green, blue and alpha. */
export interface RgbaPicture { width: number; height: number; rgba: Uint8ClampedArray }

/** A place to draw a PDF page: the canvas for pdfjs, and what stands on it afterwards. release frees the memory. */
export interface PageCanvas { canvas: unknown; context: unknown; read(): RgbaPicture; release(): void }

export interface ReadPagesDeps {
  loadPdfjs?(): Promise<unknown>
  /** Decodes a photo, upright by its own orientation mark, on white, at this size. */
  decodePhoto?(bytes: Uint8Array, type: string, width: number, height: number): Promise<RgbaPicture>
  newCanvas?(width: number, height: number): PageCanvas
}

/**
 * scans/readPages.ts: one chosen file into its pages. No page is drawn until its render is called. `room` is how many
 * more pages may be held; a file with more is refused whole. Never throws: a file it can't read is a reason.
 */
export type OpenScanFile = (file: { name: string; type: string; bytes: Uint8Array }, room: number, deps?: ReadPagesDeps) => Promise<OpenedScan>

export interface BuildScanDeps {
  /** A JPEG of the grey picture. */
  encodeJpeg?(plane: GreyPlane, quality: number): Promise<Uint8Array>
  /** zlib, as a PDF's FlateDecode reads it. */
  deflate?(bytes: Uint8Array): Promise<Uint8Array>
}

/** scans/buildScanPdf.ts: the chosen pages into one PDF. A cancel is asked before each page. Never throws for one page. */
export type BuildScanPdf = (
  pages: readonly ChosenPage[], options: ScanOptions,
  progress: { onPage(place: number): void; isCancelled(): boolean }, deps?: BuildScanDeps,
) => Promise<BuiltScan>

/** scans/pagePicture.ts: a small picture of the page with its edits, as an address for an img. */
export type PagePicture = (page: ScanPage, edits: PageEdits, colour: ScanColour) => Promise<string>

/** features/scans/ScansPanel.tsx. The last four have real defaults, so a test can stand in for the browser's drawing. */
export interface ScansPanelProps {
  t: T
  title: string
  save(fileName: string, bytes: Uint8Array): void
  onClose(): void
  open?: OpenScanFile
  build?: BuildScanPdf
  picture?: PagePicture
  /** The most the chosen files may weigh together, in decimal MB. By default from the width of the window. */
  safeTotalMb?: number
  /** Counts the times the workspace asked to close this tool for another one; pages that would be lost are asked about. */
  leaveAsked?: number
}
