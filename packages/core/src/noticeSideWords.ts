// The words a notice uses for the two sides that send and receive it, the finder that names court words still
// left in a drafted notice body, and the replacer that shows every changed sentence before anything is applied.
// A notice leaves the sender and reaches the addressee: its request and its body never say petitioner or respondent.
// Pure: no I/O, no clock, no ids. Never replaces inside a quotation or a case title.
import type { MatterBodyV1 } from './matter';
import { hasVisibleText } from './visibleText';
import { sentenceBoundaries } from './sentences';

export type NoticeSide = 'sender' | 'addressee';

export interface NoticeSideWords {
  /** The word for the side that sends the notice: my client with an advocate, I without one. */
  sender: string;
  /** The word for the side that receives the notice in the body: you. */
  addressee: string;
  /** The name the notice gives the receiving side when it writes of it: the addressee, or the drawer on a 138 notice. */
  addresseeSide: string;
  hindi: boolean;
}

/** The words a notice of this type uses for its two sides, in the draft's own language. */
export const noticeSideWordsFor = (
  matter: Pick<MatterBodyV1, 'caseDetails' | 'draftLanguage'>,
  docTypeId: string,
): NoticeSideWords => {
  const hindi = matter.draftLanguage === 'hi';
  const advocate = hasVisibleText(matter.caseDetails?.advocateName ?? '');
  const drawer = docTypeId === 'notice_ni_138';
  return {
    sender: hindi ? (advocate ? 'मेरे मुवक्किल' : 'मैं') : (advocate ? 'my client' : 'I'),
    addressee: hindi ? 'आप' : 'you',
    addresseeSide: hindi ? (drawer ? 'चेक जारी करने वाला' : 'प्राप्तकर्ता') : (drawer ? 'the drawer' : 'the addressee'),
    hindi,
  };
};

export interface NoticeSideWordHit {
  /** Offsets of the whole match, including a leading the/The, in the text searched. */
  start: number;
  end: number;
  /** The words as they stand in the text. */
  text: string;
  side: NoticeSide;
}

interface Span { start: number; end: number }

const WORD_LEFT = '(?<![\\p{L}\\p{M}])';
const WORD_RIGHT = '(?![\\p{L}\\p{M}])';
const EN_SENDER = new RegExp(`${WORD_LEFT}(?:(?:the|The)\\s+)?(Petitioners?)${WORD_RIGHT}`, 'giu');
const EN_ADDRESSEE = new RegExp(`${WORD_LEFT}(?:(?:the|The)\\s+)?(Respondents?)${WORD_RIGHT}`, 'giu');
const HI_SENDER = new RegExp(`${WORD_LEFT}(याचीगण|याचियों|याची)${WORD_RIGHT}`, 'gu');
const HI_ADDRESSEE = new RegExp(`${WORD_LEFT}(प्रतिवादिनीगण|प्रतिवादिनियों|प्रतिवादिनी|प्रतिवादीगण|प्रतिवादियों|प्रतिवादी|प्रत्यर्थिनीगण|प्रत्यर्थिनियों|प्रत्यर्थिनी|प्रत्यर्थीगण|प्रत्यर्थियों|प्रत्यर्थी)${WORD_RIGHT}`, 'gu');
const PROFORMA_BEFORE = /(?:proforma|प्रपत्र|औपचारिक)\s+$/iu;
const QUOTED = /"[^"]*"|“[^”]*”|‘[^’]*’|(?<![\p{L}\p{M}])'[^']*'(?![\p{L}\p{M}])/gu;
const VERSUS = /(?<![\p{L}\p{M}])(?:v\.|vs\.?|versus|बनाम)(?![\p{L}\p{M}])/giu;
const TITLE_DELIMITER = /[,;:()[\]\n—–"“”‘’]/u;

/** Every quoted stretch of the text: straight or curly, single or double. */
const quotationSpans = (text: string): Span[] => {
  const spans: Span[] = [];
  QUOTED.lastIndex = 0;
  for (;;) {
    const match = QUOTED.exec(text);
    if (match === null) return spans;
    if (match[0].length === 0) { QUOTED.lastIndex += 1; continue; }
    spans.push({ start: match.index, end: match.index + match[0].length });
  }
};

/** The sentence that holds a position, as offsets into the text. */
const sentenceSpans = (text: string): Span[] => {
  const { starts } = sentenceBoundaries(text);
  return starts.map((start, at) => ({ start, end: starts[at + 1] ?? text.length }));
};

/** A court word allowed inside a case title, kept out of the change list. */
const CASE_TITLE_WORDS = new Set([
  'petitioner', 'petitioners', 'respondent', 'respondents',
  'याची', 'याचीगण', 'याचियों', 'प्रतिवादी', 'प्रतिवादीगण', 'प्रतिवादियों', 'प्रतिवादिनी', 'प्रतिवादिनियों',
  'प्रतिवादिनीगण', 'प्रत्यर्थी', 'प्रत्यर्थीगण', 'प्रत्यर्थियों', 'प्रत्यर्थिनी', 'प्रत्यर्थिनीगण', 'प्रत्यर्थिनियों',
]);
/** Words that end a case title even when they stand capitalised at the start of a sentence. */
const TITLE_STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'before', 'but', 'by', 'court', 'for', 'from', 'had', 'has',
  'have', 'he', 'honble', 'honourable', 'i', 'if', 'in', 'into', 'is', 'it', 'no', 'not', 'of', 'on', 'or',
  'over', 'said', 'she', 'that', 'the', 'these', 'they', 'this', 'those', 'to', 'under', 'upon', 'was',
  'we', 'were', 'when', 'while', 'with',
]);

