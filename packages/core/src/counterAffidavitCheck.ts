// The counter affidavit numbers its preliminary submissions and para-wise reply in one continuous run, so an older
// typed verification can name paragraph numbers that no longer match the file. This reader warns, never blocks,
// and never changes the typed text. It reads Latin and Devanagari digits, the usual paragraph words and the
// ranges written with "to", "-" and "and". When it cannot be sure that a number belongs to a paragraph of this
// document, it says nothing. The rejoinder affidavit uses the same reader: there the counter affidavit is another
// document, so "paragraph 5 of the counter affidavit" is never checked against the rejoinder's own numbers.
import type { MatterBodyV1 } from './matter';
import type { CourtTemplateV1 } from './courtFormat';
import { paragraphLabels } from './paragraphLabels';
import { revisionInForce } from './sections';
import { asRead, asciiDigits } from './printedTexts';
import { hasVisibleText } from './visibleText';

const PRELIMINARY = 'preliminary';
const PARA_WISE = 'para_wise';
const VERIFICATION = 'verification';

// The section keys and titles of each type this reader checks. The words after and before a paragraph number name
// another document only where a type needs them: a rejoinder's "paragraph 5 of the counter affidavit".
interface CheckedDocument {
  readonly preliminaryKey: string;
  readonly paraWiseKey: string;
  readonly preliminaryTitle: string;
  readonly paraWiseTitle: string;
  readonly otherAfter: RegExp | null;
  readonly otherBefore: RegExp | null;
  // Words that name this very document. They win over the other document's words.
  readonly ownAfter: RegExp | null;
  readonly ownBefore: RegExp | null;
  // Another paper's or person's verification, worded for this document's own side.
  readonly otherVerification: RegExp;
}
const COUNTER_AFTER = /^\s*(?:(?:of|in|under|from)\s+(?:the\s+)?(?:(?:said|aforesaid)\s+)?(?:(?:respondents?|opposite\s+part(?:y|ies))(?:['’]s?)?\s+)?|(?:के|की|का|में|से)\s+)?(?:counter(?:[\s-]+affidavits?)?|(?:प्रति|जवाबी)[\s-]*शपथ[\s-]*पत्र)(?![a-z])/i;
const COUNTER_BEFORE = /(?:\bcounter(?:[\s-]+affidavits?(?:['’]s?)?)?|(?:प्रति|जवाबी)[\s-]*शपथ[\s-]*पत्र)\s*(?:of|in|under|from|के|की|का|में|से)?[\s,:-]*$/i;
// "of this rejoinder (affidavit)", "of the present rejoinder" and the like, after the numbers.
const OWN_AFTER = /^\s*(?:of|in)\s+(?:this|the\s+(?:present|instant))\s+(?:rejoinder(?:\s*\(\s*affidavit\s*\))?|affidavit)(?![a-z])/i;
// "इस प्रत्युत्तर (शपथपत्र) के", "इस शपथपत्र में" and the like, before the paragraph word.
const OWN_BEFORE = /इस\s+(?:प्रत्युत्तर(?:\s*\(?\s*शपथपत्र\s*\)?)?|शपथपत्र)\s*(?:के|में)\s*[:,:-]?\s*$/;
// Another paper's or person's verification, named on either side of the word: "the verification of the petitioner",
// "the petitioner's verification", "प्रति शपथ पत्र के सत्यापन". Each document lists the papers and persons that are
// other to it, so words naming this paper or its deponent ("counter affidavit" and "respondent" in a counter
// affidavit, "petitioner" in a rejoinder) are still checked against this paper's own verification.
const VERIFIER_END = String.raw`(?![a-z\u0900-\u097F])`;
const OTHER_PAPERS = String.raw`writ\s+petitions?|plaints?|complaints?|suits?|written\s+statements?|(?:रिट\s+)?याचिका(?:ओं)?`;
const COUNTER_OTHER_VERIFIER = String.raw`petition(?:er|ers)?|opposite\s+part(?:y|ies)|${OTHER_PAPERS}|याचिकाकर्ता(?:ओं)?`;
const REJOINDER_OTHER_VERIFIER = String.raw`counter(?:[\s-]+affidavits?)?|respondents?|opposite\s+part(?:y|ies)|${OTHER_PAPERS}|प्रतिवाद(?:ी|ियों)|(?:प्रति|जवाबी|काउंटर)\s*शपथ\s*पत्र`;
const buildOtherVerification = (verifier: string): RegExp => new RegExp(
  String.raw`(?:^\s+(?:(?:of|for|by|in|from)\s+|(?:filed|signed|sworn|made|given|submitted|verified)\s+(?:with|by|in|of|before)\s+)(?:the\s+)?(?:(?:said|aforesaid)\s+)?(?:${verifier})${VERIFIER_END}`
  + String.raw`|(?<!this\s+)(?<!present\s+)(?:the\s+)?(?:${verifier})${VERIFIER_END}(?:['’]s)?\s*(?:के|का|की|में|से)?\s*[:,:-]?\s*$)`,
  'i');
const CHECKED: ReadonlyMap<string, CheckedDocument> = new Map([
  ['counter_affidavit', {
    preliminaryKey: 'preliminary_submissions',
    paraWiseKey: 'para_wise_reply',
    preliminaryTitle: 'Preliminary submissions',
    paraWiseTitle: 'Para-wise reply to the writ petition',
    otherAfter: null,
    otherBefore: null,
    ownAfter: null,
    ownBefore: null,
    otherVerification: buildOtherVerification(COUNTER_OTHER_VERIFIER),
  }],
  ['writ_rejoinder_affidavit', {
    preliminaryKey: 'rejoinder_preliminary',
    paraWiseKey: 'rejoinder_para_wise',
    preliminaryTitle: 'Reply to the preliminary submissions',
    paraWiseTitle: 'Para-wise reply to the counter affidavit',
    otherAfter: COUNTER_AFTER,
    otherBefore: COUNTER_BEFORE,
    ownAfter: OWN_AFTER,
    ownBefore: OWN_BEFORE,
    otherVerification: buildOtherVerification(REJOINDER_OTHER_VERIFIER),
  }],
]);

const KEYWORD = /(?:paragraphs?|paras?\.?|पैराग्रा(?:फ[\u093C]?|\u095E)|पैरा(?:-?वार)?|प्रस्तर(?:ों)?|अनुच्छेद(?:ों)?)(?![a-z])/gi;
const NUMBER_AT = /^(\d{1,9})(?!\d)/;
const RANGE_SEP = /^\s*(?:to|through|up\s*to|till|से|लगायत|लगाय|–|—|-)\s*/i;
const LIST_SEP = /^\s*(?:,\s*(?:(?:and|&|और|एवं|तथा|व)\s+)?|;|and|&|और|एवं|तथा|व(?![\u0900-\u097F]))\s*/i;
// After "and", "to" and the like a number may begin something else: a year, a date, a count of days or persons.
const NO_PARAGRAPH_AFTER = new RegExp(String.raw`^(?:[./-]\d{1,2}[./-]\d|\s*(?:years?|months?|weeks?|days?|hours?|witness(?:es)?|persons?|people|acres?)\b`
  + String.raw`|\s*(?:jan|feb|mar|apr|may|june?|july?|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+\d{4}`
  + String.raw`|\s*(?:वर्ष(?:ों)?|माह|महीन(?:ा|े|ों)|सप्ताह(?:ों)?|दिन(?:ों)?|बजे|गवाह(?:ों)?|साक्षी|साक्षियों|व्यक्ति(?:यों)?|लोग(?:ों)?|रुपय(?:े|ों)|रुपए`
  + String.raw`|जनवरी|फरवरी|फ़रवरी|मार्च|अप्रैल|अप्रेल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|अक्तूबर|नवंबर|नवम्बर|दिसंबर|दिसम्बर)(?![\p{L}\p{M}]))`, 'iu');
const laterNumber = (text: string): RegExpExecArray | null => {
  const found = NUMBER_AT.exec(text);
  if (found === null || /^(?:19|20)\d{2}$/.test(found[1] ?? '')) return null;
  return NO_PARAGRAPH_AFTER.test(text.slice(found[0].length)) ? null : found;
};
const SKIP_WORDS = /^\s*(?:[.:-]\s*)?(?:nos?\.?|no\.?|क्रमांक|संख्या|सं\.)?\s*/i;
// A number of an Act, rule, order, section, annexure or another pleading is not a paragraph number of this document.
const OTHER_THING = /^\s*(?:of|in|under|from)\s+(?:the\s+)?(?:[^.;:\n]{0,60}?\s+)?(?:act|code|rules?|orders?|sections?|articles?|schedule|annexures?|notices?|writ\s+petitions?|petitions?|plaints?|complaints?|suits?|written\s+statements?|judgments?|(?:रिट\s+)?याचिका|वाद\s*पत्र|परिवाद|आदेश|निर्णय|नोटिस)(?![a-z])/i;
const OTHER_DOCUMENT_BEFORE = /(?:\b(?:notices?|writ\s+petitions?|petitions?|plaints?|complaints?|suits?|written\s+statements?|orders?|judgments?)\b|(?:रिट\s+)?याचिका|वाद\s*पत्र|परिवाद|आदेश|निर्णय|नोटिस|अभ्यावेदन|(?<!इस\s+)प्रतिवेदन)\s*(?:of|in|under|from|के|की|का|में|से)?[\s,:-]*$/i;
// "paragraph 11 of the representation", "of the said report": the paragraph of a paper named right after the number.
const OTHER_PAPER = /^\s*(?:of|in)\s+(?:(?:the|a|an|his|her|their|said|aforesaid|aforementioned)\s+){0,3}(?:representation|letter|report|decision)(?![a-z])/i;
// "the reply" alone may be the whole counter affidavit, and not only its para-wise part, so it names no part.
const BARE_REPLY = /^\s*(?:of|in|from)\s+(?:the\s+)?reply\b/i;
// The verification keeps its own run, starting at 1, so "paragraph 2 of the verification" is not a narrative number.
const VERIFICATION_AFTER = /^\s*(?:(?:of|in|from)\s+(?:(?:the|this|said|aforesaid)\s+)?verification\b|(?:इस\s+|उक्त\s+)?सत्यापन\s*(?:का|की|के|में|से))/i;
// The verification named before the paragraph word: "the verification paragraph 2", "सत्यापन के पैरा 2".
const VERIFICATION_BEFORE = /(?:\bverification|सत्यापन)\s*(?:के|का|की|में|से)?\s*[:,:-]?\s*$/i;
const DATE_THING = /^\s*(?:dated|on|w\.e\.f\.?|अंकित|दिनांक)\b/i;
const PRELIMINARY_AFTER = /^\s*(?:of|in|from)\s+(?:the\s+)?(?:preliminary\s+submissions?|प्रारंभिक\s+(?:बातें|बातों|प्रस्तुतियाँ|प्रस्तुतियों|प्रस्तुति))\b/i;
const PARAWISE_AFTER = /^\s*(?:of|in|from)\s+(?:the\s+)?(?:para[\s-]?wise(?:\s+reply)?|parawise\s+reply|पैरा[\s-]?वार\s+(?:उत्तर|जवाब))\b/i;
const PRELIMINARY_BEFORE = /(?:preliminary\s+submissions?|प्रारंभिक\s+(?:बातें|बातों|प्रस्तुतियाँ|प्रस्तुतियों|प्रस्तुति))\s*(?:के|का|की|में|से)?\s*[:,:-]?\s*$/i;
const PARAWISE_BEFORE = /(?:para[\s-]?wise(?:\s+reply)?|पैरा[\s-]?वार\s+(?:उत्तर|जवाब))\s*(?:के|का|की|में|से)?\s*[:,:-]?\s*$/i;

interface Span { readonly lo: number; readonly hi: number }

// The numbers the file prints for the non-blank paragraphs of a section, in order.
const printedNumbers = (m: MatterBodyV1, key: string, labels: ReadonlyMap<string, string>): number[] => {
  const revision = revisionInForce(m.sections[key]);
  if (revision === null) return [];
  const out: number[] = [];
  for (const paragraph of revision.paragraphs) {
    if (!hasVisibleText(paragraph.text)) continue;
    const label = labels.get(paragraph.id);
    if (label === undefined) continue;
    const value = Number(asciiDigits(label));
    if (Number.isSafeInteger(value) && value > 0) out.push(value);
  }
  return out;
};

// A contiguous run covers [lo, hi] when every number in it is printed.
const covers = (numbers: readonly number[], span: Span): boolean => {
  if (numbers.length === 0) return false;
  const set = new Set(numbers);
  return set.has(span.lo) && set.has(span.hi)
    && [...set].filter((value) => value >= span.lo && value <= span.hi).length === span.hi - span.lo + 1;
};

const rangeText = (numbers: readonly number[]): string => {
  if (numbers.length === 0) return 'none';
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const parts: string[] = [];
  let at = 0;
  while (at < sorted.length) {
    let end = at;
    while (end + 1 < sorted.length && sorted[end + 1] === (sorted[end] ?? 0) + 1) end += 1;
    const from = sorted[at]!;
    const to = sorted[end]!;
    parts.push(from === to ? String(from) : `${String(from)}-${String(to)}`);
    at = end + 1;
  }
  return parts.join(', ');
};

// One mention after a paragraph word: its numbers and, where the text says so, the part they name.
interface Mention { readonly spans: readonly Span[]; readonly part: string | null }

const parseAfter = (rest: string, before: string, checked: CheckedDocument): Mention | null => {
  let cursor = SKIP_WORDS.exec(rest)?.[0].length ?? 0;
  const spans: Span[] = [];
  let part: string | null = null;
  for (let guard = 0; guard < 64; guard += 1) {
    const found = NUMBER_AT.exec(rest.slice(cursor));
    if (found === null) break;
    const first = Number(found[1]);
    if (!Number.isSafeInteger(first) || first < 1) break;
    cursor += found[0].length;
    let span: Span = { lo: first, hi: first };
    const range = RANGE_SEP.exec(rest.slice(cursor));
    if (range !== null) {
      const second = laterNumber(rest.slice(cursor + range[0].length));
      if (second !== null) {
        const other = Number(second[1]);
        if (Number.isSafeInteger(other) && other >= 1) {
          span = { lo: Math.min(first, other), hi: Math.max(first, other) };
          cursor += range[0].length + second[0].length;
        }
      }
    }
    spans.push(span);
    const sep = LIST_SEP.exec(rest.slice(cursor));
    if (sep === null) break;
    const next = laterNumber(rest.slice(cursor + sep[0].length));
    if (next === null) break;
    cursor += sep[0].length;
  }
  if (spans.length === 0) return null;
  const after = rest.slice(cursor, cursor + 120);
  if (OTHER_THING.test(after) || OTHER_PAPER.test(after) || OTHER_DOCUMENT_BEFORE.test(before) || DATE_THING.test(after)) return null;
  // "I have read the counter affidavit, paragraphs 1 to 40 of this rejoinder": the numbers are this paper's own.
  const ownPaper = checked.ownAfter?.test(after) === true || checked.ownBefore?.test(before) === true;
  if (!ownPaper && (checked.otherAfter?.test(after) === true || checked.otherBefore?.test(before) === true)) return null;
  if (PARAWISE_AFTER.test(after) || PARAWISE_BEFORE.test(before)) part = PARA_WISE;
  else if (PRELIMINARY_AFTER.test(after) || PRELIMINARY_BEFORE.test(before)) part = PRELIMINARY;
  else {
    const verificationAfter = VERIFICATION_AFTER.exec(after);
    const verificationBefore = VERIFICATION_BEFORE.exec(before);
    if (verificationAfter !== null && checked.otherVerification.test(after.slice(verificationAfter[0].length))) return null;
    if (verificationBefore !== null && checked.otherVerification.test(before.slice(0, verificationBefore.index))) return null;
    if (verificationAfter !== null || verificationBefore !== null) part = VERIFICATION;
  }
  return { spans, part };
};

/**
 * Warning detail lines when the typed verification of a counter affidavit or a rejoinder affidavit names a paragraph
 * number or range that does not exist in the document as it now prints, or a number of the para-wise reply outside
 * that part's present numbers. Empty for every other document and when unsure.
 */
export const counterAffidavitVerificationWarnings = (
  m: MatterBodyV1,
  document: string,
  template: CourtTemplateV1 | null,
): string[] => {
  const checked = CHECKED.get(document);
  if (checked === undefined) return [];
  const verification = revisionInForce(m.sections[VERIFICATION]);
  if (verification === null) return [];
  const text = verification.paragraphs.map((paragraph) => paragraph.text).filter(hasVisibleText).join('\n');
  if (text === '') return [];
  const labels = paragraphLabels(m, document, template?.numbering);
  const preliminary = printedNumbers(m, checked.preliminaryKey, labels);
  const paraWise = printedNumbers(m, checked.paraWiseKey, labels);
  const own = printedNumbers(m, VERIFICATION, labels);
  const all = [...new Set([...preliminary, ...paraWise, ...own])];
  const working = asciiDigits(asRead(text));
  let stale = false;
  KEYWORD.lastIndex = 0;
  for (let match = KEYWORD.exec(working); match !== null; match = KEYWORD.exec(working)) {
    const before = working.slice(Math.max(0, match.index - 60), match.index);
    const mention = parseAfter(working.slice(match.index + match[0].length, match.index + match[0].length + 500), before, checked);
    if (mention === null) continue;
    // Every paragraph the parts print, called "the reply": the whole paper is meant.
    const after = working.slice(match.index + match[0].length, match.index + match[0].length + 500);
    const named = new Set(mention.spans.flatMap((span) => all.filter((value) => value >= span.lo && value <= span.hi)));
    const wholePaper = named.size === all.length && mention.spans.every((span) => covers(all, span))
      && BARE_REPLY.test(after.slice(after.search(/\s+(?:of|in|from)\s/i)));
    if (wholePaper) continue;
    const allowed = mention.part === PARA_WISE ? paraWise
      : mention.part === PRELIMINARY ? preliminary
      : mention.part === VERIFICATION ? own : all;
    if (mention.spans.some((span) => !covers(allowed, span))) { stale = true; break; }
  }
  if (!stale) return [];
  return [
    `${checked.preliminaryTitle}: ${rangeText(preliminary)}`,
    `${checked.paraWiseTitle}: ${rangeText(paraWise)}`,
  ];
};
