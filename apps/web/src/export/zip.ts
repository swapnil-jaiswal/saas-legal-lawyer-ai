// A small ZIP writer (store only, CRC-32, fixed DOS time) and a reader for one entry.
// No library and no node:* import: the reader takes inflate as an argument, the browser supplies it.
import type { WriteZipStoreFn, Crc32Fn, ReadZipEntryFn } from '../contract45';

const LOCAL_SIGNATURE = 0x04034b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const END_SIGNATURE = 0x06054b50;

const VERSION_NEEDED = 20; // 2.0: the first version that allows deflate
const FLAG_NONE = 0;
const METHOD_STORE = 0;
const METHOD_DEFLATE = 8;

// 1980-01-01 00:00:00, the earliest DOS timestamp, so equal input gives equal bytes.
const DOS_TIME = 0;
const DOS_DATE = (0 << 9) | (1 << 5) | 1;

const LOCAL_HEADER_BYTES = 30;
const CENTRAL_HEADER_BYTES = 46;
const END_RECORD_BYTES = 22;

const MAX_U16 = 0xffff;
const MAX_U32 = 0xffffffff;

/** The largest expansion of one entry we will hold in memory: 20 MB, the same cap as the file itself. */
export const MAX_ENTRY_BYTES = 20 * 1024 * 1024;

/**
 * The inflate the reader calls. `limit` is the most bytes it may hand back; past it the stream is cancelled and the
 * result is null. `onProduced` (optional) reports how many bytes had left the stream when it stopped, so a test can
 * see that the stop happened early rather than after buffering everything.
 */
export type InflateRawFn = (
  bytes: Uint8Array,
  limit: number,
  onProduced?: (produced: number) => void,
) => Promise<Uint8Array | null>;

/** The reader with the cap made explicit. It still satisfies the stage-4 contract type (ReadZipEntryFn). */
export type ReadZipEntryWithinFn = (
  zip: Uint8Array,
  name: string,
  inflateRaw: InflateRawFn,
  limit?: number,
) => Promise<Uint8Array | null>;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export const crc32: Crc32Fn = (data) => {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = (CRC_TABLE[(c ^ (data[i] as number)) & 0xff] as number) ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
};

export const writeZipStore: WriteZipStoreFn = (entries) => {
  const encoder = new TextEncoder();
  const prepared = entries.map((entry) => ({ name: encoder.encode(entry.name), data: entry.data, crc: crc32(entry.data) }));

  let total = END_RECORD_BYTES;
  for (const entry of prepared) {
    if (entry.name.length > MAX_U16) throw new Error('zip: entry name too long');
    if (entry.data.length > MAX_U32) throw new Error('zip: entry too large for a ZIP32 archive');
    total += LOCAL_HEADER_BYTES + entry.name.length + entry.data.length + CENTRAL_HEADER_BYTES + entry.name.length;
  }
  if (prepared.length > MAX_U16) throw new Error('zip: too many entries for a ZIP32 archive');
  if (total > MAX_U32) throw new Error('zip: archive too large for a ZIP32 archive');

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  const offsets: number[] = [];
  let p = 0;

  for (const { name, data, crc } of prepared) {
    offsets.push(p);
    view.setUint32(p, LOCAL_SIGNATURE, true);
    view.setUint16(p + 4, VERSION_NEEDED, true);
    view.setUint16(p + 6, FLAG_NONE, true);
    view.setUint16(p + 8, METHOD_STORE, true);
    view.setUint16(p + 10, DOS_TIME, true);
    view.setUint16(p + 12, DOS_DATE, true);
    view.setUint32(p + 14, crc, true);
    view.setUint32(p + 18, data.length, true);
    view.setUint32(p + 22, data.length, true);
    view.setUint16(p + 26, name.length, true);
    view.setUint16(p + 28, 0, true);
    out.set(name, p + LOCAL_HEADER_BYTES);
    out.set(data, p + LOCAL_HEADER_BYTES + name.length);
    p += LOCAL_HEADER_BYTES + name.length + data.length;
  }

  const centralOffset = p;

  for (const [i, { name, data, crc }] of prepared.entries()) {
    view.setUint32(p, CENTRAL_SIGNATURE, true);
    view.setUint16(p + 4, VERSION_NEEDED, true);
    view.setUint16(p + 6, VERSION_NEEDED, true);
    view.setUint16(p + 8, FLAG_NONE, true);
    view.setUint16(p + 10, METHOD_STORE, true);
    view.setUint16(p + 12, DOS_TIME, true);
    view.setUint16(p + 14, DOS_DATE, true);
    view.setUint32(p + 16, crc, true);
    view.setUint32(p + 20, data.length, true);
    view.setUint32(p + 24, data.length, true);
    view.setUint16(p + 28, name.length, true);
    view.setUint16(p + 30, 0, true); // extra field
    view.setUint16(p + 32, 0, true); // comment
    view.setUint16(p + 34, 0, true); // disk number
    view.setUint16(p + 36, 0, true); // internal attributes
    view.setUint32(p + 38, 0, true); // external attributes
    view.setUint32(p + 42, offsets[i] as number, true);
    out.set(name, p + CENTRAL_HEADER_BYTES);
    p += CENTRAL_HEADER_BYTES + name.length;
  }

  view.setUint32(p, END_SIGNATURE, true);
  view.setUint16(p + 4, 0, true); // this disk
  view.setUint16(p + 6, 0, true); // disk with the central directory
  view.setUint16(p + 8, entries.length, true);
  view.setUint16(p + 10, entries.length, true);
  view.setUint32(p + 12, p - centralOffset, true);
  view.setUint32(p + 16, centralOffset, true);
  view.setUint16(p + 20, 0, true); // no archive comment

  return out;
};