const titleTokens = (text: string, from: number, to: number): { text: string; start: number; end: number }[] => {
  const out: { text: string; start: number; end: number }[] = [];
  const slice = text.slice(from, to);
  const pattern = /[\p{L}\p{M}][\p{L}\p{M}\p{N}]*/gu;
  for (;;) {
    const match = pattern.exec(slice);
    if (match === null) return out;
    out.push({ text: match[0], start: from + match.index, end: from + match.index + match[0].length });
  }
};

const isTitleWord = (word: string): boolean => CASE_TITLE_WORDS.has(word.toLowerCase())
  || (/^\p{Lu}/u.test(word) && !TITLE_STOP_WORDS.has(word.toLowerCase()));

/** The stretch of a case title around a v./versus/बनाम marker: only the words that belong to the title itself. */
const caseTitleSpans = (text: string, sentences: readonly Span[]): Span[] => {
  const spans: Span[] = [];
  VERSUS.lastIndex = 0;
  for (;;) {
    const match = VERSUS.exec(text);
    if (match === null) return spans;
    const sentence = sentences.find((one) => match.index >= one.start && match.index < one.end);
    if (sentence === undefined) continue;
    let leftBoundary = sentence.start;
    for (let at = match.index - 1; at >= sentence.start; at -= 1) {
      if (TITLE_DELIMITER.test(text.charAt(at))) { leftBoundary = at + 1; break; }
    }
    const left = titleTokens(text, leftBoundary, match.index);
    let start = match.index;
    for (let at = left.length - 1; at >= 0; at -= 1) {
      const token = left[at]!;
      if (isTitleWord(token.text)) { start = token.start; continue; }
      const next = left[at + 1];
      if (/^(?:the|a|an)$/iu.test(token.text) && next !== undefined && isTitleWord(next.text)) {
        start = token.start; continue;
      }
      break;
    }
    let rightBoundary = sentence.end;
    for (let at = match.index + match[0].length; at < sentence.end; at += 1) {
      if (TITLE_DELIMITER.test(text.charAt(at))) { rightBoundary = at; break; }
    }
    const right = titleTokens(text, match.index + match[0].length, rightBoundary);
    let end = match.index + match[0].length;
    for (let at = 0; at < right.length; at += 1) {
      const token = right[at]!;
      if (isTitleWord(token.text)) { end = token.end; continue; }
      const next = right[at + 1];
      if (/^(?:the|a|an)$/iu.test(token.text) && next !== undefined && isTitleWord(next.text)) {
        end = token.end; continue;
      }
      break;
    }
    spans.push({ start, end });
  }
};

