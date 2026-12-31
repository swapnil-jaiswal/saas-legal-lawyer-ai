// Real bindings for one export and one import. Everything that needs the platform is bound here and nowhere else:
// the browser's DecompressionStream('deflate-raw') for an imported .docx, and the download click for a finished file.
// Nothing in this file calls the relay, logs a file name or holds a court-format value.
import { exportGate } from '@arzi/core/exportGate';
import { buildCaseDocument } from '@arzi/core/buildDocument';
import { buildIndexPlan } from '@arzi/core/indexPlan';
import { buildPart } from '@arzi/core/parts';
import { resolveExportRefs } from '@arzi/core/exportRefs';
import { classifyImport, extractFinalWordText, extractImportText } from '@arzi/core/importText';
import { DEFAULT_PAGES_PER_DOCUMENT } from '@arzi/core/reading/contract';
import { DOCX_MIME } from '../contract45';
import type { ExportFileNameFn, ReadImportFileFn, RunExport } from '../contract45';
import type { PdfDeps } from '../contractReading';
import type * as E from '@arzi/core/export';
import { exportFileName, saveFile } from '../export/download';
import { writeDocx } from '../export/docxPackage';
import { buildDocxParts } from '../export/docxXml';
import { readImportFile } from '../export/readImportFile';
import { readZipEntry, writeZipStore, MAX_ENTRY_BYTES } from '../export/zip';
import type { InflateRawFn } from '../export/zip';
import { readDocumentFile } from '../reading/pdfRead';
import { orderCitationText } from '@arzi/core/reportOrder';
import type { CitationReport } from '@arzi/core/citations';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { readReportOrder } from '../features/settings/reportOrderStore';
import { readHindiLinesSetting } from './hindiLinesSetting';

/** The largest file an import may read, checked before a byte is read. */
export const MAX_IMPORT_BYTES = 20 * 1024 * 1024;

/** What the import panel offers. A .pdf is attached and not read. */
export const ACCEPTED_IMPORT_TYPES: readonly string[] = ['.txt', '.docx', '.pdf', 'text/plain', DOCX_MIME, 'application/pdf'];

// The platform's inflate. Bound here only: zip.ts takes it as an argument so it stays free of platform globals.
// The stream is read chunk by chunk and cancelled the moment the output passes `limit`, so the bytes of a bomb never
// pile up in memory: the cost of a file that lies about its size is the cap plus one chunk, not its expansion.
export const inflateRaw: InflateRawFn = async (bytes, limit = MAX_ENTRY_BYTES, onProduced) => {
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  // A copy of the bytes, so the writer gets an ArrayBuffer-backed view of its own.
  const written = writer.write(new Uint8Array(bytes)).then(() => writer.close()).catch(() => undefined);
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let produced = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      produced += value.byteLength;
      onProduced?.(produced);
      if (produced > limit) {
        // Stop the stream: nothing more is decoded, and the bytes read so far are dropped.
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  } finally {
    await written;
    reader.releaseLock();
  }
  const out = new Uint8Array(produced);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
};

/** One entry of an imported .docx, read in this browser. */
export const unzipEntry: E.UnzipEntryFn = (zip, name) => readZipEntry(zip, name, inflateRaw);

/** Classify and read a pasted or picked source. Local only. A PDF is read here too, by the reading stream's own reader. */
export const readImportText = async (input: E.ImportInput, deps?: PdfDeps): Promise<E.ImportResult> => {
  if (classifyImport(input) === 'pdf') return readImportPdf(input, deps);
  return extractImportText(input, { unzip: unzipEntry });
};

/** The same reader for the final Word check, keeping its marks around the text of page fields. Local only. */
export const readFinalWordText = async (input: E.ImportInput): Promise<E.ImportResult> => {
  if (classifyImport(input) === 'pdf') return readImportPdf(input);
  return extractFinalWordText(input, { unzip: unzipEntry });
};

/** The most pages the import box reads from a PDF: the reading stream's own limit, so both boxes agree. */
export const IMPORT_PDF_PAGES = DEFAULT_PAGES_PER_DOCUMENT;

const countParagraphs = (text: string): number => text.split('\n').filter((line) => line.trim().length > 0).length;

/**
 * A PDF that gave no text, or could not be opened: it is still an annexure, exactly as before this reader existed. The
 * file is never stored, and its text is for the advocate to paste. Nothing about the failure is invented.
 */
// Each reading gets an object of its own: the panel remembers a discarded result by the object itself.
const pdfNotRead: E.ImportResult = {
  kind: 'pdf', text: '', paragraphCount: 0,
  annexure: { description: 'PDF attachment', scanned: true },
  messageKey: 'pdf_attached_not_read',
};

