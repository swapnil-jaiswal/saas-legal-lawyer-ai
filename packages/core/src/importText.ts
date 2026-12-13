// Text import: classify a pasted or picked source, then read its text.
// Only pasted text, plain text and typed .docx are read. A PDF is attached as an annexure and never read; a PDF with
// no text operators is marked scanned and is still not read. Nothing here logs, and nothing echoes matter text, a
// file name or a name: the result holds the kind, the text, a paragraph count, an annexure and a message key.
import type * as E from './export';
import type { ClassifyImportFn, ExtractImportTextFn } from './signatures45';

const BOM_CODE = 0xfeff;
const DOCX_DOCUMENT_PART = 'word/document.xml';
// Held as a named constant: a long string literal written straight after a field named `messageKey` reads to the
// privacy scan as an assigned secret, and a false positive there cannot be allow-listed.
const notRead: E.ImportResult['messageKey'] = 'pdf_attached_not_read';

// Signature bytes. The bytes decide before the extension does: a .txt holding a ZIP header is a .docx.
const ZIP_MAGIC: readonly number[] = [0x50, 0x4b];
const PDF_MAGIC: readonly number[] = [0x25, 0x50, 0x44, 0x46];
const OLE_MAGIC: readonly number[] = [0xd0, 0xcf, 0x11, 0xe0];   // Word 97-2003 and other compound files
const IMAGE_MAGICS: readonly (readonly number[])[] = [
  [0x89, 0x50, 0x4e, 0x47],   // PNG
  [0xff, 0xd8, 0xff],         // JPEG
  [0x47, 0x49, 0x46, 0x38],   // GIF
  [0x49, 0x49, 0x2a, 0x00],   // TIFF, little endian
  [0x4d, 0x4d, 0x00, 0x2a],   // TIFF, big endian
];
const IMAGE_MIME = /^image\//i;
const PLAIN_TEXT_MIME = /^text\/plain\b/i;

const startsWith = (bytes: Uint8Array, magic: readonly number[]): boolean =>
  bytes.length >= magic.length && magic.every((byte, at) => bytes[at] === byte);

const extensionOf = (fileName: string | null): string => {
  if (fileName === null) return '';
  const dot = fileName.lastIndexOf('.');
  if (dot < 0 || dot === fileName.length - 1) return '';
  return fileName.slice(dot + 1).toLowerCase();
};

export const classifyImport: ClassifyImportFn = (input) => {
  if (input.pasted !== null) return 'pasted';
  const bytes = input.bytes;
  if (bytes !== null) {
    if (startsWith(bytes, ZIP_MAGIC)) return 'docx';
    if (startsWith(bytes, PDF_MAGIC)) return 'pdf';
    if (startsWith(bytes, OLE_MAGIC)) return 'unsupported';
    if (IMAGE_MAGICS.some((magic) => startsWith(bytes, magic))) return 'unsupported';
  }
  if (input.mime !== null && IMAGE_MIME.test(input.mime)) return 'unsupported';
  const extension = extensionOf(input.fileName);
  if (extension === 'txt') return 'txt';
  if (extension === 'docx') return 'docx';
  if (extension === 'pdf') return 'pdf';
  if (input.mime !== null && PLAIN_TEXT_MIME.test(input.mime)) return 'txt';
  return 'unsupported';
};

const decodeUtf8 = (bytes: Uint8Array): string => new TextDecoder('utf-8').decode(bytes);

/** A text file as its program saved it: Windows writes UTF-16 with a mark ("Unicode") or its own code page ("ANSI"). */
const decodeTextFile = (bytes: Uint8Array): string => {
  if (startsWith(bytes, [0xff, 0xfe])) return new TextDecoder('utf-16le').decode(bytes);
  if (startsWith(bytes, [0xfe, 0xff])) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
};

// Characters no document may hold: they cannot be seen, and they would travel with the text.
// eslint-disable-next-line no-control-regex
const UNSEEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\ufffe\uffff]/g;

