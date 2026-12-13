// Stage 4 web contract. Types only (the stub files under src/export/ hold the throwing stubs).
// Export happens in the browser: nothing in stage 4 or 5 sends a draft, a name or a file to the relay.
// .docx decision: no new package. zip.ts writes a store-only (no compression) ZIP with CRC-32, which Word opens,
// and reads entries with the platform's DecompressionStream('deflate-raw') for imported .docx files.
import type { PaperSize, IsoDate, IsoDateTime } from '@arzi/core/types';
import type * as M from '@arzi/core/matter';
import type * as D from '@arzi/core/document';
import type * as E from '@arzi/core/export';
import type { CourtTemplateV1, DefectCheck } from '@arzi/core/courtFormat';
import type { DraftLanguageSettings } from '@arzi/core/signaturesNext';
import type { BuildCaseDocumentFn, ExportGateFn } from '@arzi/core/signatures45';

// zip.ts (P4-WEB-ZIP). Entries are written in the given order with a fixed DOS time (1980-01-01), so equal input
// gives byte-identical output. Names are ASCII. readZipEntry handles methods 0 (store) and 8 (deflate); anything
// else, a bad CRC or a truncated archive gives null.
export interface ZipEntry { name: string; data: Uint8Array }
export type WriteZipStoreFn = (entries: readonly ZipEntry[]) => Uint8Array;
export type Crc32Fn = (data: Uint8Array) => number;
export type ReadZipEntryFn = (zip: Uint8Array, name: string, inflateRaw: (b: Uint8Array) => Promise<Uint8Array>) => Promise<Uint8Array | null>;

// docxXml.ts (P4-WEB-DOCX-XML). Pure string functions. Units: twips = round(mm / millimetres-per-inch × 1440); half-points for font
// size; table grid in fiftieths of a percent summing to 5000. Bold/italic only when the template allows run.use.
// Labels are literal text from the document model (no Word list numbering). w:updateFields true when any PAGEREF.
// The draft's own language settings are handed in as the third argument (draftLanguage.ts): a Hindi draft then gets
// the Hindi language tag and the Devanagari font, and an English draft, or none, writes exactly what v1 wrote.
export type DocxParts = ReadonlyMap<string, string>;   // part name → XML; '[Content_Types].xml' first
export type BuildDocxPartsFn = (doc: D.CaseDocument, t: CourtTemplateV1, language?: DraftLanguageSettings | null) => DocxParts;
export type EscapeXmlFn = (s: string) => string;       // & < > " ' and strips characters XML 1.0 forbids

// docxPackage.ts (P4-WEB-DOCX-PACKAGE). Parts in map order, through the injected zip writer.
export type WriteDocxFn = (parts: DocxParts, d: { zip: WriteZipStoreFn }) => Uint8Array;
export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' as const;

// download.ts (P4-WEB-DOWNLOAD). The file name stays local and is never logged or sent.
export type ExportFileNameFn = (title: string, document: M.DocumentId, date: IsoDate) => string;   // safe chars only, '.docx'
export type SaveFileFn = (i: { bytes: Uint8Array; fileName: string; mime: string },
  d: { createUrl(b: Blob): string; click(href: string, download: string): void; revokeUrl(u: string): void }) => void;

// readImportFile.ts (P4-WEB-IMPORT-READ): File → ImportInput, local only (File.arrayBuffer / FileReader), max bytes refused.
export type ReadImportFileFn = (f: File, maxBytes: number) => Promise<E.ImportInput | { tooLarge: true }>;

// runExport.ts (P4-WEB-RUNEXPORT). Gate first; nothing is built, written or saved when it blocks. Bytes are complete
// in memory before save; no partial file. Every failure is a reason code; messages come from messages.ts.
export type ExportOutcome = { ok: true; fileName: string; byteLength: number; warnings: readonly D.ExportWarning[] }
  | { ok: false; reason: 'gate_blocked' | 'build_failed' | 'write_failed' | 'save_failed'; blockedBy: readonly E.ExportGateItemId[] };
export type RunExport = (i: { gateInput: E.ExportGateInput; build: Parameters<BuildCaseDocumentFn>[0]; fileName: string },
  d: { gate: ExportGateFn; buildDocument(i: Parameters<BuildCaseDocumentFn>[0]): D.CaseDocument; parts: BuildDocxPartsFn;
    write(parts: DocxParts): Uint8Array; save(i: { bytes: Uint8Array; fileName: string; mime: string }): void }) => Promise<ExportOutcome>;

// Screens. Controlled, no store or network. Texts from messages.ts props or the template, never court wording here.
// One line per kind of warning the build returned, shown beside "last export" on the Export tab: the plain message
// from messages.ts and how many of that kind. Never a path, a name or paragraph text, so it can be read aloud.
export interface ExportWarningLine { code: D.ExportWarningCode; text: string; count: number }

export interface ExportPanelProps { documentId: M.DocumentId; onDocument(d: M.DocumentId): void;
  paperOptions: readonly { value: PaperSize; label: string }[]; paperSize: PaperSize; onPaperSize(p: PaperSize): void;
  // Set when this draft prints on a paper size of its own: the paper control then shows that size, never a named one.
  customPaper?: { widthMm: number; heightMm: number } | null;
  gate: E.ExportGate; gateText(id: E.ExportGateItemId): string; unconfirmed: readonly string[]; templateName: string;
  templateRevision: number; indexNote: string; fileNamePreview: string; busy: boolean; error: string | null;
  lastExportAt: IsoDateTime | null; exportWarnings: readonly ExportWarningLine[]; onExport(): void; onBackup(): void }
export interface AnnexureCheckPanelProps { report: E.AnnexureReport; statusText(s: E.AnnexureStatus): string;
  defects: readonly DefectCheck[]; onOpenAnnexures(): void }
export interface ImportPanelProps { accept: readonly string[]; busy: boolean; error: string | null;
  lastResult: E.ImportResult | null; resultText(k: E.ImportResult['messageKey']): string;
  onPick(file: File): void; onPaste(text: string): void; pending: boolean; onResolvePending(keep: boolean): void }
