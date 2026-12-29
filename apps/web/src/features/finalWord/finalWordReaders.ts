// The two readers of the final Word file check. Both texts come out of the same reader of .docx files, so the draft
// and the edited file are read the same way. Everything stays in this browser: nothing is saved, sent or logged.
import type { RunExport } from '../../contract45';
import { createExportDeps, readFinalWordText, readPickedFile, unzipEntry } from '../../app/exportDeps';
import { runExport } from '../../export/runExport';
import { printedTexts } from '@arzi/core/printedTexts';

type ExportInput = Parameters<RunExport>[0];

const textOf = async (bytes: Uint8Array): Promise<{ text: string; footnotesLeft: boolean } | null> => {
  const read = await readFinalWordText({ fileName: 'file.docx', mime: null, bytes, pasted: null });
  // A valid Word file with an empty body is read as empty text, so the comparison can say it does not look like the draft.
  if (read.messageKey !== 'imported' && read.messageKey !== 'empty') return null;
  return { text: read.text, footnotesLeft: read.footnotesLeft === true };
};

// A part beside the body (a page header or footer) that holds visible words: its text is not read by the check.
// A page number is no words: the digits of a PAGE field and the words that frame it ("Page 1 of 3") are left out.
const partHasWords = async (bytes: Uint8Array, name: string): Promise<boolean> => {
  const part = await unzipEntry(bytes, name);
  if (part === null) return false;
  const xml = new TextDecoder().decode(part);
  let shown = '';
  for (const hit of xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)) shown += `${hit[1] ?? ''} `;
  const rest = shown.replace(/\b(?:page|of|no|pp?)\b/giu, ' ').replace(/पृष्ठ|पेज|का|नं|संख्या/g, ' ');
  return /\p{L}/u.test(rest);
};
const HEADER_FOOTER_PARTS = Array.from({ length: 12 }, (_, at) => [`word/header${at + 1}.xml`, `word/footer${at + 1}.xml`]).flat();
/** True when the file holds footnotes, endnotes, a header or a footer with words in it: none of these is read. */
const leftUnreadParts = async (bytes: Uint8Array, footnotesLeft: boolean): Promise<boolean> => {
  if (footnotesLeft) return true;
  for (const name of HEADER_FOOTER_PARTS) if (await partHasWords(bytes, name)) return true;
  return false;
};

const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0];
const startsWithOle = (bytes: Uint8Array): boolean =>
  bytes.length >= OLE_MAGIC.length && OLE_MAGIC.every((byte, i) => bytes[i] === byte);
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

/** Why the picked file was not read: over the import limit, locked by a password, an old .doc file, or no words came out of it. */
export type EditedRead = { text: string; notesLeft?: boolean } | { refusal: 'too_large' | 'password' | 'old_doc' | 'not_read' };

/** Raised when the draft's own file cannot be made because a hidden name was never put back. */
export class HiddenNameInDraft extends Error {
  constructor() { super('hidden name'); }
}

/** The words of the file the advocate picked, or the reason it was not read. */
export const readEditedFile = async (file: File): Promise<EditedRead> => {
  const picked = await readPickedFile(file);
  if ('tooLarge' in picked) return { refusal: 'too_large' };
  if (picked.bytes === null) return { refusal: 'not_read' };
  if (startsWithOle(picked.bytes)) return { refusal: oleRefusal(picked.bytes) };
  const read = await textOf(picked.bytes);
  if (read === null) return { refusal: 'not_read' };
  const notesLeft = await leftUnreadParts(picked.bytes, read.footnotesLeft);
  return notesLeft ? { text: read.text, notesLeft: true } : { text: read.text };
};

/** A hidden name left in the draft, whole or damaged, in brackets; ordinary double brackets are not this. */
const HIDDEN_FORM = /\[\[?\s*(?:PARTY(?=\s*\]\]?|\s|_)|[Pp][Aa][Rr][Tt][Yy]\s*[_\s])[^[\]]*\]\]?/;
const holdsHiddenForm = (input: ExportInput): boolean => printedTexts(input.build.matter, input.build.document, input.build.template)
  .some((one) => HIDDEN_FORM.test(one.text));

/**
 * The words the draft's own Word file would hold now. The file is written in memory only: the download checks do not
 * stop it, because nothing leaves the draft here, and no download is offered.
 */
export const readDraftAsFile = async (
  input: ExportInput,
  steps: Parameters<RunExport>[1] = createExportDeps({ createUrl: () => '', click: () => undefined, revokeUrl: () => undefined }),
): Promise<string | null> => {
  if (holdsHiddenForm(input)) throw new HiddenNameInDraft();
  const made: { bytes: Uint8Array | null } = { bytes: null };
  const outcome = await runExport(input, {
    ...steps,
    gate: () => ({ canExport: true, items: [], blockedBy: [] }),
    save: (file) => { made.bytes = file.bytes; },
  });
  if (!outcome.ok) {
    if (outcome.reason === 'gate_blocked' && outcome.blockedBy.includes('token_unknown')) throw new HiddenNameInDraft();
    return null;
  }
  if (made.bytes === null) return null;
  const read = await textOf(made.bytes);
  return read !== null ? read.text : null;
};