const overlaps = (a: Span, b: Span): boolean => a.start < b.end && b.start < a.end;

const protectedSpans = (text: string): Span[] => {
  const sentences = sentenceSpans(text);
  return [...quotationSpans(text), ...caseTitleSpans(text, sentences)];
};

/** Every court word for a side in this text that stands outside a quotation and outside a case title. */
export const findNoticeSideWords = (text: string): NoticeSideWordHit[] => {
  if (typeof text !== 'string' || text.length === 0) return [];
  const protectedRanges = protectedSpans(text);
  const hits: NoticeSideWordHit[] = [];
  const scan = (pattern: RegExp, side: NoticeSide): void => {
    pattern.lastIndex = 0;
    for (;;) {
      const match = pattern.exec(text);
      if (match === null) break;
      if (match[0].length === 0) { pattern.lastIndex += 1; continue; }
      const start = match.index;
      const end = start + match[0].length;
      if (PROFORMA_BEFORE.test(text.slice(Math.max(0, start - 24), start))) continue;
      if (protectedRanges.some((range) => overlaps({ start, end }, range))) continue;
      hits.push({ start, end, text: match[0], side });
    }
  };
  scan(EN_SENDER, 'sender');
  scan(EN_ADDRESSEE, 'addressee');
  scan(HI_SENDER, 'sender');
  scan(HI_ADDRESSEE, 'addressee');
  return hits.sort((a, b) => a.start - b.start);
};

/** The word a hit is replaced with, keeping a capital first letter where the original had one. */
const wordForHit = (hit: NoticeSideWordHit, words: NoticeSideWords): string => {
  const raw = hit.side === 'sender' ? words.sender : words.addressee;
  if (words.hindi || raw === 'I') return raw;
  const upper = /^\p{Lu}/u.test(hit.text);
  return upper ? raw.charAt(0).toUpperCase() + raw.slice(1) : raw;
};

/** The word a possessive hit is replaced with: the addressee side's (your after the answer), my client's (or my) for the sender. */
const possessiveForHit = (hit: NoticeSideWordHit, words: NoticeSideWords): string => {
  if (words.hindi) {
    if (hit.side === 'addressee') return words.addressee === 'आप' ? 'आपका' : `${words.addressee} का`;
    return words.sender === 'मैं' ? 'मेरा' : `${words.sender} का`;
  }
  // A notice request sends the addressee side (the drawer / the addressee); only the after-answer preview says you.
  const raw = hit.side === 'sender' ? (words.sender === 'I' ? 'my' : `${words.sender}'s`)
    : (words.addressee === 'you' ? 'your' : `${words.addressee}'s`);
  const upper = /^\p{Lu}/u.test(hit.text);
  return upper ? raw.charAt(0).toUpperCase() + raw.slice(1) : raw;
};

interface Replacement { start: number; end: number; text: string }

