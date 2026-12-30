// Web contract of stream S1 (reading documents). Planner-owned: no piece edits this file. Decisions:
// packages/core/src/reading/contract.ts. Every word comes through `t` (catalogue areas reading and reading_result).
import type { MaskMap } from '@arzi/core/masking'
import type { ReadingRequest, ReadingResponse } from '@arzi/core/apiReading'
import type { ReadDocument, ReadOutcome, ReadingRecord, ReadingResult, MaskedPage, PlaceRef } from '@arzi/core/reading/contract'
import type { T } from './contractNext'

// ---- S1-1 PDF (apps/web/src/reading/pdfRead.ts) ----
// pdfjs-dist is imported ONLY inside readDocumentFile, with a dynamic import, and its worker comes from the site's own
// build (`pdfjs-dist/build/pdf.worker.min.mjs?url`), never another host. Scripts, links, forms and attachments are never
// run or opened: isEvalSupported false, enableXfa false, no annotation layer, no getAttachments. A password asks
// nothing: it is 'password'. Pages past maxPages are not read: { ok:false, reason:'too_many_pages', pageCount }.
// Word goes through extractImportText's paragraphs, text through its lines, both via documentFromParagraphs.
export interface ReadFileLimits { maxPages: number; maxBytes: number }
export interface PdfDeps { loadPdfjs?: () => Promise<unknown> }   // tests inject a fake pdfjs module
export type ReadDocumentFile = (file: { name: string; type: string; bytes: Uint8Array }, limits: ReadFileLimits,
  deps?: PdfDeps) => Promise<ReadOutcome>

// ---- S1-8 CLIENT (apps/web/src/reading/readingClient.ts and readingDocx.ts) ----
export interface ReadingTransport { post(body: ReadingRequest): Promise<{ ok: true; body: ReadingResponse } |
  { ok: false; status: number; code: string; message: string }> }
export interface RunReadingArgs {
  task: 'summary' | 'review' | 'followup'; docId: string; doc: ReadDocument; map: MaskMap; docHidden: string[]
  question?: string; language?: 'hi'; newRequestId(): string
  // The advocate's optional focus for a summary: masked with the same register map, at most MAX_FOCUS_CHARS.
  focus?: string
  // Decision 10 (core reading/contract.ts): the optional second paper, Review only; ignored by summary and follow-up.
  refDoc?: ReadDocument
}
// Masks (maskDocument), plans parts (planParts with READING_PART_MAX_CHARS), sends parts one by one in order, then one
// reading_join when there was more than one part; a follow-up sends only pickPartForQuestion's part. Stops at the first
// refusal and returns it; nothing already joined is invented. Every output goes through parseReadingOutput and
// checkPoints on the original document. approve is called ONCE with every masked page that would be sent, before the
// first call; false sends nothing. With a refDoc (review only) approve gets the reference's masked pages as its second
// argument in the same one call; without one it is called with exactly one argument, as before.
export type RunReadingOutcome = { ok: true; result: ReadingResult; followUps: { used: number; limit: number } }
  | { ok: false; stage: 'not_approved' | 'too_long' | 'refused' | 'bad_output'; code?: string; message?: string }
export type RunReading = (args: RunReadingArgs, deps: { transport: ReadingTransport;
  approve(pages: MaskedPage[], reference?: MaskedPage[]): Promise<boolean> }) => Promise<RunReadingOutcome>
// Word note: a .docx Blob whose first paragraph is READING_NOTE_MARK, then readingNoteText. Built with the same
// docx library the export uses, loaded on demand.
export type BuildReadingDocx = (name: string, result: ReadingResult) => Promise<Blob>

// ---- S1-9 PANEL (apps/web/src/features/reading/ReadingPanel.tsx) ----
// Closed by default: a button "Summarise a document" (reading.open) opens it. File picker (PDF, Word, text), the plain error
// sentence on failure, the list of pages not read, a box to hide words for this document, a choice Summary or Review,
// then the masked pages exactly as they will be sent with "Confirm and send" and "Cancel". onRun is called only after
// confirm. Keyboard and phone width; every word through t.
export interface ReadingPanelProps { t: T; open: boolean; onToggle(): void; maxPages: number
  readFile(file: File): Promise<ReadOutcome>
  preview(doc: ReadDocument, docHidden: string[]): { pages: MaskedPage[]; unmaskedHits: string[] }
  // Decision 10: refDoc only under Review and only when a second file was chosen; otherwise the key is absent.
  // focus only under Summary and only when typed; otherwise the key is absent.
  onRun(args: { doc: ReadDocument; docHidden: string[]; task: 'summary' | 'review'; refDoc?: ReadDocument;
    focus?: string }): void
  busy: boolean }

// ---- S1-10 RESULT VIEW (apps/web/src/features/reading/ReadingResultView.tsx) ----
// Top: "Pages 4 and 9 were not read" when unread is not empty. Then the good points under their headings, each with
// its place and quote; then, apart, "Not found in the document" with the failed points. Never a mixed list. Follow-up
// box: question, Ask, "<n> questions left" and a warning when n <= warnAt, disabled at 0. Copy and Download as Word.
export interface ReadingResultViewProps { t: T; record: ReadingRecord; warnAt: number; busy: boolean
  onAsk(question: string, recordId: string): boolean | void; onCopy(text: string): void
  onDownload(result: ReadingResult): void }
export type DescribePlaces = (t: T, refs: readonly PlaceRef[]) => string
