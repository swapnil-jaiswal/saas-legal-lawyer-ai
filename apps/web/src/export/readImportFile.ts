// P4-WEB-IMPORT-READ. A picked File becomes an ImportInput in the browser only: the size is checked before any
// read, the bytes come from File.arrayBuffer alone, and nothing is uploaded or logged.
import type { ReadImportFileFn } from '../contract45';

export const readImportFile: ReadImportFileFn = async (f, maxBytes) => {
  if (f.size > maxBytes) return { tooLarge: true };
  const buffer = await f.arrayBuffer();
  return { fileName: f.name, mime: f.type, bytes: new Uint8Array(buffer), pasted: null };
};