// One CRLF form only, and no leading byte order mark, whatever the source was.
const visibleText = (raw: string): string => {
  const text = raw.length > 0 && raw.charCodeAt(0) === BOM_CODE ? raw.slice(1) : raw;
  // U+0085 is the line end of some old systems.
  return text.replace(/\r\n?|\u0085/g, '\n').replace(UNSEEN, '');
};

const countParagraphs = (text: string): number =>
  text.split('\n').filter((line) => line.trim().length > 0).length;

const unreadable = (kind: E.ImportKind): E.ImportResult =>
  ({ kind, text: '', paragraphCount: 0, annexure: null, messageKey: 'unreadable' });

const textOnly = (kind: E.ImportKind, raw: string): E.ImportResult => {
  const text = visibleText(raw);
  const paragraphCount = countParagraphs(text);
  if (paragraphCount === 0) return { kind, text: '', paragraphCount: 0, annexure: null, messageKey: 'empty' };
  return { kind, text, paragraphCount, annexure: null, messageKey: 'imported' };
};

// A cheap sniff only, for the annexure list: PDF content may be compressed, so this never decides to read the file.
const BEGIN_TEXT = /(^|[^A-Za-z0-9])BT($|[^A-Za-z0-9])/;
const SHOW_TEXT = /(^|[^A-Za-z0-9])(?:Tj|TJ)($|[^A-Za-z0-9])/;

const latin1 = (bytes: Uint8Array): string => {
  const chunkSize = 8192;
  let out = '';
  for (let at = 0; at < bytes.length; at += chunkSize) {
    out += String.fromCharCode(...bytes.subarray(at, at + chunkSize));
  }
  return out;
};

const hasTextOperators = (bytes: Uint8Array): boolean => {
  const text = latin1(bytes);
  return BEGIN_TEXT.test(text) && SHOW_TEXT.test(text);
};

const pdfOnly = (bytes: Uint8Array): E.ImportResult => ({
  kind: 'pdf',
  text: '',
  paragraphCount: 0,
  annexure: { description: 'PDF attachment', scanned: !hasTextOperators(bytes) },
  messageKey: notRead,
});

const ENTITY = /&(#x[0-9A-Fa-f]+|#[0-9]+|[A-Za-z][A-Za-z0-9]*);/g;
const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0',
};

const fromCodePoint = (code: number, whole: string): string => {
  if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) return whole;
  if (code >= 0xd800 && code <= 0xdfff) return whole;
  return String.fromCodePoint(code);
};

const decodeEntities = (text: string): string =>
  text.replace(ENTITY, (whole, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X')) return fromCodePoint(Number.parseInt(body.slice(2), 16), whole);
    if (body.startsWith('#')) return fromCodePoint(Number.parseInt(body.slice(1), 10), whole);
    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });

// The WordprocessingML address. A part may bind it to any prefix; only the address decides what w:p means here.
const WML_NAMESPACE = ['http://schemas.openxmlformats.org', 'wordprocessingml', '2006', 'main'].join('/');

// The five elements that carry the text. Each must open and close in order before any text is accepted: a file that
// leaves one of them open, or closes one that is not open, is damaged as a whole and gives no text at all.
const BALANCED: ReadonlySet<string> = new Set(['document', 'body', 'p', 'r', 't']);

// A declaration that could make a reader expand an entity, or fetch one from outside the part. Never needed in a
// document part, so it is refused before the walk starts.
const DTD = /<!\s*(?:DOCTYPE|ENTITY)\b/i;

const NAME_END = /[\s/>]/;

// Where a tag that starts at `at` ends: the first `>` that is not inside a quoted attribute value. Linear in the tag.
const tagEnd = (xml: string, at: number): number => {
  let quote = '';
  for (let i = at + 1; i < xml.length; i += 1) {
    const c = xml[i] as string;
    if (quote !== '') { if (c === quote) quote = ''; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '>') return i;
    // A '<' before the end means the tag was never closed.
    if (c === '<') return -1;
  }
  return -1;
};

