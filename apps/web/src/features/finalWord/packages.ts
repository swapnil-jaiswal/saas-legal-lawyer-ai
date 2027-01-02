// The two package readers of the full final Word check: the picked file as a package of parts, and the draft's own
// file written in memory as a package of parts. Everything stays in this browser; nothing is saved, sent or logged.
import { readWordParts } from '@arzi/core/wordFull/reader';
import type { PackageParts } from '@arzi/core/wordFull/types';
import type { RunExport } from '../../contract45';
import { createExportDeps, inflateRaw, readPickedFile } from '../../app/exportDeps';
import { runExport } from '../../export/runExport';
import { unzipAll } from './unzipAll';
import type { DraftPackage, EditedPackage } from './fullCheckTypes';

type ExportInput = Parameters<RunExport>[0];

const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0];
const startsWithOle = (bytes: Uint8Array): boolean =>
  bytes.length >= OLE_MAGIC.length && OLE_MAGIC.every((byte, i) => bytes[i] === byte);
const startsWithPdf = (bytes: Uint8Array): boolean =>
  bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
const startsWithZip = (bytes: Uint8Array): boolean =>
  bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;

const u16 = (bytes: Uint8Array, at: number): number => (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8);
const u32 = (bytes: Uint8Array, at: number): number =>
  ((bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8) | ((bytes[at + 2] ?? 0) << 16) | ((bytes[at + 3] ?? 0) << 24)) >>> 0;

/** True when the bytes hold the text as Word writes it inside a compound file: UTF-16 little endian. */
const hasMarker = (bytes: Uint8Array, text: string): boolean => {
  const marker = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i += 1) { marker[i * 2] = text.charCodeAt(i); marker[i * 2 + 1] = 0; }
  outer: for (let at = 0; at + marker.length <= bytes.length; at += 1) {
    for (let j = 0; j < marker.length; j += 1) if (bytes[at + j] !== marker[j]) continue outer;
    return true;
  }
  return false;
};

/** The streams of a compound file, or null when the bytes are too small or not a compound file. */
const compoundStreams = (bytes: Uint8Array): Map<string, Uint8Array> | null => {
  if (bytes.length < 512) return null;
  const sectorShift = u16(bytes, 0x1e);
  if (sectorShift !== 9 && sectorShift !== 12) return null;
  const sectorSize = 1 << sectorShift;
  const miniShift = u16(bytes, 0x20);
  if (miniShift < 1 || miniShift > sectorShift) return null;
  const miniSize = 1 << miniShift;
  const sectorAt = (sector: number): Uint8Array | null => {
    const start = (sector + 1) * sectorSize;
    return start + sectorSize <= bytes.length ? bytes.subarray(start, start + sectorSize) : null;
  };
  const fatSectors: number[] = [];
  for (let i = 0; i < 109; i += 1) {
    const sector = u32(bytes, 0x4c + i * 4);
    if (sector < 0xfffffffa) fatSectors.push(sector);
  }
  const fat: number[] = [];
  for (const sector of fatSectors) {
    const part = sectorAt(sector);
    if (!part) continue;
    for (let at = 0; at < sectorSize; at += 4) fat.push(u32(part, at));
  }
  const chain = (start: number, most: number): number[] => {
    const out: number[] = [];
    const seen = new Set<number>();
    let sector = start;
    while (sector < 0xfffffffa && !seen.has(sector) && out.length < most) {
      seen.add(sector); out.push(sector); sector = fat[sector] ?? 0xfffffffe;
    }
    return out;
  };
  const gather = (sectors: readonly number[], size?: number): Uint8Array | null => {
    const parts: Uint8Array[] = [];
    let left = size ?? Number.MAX_SAFE_INTEGER;
    for (const sector of sectors) {
      const part = sectorAt(sector);
      if (!part) return null;
      const take = Math.min(left, part.length);
      parts.push(part.subarray(0, take));
      left -= take;
      if (left <= 0) break;
    }
    if (size !== undefined && left > 0) return null;
    const total = parts.reduce((sum, part) => sum + part.length, 0);
    const out = new Uint8Array(size ?? total);
    let at = 0;
    for (const part of parts) { out.set(part, at); at += part.length; }
    return out;
  };
  const directory = gather(chain(u32(bytes, 0x30), 65536));
  if (!directory) return null;
  const entries: { name: string; type: number; start: number; size: number }[] = [];
  const decoder = new TextDecoder('utf-16le');
  for (let at = 0; at + 128 <= directory.length; at += 128) {
    const entry = directory.subarray(at, at + 128);
    const nameLength = u16(entry, 0x40);
    const type = entry[0x42] ?? 0;
    if (type !== 1 && type !== 2 && type !== 5) continue;
    if (nameLength < 2 || nameLength > 64) continue;
    const name = decoder.decode(entry.subarray(0, nameLength - 2));
    // The size is capped at the file length, so an invented header cannot reserve more memory than the file holds.
    entries.push({ name, type, start: u32(entry, 0x74), size: Math.min(u32(entry, 0x78), bytes.length) });
  }
  const root = entries.find((entry) => entry.type === 5);
  const miniBytes = root ? gather(chain(root.start, 65536), root.size) : null;
  const miniFatBytes = gather(chain(u32(bytes, 0x3c), 65536));
  const miniFat: number[] = [];
  if (miniFatBytes) for (let at = 0; at + 4 <= miniFatBytes.length; at += 4) miniFat.push(u32(miniFatBytes, at));
  const readStream = (entry: { start: number; size: number }): Uint8Array | null => {
    const cutoff = u32(bytes, 0x38);
    if (entry.size < cutoff && entry.size > 0) {
      if (!miniBytes) return null;
      const out = new Uint8Array(entry.size);
      let at = 0;
      let sector = entry.start;
      const seen = new Set<number>();
      while (at < entry.size && sector < 0xfffffffa && !seen.has(sector)) {
        seen.add(sector);
        const off = sector * miniSize;
        if (off >= miniBytes.length) return null;
        const take = Math.min(entry.size - at, miniSize, miniBytes.length - off);
        out.set(miniBytes.subarray(off, off + take), at);
        at += take;
        sector = miniFat[sector] ?? 0xfffffffe;
      }
      return at === entry.size ? out : null;
    }
    return gather(chain(entry.start, Math.ceil(entry.size / sectorSize) + 2), entry.size);
  };
  const streams = new Map<string, Uint8Array>();
  for (const entry of entries) {
    if (entry.type !== 2) continue;
    const data = readStream(entry);
    if (data) streams.set(entry.name, data);
  }
  return streams;
};

