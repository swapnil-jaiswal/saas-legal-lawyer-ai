// Reads every entry of a Word package at once, for the full final Word check. The rules of the single-entry reader
// in zip.ts are copied here, because the whole directory is walked once and each entry is then read by that reader.
import { MAX_ENTRY_BYTES, readZipEntry } from '../../export/zip';
import type { InflateRawFn } from '../../export/zip';

const END_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const END_RECORD_BYTES = 22;
const CENTRAL_HEADER_BYTES = 46;

/** The most the declared sizes of all entries together may come to before the package is refused as a bomb. */
export const MAX_PACKAGE_BYTES = 100 * 1024 * 1024;

/**
 * Every entry name of the zip with its bytes, or null for an entry that could not be read. Null for the whole map
 * when the directory itself cannot be read or the declared sizes pass the limit.
 */
export const unzipAll = async (zip: Uint8Array, inflate: InflateRawFn): Promise<Map<string, Uint8Array | null> | null> => {
  try {
    if (zip.length < END_RECORD_BYTES) return null;
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);

    let end = -1;
    for (let p = zip.length - END_RECORD_BYTES; p >= 0; p -= 1) {
      if (view.getUint32(p, true) !== END_SIGNATURE) continue;
      const commentLength = view.getUint16(p + 20, true);
      if (p + END_RECORD_BYTES + commentLength !== zip.length) continue;
      end = p;
      break;
    }
    if (end < 0) return null;

    const count = view.getUint16(end + 10, true);
    const centralSize = view.getUint32(end + 12, true);
    const centralOffset = view.getUint32(end + 16, true);
    if (centralOffset > end || centralOffset + centralSize > end) return null;

    const decoder = new TextDecoder();
    const names: string[] = [];
    let declaredTotal = 0;
    let p = centralOffset;
    for (let i = 0; i < count; i += 1) {
      if (p + CENTRAL_HEADER_BYTES > end) return null;
      if (view.getUint32(p, true) !== CENTRAL_SIGNATURE) return null;
      const uncompressedSize = view.getUint32(p + 24, true);
      const nameLength = view.getUint16(p + 28, true);
      const extraLength = view.getUint16(p + 30, true);
      const commentLength = view.getUint16(p + 32, true);
      const nameStart = p + CENTRAL_HEADER_BYTES;
      const next = nameStart + nameLength + extraLength + commentLength;
      if (next > end) return null;
      // The declared sizes are added before any entry is inflated, so a bomb is refused at once.
      declaredTotal += uncompressedSize;
      if (declaredTotal > MAX_PACKAGE_BYTES) return null;
      const name = decoder.decode(zip.subarray(nameStart, nameStart + nameLength));
      // A folder entry holds no bytes of its own; the files inside it are listed in their own entries.
      // Two entries of one name would let one copy be read and the other pass unseen: the package is refused.
      if (!name.endsWith('/')) {
        if (names.includes(name)) return null;
        names.push(name);
      }
      p = next;
    }

    const out = new Map<string, Uint8Array | null>();
    for (const name of names) {
      // One entry failing keeps its own null; the other entries of the package are still read.
      const bytes = await readZipEntry(zip, name, inflate, MAX_ENTRY_BYTES);
      out.set(name, bytes);
    }
    return out;
  } catch {
    return null;
  }
};
