// Real bindings for one export and one import. Everything that needs the platform is bound here and nowhere else:
// the browser's DecompressionStream('deflate-raw') for an imported .docx, and the download click for a finished file.
// Nothing in this file calls the relay, logs a file name or holds a court-format value.
import { exportGate } from '@arzi/core/exportGate';
import { buildCaseDocument } from '@arzi/core/buildDocument';
import { buildIndexPlan } from '@arzi/core/indexPlan';
import { buildPart } from '@arzi/core/parts';
import { resolveExportRefs } from '@arzi/core/exportRefs';
import { extractImportText } from '@arzi/core/importText';
import { DOCX_MIME } from '../contract45';
import type { ExportFileNameFn, ReadImportFileFn, RunExport } from '../contract45';
import type * as E from '@arzi/core/export';
import { exportFileName, saveFile } from '../export/download';
import { writeDocx } from '../export/docxPackage';
import { buildDocxParts } from '../export/docxXml';
import { readImportFile } from '../export/readImportFile';
import { readZipEntry, writeZipStore, MAX_ENTRY_BYTES } from '../export/zip';
import type { InflateRawFn } from '../export/zip';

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

/** Classify and read a pasted or picked source. Local only. */
export const readImportText = (input: E.ImportInput): Promise<E.ImportResult> =>
  extractImportText(input, { unzip: unzipEntry });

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

/** The export steps with the real core and writer, and the save handed to the browser given. */
export const createExportDeps = (browser: DownloadBrowser): Parameters<RunExport>[1] => ({
  gate: exportGate,
  // Every stage-4 core step, in the order buildDocument asks for them.
  buildDocument: (input) => buildCaseDocument(input, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan }),
  // The draft's own language settings are handed on to the writer (runExport.ts computes them from the matter built).
  parts: (document, template, language) => buildDocxParts(document, template, language),
  write: (parts) => writeDocx(parts, { zip: writeZipStore }),
  save: (file) => {
    saveFile(file, browser);
  },
});
