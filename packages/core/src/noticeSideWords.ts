// The words a notice uses for the two sides that send and receive it, the finder that names court words still
// left in a drafted notice body, and the replacer that shows every changed sentence before anything is applied.
// A notice leaves the sender and reaches the addressee: its request and its body never say petitioner or respondent.
// Pure: no I/O, no clock, no ids. Never replaces inside a quotation or a case title.
import type { MatterBodyV1 } from './matter';
import { markRowWordsOwned } from './appRowTitles';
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
    let seenName = false;
    for (let at = 0; at < right.length; at += 1) {
      const token = right[at]!;
      const next = right[at + 1];
      // A role word after a party name closes the title: what follows is the sentence, not the name.
      if (CASE_TITLE_WORDS.has(token.text.toLowerCase()) && seenName) break;
      if (isTitleWord(token.text)) {
        end = token.end;
        if (!CASE_TITLE_WORDS.has(token.text.toLowerCase())) seenName = true;
        continue;
      }
      if (/^(?:the|a|an)$/iu.test(token.text) && next !== undefined && isTitleWord(next.text)
        && !(CASE_TITLE_WORDS.has(next.text.toLowerCase()) && seenName)) {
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

/** A common noun straight after a role word makes it the name of a body: the petitioner bank, not our side. */
const ATTRIBUTIVE_NOUNS = new Set([
  'bank', 'company', 'co', 'society', 'firm', 'trust', 'cooperative', 'corporation', 'institute', 'institution',
  'school', 'college', 'board', 'authority', 'state', 'government', 'department', 'union', 'association',
  'ltd', 'limited', 'pvt', 'private', 'committee', 'council', 'university',
  'बैंक', 'कंपनी', 'संस्था', 'फर्म', 'ट्रस्ट', 'निगम', 'विद्यालय', 'समिति', 'परिषद',
]);
/** A sentence that speaks of another matter or of what a court held is not about this notice's own two sides. */
const THIRD_PARTY_CUE = new RegExp([
  '\\b(?:in|of|from|by)\\s+(?:that|another|the said|the other|a different|an earlier|the earlier)\\s+'
  + '(?:case|suit|matter|proceeding|proceedings|petition|appeal|complaint)\\b',
  '\\b(?:another|a different|the other)\\s+(?:case|suit|matter)\\b',
  '\\bthe court(?: also)?\\s+(?:held|observed|found|noted|ruled|recorded)\\b',
  '(?:उस|किसी अन्य)\\s+(?:मामले|वाद|केस|याचिका|अपील)\\s+(?:में|की|का)',
  '(?:न्यायालय|अदालत)\\s+ने\\s+(?:कहा|पाया|अभिलिखित|अवलोकित)',
].join('|'), 'iu');
const NUMBERED_PARTY = /^\s*(?:No\.?|नं\.?|क्रमांक|संख्या)\s*[\d०-९]/iu;

/** Every court word for a side in this text that stands outside a quotation and outside a case title. */
export const findNoticeSideWords = (text: string): NoticeSideWordHit[] => {
  if (typeof text !== 'string' || text.length === 0) return [];
  const protectedRanges = protectedSpans(text);
  const sentences = sentenceSpans(text);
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
      const after = text.slice(end);
      if (NUMBERED_PARTY.test(after)) continue;
      const nextWord = /^\s+([\p{L}\p{M}]+)/u.exec(after);
      if (nextWord !== null && ATTRIBUTIVE_NOUNS.has(nextWord[1]!.toLowerCase())) continue;
      const sentence = sentences.find((one) => start >= one.start && start < one.end);
      if (sentence !== undefined && THIRD_PARTY_CUE.test(text.slice(sentence.start, sentence.end))) continue;
      hits.push({ start, end, text: match[0], side });
    }
  };
  scan(EN_SENDER, 'sender');
  scan(EN_ADDRESSEE, 'addressee');
  scan(HI_SENDER, 'sender');
  scan(HI_ADDRESSEE, 'addressee');
  return hits.sort((a, b) => a.start - b.start);
};

