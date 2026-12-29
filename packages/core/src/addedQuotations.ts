// Added quotation marks: angle brackets, HTML-escaped double quotes and backticks (single and doubled). They are
// often ordinary text (comparisons, markup, apostrophes, decades), so they are paired once, up front, and only when
// they enclose a quotation of two or more words. A pair never crosses a sentence end, a line break, a citation
// marker or an old quotation mark. The scan is linear: every mark is looked at once and no mark is scanned back.
import { sentenceEndsAt } from './sentences';
import { sentenceSpanForMarker } from './quotation';

export interface AddedQuotation {
  text: string
  inner: string
  start: number
  end: number
  words: number
  /** True for an angle-bracket pair: it is read only when its words are found word for word in the passage. */
  angle: boolean
}

const CITE_MARKER = /\{\{\s*cite\s*:\s*[A-Za-z0-9_-]+\s*#\s*[A-Za-z0-9_-]+\s*\}\}/g;
const WORDISH = /[\p{L}\p{M}\p{N}]/u;
const isWordish = (char: string | undefined): boolean => char !== undefined && WORDISH.test(char);
const hasLetterOrDigit = (value: string): boolean => /[\p{L}\p{N}]/u.test(value);
const NON_ASCII_WORD = /[\p{L}\p{N}]/u;
const isQuoteLetterOrDigit = (cp: number, char: string): boolean =>
  (cp >= 48 && cp <= 57) || (cp >= 65 && cp <= 90) || (cp >= 97 && cp <= 122)
  || (cp > 127 && NON_ASCII_WORD.test(char));
const quoteWordCount = (value: string): number => {
  let count = 0;
  let inWord = false;
  for (let at = 0; at < value.length;) {
    const cp = value.codePointAt(at) as number;
    const width = cp > 0xFFFF ? 2 : 1;
    at += width;
    const char = width === 1 ? value.charAt(at - 1) : String.fromCodePoint(cp);
    const isSpace = cp === 32 || (cp >= 9 && cp <= 13) || (cp > 127 && /\s/u.test(char));
    const isBreak = isSpace || cp === 0x2026 || cp === 0x2013 || cp === 0x2014
      || (cp === 46 && at < value.length && value.charCodeAt(at) === 46);
    if (isBreak) {
      if (inWord) { count += 1; inWord = false; }
      continue;
    }
    if (isQuoteLetterOrDigit(cp, char)) inWord = true;
  }
  return inWord ? count + 1 : count;
};
const isDigitChar = (char: string): boolean => char >= '0' && char <= '9';
const isSingleQuoteMark = (char: string): boolean =>
  char === "'" || char === '\u2018' || char === '\u2019' || char === '\u201A';
const FIGURE_WITH_UNIT = /^[0-9]+\s+(?:hours?|days?|weeks?|months?|years?|rupees|lakhs?|crores?|per\s*cent)(?!\p{L})/iu;
// A mark after a plural s before a space is read as a possessive apostrophe; any other mark that is not a certain
// apostrophe is a quotation mark.
const isApostropheAt = (text: string, i: number): boolean => {
  const before = text.charAt(i - 1);
  const after = text.charAt(i + 1);
  if (isWordish(before) && isWordish(after)) return true;
  if ((before === 's' || before === 'S') && /\s/u.test(after)) return true;
  if ((before === '.' || before === ')' || before === ']') && after === 's' && !isWordish(text.charAt(i + 2))) return true;
  return isDigitChar(after) && isDigitChar(text.charAt(i + 2)) && !FIGURE_WITH_UNIT.test(text.slice(i + 1, i + 24));
};

const LINE_BREAK = /[\n\r\u2028\u2029]/;
const SENTENCE_STOP_CHAR = /[.!?\u0964\u0965]/;
const OLD_DOUBLE_QUOTE = /["\u201C\u201D\u201E\u00AB\u00BB]/;
const CLOSER_FOLLOWS = /[\p{L}\p{M}\p{N}.,;:!?…)\]}'"»”’।॥]/u;
const ANGLE_TAG_WORD = /^(?:input|br|span|div|p|b|i)(?![\p{L}\p{N}])/iu;
const ANGLE_BLANK_WORD = /^(?:name|date|place|address|amount|number|insert)(?![\p{L}\p{N}])/iu;
const BLANK_WORD = /(?:^|[^\p{L}\p{N}])(?:name|address|date|place|amount|number|age|insert|details)(?=$|[^\p{L}\p{N}])/iu;
const OPEN_CONTEXT = /[\s([{\u201C\u2018\u00AB\u2014\u2013-]/u;

const pluralBacktickApostrophe = (text: string, at: number): boolean => {
  const prev = text.charAt(at - 1);
  if (prev !== 's' && prev !== 'S') return false;
  let k = at + 1;
  if (k >= text.length || !/\s/u.test(text.charAt(k))) return false;
  while (k < text.length && /\s/u.test(text.charAt(k))) k += 1;
  return k < text.length && /\p{Ll}/u.test(text.charAt(k));
};

interface Pair { open: number; openLen: number; close: number; closeLen: number; angle?: boolean }

/** The pairs of one text, scanned once. */
export interface AddedQuotationScan {
  readonly text: string
  readonly pairs: readonly Pair[]
}

/** Counts full scans of a text. Counting is off unless a test turns `enabled` on; while it is off no counter moves. */
export const addedQuotationScans = {
  enabled: false,
  count: 0,
  reset(): void {
    addedQuotationScans.enabled = false
    addedQuotationScans.count = 0
  },
}

/** Scans a text once; a caller with many citations in one paragraph passes this scan to each of them. */
export const scanAddedQuotations = (text: string): AddedQuotationScan => {
  if (addedQuotationScans.enabled) addedQuotationScans.count += 1
  return { text, pairs: scanAddedPairs(text) }
}

const scanAddedPairs = (text: string): Pair[] => {
  const n = text.length;
  const pairs: Pair[] = [];
  const barrier = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    const char = text.charAt(i);
    if (LINE_BREAK.test(char)) barrier[i] = 1;
    else if (SENTENCE_STOP_CHAR.test(char) && sentenceEndsAt(text, i)) barrier[i] = 1;
    else if (OLD_DOUBLE_QUOTE.test(char)) barrier[i] = 1;
    else if (isSingleQuoteMark(char) && !isApostropheAt(text, i)) barrier[i] = 1;
  }
  const markerPattern = new RegExp(CITE_MARKER.source, 'g');
  for (let hit = markerPattern.exec(text); hit !== null; hit = markerPattern.exec(text)) {
    if (hit[0].length === 0) { markerPattern.lastIndex += 1; continue; }
    for (let k = hit.index; k < hit.index + hit[0].length; k += 1) barrier[k] = 1;
  }
  const nextBarrier = new Int32Array(n + 1);
  nextBarrier[n] = n;
  let nextFree = n;
  for (let i = n - 1; i >= 0; i -= 1) {
    if (barrier[i] === 1) nextFree = i;
    nextBarrier[i] = nextFree;
  }
  const nextGt = new Int32Array(n + 1);
  nextGt[n] = n;
  let gt = n;
  for (let i = n - 1; i >= 0; i -= 1) {
    if (text.charAt(i) === '>') gt = i;
    nextGt[i] = gt;
  }
  for (let i = 0; i < n; i += 1) {
    if (text.charAt(i) !== '<') continue;
    const prev = i > 0 ? text.charAt(i - 1) : '';
    const next = text.charAt(i + 1);
    if (i > 0 && isWordish(prev)) continue;
    if (next === '' || /[\s<>=/!?]/.test(next)) continue;
    const close = nextGt[i + 1] as number;
    if (close >= n || close > (nextBarrier[i + 1] as number)) continue;
    const inner = text.slice(i + 1, close);
    if (/[<>=]/.test(inner)) continue;
    if (/^\s|\s$/.test(inner)) continue;
    if (close + 1 < n && isWordish(text.charAt(close + 1))) continue;
    if (/^\p{N}/u.test(inner) || /^(?:https?|www)/iu.test(inner)) continue;
    if (ANGLE_TAG_WORD.test(inner) || ANGLE_BLANK_WORD.test(inner) || BLANK_WORD.test(inner)) continue;
    if (inner.includes('@') || inner.includes('/')) continue;
    if (!hasLetterOrDigit(inner) || quoteWordCount(inner) < 2) continue;
    pairs.push({ open: i, openLen: 1, close, closeLen: 1, angle: true });
    i = close;
  }
  const HTML_QUOTE = '&quot;';
  let pending = -1;
  for (let at = text.indexOf(HTML_QUOTE); at >= 0; at = text.indexOf(HTML_QUOTE, at + HTML_QUOTE.length)) {
    const before = at > 0 ? text.charAt(at - 1) : '';
    const opensAfter = /[,:;)\u0964\u0965]/u.test(before) && hasLetterOrDigit(text.charAt(at + HTML_QUOTE.length));
    if (at === 0 || OPEN_CONTEXT.test(before) || opensAfter) {
      pending = at;
    } else if (pending >= 0) {
      if (at <= (nextBarrier[pending + HTML_QUOTE.length] as number)) {
        const inner = text.slice(pending + HTML_QUOTE.length, at);
        if (hasLetterOrDigit(inner) && quoteWordCount(inner) >= 2 && !BLANK_WORD.test(inner)) {
          pairs.push({ open: pending, openLen: HTML_QUOTE.length, close: at, closeLen: HTML_QUOTE.length });
        }
      }
      pending = -1;
    }
  }
  const nextTickClose = new Int32Array(n + 1);
  const nextAposClose = new Int32Array(n + 1);
  const nextDoubleClose = new Int32Array(n + 1);
  nextTickClose[n] = n;
  nextAposClose[n] = n;
  nextDoubleClose[n] = n;
  let tickClose = n;
  let aposClose = n;
  let doubleClose = n;
  for (let j = n - 1; j >= 0; j -= 1) {
    const char = text.charAt(j);
    const follows = j > 0 && CLOSER_FOLLOWS.test(text.charAt(j - 1));
    if (char === '`') {
      if (text.charAt(j + 1) === '`' && !isWordish(text.charAt(j + 2)) && follows) doubleClose = j;
      if (text.charAt(j + 1) !== '`' && (j === 0 || text.charAt(j - 1) !== '`') && follows
        && !pluralBacktickApostrophe(text, j)) tickClose = j;
    } else if (char === "'") {
      if (text.charAt(j + 1) === "'" && !isWordish(text.charAt(j + 2)) && follows) doubleClose = j;
      if (!isApostropheAt(text, j) && !isWordish(text.charAt(j + 1)) && follows) aposClose = j;
    }
    nextTickClose[j] = tickClose;
    nextAposClose[j] = aposClose;
    nextDoubleClose[j] = doubleClose;
  }
  for (let i = 0; i < n;) {
    if (text.charAt(i) !== '`') { i += 1; continue; }
    let run = 1;
    while (i + run < n && text.charAt(i + run) === '`') run += 1;
    const prev = i > 0 ? text.charAt(i - 1) : '';
    const next = text.charAt(i + run);
    if ((run !== 1 && run !== 2) || (i > 0 && isWordish(prev)) || next === '' || /\s/.test(next)
      || /\p{N}/u.test(next)) { i += run; continue; }
    const limit = nextBarrier[i + run] as number;
    let close = -1;
    if (run === 2) {
      const candidate = nextDoubleClose[i + 2] as number;
      if (candidate < n && candidate <= limit) close = candidate;
    } else {
      const candidate = Math.min(nextTickClose[i + 1] as number, nextAposClose[i + 1] as number);
      if (candidate < n && candidate <= limit) close = candidate;
    }
    if (close < 0) { i += run; continue; }
    const inner = text.slice(i + run, close);
    if (!hasLetterOrDigit(inner) || quoteWordCount(inner) < 2 || BLANK_WORD.test(inner)) { i += run; continue; }
    const closeLen = run === 2 ? 2 : 1;
    pairs.push({ open: i, openLen: run, close, closeLen });
    i = close + closeLen;
  }
  pairs.sort((a, b) => a.open - b.open);
  return pairs;
};

/** The added-mark quotations of the sentence the citation at `markerStart` belongs to. Linear in the text. */
export const addedQuotations = (text: string, markerStart: number, scan?: AddedQuotationScan): AddedQuotation[] => {
  if (text === '') return [];
  const { from, to } = sentenceSpanForMarker(text, markerStart);
  const pairs = scan !== undefined && scan.text === text ? scan.pairs : scanAddedQuotations(text).pairs;
  const found: AddedQuotation[] = [];
  for (const pair of pairs) {
    if (pair.open < from || pair.open >= to) continue;
    const end = pair.close + pair.closeLen;
    if (end > to) continue;
    const inner = text.slice(pair.open + pair.openLen, pair.close);
    found.push({
      text: text.slice(pair.open, end),
      inner,
      start: pair.open,
      end,
      words: quoteWordCount(inner.replace(CITE_MARKER, ' ')),
      angle: pair.angle === true,
    });
  }
  return found;
};
