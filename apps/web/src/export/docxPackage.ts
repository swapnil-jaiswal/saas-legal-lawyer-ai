// Pack a parts map into .docx bytes. Pure apart from the injected zip writer, which does the packaging.
// Parts keep their map order with [Content_Types].xml first; nothing is added and nothing is dropped.
// The XML is encoded as UTF-8 with no byte order mark.
import type { DocxParts, WriteDocxFn, ZipEntry } from '../contract45';

const CONTENT_TYPES = '[Content_Types].xml';
const REQUIRED = ['word/document.xml', CONTENT_TYPES, '_rels/.rels'] as const;

// Part names are stored without a leading slash, so a caller that prefixes one is still packed correctly.
const partName = (name: string): string => name.replace(/^\/+/, '');

export const writeDocx: WriteDocxFn = (parts: DocxParts, d: { zip: (entries: readonly ZipEntry[]) => Uint8Array }) => {
  const xml = new Map<string, string>();
  const order: string[] = [];
  for (const [rawName, text] of parts) {
    const name = partName(rawName);
    if (xml.has(name)) throw new Error('docx_duplicate_part');
    xml.set(name, text);
    order.push(name);
  }
  for (const name of REQUIRED) {
    if (!xml.has(name)) throw new Error('docx_required_part_missing');
  }
  const encoder = new TextEncoder();
  const entries: ZipEntry[] = [CONTENT_TYPES, ...order.filter((name) => name !== CONTENT_TYPES)].map((name) => ({
    name,
    data: encoder.encode(xml.get(name) ?? ''),
  }));
  return d.zip(entries);
};