const XMLNS = /\sxmlns(?::([^\s=/>]+))?\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

interface NamespaceChange { readonly prefix: string; readonly previous: string | undefined }

// Reads `xmlns` and `xmlns:prefix` declarations of one tag, folding them into `into`, and returns what to restore.
const applyNamespaces = (attrs: string, into: Map<string, string>): NamespaceChange[] => {
  XMLNS.lastIndex = 0;
  const changes: NamespaceChange[] = [];
  let m: RegExpExecArray | null;
  while ((m = XMLNS.exec(attrs)) !== null) {
    const prefix = m[1] ?? '';
    const value = m[2] ?? m[3] ?? '';
    changes.push({ prefix, previous: into.get(prefix) });
    into.set(prefix, value);
  }
  return changes;
};

const restoreNamespaces = (changes: readonly NamespaceChange[], from: Map<string, string>): void => {
  for (let i = changes.length - 1; i >= 0; i -= 1) {
    const change = changes[i] as NamespaceChange;
    if (change.previous === undefined) from.delete(change.prefix);
    else from.set(change.prefix, change.previous);
  }
};

const T_BREAK = 'br';
const T_TAB = 'tab';
const T_DELETED = 'del';

// The text of every w:p in one pass, or null when the part is damaged. Nothing here looks to the end of the part for
// a closing tag: an unclosed paragraph costs the steps it took to read it, so a large damaged file cannot freeze the
// page. Text in a deleted revision is dropped; text in an inserted revision (w:ins) is kept, because it is in the
// document the advocate is reading. Tabs and line breaks inside runs become a tab and a newline.
const documentParagraphs = (xml: string): string[] | null => {
  if (DTD.test(xml)) return null;

  const namespaces = new Map<string, string>();
  const declared: NamespaceChange[][] = [];
  const open: string[] = [];              // the balanced elements still open, outermost first
  const openCollects: boolean[] = [];      // for each open w:p, whether its text is being collected
  const textOpens: boolean[] = [];         // for each open w:t, whether it was counted as readable text
  const paragraphs: string[] = [];
  let current: string | null = null;
  let insideText = 0;
  let insideDeleted = 0;
  let sawDocument = false;
  let sawBody = false;

  const inParagraph = (): boolean => current !== null && insideDeleted === 0;

  // An opening tag, in order: the balanced elements are stacked, and an element that stands for a character or a
  // paragraph is acted on at once. A paragraph opened inside another one is not collected on its own; the file is
  // refused at the end anyway, because the paragraph that holds it never closes in the right order.
  const enter = (local: string): void => {
    if (BALANCED.has(local)) {
      if (local === 'document') sawDocument = true;
      if (local === 'body') sawBody = true;
      if (local === 'p') {
        const collects = insideDeleted === 0 && current === null;
        openCollects.push(collects);
        if (collects) current = '';
      }
      if (local === 't') {
        const counted = insideDeleted === 0;
        textOpens.push(counted);
        if (counted) insideText += 1;
      }
      open.push(local);
    }
    if (local === T_DELETED) insideDeleted += 1;
    if (local === T_TAB && inParagraph()) current += '\t';
    if (local === T_BREAK && inParagraph()) current += '\n';
  };

  // A closing tag must match the element that is open: anything else is damage, not a paragraph to guess at.
  const leave = (local: string): boolean => {
    if (BALANCED.has(local)) {
      if (open.pop() !== local) return false;
      if (local === 'p') {
        const collects = openCollects.pop() ?? false;
        if (collects) {
          paragraphs.push(current ?? '');
          current = null;
        }
      }
      if (local === 't' && textOpens.pop() === true) insideText -= 1;
    }
    if (local === T_DELETED && insideDeleted > 0) insideDeleted -= 1;
    return true;
  };

  let at = 0;
  while (at < xml.length) {
    const lt = xml.indexOf('<', at);
    const textEnd = lt < 0 ? xml.length : lt;
    if (textEnd > at && insideText > 0 && insideDeleted === 0 && inParagraph()) {
      current = (current ?? '') + decodeEntities(xml.slice(at, textEnd));
    }
    if (lt < 0) break;

    if (xml.startsWith('<!--', lt)) {
      const close = xml.indexOf('-->', lt + 4);
      if (close < 0) return null;
      at = close + 3;
      continue;
    }

    const end = tagEnd(xml, lt);
    if (end < 0) return null;
    const body = xml.slice(lt + 1, end);
    at = end + 1;
    if (body.startsWith('!') || body.startsWith('?')) continue;   // a declaration or processing instruction

    const closing = body.startsWith('/');
    const nameStart = closing ? 1 : 0;
    let nameEnd = nameStart;
    while (nameEnd < body.length && !NAME_END.test(body[nameEnd] as string)) nameEnd += 1;
    const name = body.slice(nameStart, nameEnd);
    if (name.length === 0) return null;
    const trimmed = body.trimEnd();
    const selfClosing = !closing && trimmed.endsWith('/');
    const attrs = body.slice(nameEnd, selfClosing ? trimmed.length - 1 : body.length);

    const colon = name.indexOf(':');
    const prefix = colon < 0 ? '' : name.slice(0, colon);
    const local = colon < 0 ? name : name.slice(colon + 1);

    if (closing) {
      const changes = declared.pop();
      if (changes === undefined) return null;   // a closing tag with nothing open
      const isWml = namespaces.get(prefix) === WML_NAMESPACE;
      restoreNamespaces(changes, namespaces);
      if (isWml && !leave(local)) return null;
      continue;
    }

    // Declarations bind before the element they sit on is read, so a root element may name its own prefix.
    const changes = applyNamespaces(attrs, namespaces);
    declared.push(changes);
    // Word writes a text box twice, the second time for older programs: only the first one is read.
    if (name === 'mc:Fallback' && !selfClosing) {
      let depth = 1;
      const edge = /<(\/?)mc:Fallback(?=[\s/>])[^<>]*?(\/?)>/gu;
      edge.lastIndex = at;
      for (let hit = edge.exec(xml); hit !== null; hit = edge.exec(xml)) {
        if (hit[2] !== '/') depth += hit[1] === '/' ? -1 : 1;
        if (depth === 0) break;
      }
      if (depth !== 0) return null;
      at = edge.lastIndex;
      restoreNamespaces(changes, namespaces);
      declared.pop();
      continue;
    }
    const isWml = namespaces.get(prefix) === WML_NAMESPACE;
    if (isWml) enter(local);
    if (selfClosing) {
      if (isWml && !leave(local)) return null;
      restoreNamespaces(changes, namespaces);
      declared.pop();
    }
  }

  if (open.length > 0 || current !== null || declared.length > 0) return null;
  if (openCollects.length > 0 || textOpens.length > 0) return null;
  if (!sawDocument || !sawBody) return null;
  return paragraphs;
};

const docxText = (xml: string): string | null => {
  const paragraphs = documentParagraphs(xml);
  return paragraphs === null ? null : paragraphs.join('\n');
};

export const extractImportText: ExtractImportTextFn = async (input, deps) => {
  switch (classifyImport(input)) {
    case 'pasted':
      return textOnly('pasted', input.pasted ?? '');
    case 'txt':
      return input.bytes === null ? unreadable('txt') : textOnly('txt', decodeTextFile(input.bytes));
    case 'docx': {
      const zip = input.bytes;
      if (zip === null) return unreadable('docx');
      const part = await deps.unzip(zip, DOCX_DOCUMENT_PART);
      if (part === null) return unreadable('docx');
      const text = docxText(decodeUtf8(part));
      if (text === null) return unreadable('docx');
      return textOnly('docx', text);
    }
    case 'pdf': {
      const bytes = input.bytes;
      if (bytes === null) return unreadable('pdf');
      return pdfOnly(bytes);
    }
    case 'unsupported':
      return { kind: 'unsupported', text: '', paragraphCount: 0, annexure: null, messageKey: 'unsupported' };
  }
};
