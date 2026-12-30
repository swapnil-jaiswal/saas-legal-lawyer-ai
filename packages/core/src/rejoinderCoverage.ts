// Which paragraphs of the counter affidavit the confirmed facts answer, and which of them the rejoinder handles.
// Read from the advocate's own fact text: a fact that names a paragraph of the counter affidavit answers it, and a
// drafted paragraph answers it when it rests on that fact or names the same paragraph. Pure data, no I/O.
import type { LeftOutReason, MatterBodyV1, Paragraph, SectionId } from './matter';
import { revisionInForce } from './sections';
import { paragraphPrints } from './paragraphPrints';

const foldDigits = (text: string): string => text.normalize('NFC')
  .replace(/[\u0966-\u096F]/g, (digit) => String(digit.charCodeAt(0) - 0x0966));

const NUM = '\\d{1,3}';
const JOIN = '(?:\\s*(?:,|;|and|&|to|through|-|–|—|और|एवं|तथा)\\s*|\\s+(?:and|to|through|&|और|एवं|तथा|व|से)\\s+)';
const LIST = `(${NUM}(?:${JOIN}${NUM})*)`;
const RANGE = /^(\d{1,3})\s*(?:to|through|till|-|–|—|से)\s*(\d{1,3})$/i;
// A range wider than this many numbers is not read, so a careless "1 to 1000" never floods the list.
const MAX_RANGE = 300;
const PARA_WORD = '(?:paras?\\.?|paragraphs?|पैराग्राफ(?:ों)?|पैरा(?:-?वार)?|प्रस्तर(?:ों)?|अनुच्छेद(?:ों)?)';
const NUMBER_WORD = '(?:(?:numbers?|nos?)\\.?\\s*|संख्या\\s*)?';
// An edge that holds beside Devanagari as well as Latin: a letter or digit on either side means the middle of a word.
const EDGE_BEFORE = '(?<![\\p{L}\\p{N}])';
const EDGE_AFTER = '(?![\\p{L}\\p{N}])';
const COUNTER = '(?:counter(?:[\\s-]+affidavit)?|(?:प्रति|जवाबी|प्रत्युत्तर)[\\s-]*शपथ[\\s-]*पत्र)';
const PRELIMINARY = '(?:preliminary\\s+submissions?|प्रारंभिक\\s+(?:प्रस्तुतियाँ|प्रस्तुतियां|प्रस्तुतीयाँ|प्रस्तुतियों|बातें|बातों))';

/** The paragraph numbers a written list names: "4, 6 and 8", "4 to 6", "4, 6 और 8". */
const parseList = (list: string): number[] => {
  const out: number[] = [];
  for (const part of list.split(/\s*(?:,|;|\band\b|&|और|एवं|तथा|व)\s*/i).map((one) => one.trim())) {
    if (part === '') continue;
    const range = RANGE.exec(part);
    if (range !== null) {
      const lo = Number(range[1]);
      const hi = Number(range[2]);
      if (Number.isSafeInteger(lo) && Number.isSafeInteger(hi) && hi >= lo && hi - lo <= MAX_RANGE) {
        for (let n = lo; n <= hi; n += 1) out.push(n);
      }
      continue;
    }
    const single = /^(\d{1,3})$/.exec(part);
    if (single !== null) out.push(Number(single[1]));
  }
  return out.filter((n) => n >= 1);
};

const patternOf = (object: string): RegExp[] => [
  // "paragraph 8 of the counter affidavit", "paras 4, 6 and 8 of the counter", in English and Hindi.
  new RegExp(`${EDGE_BEFORE}${PARA_WORD}\\.?\\s*${NUMBER_WORD}${LIST}\\s*(?:of|in|का|के|की)\\s+(?:the\\s+)?(?:(?:respondents?|opposite\\s+part(?:y|ies)(?:['’]s)?)\\s+)?${object}${EDGE_AFTER}`, 'giu'),
  // "counter affidavit paragraph 8", "counter para 8", "counter affidavit's para 8", "प्रति शपथपत्र का पैरा 8".
  new RegExp(`${EDGE_BEFORE}${object}(?:['’]s)?\\s*(?:,|:|-)?\\s*(?:का|के|की|में)?\\s*(?:at\\s+)?${PARA_WORD}\\.?\\s*${NUMBER_WORD}${LIST}${EDGE_AFTER}`, 'giu'),
  // "the 4th paragraph of the counter affidavit".
  new RegExp(`${EDGE_BEFORE}(?:the\\s+)?(\\d{1,3})(?:st|nd|rd|th)\\s+${PARA_WORD}\\.?\\s*(?:of|in|का|के|की)\\s+(?:the\\s+)?(?:(?:respondents?|opposite\\s+part(?:y|ies)(?:['’]s)?)\\s+)?${object}${EDGE_AFTER}`, 'giu'),
];

const COUNTER_PATTERNS = patternOf(COUNTER);
const PRELIMINARY_PATTERNS = patternOf(PRELIMINARY);