/** The replacement spans for every hit, with the possessive and the Hindi join of मैं/आप with a following ने. */
const replacementsOf = (text: string, hits: readonly NoticeSideWordHit[], words: NoticeSideWords): Replacement[] => {
  const out: Replacement[] = [];
  for (const hit of hits) {
    const word = wordForHit(hit, words);
    let end = hit.end;
    let replaced = word;
    const possessive = /^['’]s?(?![\p{L}\p{M}])/u.exec(text.slice(hit.end));
    if (possessive !== null) {
      end = hit.end + possessive[0].length;
      replaced = possessiveForHit(hit, words);
    } else if (words.hindi && (word === 'मैं' || word === 'आप')) {
      const tail = /^\s+ने(?![\p{L}\p{M}])/u.exec(text.slice(hit.end));
      if (tail !== null) { end = hit.end + tail[0].length; replaced = `${word}ने`; }
    }
    out.push({ start: hit.start, end, text: replaced });
  }
  return out;
};

const applyReplacements = (text: string, spans: readonly Replacement[], from: number, to: number): string => {
  let out = '';
  let cursor = from;
  for (const span of spans) {
    if (span.start < from || span.end > to) continue;
    out += text.slice(cursor, span.start) + span.text;
    cursor = span.end;
  }
  return out + text.slice(cursor, to);
};

export interface NoticeSideWordChange {
  paragraphId: string;
  /** The sentence as it stands. */
  before: string;
  /** The same sentence after the replacement. */
  after: string;
}

export interface NoticeSideWordsPreview {
  /** Every changed sentence, so nothing is replaced without being shown first. */
  changes: NoticeSideWordChange[];
  /** The paragraphs as they would stand after the replacement; an untouched paragraph is byte for byte the same. */
  paragraphs: { id: string; text: string }[];
}

/** The preview and the replaced paragraphs of one notice body, changing only words outside quotations and case titles. */
export const previewNoticeSideWords = (
  paragraphs: readonly { id: string; text: string }[],
  words: NoticeSideWords,
): NoticeSideWordsPreview => {
  const changes: NoticeSideWordChange[] = [];
  const out = paragraphs.map((paragraph) => {
    const hits = findNoticeSideWords(paragraph.text);
    if (hits.length === 0) return { id: paragraph.id, text: paragraph.text };
    const spans = replacementsOf(paragraph.text, hits, words);
    let text = '';
    for (const sentence of sentenceSpans(paragraph.text)) {
      const before = paragraph.text.slice(sentence.start, sentence.end);
      const after = applyReplacements(paragraph.text, spans, sentence.start, sentence.end);
      if (after !== before) changes.push({ paragraphId: paragraph.id, before: before.trim(), after: after.trim() });
      text += after;
    }
    return { id: paragraph.id, text };
  });
  return { changes, paragraphs: out };
};

/** The party rows a notice request sends: sender and addressee, never the court words of a petition. */
export const noticeRequestParties = <T extends { role: string }>(parties: readonly T[]): T[] =>
  parties.map((party) => (party.role === 'petitioner' ? { ...party, role: 'sender' }
    : party.role === 'respondent' || party.role === 'proforma_respondent' ? { ...party, role: 'addressee' }
      : { ...party }));

/** The fixed line a notice request carries so the model names the sides as the notice does. */
export const noticeSideWordAnswer = (words: NoticeSideWords, docTypeId: string): { question: string; answer: string } => {
  if (words.hindi) {
    const drawer = docTypeId === 'notice_ni_138' ? ' (प्राप्तकर्ता)' : '';
    return { question: 'How this notice names the two sides',
      answer: `इस नोटिस में भेजने वाले पक्ष को "${words.sender}" और पाने वाले पक्ष को "${words.addresseeSide}"${drawer} कहें।` };
  }
  const drawer = docTypeId === 'notice_ni_138' ? ' (the addressee)' : '';
  return { question: 'How this notice names the two sides',
    answer: `In this notice call the side that sends it "${words.sender}" and the side that receives it "${words.addresseeSide}"${drawer}.` };
};

/** A context or carried line of a notice request with the court words written as the notice's own sides. */
export const noticeRequestText = (text: string, words: NoticeSideWords): string => {
  const hits = findNoticeSideWords(text);
  if (hits.length === 0) return text;
  const requestWords: NoticeSideWords = { ...words, addressee: words.addresseeSide };
  const spans = replacementsOf(text, hits, requestWords);
  return applyReplacements(text, spans, 0, text.length);
};