const fibIsLocked = (bytes: Uint8Array): boolean =>
  bytes.length >= 12 && bytes[0] === 0xec && bytes[1] === 0xa5 && (u16(bytes, 0x0a) & 0x0100) !== 0;

/** A compound file that is not locked is an old Word 97-2003 .doc, to be saved as .docx; a locked one keeps the
 * password message. A bare 8-byte signature says nothing about the file, so it keeps the password message too. */
const oleRefusal = (bytes: Uint8Array): 'old_doc' | 'password' => {
  if (bytes.length <= 8) return 'password';
  if (hasMarker(bytes, 'EncryptedPackage') || hasMarker(bytes, 'EncryptionInfo')) return 'password';
  const streams = compoundStreams(bytes);
  if (streams !== null) {
    if (streams.has('EncryptedPackage') || streams.has('EncryptionInfo')) return 'password';
    const word = streams.get('WordDocument');
    if (word) return fibIsLocked(word) ? 'password' : 'old_doc';
    if (streams.size > 0) return 'password';
  }
  if (hasMarker(bytes, 'WordDocument')) {
    for (let at = 0; at + 12 <= bytes.length; at += 1) {
      if (bytes[at] === 0xec && bytes[at + 1] === 0xa5) return fibIsLocked(bytes.subarray(at)) ? 'password' : 'old_doc';
    }
    return 'old_doc';
  }
  return 'old_doc';
};

/** The picked file as a package of parts, or why it was not read. */
export const readEditedPackage = async (file: File): Promise<EditedPackage> => {
  const picked = await readPickedFile(file);
  if ('tooLarge' in picked) return { refusal: 'too_large' };
  if (picked.bytes === null) return { refusal: 'not_read' };
  const bytes = picked.bytes;
  if (startsWithOle(bytes)) return { refusal: oleRefusal(bytes) };
  if (startsWithPdf(bytes)) return { refusal: 'pdf' };
  if (!startsWithZip(bytes)) return { refusal: 'damaged' };
  const parts = await unzipAll(bytes, inflateRaw);
  if (parts === null) return { refusal: 'damaged' };
  // The reader is run once only to sort the package's answer: which refusal it is, or that the parts stand.
  const read = readWordParts(parts);
  if (!read.ok) return { refusal: read.reason };
  return { parts };
};

/** A hidden name left in the draft, whole or damaged, in brackets; ordinary double brackets are not this. */
const HIDDEN_FORM = /\[\[?\s*(?:PARTY(?=\s*\]\]?|\s|_)|[Pp][Aa][Rr][Tt][Yy]\s*[_\s])[^[\]]*\]\]?/;
const holdsHiddenForm = (value: unknown): boolean => {
  if (typeof value === 'string') return HIDDEN_FORM.test(value);
  if (Array.isArray(value)) return value.some(holdsHiddenForm);
  if (value !== null && typeof value === 'object') return Object.values(value as Record<string, unknown>).some(holdsHiddenForm);
  return false;
};

/**
 * The draft's own Word file written in memory now, torn into its parts. The file is never downloaded here: the gate
 * is opened because nothing leaves the draft, and the save captures the bytes instead of handing them to the browser.
 */
export const readDraftPackage = async (
  input: ExportInput,
  steps: Parameters<RunExport>[1] = createExportDeps({ createUrl: () => '', click: () => undefined, revokeUrl: () => undefined }),
): Promise<DraftPackage> => {
  if (holdsHiddenForm(input.build.matter)) return { refusal: 'hidden_name' };
  const made: { bytes: Uint8Array | null } = { bytes: null };
  const outcome = await runExport(input, {
    ...steps,
    gate: () => ({ canExport: true, items: [], blockedBy: [] }),
    save: (file) => { made.bytes = file.bytes; },
  });
  if (!outcome.ok) {
    if (outcome.reason === 'gate_blocked' && outcome.blockedBy.includes('token_unknown')) return { refusal: 'hidden_name' };
    return { refusal: 'not_read' };
  }
  if (made.bytes === null) return { refusal: 'not_read' };
  const parts: PackageParts | null = await unzipAll(made.bytes, inflateRaw);
  return parts === null ? { refusal: 'not_read' } : { parts };
};
