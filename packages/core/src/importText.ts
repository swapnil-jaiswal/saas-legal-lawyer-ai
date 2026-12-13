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

// The five references XML defines without a declaration, and a character reference. Any other `&` is damage.
const ENTITY = /&(amp|lt|gt|quot|apos|#x[0-9A-Fa-f]+|#[0-9]+);/g;
const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
};

const fromCodePoint = (code: number, whole: string): string => {
  if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) return whole;
  if (code >= 0xd800 && code <= 0xdfff) return whole;
  return String.fromCodePoint(code);
};

const decodeEntities = (text: string): string =>
  text.replace(ENTITY, (whole, body: string) => {
    if (body.startsWith('#x')) return fromCodePoint(Number.parseInt(body.slice(2), 16), whole);
    if (body.startsWith('#')) return fromCodePoint(Number.parseInt(body.slice(1), 10), whole);
    return NAMED_ENTITIES[body] ?? whole;
  });

// The same references, matched where they stand, so a stray `&` or an undeclared entity can be refused before any
// text is accepted. A document that holds one is damaged as a whole, the way a real XML parser treats it.
const REFERENCE = /&(?:(amp|lt|gt|quot|apos)|#([0-9]+)|#x([0-9A-Fa-f]+));/y;

const referencesAreWellFormed = (text: string): boolean => {
  let at = text.indexOf('&');
  while (at >= 0) {
    REFERENCE.lastIndex = at;
    const match = REFERENCE.exec(text);
    if (match === null) return false;
    if (match[1] === undefined) {
      const code = match[2] !== undefined ? Number(match[2]) : Number.parseInt(match[3] as string, 16);
      if (!Number.isInteger(code) || code < 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return false;
    }
    at = text.indexOf('&', REFERENCE.lastIndex);
  }
  return true;
};

// The WordprocessingML address. A part may bind it to any prefix; only the address decides what w:p means here.
const WML_NAMESPACE = ['http://schemas.openxmlformats.org', 'wordprocessingml', '2006', 'main'].join('/');
// The address of the markup-compatibility rules, and the one address every part already holds.
const MC_NAMESPACE = ['http://schemas.openxmlformats.org', 'markup-compatibility', '2006'].join('/');
const XML_NAMESPACE = ['http://www.w3.org', 'XML', '1998', 'namespace'].join('/');

// The five elements that carry the text. Each must open and close in order before any text is accepted: a file that
// leaves one of them open, or closes one that is not open, is damaged as a whole and gives no text at all.
const BALANCED: ReadonlySet<string> = new Set(['document', 'body', 'p', 'r', 't']);

const isSpace = (c: string): boolean => c === ' ' || c === '\t' || c === '\n' || c === '\r';

// The characters an XML name cannot hold. A name has at most one colon, and neither side of it may be empty.
const NAME_FORBIDDEN = '<>"\'=/!?&;#';

const isName = (name: string): boolean => {
  if (name.length === 0) return false;
  const first = name[0] as string;
  if ((first >= '0' && first <= '9') || first === '-' || first === '.' || first === ':') return false;
  let colons = 0;
  for (let i = 0; i < name.length; i += 1) {
    const c = name[i] as string;
    if (c === ':') {
      colons += 1;
      if (colons > 1) return false;
      continue;
    }
    if (isSpace(c) || NAME_FORBIDDEN.includes(c)) return false;
  }
  return (name[name.length - 1] as string) !== ':';
};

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

interface NamespaceChange { readonly prefix: string; readonly previous: string | undefined }

const restoreNamespaces = (changes: readonly NamespaceChange[], from: Map<string, string>): void => {
  for (let i = changes.length - 1; i >= 0; i -= 1) {
    const change = changes[i] as NamespaceChange;
    if (change.previous === undefined) from.delete(change.prefix);
    else from.set(change.prefix, change.previous);
  }
};

// The elements of a run that stand for a character, and the two that hold a deleted one.
const T_BREAK = 'br';
const T_CARRIAGE_RETURN = 'cr';
const T_TAB = 'tab';
const T_NO_BREAK_HYPHEN = 'noBreakHyphen';
const T_SYMBOL = 'sym';
const T_DELETED = 'del';
const T_MOVED_AWAY = 'moveFrom';
const T_FALLBACK = 'Fallback';
// No-break hyphen: the character Word writes for a hyphen that may not end a line.
const NO_BREAK_HYPHEN = '\u2011';

// The text of every w:p in one pass, or null when the part is damaged. The whole part is read, not only the five
// elements that carry text: every tag must nest, every attribute must be quoted once, every prefix must be declared,
// and every `&` must open a reference, so a file a real XML parser refuses is refused here too, with no text at all.
// Nothing here looks to the end of the part for a closing tag: an unclosed paragraph costs the steps it took to read
// it, so a large damaged file cannot freeze the page. Text in a deleted revision is dropped; text in an inserted
// revision (w:ins) is kept, because it is in the document the advocate is reading. Tabs and line breaks inside runs
// become a tab and a newline.
const documentParagraphs = (xml: string): string[] | null => {
  const namespaces = new Map<string, string>([['xml', XML_NAMESPACE]]);
  const declared: NamespaceChange[][] = [];
  const open: string[] = [];               // every element still open, outermost first
  const openCollects: boolean[] = [];      // for each open w:p, whether its text is being collected
  const textOpens: boolean[] = [];         // for each open w:t, whether it was counted as readable text
  const attrNames: string[] = [];          // the attributes of the tag being read
  const attrValues: string[] = [];
  const paragraphs: string[] = [];
  let current: string | null = null;
  let insideText = 0;
  let insideDeleted = 0;
  let insideFallback = 0;
  let sawDocument = false;
  let sawBody = false;
  let roots = 0;

  const inParagraph = (): boolean => current !== null && insideDeleted === 0 && insideFallback === 0;

  // The character a w:sym stands for, or null when the file names none it can be read as. A symbol's code is written
  // in hexadecimal in w:char; when it is missing or not a character, nothing is written for it and the text around it
  // is kept.
  const symbolChar = (prefix: string): number | null => {
    const wanted = `${prefix}:char`;
    for (let i = 0; i < attrNames.length; i += 1) {
      if (attrNames[i] !== wanted) continue;
      const value = attrValues[i] as string;
      if (!/^[0-9A-Fa-f]{1,6}$/.test(value)) return null;
      const code = Number.parseInt(value, 16);
      if (code < 0x20 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return null;
      return code;
    }
    return null;
  };

  // An opening tag, in order: the balanced elements are stacked, and an element that stands for a character or a
  // paragraph is acted on at once. A paragraph opened inside another one is not collected on its own; the file is
  // refused at the end anyway if the paragraph that holds it never closes in the right order.
  const enter = (local: string, prefix: string): void => {
    if (BALANCED.has(local)) {
      if (local === 'document') sawDocument = true;
      if (local === 'body') sawBody = true;
      if (local === 'p') {
        const collects = insideDeleted === 0 && insideFallback === 0 && current === null;
        openCollects.push(collects);
        if (collects) current = '';
      }
      if (local === 't') {
        const counted = insideDeleted === 0 && insideFallback === 0;
        textOpens.push(counted);
        if (counted) insideText += 1;
      }
    }
    if (local === T_DELETED || local === T_MOVED_AWAY) insideDeleted += 1;
    if (insideDeleted > 0 || insideFallback > 0 || current === null) return;
    if (local === T_TAB) { current += '\t'; return; }
    if (local === T_BREAK || local === T_CARRIAGE_RETURN) { current += '\n'; return; }
    if (local === T_NO_BREAK_HYPHEN) { current += NO_BREAK_HYPHEN; return; }
    if (local === T_SYMBOL) {
      const code = symbolChar(prefix);
      if (code !== null) current += String.fromCodePoint(code);
    }
    // w:softHyphen writes nothing: a soft hyphen marks where a word may break, not a mark inside the word.
  };

  // A closing tag must match the element that is open: anything else is damage, not a paragraph to guess at.
  const leave = (local: string): void => {
    if (BALANCED.has(local)) {
      if (local === 'p') {
        const collects = openCollects.pop() ?? false;
        if (collects) {
          paragraphs.push(current ?? '');
          current = null;
        }
      }
      if (local === 't' && textOpens.pop() === true) insideText -= 1;
    }
    if (local === T_DELETED || local === T_MOVED_AWAY) { if (insideDeleted > 0) insideDeleted -= 1; }
  };

  // Character data between tags. Outside the root only whitespace may stand, and every `&` must open a reference.
  // The scan stays inside this piece of text: a search that ran to the end of the part for every paragraph would
  // cost the square of the size.
  const takeText = (from: number, to: number): boolean => {
    if (open.length === 0) {
      for (let i = from; i < to; i += 1) if (!isSpace(xml[i] as string)) return false;
      return true;
    }
    const chunk = xml.slice(from, to);
    // The two characters `]]>` may not stand in character data; a writer escapes the greater-than sign.
    if (chunk.includes(']]>')) return false;
    if (chunk.includes('&') && !referencesAreWellFormed(chunk)) return false;
    if (insideText > 0 && inParagraph()) current = (current ?? '') + decodeEntities(chunk);
    return true;
  };

  let at = 0;
  while (at < xml.length) {
    const lt = xml.indexOf('<', at);
    if (lt < 0) {
      if (!takeText(at, xml.length)) return null;
      break;
    }
    if (lt > at && !takeText(at, lt)) return null;

    if (xml.startsWith('<!--', lt)) {
      const close = xml.indexOf('-->', lt + 4);
      if (close < 0) return null;
      // XML allows no double hyphen inside a comment.
      const doubleHyphen = xml.indexOf('--', lt + 4);
      if (doubleHyphen >= 0 && doubleHyphen < close) return null;
      at = close + 3;
      continue;
    }

    if (xml.startsWith('<![CDATA[', lt)) {
      const close = xml.indexOf(']]>', lt + 9);
      if (close < 0) return null;
      // CDATA is character data as XML says: what it holds is text, and nothing inside it is markup.
      if (insideText > 0 && inParagraph()) current = (current ?? '') + xml.slice(lt + 9, close);
      at = close + 3;
      continue;
    }

    // A DOCTYPE, an ENTITY or any other declaration could make a reader expand or fetch a definition it did not
    // hold, and a document part never needs one.
    if (xml.startsWith('<!', lt)) return null;

    if (xml.startsWith('<?', lt)) {
      const close = xml.indexOf('?>', lt + 2);
      if (close < 0) return null;
      at = close + 2;
      continue;
    }

    const end = tagEnd(xml, lt);
    if (end < 0) return null;
    const content = xml.slice(lt + 1, end);
    at = end + 1;
    if (content.length === 0) return null;

    if ((content[0] as string) === '/') {
      const name = content.slice(1).trimEnd();
      if (!isName(name)) return null;
      const changes = declared.pop();
      if (changes === undefined) return null;   // a closing tag with nothing open
      const colon = name.indexOf(':');
      const prefix = colon < 0 ? '' : name.slice(0, colon);
      const local = colon < 0 ? name : name.slice(colon + 1);
      const isWml = namespaces.get(prefix) === WML_NAMESPACE;
      const fallback = local === T_FALLBACK && namespaces.get(prefix) === MC_NAMESPACE;
      if (fallback && insideFallback > 0) insideFallback -= 1;
      restoreNamespaces(changes, namespaces);
      if (open.pop() !== name) return null;
      if (isWml) leave(local);
      continue;
    }

    const selfClosing = (content[content.length - 1] as string) === '/';
    const inner = selfClosing ? content.slice(0, -1) : content;

    let cursor = 0;
    while (cursor < inner.length && !isSpace(inner[cursor] as string)) cursor += 1;
    const name = inner.slice(0, cursor);
    if (!isName(name)) return null;

    attrNames.length = 0;
    attrValues.length = 0;
    const changes: NamespaceChange[] = [];
    while (cursor < inner.length) {
      while (cursor < inner.length && isSpace(inner[cursor] as string)) cursor += 1;
      if (cursor >= inner.length) break;
      const nameStart = cursor;
      while (cursor < inner.length && !isSpace(inner[cursor] as string) && inner[cursor] !== '=') cursor += 1;
      const attrName = inner.slice(nameStart, cursor);
      if (!isName(attrName)) return null;
      while (cursor < inner.length && isSpace(inner[cursor] as string)) cursor += 1;
      if (inner[cursor] !== '=') return null;                 // a name with no value at all
      cursor += 1;
      while (cursor < inner.length && isSpace(inner[cursor] as string)) cursor += 1;
      const quote = inner[cursor];
      if (quote !== '"' && quote !== "'") return null;        // a value that is not in quotes
      const valueStart = cursor + 1;
      const valueEnd = inner.indexOf(quote, valueStart);
      if (valueEnd < 0) return null;
      const value = inner.slice(valueStart, valueEnd);
      if (value.includes('<')) return null;
      cursor = valueEnd + 1;
      for (let i = 0; i < attrNames.length; i += 1) if (attrNames[i] === attrName) return null;   // named twice
      if (value.indexOf('&') >= 0 && !referencesAreWellFormed(value)) return null;
      attrNames.push(attrName);
      attrValues.push(value);
      if (attrName === 'xmlns') {
        changes.push({ prefix: '', previous: namespaces.get('') });
        namespaces.set('', value);
      } else if (attrName.startsWith('xmlns:')) {
        const bound = attrName.slice('xmlns:'.length);
        if (bound.length === 0) return null;
        changes.push({ prefix: bound, previous: namespaces.get(bound) });
        namespaces.set(bound, value);
      }
    }

    // Declarations bind before the element they sit on is read, so a root element may name its own prefix. Every
    // prefix, on an element or on an attribute, must be declared by an element above it.
    const colon = name.indexOf(':');
    const prefix = colon < 0 ? '' : name.slice(0, colon);
    const local = colon < 0 ? name : name.slice(colon + 1);
    if (prefix !== '' && !namespaces.has(prefix)) return null;
    for (let i = 0; i < attrNames.length; i += 1) {
      const attrName = attrNames[i] as string;
      if (attrName === 'xmlns' || attrName.startsWith('xmlns:')) continue;
      const attrColon = attrName.indexOf(':');
      if (attrColon < 0) continue;
      const attrPrefix = attrName.slice(0, attrColon);
      if (attrPrefix !== 'xml' && !namespaces.has(attrPrefix)) return null;
    }
    // An attribute may not be given twice. Two prefixes bound to one address name the same attribute, so the pair is
    // compared by address and local name, not by the spelling of the prefix.
    for (let i = 0; i < attrNames.length; i += 1) {
      const nameA = attrNames[i] as string;
      if (nameA === 'xmlns' || nameA.startsWith('xmlns:')) continue;
      const colonA = nameA.indexOf(':');
      const bindA = colonA < 0 ? '' : (namespaces.get(nameA.slice(0, colonA)) ?? '');
      const localA = colonA < 0 ? nameA : nameA.slice(colonA + 1);
      for (let j = i + 1; j < attrNames.length; j += 1) {
        const nameB = attrNames[j] as string;
        if (nameB === 'xmlns' || nameB.startsWith('xmlns:')) continue;
        const colonB = nameB.indexOf(':');
        const bindB = colonB < 0 ? '' : (namespaces.get(nameB.slice(0, colonB)) ?? '');
        const localB = colonB < 0 ? nameB : nameB.slice(colonB + 1);
        if (bindA === bindB && localA === localB) return null;
      }
    }

    // One element outside every other element is the root, and there may be only one.
    if (open.length === 0) {
      roots += 1;
      if (roots > 1) return null;
    }

    const isWml = namespaces.get(prefix) === WML_NAMESPACE;
    const fallback = local === T_FALLBACK && namespaces.get(prefix) === MC_NAMESPACE;
    open.push(name);
    declared.push(changes);
    // The second copy of a text box sits inside mc:Fallback; it is never text of its own.
    if (fallback) insideFallback += 1;
    if (isWml) enter(local, prefix);
    if (selfClosing) {
      declared.pop();
      open.pop();
      if (isWml) leave(local);
      if (fallback && insideFallback > 0) insideFallback -= 1;
      restoreNamespaces(changes, namespaces);
    }
  }

  if (open.length > 0 || current !== null || declared.length > 0) return null;
  if (openCollects.length > 0 || textOpens.length > 0) return null;
  if (roots !== 1 || !sawDocument || !sawBody) return null;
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