const PLURAL_HINDI = new Set([
  'याचीगण', 'याचियों', 'प्रतिवादीगण', 'प्रतिवादियों', 'प्रतिवादिनीगण', 'प्रतिवादिनियों',
  'प्रत्यर्थीगण', 'प्रत्यर्थियों', 'प्रत्यर्थिनीगण', 'प्रत्यर्थिनियों',
]);
const isPluralHit = (hit: NoticeSideWordHit): boolean => PLURAL_HINDI.has(hit.text.trim())
  || (hit.text.trim().split(/\s+/u).pop() ?? '').toLowerCase().endsWith('s');
/** The verb words that make a sender word the subject of its sentence; anything else makes it the object. */
const SUBJECT_VERBS = new Set([
  'am', 'is', 'are', 'was', 'were', 'have', 'has', 'had', 'do', 'does', 'did', 'shall', 'will', 'may', 'must',
  'owe', 'owes', 'owed', 'issued', 'sent', 'gave', 'paid', 'pays', 'pay', 'demanded', 'demands', 'served',
  'received', 'request', 'requests', 'state', 'states', 'submit', 'submits', 'say', 'says', 'call', 'calls',
  'inform', 'informs', 'confirm', 'confirms', 'undertake', 'undertakes', 'reserve', 'reserves', 'hereby',
  'sold', 'sells', 'purchased', 'advanced', 'drew', 'draw', 'draws', 'suffer', 'suffered', 'failed', 'fails',
]);
/** A Hindi postposition that needs an oblique pronoun form the notice's two words do not give. */
const HINDI_POSTPOSITIONS = new Set([
  'में', 'से', 'पर', 'का', 'की', 'के', 'तक', 'द्वारा', 'लिए', 'साथ', 'पास', 'बारे',
  'विरुद्ध', 'खिलाफ', 'ख़िलाफ़', 'तरफ', 'ओर', 'प्रति', 'बिना', 'अंदर', 'बाद', 'पहले',
]);
const HINDI_SENDER_VERB_TAIL = /^\s+ने(?![\\p{L}\\p{M}])/u;
const HINDI_OBJECT_TAIL = /^\s+को(?![\\p{L}\\p{M}])/u;

/** Whether the sender word is the subject or the object of its sentence, or neither can be told surely. */
const senderForm = (text: string, hit: NoticeSideWordHit, words: NoticeSideWords): 'subject' | 'object' | 'unsure' => {
  const next = /^\s+([\p{L}\p{M}]+)/u.exec(text.slice(hit.end));
  const nextWord = next === null ? null : next[1]!.toLowerCase();
  if (words.hindi) {
    if (nextWord === 'को') return 'object';
    if (nextWord === 'ने') return 'subject';
    if (nextWord === null || HINDI_POSTPOSITIONS.has(nextWord)) return 'unsure';
    // In Hindi an unmarked side word before a verb or another noun is the subject.
    return 'subject';
  }
  if (nextWord === null) {
    // At the end of a sentence it is the object only when a word stands before it in the same sentence;
    // on its own it can be either.
    const sentence = sentenceSpans(text).find((one) => hit.start >= one.start && hit.start < one.end);
    const before = text.slice(sentence?.start ?? 0, hit.start);
    return /[\p{L}\p{M}]/u.test(before) ? 'object' : 'unsure';
  }
  if (SUBJECT_VERBS.has(nextWord)) return 'subject';
  if (nextWord === 'and' || nextWord === 'or') return 'unsure';
  return 'object';
};