/**
 * A PDF picked in the import box, read with the same reader the reading panel uses (readDocumentFile), in this browser.
 * The annexure rule of the import is kept: the file is listed and never kept, and a PDF that cannot be read is listed
 * and not read rather than refused. A scanned PDF says so through the annexure's own `scanned` flag and the
 * `pdf_attached_not_read` words, which offer the paste box beside it.
 */
export const readImportPdf = async (input: E.ImportInput, deps?: PdfDeps): Promise<E.ImportResult> => {
  if (input.bytes === null) return { ...pdfNotRead };
  const outcome = await readDocumentFile(
    { name: input.fileName ?? '', type: input.mime ?? '', bytes: input.bytes },
    { maxPages: IMPORT_PDF_PAGES, maxBytes: MAX_IMPORT_BYTES },
    deps,
  ).catch(() => null);
  // Over the page limit is not a scan: the panel must not say the file gave no text when none of it was looked at.
  // Nor is a reader that never loaded: it says nothing about the file.
  if (outcome !== null && !outcome.ok && (outcome.reason === 'too_many_pages' || outcome.reason === 'reader_missing')) {
    return { ...pdfNotRead, annexure: { description: 'PDF attachment', scanned: false } };
  }
  if (outcome === null || !outcome.ok) return { ...pdfNotRead };
  // Only the pages that were really read carry text; a page with no readable text (blank or a picture) is left out.
  const hasText = (page: (typeof outcome.doc.pages)[number]): boolean =>
    page.status === 'read' && page.text.trim() !== '';
  const text = outcome.doc.pages
    .filter(hasText)
    .map((page) => page.text)
    .join('\n\n');
  const paragraphCount = countParagraphs(text);
  if (paragraphCount === 0) return { ...pdfNotRead };
  // The pages left out are named by their own numbers, in page order, so the panel can ask for them.
  const noTextPages = outcome.doc.pages.filter((page) => !hasText(page)).map((page) => page.ref.n);
  return { kind: 'pdf', text, paragraphCount, annexure: { description: 'PDF attachment', scanned: false },
    messageKey: 'imported', ...(noTextPages.length === 0 ? {} : { noTextPages }) };
};

/** A picked File as an ImportInput. A file above the limit is refused before a byte is read. */
export const readPickedFile = (file: File): ReturnType<ReadImportFileFn> =>
  readImportFile(file, MAX_IMPORT_BYTES);

export const fileNameOf: ExportFileNameFn = exportFileName;

/** The browser functions a download needs. The object URL is made and revoked around one anchor click. */
export interface DownloadBrowser {
  createUrl(blob: Blob): string;
  click(href: string, download: string): void;
  revokeUrl(url: string): void;
}

// The bytes reach the advocate's own machine, through one click. The file name rides on the click only.
export const browserDownload: DownloadBrowser = {
  createUrl: (blob: Blob): string => URL.createObjectURL(blob),
  click: (href: string, download: string): void => {
    const anchor = document.createElement('a');
    anchor.setAttribute('href', href);
    anchor.setAttribute('download', download);
    anchor.setAttribute('rel', 'noopener');
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  },
  revokeUrl: (url: string): void => {
    URL.revokeObjectURL(url);
  },
};

/** The matter with each authority's citation text in the advocate's report order, ready for the printed file. */
export const orderMatterCitations = (matter: MatterBodyV1,
  order: readonly CitationReport[] = readReportOrder()): MatterBodyV1 => ({
  ...matter,
  authorities: matter.authorities.map((entry) => ({
    ...entry,
    authority: { ...entry.authority, citation: orderCitationText(entry.authority.citation, order) },
  })),
});

/** The export steps with the real core and writer, and the save handed to the browser given. */
export const createExportDeps = (browser: DownloadBrowser): Parameters<RunExport>[1] => ({
  gate: exportGate,
  // Every stage-4 core step, in the order buildDocument asks for them. The citations are put in the saved report
  // order before the document is built, so the body and its own properties print them in that order.
  buildDocument: (input) => buildCaseDocument(
    { ...input, hindiLines: readHindiLinesSetting().enabled,
      matter: orderMatterCitations(input.matter, readReportOrder()) },
    { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan },
  ),
  // The draft's own language settings are handed on to the writer (runExport.ts computes them from the matter built).
  parts: (document, template, language) => buildDocxParts(document, template, language),
  write: (parts) => writeDocx(parts, { zip: writeZipStore }),
  save: (file) => {
    saveFile(file, browser);
  },
});
