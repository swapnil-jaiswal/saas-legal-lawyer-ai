// Stage-4 export references (P4-CORE-REFS). Owned by this piece after the contract merges.
// Stored paragraph text stays unnumbered and unresolved. This is the single place where {{para:id}} becomes the
// label that stage-2 numbering gave it and {{cite:a#p}} becomes the authority's citation text from the list.
// Nothing is written in code: labels arrive in a map and citation text comes from the authority list.
// Anything damaged is reported, never silently dropped; model-typed numbers are left exactly as typed.
// A broken marker prints as the blank an advocate fills in by hand, so no delimiter ever reaches the file.
import { CITE_MARKER_SOURCE } from './citations';
import type { AuthorityEntry } from './citations';
import type { CitationRender, ExportRefsResult } from './export';
import type { ResolveExportRefsFn } from './signatures45';
import { BLANK_DETAIL } from './parts';
import { splitSentences } from './sentences';

const PARA_MARKER_SOURCE = '\\{\\{para:([A-Za-z0-9_-]+)\\}\\}';
const MARKER_SOURCE = `${PARA_MARKER_SOURCE}|${CITE_MARKER_SOURCE}`;

// A whole token: two braces, no brace inside, and bounded so a runaway brace cannot swallow a paragraph.
const TOKEN_PAIR = /\{\{[^{}]{0,200}\}\}/g;
// A half token: an opening pair and the word it still holds, with no closing pair, and a lone closing brace beside it.
// It becomes one blank, so no fragment of a marker ("cite:a1#p1") is left in the file.
const HALF_TOKEN = /\{\{[^\s{}]{0,200}\}?/g;
// A pair of double brackets with words between them: only the brackets go, the words the advocate typed stay. One
// pair is one report.
const BRACKET_PAIR = /\[\[[^[\]]{0,200}\]\]/g;
// Either half of a bracket pair on its own, or a nested pair the pattern above did not settle.
const BRACKETS = /\[\[|\]\]/g;
// A closing pair with no opening pair. It stands for nothing, so it is dropped.
const STRAY_CLOSE = /\}\}/g;
// A single-brace placeholder-like word, which the builder does not fill and so prints as it stands.
const SINGLE_PLACEHOLDER = /\{\s*[A-Za-z_][A-Za-z0-9_:-]*\s*\}/;

// What a removed piece is reported as. The pieces themselves are matter text, so a warning names the shape only.
const TOKEN_SHAPE = '{{\u2026}}';
const BRACKET_SHAPE = '[[\u2026]]';

export interface ScrubResult { readonly text: string; readonly removed: readonly string[] }

// One pass. Removing a delimiter can bring two others together ('{[]]' loses ']]' and leaves '[[…'), so the pass is
// repeated until it changes nothing. Each pass takes delimiter characters out and never puts one back, so it stops.
const MAX_PASSES = 8;

const onePass = (text: string, removed: string[]): string => {
  const take = (piece: string, replacement: string): string => {
    removed.push(piece);
    return replacement;
  };
  let out = text.replace(TOKEN_PAIR, (piece: string) => take(piece, BLANK_DETAIL));
  out = out.replace(BRACKET_PAIR, (piece: string) => take(piece, piece.slice(2, -2)));
  out = out.replace(BRACKETS, (piece: string) => take(piece, ''));
  out = out.replace(HALF_TOKEN, (piece: string) => take(piece, BLANK_DETAIL));
  out = out.replace(STRAY_CLOSE, (piece: string) => take(piece, ''));
  return out;
};

// Removes every brace and bracket delimiter from one piece of text, remembering what it took out. This works on the
// text, never on XML: callers run it before a part is written, so no tag, attribute or entity can be changed by it.
// Idempotent: scrubbing its own output removes nothing.
export const scrubExportText = (text: string): ScrubResult => {
  const removed: string[] = [];
  let out = text;
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    const before = out;
    out = onePass(out, removed);
    if (out === before) break;
  }
  return { text: out, removed };
};

const shapeOf = (piece: string): string => (piece.startsWith('[') ? BRACKET_SHAPE : TOKEN_SHAPE);