const numbersIn = (text: string, patterns: readonly RegExp[]): number[] => {
  const folded = foldDigits(text);
  const found: number[] = [];
  for (const pattern of patterns) {
    for (const match of folded.matchAll(pattern)) {
      for (const n of parseList(match[1] ?? '')) if (!found.includes(n)) found.push(n);
    }
  }
  return found.sort((a, b) => a - b);
};

/** The paragraphs of the counter affidavit a fact text says it answers, in English or Hindi. */
export const counterParagraphsInFact = (text: string): number[] => numbersIn(text, COUNTER_PATTERNS);

/** The paragraphs of the counter affidavit's preliminary submissions a fact text says it answers. */
export const preliminaryParagraphsInFact = (text: string): number[] => numbersIn(text, PRELIMINARY_PATTERNS);

/** One confirmed fact and the counter paragraphs its words answer. */
export interface CounterFact { readonly factId: string; readonly paragraphs: readonly number[] }

/** The confirmed facts whose own words name a counter paragraph. */
export const counterFactsOf = (m: MatterBodyV1): CounterFact[] =>
  m.facts
    .filter((fact) => fact.status === 'confirmed')
    .map((fact) => ({ factId: fact.id, paragraphs: counterParagraphsInFact(fact.text) }))
    .filter((fact) => fact.paragraphs.length > 0);

/** True when a confirmed fact names a paragraph of the preliminary submissions, so there is something to answer. */
export const hasPreliminaryToAnswer = (m: MatterBodyV1): boolean =>
  m.facts.some((fact) => fact.status === 'confirmed' && preliminaryParagraphsInFact(fact.text).length > 0);

// A fact whose own words speak of the preliminary submissions, numbered or not.
const PRELIMINARY_WORD = new RegExp(PRELIMINARY, 'iu');

/** True when any confirmed fact speaks of the preliminary submissions at all, numbered or not. */
export const preliminaryMentionedInFacts = (m: MatterBodyV1): boolean =>
  m.facts.some((fact) => fact.status === 'confirmed' && PRELIMINARY_WORD.test(fact.text));

const printedParagraphs = (m: MatterBodyV1, sectionId: SectionId): Paragraph[] =>
  (revisionInForce(m.sections[sectionId])?.paragraphs ?? []).filter(paragraphPrints);

/** Every paragraph the rejoinder currently prints, across its two narrative sections. */
const rejoinderParagraphs = (m: MatterBodyV1): Paragraph[] => [
  ...printedParagraphs(m, 'rejoinder_preliminary'),
  ...printedParagraphs(m, 'rejoinder_para_wise'),
];

/** One drafted paragraph the checks left out, its words and the code that says why. */
export interface LeftOutParagraph { readonly text: string; readonly reason: LeftOutReason }

const DROPPED_WORDS = /left out: "([\s\S]*)"\. (?:It gave|It relied|It used|Please amend)/;
const DROPPED_CITATION = /authorities list: ([\s\S]+?)\. Add it to the list/;
const DROPPED_MARKER = /could not be checked: ([\s\S]+?)\. Add the authority/;

/**
 * The words the checks left out of one section, read back from the open questions they raised, so a card can say
 * what was dropped and why instead of dropping it in silence. A dropped paragraph is read whole, quotes and all;
 * a dropped citation is named by its own words.
 */
export const leftOutParagraphs = (m: MatterBodyV1, sectionId: SectionId): LeftOutParagraph[] => {
  const out: LeftOutParagraph[] = [];
  for (const question of m.questions) {
    if (question.sectionId !== sectionId || question.status !== 'open') continue;
    if (question.origin !== 'grounding' && question.origin !== 'citation') continue;
    if (question.leftOutReason === undefined) continue;
    const said = question.leftOutReason === 'citation_not_listed' ? DROPPED_CITATION.exec(question.text)
      : question.leftOutReason === 'citation_marker' ? DROPPED_MARKER.exec(question.text)
        : DROPPED_WORDS.exec(question.text);
    out.push({ text: said?.[1] ?? '', reason: question.leftOutReason });
  }
  return out;
};

/**
 * The counter paragraphs that a confirmed fact answers and that the drafted rejoinder leaves unanswered. A counter
 * paragraph counts as answered only when a printed rejoinder paragraph names that very number (also inside a list
 * or a range), or when a para-wise paragraph rests on a fact whose own words name that one number alone. Empty
 * until the rejoinder holds a draft, so a section not yet drafted is never called unanswered.
 */
export const unansweredCounterParas = (m: MatterBodyV1): number[] => {
  if (m.docTypeId !== 'writ_rejoinder_affidavit') return [];
  const draft = rejoinderParagraphs(m);
  if (draft.length === 0) return [];
  const paraWiseFacts = new Set(printedParagraphs(m, 'rejoinder_para_wise').flatMap((paragraph) => paragraph.factIds));
  const named = new Set(draft.flatMap((paragraph) => counterParagraphsInFact(paragraph.text)));
  const missing = new Set<number>();
  for (const fact of counterFactsOf(m)) {
    for (const n of fact.paragraphs) {
      const restsOnItsOwnFact = fact.paragraphs.length === 1 && paraWiseFacts.has(fact.factId);
      if (!restsOnItsOwnFact && !named.has(n)) missing.add(n);
    }
  }
  return [...missing].sort((a, b) => a - b);
};