/** The word a hit is replaced with, keeping a capital first letter and the number and case of the original. */
const wordForHit = (text: string, hit: NoticeSideWordHit, words: NoticeSideWords): string | null => {
  const plural = isPluralHit(hit);
  let raw = hit.side === 'sender' ? words.sender : words.addressee;
  // The addressee is you or आप whatever its number; the sender changes with number and case. Where the
  // case form of the sender cannot be told surely, nothing is suggested and the word stands as it is.
  if (hit.side === 'sender') {
    if (words.hindi) {
      if (words.sender === 'मैं') {
        const form = senderForm(text, hit, words);
        if (form === 'unsure') return null;
        const subject = form === 'subject';
        raw = plural ? (subject ? 'हम' : 'हमें') : (subject ? 'मैं' : 'मुझे');
      }
    } else if (words.sender === 'I') {
      const form = senderForm(text, hit, words);
      if (form === 'unsure') return null;
      const subject = form === 'subject';
      raw = plural ? (subject ? 'we' : 'us') : (subject ? 'I' : 'me');
    } else if (plural) {
      raw = `${words.sender}s`;
    }
  }
  if (words.hindi || raw === 'I' || raw === 'me' || raw === 'we' || raw === 'us') {
    if (raw === 'I') return 'I';
    const upper = /^\p{Lu}/u.test(hit.text);
    return upper && /^[a-z]/u.test(raw) ? raw.charAt(0).toUpperCase() + raw.slice(1) : raw;
  }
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
    const word = wordForHit(text, hit, words);
    if (word === null) continue;
    let end = hit.end;
    let replaced = word;
    const possessive = /^['’]s?(?![\p{L}\p{M}])/u.exec(text.slice(hit.end));
    if (possessive !== null) {
      end = hit.end + possessive[0].length;
      replaced = possessiveForHit(hit, words);
    } else if (words.hindi && (word === 'मैं' || word === 'हम' || word === 'आप')) {
      const tail = HINDI_SENDER_VERB_TAIL.exec(text.slice(hit.end));
      if (tail !== null) { end = hit.end + tail[0].length; replaced = `${word}ने`; }
    } else if (words.hindi && (word === 'मुझे' || word === 'हमें')) {
      // The object pronoun carries its own postposition: हमें को becomes हमें, never हमें को.
      const tail = HINDI_OBJECT_TAIL.exec(text.slice(hit.end));
      if (tail !== null) end = hit.end + tail[0].length;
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

/** The party rows a notice request sends: sender and addressee; a proforma party keeps a role of its own. */
export const noticeRequestParties = <T extends { role: string }>(parties: readonly T[]): T[] =>
  parties.map((party) => (party.role === 'petitioner' ? { ...party, role: 'sender' }
    : party.role === 'respondent' ? { ...party, role: 'addressee' }
      : { ...party }));

/** The fixed line a notice request carries so the model names the sides as the notice does: first which side each
 *  word means where the material speaks of this matter, last the one plain ban for the two sides of this notice. */
export const noticeSideWordAnswer = (
  words: NoticeSideWords,
  docTypeId: string,
  newLayout = true,
): { question: string; answer: string } => {
  // An old draft (no paperLayout 2) keeps the wording it was written with, letter for letter.
  if (!newLayout) {
    if (words.hindi) {
      const drawer = docTypeId === 'notice_ni_138' ? ' (प्राप्तकर्ता)' : '';
      return markRowWordsOwned({ question: 'How this notice names the two sides',
        answer: `इस नोटिस में भेजने वाले पक्ष को "${words.sender}" और पाने वाले पक्ष को "${words.addresseeSide}"${drawer} कहें। `
          + 'जहाँ सामग्री इस मामले की बात करती है, वहाँ "याची" का अर्थ इस नोटिस को भेजने वाला पक्ष और "प्रतिवादी" का अर्थ इसे पाने वाला पक्ष है; किसी अन्य मामले की बात करती सामग्री में ये शब्द अपने ही अर्थ में रहेंगे।' }, true);
    }
    const drawer = docTypeId === 'notice_ni_138' ? ' (the addressee)' : '';
    return markRowWordsOwned({ question: 'How this notice names the two sides',
      answer: `In this notice call the side that sends it "${words.sender}" and the side that receives it "${words.addresseeSide}"${drawer}. `
        + 'Where the material speaks of this matter, "petitioner" means the side that sends this notice and "respondent" '
        + 'means the side that receives it; where the material speaks of any other matter, those words keep their own meaning.' }, true);
  }
  if (words.hindi) {
    const drawer = docTypeId === 'notice_ni_138' ? ' (प्राप्तकर्ता)' : '';
    return markRowWordsOwned({ question: 'How this notice names the two sides',
      answer: `पहले, जहाँ सामग्री इस मामले की बात करती है, वहाँ "याची" का अर्थ इस नोटिस को भेजने वाला पक्ष और "प्रतिवादी" का अर्थ इसे पाने वाला पक्ष है। `
        + `अंत में, इस नोटिस के दोनों पक्षों के लिए "याची" और "प्रतिवादी" कभी न लिखें, [[PARTY_n]] के साथ भी नहीं: भेजने वाले पक्ष के लिए "${words.sender}" और पाने वाले पक्ष के लिए "${words.addresseeSide}"${drawer} लिखें।` }, true);
  }
  const drawer = docTypeId === 'notice_ni_138' ? ' (the addressee)' : '';
  return markRowWordsOwned({ question: 'How this notice names the two sides',
    answer: 'First, where the material speaks of this matter, "petitioner" means the side that sends this notice and "respondent" means the side that receives it. '
      + `Last, for the two sides of this notice never write "petitioner" or "respondent", not even beside a [[PARTY_n]] token: write "${words.sender}" for the side that sends it and "${words.addresseeSide}"${drawer} for the side that receives it.` }, true);
};

/**
 * The words a notice request itself uses for its two sides, in both languages, with their inflected forms. A name
 * that is exactly one of these words is the notice's own wording and is never hidden as a person name; a longer name
 * that merely contains one of them is still hidden.
 */
export const NOTICE_SIDE_WORDING: readonly string[] = [
  'my client', 'my clients', 'I', 'me', 'we', 'us', 'you', 'the drawer', 'the addressee',
  'मेरे मुवक्किल', 'मैं', 'मैंने', 'हम', 'हमने', 'हमें', 'आप', 'आपने', 'आपका', 'मेरा',
  'चेक जारी करने वाला', 'प्राप्तकर्ता',
];
export const isNoticeWordingWord = (text: string): boolean => {
  const key = text.trim().replace(/\s+/gu, ' ').toLowerCase();
  return NOTICE_SIDE_WORDING.some((word) => word.toLowerCase() === key);
};
/** How the fixed wording line of a notice request opens, in English and in Hindi. */
export const NOTICE_WORDING_LEADS: readonly string[] = [
  'First, where the material speaks of this matter',
  'पहले, जहाँ सामग्री इस मामले की बात करती है',
];
/** The app's own wording line for a notice request, which the model must read exactly as written. */
export const isNoticeWordingLine = (text: string): boolean =>
  NOTICE_WORDING_LEADS.some((lead) => text.startsWith(lead));

export interface NoticeCourtWordHit {
  start: number;
  end: number;
  /** The words as they stand in the text, whitespace as written. */
  text: string;
}

// The rule table: each row finds words a notice must not say to a court, and how the row is read.
//  always   - warns wherever it stands outside a quotation and a case title.
//  court    - the Hon'ble Court (any form of the word); warns unless the word stands beside a court spoken of
//             (held, observed, ordered, its order, another matter by it, a complaint or proceeding before it, a
//             place or rank that names it), or the word is "this Hon'ble Court", which always warns.
//  courtesy - "may be pleased to"; warns beside a court in the sentence, passes a courtesy with no court in it.
interface CourtWordRule {
  pattern: RegExp;
  read: 'always' | 'court' | 'courtesy';
}
const COURT_WORD_RULES: readonly CourtWordRule[] = [
  { read: 'court', pattern: /(?<![\p{L}\p{M}])(?:(this|the)\s+)?hon(?:['’]?ble|ourable|\.)\.?\s+court(?![\p{L}\p{M}])/giu },
  { read: 'court', pattern: /(?:(इस)\s+)?माननीय\s+(?:न्यायालय|अदालत)/gu },
  { read: 'courtesy', pattern: /(?<![\p{L}\p{M}])may\s+be\s+pleased\s+to(?![\p{L}\p{M}])/giu },
  { read: 'always', pattern: /(?<![\p{L}\p{M}])most\s+respectfully\s+(?:prayed|submitted)(?![\p{L}\p{M}])/giu },
  { read: 'always', pattern: /(?<=we\s+respectfully\s+(?:ask|request)\s+)(?:this\s+|the\s+)?(?:hon(?:['’]?ble|ourable|\.)\.?\s+)?court(?:\s+(?:at|of)\s+(?:the\s+)?\p{Lu}[\p{L}\p{M}]*)?(?=\s+to\s+(?:grant|pass|order|direct)\b)/giu },
  { read: 'always', pattern: /(?<=हम\s)न्यायालय(?=\s+से\s+[^।.;]{0,80}?(?:का\s+)?(?:अनुरोध|प्रार्थना)\s+करते\s+हैं)/gu },
  { read: 'always', pattern: /(?<![\p{L}\p{M}])my\s+lord(?![\p{L}\p{M}])/giu },
  { read: 'always', pattern: /सादर\s+प्रार्थना/gu },
];

// Words beside a court word that mark the court as spoken of, never prayed to.
const SPOKEN_AFTER: readonly RegExp[] = [
  /^\s*(?:(?:has|had|also)\s+)*(?:held|holds|observed|ruled|laid\s+down|noted|found|recorded|ordered|decided)\b/iu,
  /^\s*['’]s\s+(?:order|orders|judgment|judgement|observation|observations|direction|directions|decree)/iu,
  /^\s*ने\s+(?:कहा|माना|अभिनिर्धारित|विचार|टिप्पणी|अवलोकन|निर्णय)/u,
  /^\s*(?:का|के)\s+(?:आदेश|निर्णय|फैसला|फैसले|आदेशों|टिप्पणी)/u,
  /^\s*में\s+[^।.;]{0,40}?(?:दाखिल|दायर)/u,
];
const SPOKEN_BEFORE: readonly RegExp[] = [
  /\b(?:held|holds|observed|ruled|laid\s+down|noted|found|recorded|ordered|decided|passed)\s+by\s+(?:the\s+)?$/iu,
  /\b(?:order|orders|judgment|judgement|observations?|directions?|decree)\s+of\s+(?:the\s+)?$/iu,
  /\b(?:move|moves|moving|approach|approaches|approaching|appear|appears|appearing|complain|complains|complaining|file|files|filing|institute|instituting|lodge|lodging|lodged)\b[^.;]{0,60}?\b(?:before|to|in|at|against)\s+(?:the\s+)?$/iu,
  /\b(?:move|moves|approach|approaches|appear|appears|complain|complains|file|files|institute|lodge)\s+(?:the\s+)?$/iu,
  /\b(?:proceedings?|complaint|case|suit|petition|application|matter)\b[^.;]{0,30}\b(?:in\s+or\s+before|before|in|pending\s+before|filed\s+before)\s+(?:the\s+)?$/iu,
  /\banother\s+(?:matter|case|suit|proceedings?|complaint)\b[^.;]*\bby\s+(?:the\s+)?$/iu,
];
const SPOKEN_BY_PLACE_OR_RANK = /^\s+(?:at|of)\s+(?:the\s+)?\p{Lu}/u;
const COURT_IN_SENTENCE = /\bcourt\b|न्यायालय|अदालत/iu;
const COURTESY_AFTER = /^\s+(?:know|note|learn|hear)\b/iu;
const FORCED_COURT = /^\s*(?:this|इस)(?:\s|$)/iu;

const spokenOfCourt = (before: string, after: string): boolean =>
  SPOKEN_AFTER.some((one) => one.test(after)) || SPOKEN_BEFORE.some((one) => one.test(before))
  || SPOKEN_BY_PLACE_OR_RANK.test(after);

/** Every word that speaks to a court in a notice body, outside a quotation and outside a case title. */
export const findNoticeCourtWords = (text: string): NoticeCourtWordHit[] => {
  if (typeof text !== 'string' || text.length === 0) return [];
  const protectedRanges = protectedSpans(text);
  const sentences = sentenceSpans(text);
  const hits: NoticeCourtWordHit[] = [];
  for (const rule of COURT_WORD_RULES) {
    const pattern = rule.pattern;
    pattern.lastIndex = 0;
    for (;;) {
      const match = pattern.exec(text);
      if (match === null) break;
      if (match[0].length === 0) { pattern.lastIndex += 1; continue; }
      const start = match.index;
      const end = start + match[0].length;
      if (protectedRanges.some((range) => overlaps({ start, end }, range))) continue;
      const sentence = sentences.find((one) => one.start <= start && start < one.end);
      if (sentence !== undefined) {
        const before = text.slice(sentence.start, start);
        const after = text.slice(end, sentence.end);
        const whole = text.slice(sentence.start, sentence.end);
        if (rule.read === 'court' && !FORCED_COURT.test(match[0]) && spokenOfCourt(before, after)) continue;
        if (rule.read === 'courtesy' && (COURTESY_AFTER.test(after) || !COURT_IN_SENTENCE.test(whole))) continue;
      }
      hits.push({ start, end, text: match[0].replace(/\s+/gu, ' ') });
    }
  }
  // One word found by two rows (a direct request that names the Hon'ble Court) is one hit.
  const kept: NoticeCourtWordHit[] = [];
  for (const hit of hits.sort((a, b) => a.start - b.start)) {
    if (!kept.some((one) => overlaps(hit, one))) kept.push(hit);
  }
  return kept;
};