// A paragraph of the verification prints without a number. An old draft that links to one, alone or in a list
// joined by commas, "and", "or", "to", "read with", "&" or Hindi "से/या/और/तथा/एवं", prints ONE phrase "the
// verification" (Hindi "सत्यापन") for the whole list when every mark in it is a verification paragraph. A following
// "of the verification" or a leading "सत्यापन (के) अनुच्छेद" is part of the phrase, even with no space. A mixed list
// prints the other paragraphs with their numbers and the verification once ("paragraph 1 and the verification").
// A sentence this rule cannot put right is left as typed and its marks are reported in `unusual`, so the reference
// check stops the download with its usual message.
export interface VerificationRefRewrite { readonly text: string; readonly unusual: readonly string[] }
// The language of each sentence, so a Hindi name in an English sentence never makes the mark Hindi.
interface SentenceSpan { readonly from: number; readonly to: number; readonly hindi: boolean }
const sentenceSpans = (text: string): SentenceSpan[] => {
  const spans: SentenceSpan[] = [];
  let cursor = 0;
  for (const sentence of splitSentences(text)) {
    const at = text.indexOf(sentence, cursor);
    if (at < 0) continue;
    const to = at + sentence.length;
    const hindi = (sentence.match(/[\u0900-\u097F]/gu) ?? []).length > (sentence.match(/[A-Za-z]/gu) ?? []).length;
    spans.push({ from: at, to, hindi });
    cursor = to;
  }
  return spans;
};
const ABBREVIATION_END = /(?:^|[^\p{L}\p{M}])(?:para|paras|paragraphs?|no|nos|sec|ss?|ord|order|rule|rr?|adj|opp|nr|sl|viz|etc|i\.e|e\.g)\.$/iu;
// True when the phrase opens the text or a sentence, so an English replacement starts with a capital.
const atSentenceStart = (full: string, offset: number): boolean => {
  const raw = full.slice(0, offset);
  const before = raw.replace(/[\s"'([]+$/u, '');
  if (before === '') return true;
  if (!/[.!?।]["')\]]*$/u.test(before)) return false;
  // A full stop after an abbreviation ("para. {{para:v1}}") is not the end of a sentence.
  return !ABBREVIATION_END.test(before) && raw !== before;
};
const PARA_WORD_SRC = 'paragraphs?|paras?\.?|अनुच्छेद|पैरा(?:-?वार)?|पैराग्राफ';
const MARK_SRC = '\\{\\{para:[A-Za-z0-9_-]+\\}\\}';
const TAIL_SRC = '\\s*of\\s+(?:this|the(?:\\s+(?:said|above|same))?)\\s+verification(?![\\p{L}\\p{M}])';
const JOIN_SRC = '(?:\\s*,\\s*(?:(?:and|or|to|read\\s+with|या|और|तथा|एवं|से)\\s+)?|\\s+(?:and|or|to|read\\s+with|या|और|तथा|एवं|से)\\s+|\\s*&\\s*)';
const ITEM_SRC = `(?:(?:a|an|the)\\s+)?(?:said\\s+)?(?:(?:(?:sub|counter)[-\\s]?)?(?:${PARA_WORD_SRC})\\s*)?${MARK_SRC}(?:${TAIL_SRC})?`;
const LIST_SRC = `${ITEM_SRC}(?:${JOIN_SRC}${ITEM_SRC})*`;
const TAIL_TEST = new RegExp(TAIL_SRC, 'iu');
const LEADING_HINDI = new RegExp(`(?<![\\p{L}\\p{M}])(?:(?:इस|उक्त|कथित)\\s+)?सत्यापन\\s*(?:(?:के|का|की)\\s*)?(?:अनुच्छेद|पैरा(?:-?वार)?|पैराग्राफ)\\s*${LIST_SRC}`, 'gu');
const LISTED = new RegExp(`(?<![\\p{L}\\p{M}-])${LIST_SRC}`, 'giu');
const PARA_LEAD = /^(?:(?:a|an|the|said)\s+|(?:(?:sub|counter)[-\s]?))*(?:paragraphs?|paras?\.?|अनुच्छेद|पैरा|पैराग्राफ)(?![\p{L}\p{M}])/iu;
const HINDI_WORD = /सत्यापन|अनुच्छेद|पैरा|पैराग्राफ/;
const idsIn = (text: string): string[] =>
  [...text.matchAll(/\{\{para:([A-Za-z0-9_-]+)\}\}/g)].map((one) => one[1] ?? '');
const listedReplacement = (whole: string, offset: number, full: string, hindi: boolean,
  isVerification: (id: string) => boolean): string | null => {
  const ids = idsIn(whole);
  const verification = ids.filter(isVerification);
  if (verification.length === 0) return null;
  const leadingHindi = /^(?:(?:इस|उक्त|कथित)\s+)?सत्यापन/.test(whole);
  const anchored = leadingHindi || PARA_LEAD.test(whole) || TAIL_TEST.test(whole) || ids.length > 1;
  if (!anchored) return null;
  const hindiOut = hindi || leadingHindi || HINDI_WORD.test(whole.replace(/\{\{para:[^{}]*\}\}/g, ''));
  if (verification.length === ids.length) {
    if (hindiOut) return 'सत्यापन';
    return atSentenceStart(full, offset) ? 'The verification' : 'the verification';
  }
  const others = ids.filter((id) => !isVerification(id)).map((id) => `{{para:${id}}}`);
  const opener = hindiOut ? 'अनुच्छेद' : (atSentenceStart(full, offset) ? 'Paragraph' : 'paragraph');
  const join = hindiOut ? 'और' : 'and';
  const target = hindiOut ? 'सत्यापन' : 'the verification';
  const determiner = /^(?:a|an|the)\s+/i.exec(whole)?.[0] ?? '';
  const listed = others.length > 1 ? `${others.slice(0, -1).join(', ')}, ${join} ${others[others.length - 1]}` : (others[0] ?? '');
  return `${determiner}${opener} ${listed} ${join} ${target}`;
};
const rewriteSentence = (sentence: string, hindi: boolean, isVerification: (id: string) => boolean):
  { readonly text: string; readonly unusual: readonly string[] } => {
  const apply = (text: string, pattern: RegExp, thai: boolean): string =>
    text.replace(pattern, (whole: string, offset: number, full: string) => {
      const next = listedReplacement(whole, offset, full, thai, isVerification);
      return next === null ? whole : next;
    });
  let out = apply(sentence, LEADING_HINDI, true);
  out = apply(out, LISTED, hindi);
  out = apply(out, LISTED, hindi);
  const leftover = idsIn(out).filter(isVerification);
  if (leftover.length > 0) return { text: sentence, unusual: leftover };
  return { text: out, unusual: [] };
};
export const rewriteVerificationRefs = (text: string, isVerification: (id: string) => boolean): VerificationRefRewrite => {
  const unusual: string[] = [];
  const spans = sentenceSpans(text);
  if (spans.length === 0) return { text, unusual };
  let out = '';
  let cursor = 0;
  for (const span of spans) {
    out += text.slice(cursor, span.from);
    const done = rewriteSentence(text.slice(span.from, span.to), span.hindi, isVerification);
    for (const id of done.unusual) if (!unusual.includes(id)) unusual.push(id);
    out += done.text;
    cursor = span.to;
  }
  out += text.slice(cursor);
  return { text: out, unusual };
};

// A marker the refs pass settles: exactly the contract form of a paragraph reference or a citation. Anything else in
// double braces, whole or half, is left for the sweep and prints as the blank, so it is a placeholder.
const SETTLED_PAIR = /^(?:\{\{para:[A-Za-z0-9_-]+\}\}|\{\{cite:[A-Za-z0-9_-]+#[A-Za-z0-9_-]+\}\})$/;
// The words the app itself writes where it took a citation out of a draft.
const CITATION_REMOVED = /\[\s*citation\s+removed\s*\]/i;
const CITATION_REMOVED_ALL = /\[\s*citation\s+removed\s*\]/gi;

// The kinds of placeholder a text holds. Each one prints as something the advocate did not write: a citation the app
// took out, or a mark the export cannot settle, which prints as the blank line meant for a pen. A run of underscores
// is not here: that is a blank line the advocate typed for their own pen, and it prints as it stands.
export type PlaceholderKind = 'citation_removed' | 'marker';

export interface LeftoverOptions {
  /** True when the builder resolves paragraph and citation markers in this text. False for a heading it prints raw. */
  readonly refsSettled?: boolean;
}

export const leftoverPlaceholders = (text: string, options: LeftoverOptions = {}): PlaceholderKind[] => {
  if (typeof text !== 'string' || text === '') return [];
  const refsSettled = options.refsSettled !== false;
  const kinds: PlaceholderKind[] = [];
  const add = (kind: PlaceholderKind): void => { if (!kinds.includes(kind)) kinds.push(kind); };
  if (CITATION_REMOVED.test(text)) add('citation_removed');
  const pairs = text.replace(CITATION_REMOVED_ALL, ' ');
  for (const match of pairs.matchAll(TOKEN_PAIR)) {
    if (!SETTLED_PAIR.test(match[0]) || !refsSettled) add('marker');
  }
  const outsidePairs = pairs.replace(TOKEN_PAIR, ' ');
  if (new RegExp(HALF_TOKEN.source).test(outsidePairs)) add('marker');
  // A single-brace placeholder such as "{ court }" is printed as it stands by the builder, so it is reported too.
  // A lone brace, a bracketed word ("[sic]") and a numbered list mark ("(1)") never match this shape.
  if (SINGLE_PLACEHOLDER.test(outsidePairs)) add('marker');
  return kinds;
};

export const resolveExportRefs: ResolveExportRefsFn = (
  text: string,
  labels: ReadonlyMap<string, string>,
  authorities: readonly AuthorityEntry[],
): ExportRefsResult => {
  const byAuthorityId = new Map<string, AuthorityEntry>();
  for (const entry of authorities) byAuthorityId.set(entry.authority.id, entry);

  const missingRefs: string[] = [];
  const citations: CitationRender[] = [];
  const extraBraces: string[] = [];

  // One pass, so paragraph labels and citations are replaced in the order they appear in the text. A marker with
  // extra braces on either side is settled as the marker it holds; every extra brace is taken with it and reported
  // as damage, so no brace is left beside the printed label or citation.
  const resolved = text.replace(
    new RegExp(`(?<!\\{)\\{*(?:${MARKER_SOURCE})\\}*`, 'g'),
    (marker: string, paraId: string | undefined, authorityId: string | undefined, passageId: string | undefined): string => {
      if (marker.startsWith('{{{') || marker.endsWith('}}}')) extraBraces.push(TOKEN_SHAPE);
      if (paraId !== undefined) {
        const label = labels.get(paraId);
        if (label !== undefined) return label;
        // A reference to a paragraph that is not in the document prints as the blank, never as a mark of its own.
        if (!missingRefs.includes(paraId)) missingRefs.push(paraId);
        return BLANK_DETAIL;
      }
      if (authorityId === undefined || passageId === undefined) return marker;
      const entry = byAuthorityId.get(authorityId);
      if (entry === undefined) {
        citations.push({ authorityId, passageId, unresolved: true });
        return BLANK_DETAIL;
      }
      citations.push({ authorityId, passageId, unresolved: false });
      // A judgment the service lists with no law report citation is named by its title, as the screen names it: the
      // sentence never loses the case it rests on.
      if (entry.authority.citation.trim() !== '') return entry.authority.citation;
      return entry.authority.title.trim() || BLANK_DETAIL;
    },
  );

  // Whatever the marker pass did not settle is removed here, while it is still text: a half token, a typed pair of
  // brackets, a stray delimiter. Each piece taken out is reported once, by its shape.
  const swept = scrubExportText(resolved);

  return { text: swept.text, missingRefs, citations, damaged: [...swept.removed.map(shapeOf), ...extraBraces] };
};