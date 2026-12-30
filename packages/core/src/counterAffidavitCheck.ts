// The counter affidavit numbers its preliminary submissions and para-wise reply in one continuous run, so an older
// typed verification can name paragraph numbers that no longer match the file. This reader warns, never blocks,
// and never changes the typed text. It reads Latin and Devanagari digits, the usual paragraph words and the
// ranges written with "to", "-" and "and". When it cannot be sure that a number belongs to a paragraph of this
// document, it says nothing. The rejoinder affidavit uses the same reader: there the counter affidavit is another
// document, so "paragraph 5 of the counter affidavit" is never checked against the rejoinder's own numbers.
import type { DocumentId, MatterBodyV1 } from './matter';
import type { CourtTemplateV1 } from './courtFormat';
import { definitionFor } from './buildDocument';
import { paragraphLabels } from './paragraphLabels';
import { revisionInForce } from './sections';
import { asRead, asciiDigits } from './printedTexts';
import { MONTH_NAMES, MONTH_NAMES_HI } from './monthNames';
import { paragraphPrints } from './paragraphPrints';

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
}
const COUNTER_AFTER = /^\s*(?:(?:of|in|under|from)\s+(?:the\s+)?(?:(?:said|aforesaid)\s+)?(?:(?:respondents?|opposite\s+part(?:y|ies))(?:['’]s?)?\s+)?|(?:के|की|का|में|से)\s+)?(?:counter(?:[\s-]+affidavits?)?|(?:प्रति|जवाबी)[\s-]*शपथ[\s-]*पत्र)(?![a-z])/i;
const COUNTER_BEFORE = /(?:\bcounter(?:[\s-]+affidavits?(?:['’]s?)?)?|(?:प्रति|जवाबी)[\s-]*शपथ[\s-]*पत्र)\s*(?:of|in|under|from|के|की|का|में|से)?[\s,:-]*$/i;
// "of this rejoinder (affidavit)", "of the present rejoinder" and the like, after the numbers.
const OWN_AFTER = /^\s*(?:of|in)\s+(?:this|the\s+(?:present|instant))\s+(?:rejoinder(?:\s*\(\s*affidavit\s*\))?|affidavit)(?![a-z])/i;
// "इस प्रत्युत्तर (शपथपत्र) के", "इस शपथपत्र में" and the like, before the paragraph word.
const OWN_BEFORE = /इस\s+(?:प्रत्युत्तर(?:\s*\(?\s*शपथपत्र\s*\)?)?|शपथपत्र)\s*(?:के|में)\s*[:,:-]?\s*$/;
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
  }],
]);

const KEYWORD = /(?:paragraphs?|paras?\.?|पैराग्रा(?:फ[\u093C]?|\u095E)|पैरा(?:-?वार)?|प्रस्तर(?:ों)?|अनुच्छेद(?:ों)?)(?![a-z])/gi;
const NUMBER_AT = /^(\d{1,9})(?!\d)/;
const RANGE_SEP = /^\s*(?:to|through|up\s*to|till|से|लगायत|लगाय|–|—|-)\s*/i;
const LIST_SEP = /^\s*(?:,\s*(?:(?:and|&|और|एवं|तथा|व)\s+)?|;|and|&|और|एवं|तथा|व(?![\u0900-\u097F]))\s*/i;
// After "and", "to" and the like a number may begin something else: a year, a date, a count of days or persons.
const NO_PARAGRAPH_AFTER = new RegExp(String.raw`^(?:[./-]\d{1,2}[./-]\d|\s*(?:years?|months?|weeks?|days?|hours?|witness(?:es)?|persons?|people|acres?)\b`
  + String.raw`|\s*(?:${MONTH_NAMES.flat().sort((a, b) => b.length - a.length).join('|')})[a-z]*\.?,?\s+\d{4}`
  + String.raw`|\s*(?:वर्ष(?:ों)?|माह|महीन(?:ा|े|ों)|सप्ताह(?:ों)?|दिन(?:ों)?|बजे|गवाह(?:ों)?|साक्षी|साक्षियों|व्यक्ति(?:यों)?|लोग(?:ों)?|रुपय(?:े|ों)|रुपए`
  + String.raw`|${MONTH_NAMES_HI.flat().sort((a, b) => b.length - a.length).join('|')})(?![\p{L}\p{M}]))`, 'iu');
const laterNumber = (text: string): RegExpExecArray | null => {
  const found = NUMBER_AT.exec(text);
  if (found === null || /^(?:19|20)\d{2}$/.test(found[1] ?? '')) return null;
  return NO_PARAGRAPH_AFTER.test(text.slice(found[0].length)) ? null : found;
};
const SKIP_WORDS = /^\s*(?:[.:-]\s*)?(?:nos?\.?|no\.?|क्रमांक|संख्या|सं\.)?\s*/i;
// A sub-paragraph after its paragraph number, like "(a)", "(ii)", "(3)" or "(क)": it names the same paragraph.
const SUB_SUFFIX = /^\s*\(\s*(?:[A-Za-z]{1,4}|\d{1,2}|[\u0900-\u097F]{1,3})\s*\)/;
const skipSubParts = (text: string, at: number): number => {
  let pos = at;
  for (let count = 0; count < 8; count += 1) {
    const sub = SUB_SUFFIX.exec(text.slice(pos));
    if (sub === null) break;
    pos += sub[0].length;
  }
  return pos;
};
// A number of an Act, rule, order, section, annexure or another pleading is not a paragraph number of this document.
const OTHER_THING = /^\s*(?:of|in|under|from)\s+(?:the\s+)?(?:[^.;:\n]{0,60}?\s+)?(?:act|code|rules?|orders?|sections?|articles?|schedule|annexures?|notices?|writ\s+petitions?|petitions?|plaints?|complaints?|suits?|written\s+statements?|judgments?|(?:रिट\s+)?याचिका|वाद\s*पत्र|परिवाद|आदेश|निर्णय|नोटिस)(?![a-z])/i;
const OTHER_DOCUMENT_BEFORE = /(?:\b(?:notices?|writ\s+petitions?|petitions?|plaints?|complaints?|suits?|written\s+statements?|orders?|judgments?)\b|(?:रिट\s+)?याचिका|वाद\s*पत्र|परिवाद|आदेश|निर्णय|नोटिस|अभ्यावेदन|(?<!इस\s+)प्रतिवेदन)\s*(?:of|in|under|from|के|की|का|में|से)?[\s,:-]*$/i;
// "paragraph 11 of the representation", "of the said report": the paragraph of a paper named right after the number.
const OTHER_PAPER = /^\s*(?:of|in)\s+(?:(?:the|a|an|his|her|their|said|aforesaid|aforementioned)\s+){0,3}(?:representation|letter|report|decision)(?![a-z])/i;
// "the reply" alone may be the whole counter affidavit, and not only its para-wise part.
const BARE_REPLY = /^\s*(?:of|in|from)\s+(?:the\s+)?reply\b/i;
const DATE_THING = /^\s*(?:dated|on|w\.e\.f\.?|अंकित|दिनांक)\b/i;
const PRELIMINARY_AFTER = /^\s*(?:of|in|from)\s+(?:the\s+)?(?:preliminary\s+submissions?|प्रारंभिक\s+(?:बातें|बातों|प्रस्तुतियाँ|प्रस्तुतियों|प्रस्तुति))\b/i;
const PARAWISE_AFTER = /^\s*(?:of|in|from)\s+(?:the\s+)?(?:para[\s-]?wise(?:\s+reply)?|parawise\s+reply|reply|पैरा[\s-]?वार\s+(?:उत्तर|जवाब))\b/i;
const PRELIMINARY_BEFORE = /(?:preliminary\s+submissions?|प्रारंभिक\s+(?:बातें|बातों|प्रस्तुतियाँ|प्रस्तुतियों|प्रस्तुति))\s*(?:के|का|की|में|से)?\s*[:,:-]?\s*$/i;
const PARAWISE_BEFORE = /(?:para[\s-]?wise(?:\s+reply)?|पैरा[\s-]?वार\s+(?:उत्तर|जवाब))\s*(?:के|का|की|में|से)?\s*[:,:-]?\s*$/i;

interface Span { readonly lo: number; readonly hi: number }

// The numbers the file prints for the non-blank paragraphs of a section, in order.
const printedNumbers = (m: MatterBodyV1, key: string, labels: ReadonlyMap<string, string>): number[] => {
  const revision = revisionInForce(m.sections[key]);
  if (revision === null) return [];
  const out: number[] = [];
  for (const paragraph of revision.paragraphs) {
    if (!paragraphPrints(paragraph)) continue;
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
    cursor = skipSubParts(rest, cursor + found[0].length);
    let span: Span = { lo: first, hi: first };
    const range = RANGE_SEP.exec(rest.slice(cursor));
    if (range !== null) {
      const afterRange = rest.slice(cursor + range[0].length);
      const word = PARAGRAPH_WORD_AT.exec(afterRange);
      const wordLength = word === null ? 0 : word[0].length;
      const skip = SKIP_WORDS.exec(afterRange.slice(wordLength))?.[0].length ?? 0;
      const second = laterNumber(afterRange.slice(wordLength + skip));
      if (second !== null) {
        const other = Number(second[1]);
        if (Number.isSafeInteger(other) && other >= 1) {
          span = { lo: Math.min(first, other), hi: Math.max(first, other) };
          cursor = skipSubParts(rest, cursor + range[0].length + wordLength + skip + second[0].length);
        }
      }
    }
    spans.push(span);
    let sepLength = LIST_SEP.exec(rest.slice(cursor))?.[0].length;
    if (sepLength === undefined) {
      const bridge = BRIDGE_TO_COMMA.exec(rest.slice(cursor));
      if (bridge === null) break;
      sepLength = bridge[0].length;
    }
    const next = laterNumber(rest.slice(cursor + sepLength));
    if (next === null) break;
    cursor += sepLength;
  }
  if (spans.length === 0) return null;
  const after = rest.slice(cursor, cursor + 120);
  // "I have read the counter affidavit, paragraphs 1 to 40 of this rejoinder": the numbers are this paper's own, and
  // a paper named as the present one is not another Act or another pleading.
  const ownPaper = checked.ownAfter?.test(after) === true || checked.ownBefore?.test(before) === true;
  const generic = checked.preliminaryKey === '';
  if (generic) {
    const namedPart = (NAMED_AFFIDAVIT_AFTER.test(after) || NAMED_AFFIDAVIT_BEFORE.test(before))
      ? AFFIDAVIT_PART
      : (NAMED_APPLICATION_AFTER.test(after) || NAMED_APPLICATION_BEFORE.test(before))
        ? APPLICATION_PART : null;
    if (!ownPaper && (OTHER_PAPER_NAMED_AFTER.test(after) || OTHER_PAPER_NAMED_BEFORE.test(before))) return null;
    if (namedPart !== null) part = namedPart;
  } else {
    if (PARAWISE_AFTER.test(after) || PARAWISE_BEFORE.test(before)) part = PARA_WISE;
    else if (PRELIMINARY_AFTER.test(after) || PRELIMINARY_BEFORE.test(before)) part = PRELIMINARY;
  }
  if (!ownPaper && (OTHER_THING.test(after) || OTHER_PAPER.test(after) || OTHER_DOCUMENT_BEFORE.test(before) || DATE_THING.test(after))) return null;
  if (!ownPaper && (checked.otherAfter?.test(after) === true || checked.otherBefore?.test(before) === true)) return null;
  return { spans, part };
};

/** The words after a mention that call it the present paper, for every type beyond the two named above. */
const GENERIC_OWN_AFTER = /^\s*(?:of|in)\s+(?:this|the\s+(?:present|instant))\s+(?:(?:counter|rejoinder|writ)\s+)?(?:petition|affidavit|application|reply|rejoinder|appeal|memorandum|document|paper|statement)(?![a-z])/i;
const GENERIC_OWN_BEFORE = /(?:\bthis\s+(?:(?:counter|rejoinder|writ)\s+)?(?:petition|affidavit|application|reply|rejoinder|appeal|memorandum|document|paper|statement)\s*(?:[,:-]\s*)?|इस\s+(?:(?:प्रति|जवाबी|प्रत्युत्तर)\s*-?\s*)?(?:शपथ\s*पत्र|प्रतिपत्र|याचिका|आवेदन|प्रत्युत्तर|जवाब|दस्तावेज़|दस्तावेज)\s*(?:के|का|की|में|से)?\s*)$/i;
const GENERIC: CheckedDocument = {
  preliminaryKey: '', paraWiseKey: '', preliminaryTitle: '', paraWiseTitle: '',
  otherAfter: null, otherBefore: null, ownAfter: GENERIC_OWN_AFTER, ownBefore: GENERIC_OWN_BEFORE,
};
// A named part of this paper: the affidavit's own numbers or the application's own numbers.
const AFFIDAVIT_PART = 'affidavit_part';
const APPLICATION_PART = 'application_part';
const NAMED_AFFIDAVIT_AFTER = /^\s*(?:of|in)\s+(?:the\s+)?(?:(?:this|said|aforesaid)\s+)?affidavit(?![a-z])/i;
const NAMED_APPLICATION_AFTER = /^\s*(?:of|in)\s+(?:the\s+)?(?:(?:this|said|aforesaid)\s+)?application(?![a-z])/i;
const NAMED_AFFIDAVIT_BEFORE = /(?:इस\s+)?शपथ\s*पत्र\s*(?:के|का|की|में|से)?\s*$/;
const NAMED_APPLICATION_BEFORE = /(?:इस\s+)?आवेदन\s*(?:के|का|की|में|से)?\s*$/;
// Another paper named after the number, or before it in Hindi. Plain "affidavit" and "application" are parts, not other papers.
const OTHER_PAPER_NAMED_AFTER = /(?:^\s*(?:of|in|under|from)\s+(?:the\s+|a\s+|an\s+|said\s+|aforesaid\s+)?(?:(?:counter|rejoinder|writ|supplementary|additional|further)\s+)?(?:petition|plaint|order|written\s+statement|rejoinder|reply|notice|representation|report|letter|decision|judgment)(?![a-z])|^\s*(?:of|in|under|from)\s+(?:the\s+|a\s+|an\s+|said\s+|aforesaid\s+)?(?:counter|rejoinder|writ)\s+affidavit(?![a-z]))/i;
const OTHER_PAPER_NAMED_BEFORE = /(?:प्रतिपत्र|(?:प्रति|जवाबी|प्रत्युत्तर)\s*-?\s*शपथ\s*पत्र)\s*(?:के|का|की|में|से)?\s*$/;
// A range may repeat the paragraph word before its second number: "paragraphs 1 to paragraph 9", "पैरा 1 से पैरा 9 तक".
const PARAGRAPH_WORD_AT = /^(?:paragraphs?|paras?\.?|पैराग्रा(?:फ[\u093C]?|\u095E)|पैरा(?:-?वार)?|प्रस्तर(?:ों)?|अनुच्छेद(?:ों)?)(?![a-z])\s*/i;
// A comma after a clause that carries on a list: "1 to 3 are true, 4 to 6 to my records, 7 to 9 on legal advice".
const BRIDGE_TO_COMMA = /^[^.;।\n]{0,80}?[,;]\s*/;
// A section whose text is a sworn verification or affidavit closing, read by this check.
const SWORN_TEXT = /verification|affidavit/i;

/**
 * Warning detail lines when the typed verification or affidavit of a document type names a paragraph number or range
 * that does not exist in the document as it now prints, or a range that leaves printed paragraphs out. The counter
 * affidavit and the rejoinder affidavit keep their own part words; every other type names the numbered sections and
 * their present numbers. Never blocks, never changes the typed text, and empty when unsure.
 */
export const counterAffidavitVerificationWarnings = (
  m: MatterBodyV1,
  document: string,
  template: CourtTemplateV1 | null,
): string[] => {
  const checked = CHECKED.get(document);
  const definition = checked === undefined ? definitionFor(document as DocumentId) : null;
  let partKeys: readonly { readonly key: string; readonly title: string }[];
  let textKeys: readonly string[];
  if (checked !== undefined) {
    partKeys = [
      { key: checked.preliminaryKey, title: checked.preliminaryTitle },
      { key: checked.paraWiseKey, title: checked.paraWiseTitle },
    ];
    textKeys = [VERIFICATION];
  } else if (definition !== null) {
    const texts = definition.sections.filter((section) => SWORN_TEXT.test(section.key));
    if (texts.length === 0) return [];
    partKeys = definition.sections
      .filter((section) => !/verification|closing/i.test(section.key) && definition.numbering[section.key] !== undefined)
      .map((section) => ({ key: section.key, title: section.title }));
    if (partKeys.length === 0) return [];
    textKeys = texts.map((section) => section.key);
  } else return [];
  const labels = paragraphLabels(m, document, template?.numbering);
  const clauseParas: { readonly text: string; readonly number: number | null }[] = [];
  for (const key of textKeys) {
    const revision = revisionInForce(m.sections[key]);
    if (revision === null) continue;
    for (const paragraph of revision.paragraphs) {
      if (!paragraphPrints(paragraph)) continue;
      const label = labels.get(paragraph.id);
      const value = label === undefined ? NaN : Number(asciiDigits(label));
      clauseParas.push({ text: paragraph.text, number: Number.isSafeInteger(value) && value > 0 ? value : null });
    }
  }
  const text = clauseParas.map((paragraph) => paragraph.text).join('\n');
  // Where each clause paragraph sits in the joined text (asRead and asciiDigits keep the length), so a mention is
  // known to be inside the clause's own paragraph.
  const clauseAt: { readonly hi: number; readonly number: number | null }[] = [];
  let clauseEnd = 0;
  for (const paragraph of clauseParas) {
    clauseEnd += paragraph.text.length;
    clauseAt.push({ hi: clauseEnd, number: paragraph.number });
    clauseEnd += 1;
  }
  const clauseNumberAt = (index: number): number | null =>
    clauseAt.find((one) => index < one.hi)?.number ?? null;
  if (text === '') return [];
  const numbers = partKeys.map((part) => ({ ...part, numbers: printedNumbers(m, part.key, labels) }));
  const textKeySet = new Set<string>(textKeys);
  // Printed paragraphs of the body proper (not the clause sections): a clause's own number is never required.
  const bodyNumbers = new Set(partKeys.filter((part) => !textKeySet.has(part.key))
    .flatMap((part) => printedNumbers(m, part.key, labels)));
  const preliminary = checked === undefined ? [] : numbers[0]?.numbers ?? [];
  const paraWise = checked === undefined ? [] : numbers[1]?.numbers ?? [];
  // The sworn sections whose text is the clause are printed paragraphs too: a clause may swear its own paragraph.
  const own = [...new Set(textKeys.flatMap((key) => printedNumbers(m, key, labels)))];
  const all = [...new Set([...numbers.flatMap((part) => part.numbers), ...own])];
  const rules = checked ?? GENERIC;
  const working = asciiDigits(asRead(text));
  // Every mention of the clause is read before judging: the groups of one clause name one list of paragraphs.
  const pending: { readonly spans: readonly Span[]; readonly allowed: readonly number[]; readonly scope: string
    readonly ownClause: number | null }[] = [];
  KEYWORD.lastIndex = 0;
  for (let match = KEYWORD.exec(working); match !== null; match = KEYWORD.exec(working)) {
    const before = working.slice(Math.max(0, match.index - 60), match.index);
    // A sub-paragraph "(a)" or "(i)" is not a paragraph of the paper.
    if (/sub[-\s]?$/i.test(before) || /उप[-\s]*$/.test(before)) continue;
    const mention = parseAfter(working.slice(match.index + match[0].length, match.index + match[0].length + 500), before, rules);
    if (mention === null) continue;
    // Every paragraph the parts print, called "the reply": the whole paper is meant.
    const after = working.slice(match.index + match[0].length, match.index + match[0].length + 500);
    const named = new Set(mention.spans.flatMap((span) => all.filter((value) => value >= span.lo && value <= span.hi)));
    const part = mention.part;
    const wholePaper = named.size === all.length && mention.spans.every((span) => covers(all, span))
      && BARE_REPLY.test(after.slice(after.search(/\s+(?:of|in|from)\s/i)));
    if (wholePaper) continue;
    const pick = (predicate: (one: { readonly key: string }) => boolean): number[] | null => {
      const matched = numbers.filter(predicate);
      if (matched.length === 0) return null;
      return [...new Set(matched.flatMap((one) => one.numbers))];
    };
    let allowed = all;
    let skip = false;
    if (checked !== undefined) {
      allowed = part === PARA_WISE ? paraWise : part === PRELIMINARY ? preliminary : all;
    } else if (part === AFFIDAVIT_PART) {
      const picked = pick((one) => /affidavit/i.test(one.key));
      if (picked === null) {
        if (definition !== null && (definition.family === 'affidavit' || /affidavit/i.test(definition.title))) allowed = all;
        else skip = true;
      } else allowed = picked;
    } else if (part === APPLICATION_PART) {
      const picked = pick((one) => one.key === 'application' || /_application$/.test(one.key));
      if (picked === null) skip = true;
      else allowed = picked;
    }
    if (skip || allowed.length === 0) continue;
    pending.push({ spans: mention.spans, allowed, scope: `${part ?? ''}|${allowed.join(',')}`,
      ownClause: clauseNumberAt(match.index) });
  }
  // One named number or range that does not print is stale. So is a range written from the first paragraph that stops
  // before the last of the paragraphs it names: those printed paragraphs are in none of the clause's groups. The
  // clause's own printed paragraph may be named, and is never required: it is not one of the body's paragraphs.
  const scopes = new Map<string, { allowed: readonly number[]; named: Set<number>; owned: Set<number>; ranged: boolean }>();
  let stale = false;
  for (const one of pending) {
    if (one.spans.some((span) => !covers(one.allowed, span))) { stale = true; break; }
    const found = scopes.get(one.scope)
      ?? { allowed: one.allowed, named: new Set<number>(), owned: new Set<number>(), ranged: false };
    for (const span of one.spans) {
      if (span.hi > span.lo) found.ranged = true;
      for (const value of one.allowed) if (value >= span.lo && value <= span.hi) found.named.add(value);
    }
    if (one.ownClause !== null && !bodyNumbers.has(one.ownClause)) found.owned.add(one.ownClause);
    scopes.set(one.scope, found);
  }
  // Every other type: a range written from the first paragraph that stops before the last names a list now short.
  if (!stale) {
    for (const [scope, found] of scopes) {
      const last = found.allowed[found.allowed.length - 1];
      const namedMax = Math.max(-1, ...found.allowed.filter((value) => found.named.has(value)));
      if (checked !== undefined && scope.startsWith('|') && found.ranged
        && found.named.has(found.allowed[0] ?? -1) && namedMax < (last ?? -1)) { stale = true; break; }
      if (checked === undefined && found.ranged
        && found.allowed.some((value) => !found.named.has(value) && !found.owned.has(value))) { stale = true; break; }
    }
  }
  if (!stale) return [];
  if (checked !== undefined) {
    return [
      `${checked.preliminaryTitle}: ${rangeText(preliminary)}`,
      `${checked.paraWiseTitle}: ${rangeText(paraWise)}`,
    ];
  }
  const named = numbers.filter((part) => part.numbers.length > 0);
  return (named.length > 0 ? named : numbers).map((part) => `${part.title}: ${rangeText(part.numbers)}`);
};