// Walks the central directory (not the local headers), so a stale local entry with the same name is ignored.
// Anything unexpected gives null: a truncated archive, an unknown method, a bad CRC or an inflate failure.
//
// Nothing is inflated before its size is judged. An entry that declares more than `limit` bytes is refused on the
// declaration alone, and the inflate is told the same limit so it can stop reading the stream as soon as the output
// passes it: a small file that expands to gigabytes costs the bytes up to the cap, not the gigabytes.
export const readZipEntry: ReadZipEntryFn & ReadZipEntryWithinFn = async (
  zip: Uint8Array,
  name: string,
  inflateRaw: InflateRawFn,
  limit: number = MAX_ENTRY_BYTES,
) => {
  try {
    if (zip.length < END_RECORD_BYTES) return null;
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);

    let end = -1;
    for (let p = zip.length - END_RECORD_BYTES; p >= 0; p--) {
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
    let p = centralOffset;
    for (let i = 0; i < count; i++) {
      if (p + CENTRAL_HEADER_BYTES > end) return null;
      if (view.getUint32(p, true) !== CENTRAL_SIGNATURE) return null;
      const method = view.getUint16(p + 10, true);
      const crc = view.getUint32(p + 16, true);
      const compressedSize = view.getUint32(p + 20, true);
      const uncompressedSize = view.getUint32(p + 24, true);
      const nameLength = view.getUint16(p + 28, true);
      const extraLength = view.getUint16(p + 30, true);
      const commentLength = view.getUint16(p + 32, true);
      const localOffset = view.getUint32(p + 42, true);
      const nameStart = p + CENTRAL_HEADER_BYTES;
      const next = nameStart + nameLength + extraLength + commentLength;
      if (next > end) return null;
      const entryName = decoder.decode(zip.subarray(nameStart, nameStart + nameLength));
      if (entryName === name) {
        return await extract(zip, view, localOffset, compressedSize, uncompressedSize, crc, method, inflateRaw, limit);
      }
      p = next;
    }
    return null;
  } catch {
    return null;
  }
};

async function extract(
  zip: Uint8Array,
  view: DataView,
  localOffset: number,
  compressedSize: number,
  uncompressedSize: number,
  crc: number,
  method: number,
  inflateRaw: InflateRawFn,
  limit: number,
): Promise<Uint8Array | null> {
  if (method !== METHOD_STORE && method !== METHOD_DEFLATE) return null;
  // The declaration is judged before anything is read: a header promising gigabytes is refused at once.
  if (uncompressedSize > limit) return null;
  if (localOffset + LOCAL_HEADER_BYTES > zip.length) return null;
  if (view.getUint32(localOffset, true) !== LOCAL_SIGNATURE) return null;
  const nameLength = view.getUint16(localOffset + 26, true);
  const extraLength = view.getUint16(localOffset + 28, true);
  const start = localOffset + LOCAL_HEADER_BYTES + nameLength + extraLength;
  if (start + compressedSize > zip.length) return null;

  const raw = zip.slice(start, start + compressedSize);
  // The stream is stopped at the declared size, so a file that lies about it cannot expand past its own claim.
  const plain = method === METHOD_STORE ? raw : await inflateRaw(raw, uncompressedSize);
  if (plain === null || plain.length !== uncompressedSize) return null;
  return crc32(plain) === crc ? plain : null;
}
