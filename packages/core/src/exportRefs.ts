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

// A paragraph of the verification prints without a number. An old draft that links to it in the one exact phrase
// ("[the|said] [sub-]paragraph[s] {{para:id}} of the verification", Hindi "सत्यापन के अनुच्छेद {{para:id}}") prints
// "the verification" in place of the whole phrase. In every other sentence only the mark becomes "the verification"
// (Hindi "सत्यापन"), the id is reported in `unusual` so a note asks the advocate to read that sentence, and the
// download is not stopped. No determiner is doubled and no raw mark or blank ever prints.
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
    const piece = sentence;
    const hindi = (piece.match(/[\u0900-\u097F]/gu) ?? []).length > (piece.match(/[A-Za-z]/gu) ?? []).length;
    spans.push({ from: at, to, hindi });
    cursor = to;
  }
  return spans;
};
// True when the phrase opens the text or a sentence, so an English replacement starts with a capital.
const atSentenceStart = (full: string, offset: number): boolean => {
  const raw = full.slice(0, offset);
  const before = raw.replace(/[\s"'([]+$/u, '');
  if (before === '') return true;
  // A full stop with no space after it ("para. {{para:v1}}") is an abbreviation, not the end of a sentence.
  return before !== raw && /[.!?।]["')\]]*$/u.test(before);
};
const targetAt = (spans: readonly SentenceSpan[], offset: number, full: string): string => {
  const span = spans.find((one) => offset >= one.from && offset < one.to);
  if (span?.hindi === true) return 'सत्यापन';
  return atSentenceStart(full, offset) ? 'The verification' : 'the verification';
};
export const rewriteVerificationRefs = (text: string, isVerification: (id: string) => boolean): VerificationRefRewrite => {
  // A joined list of paragraphs of the verification ("paragraphs {{v1}} and {{v2}} of the verification") is one phrase
  // too: every mark in it must be the verification, then the whole list becomes "the verification" (capital at start).
  let out = text.replace(
    /(?<![\p{L}\p{M}-])(?:(?:a|an|the)\s+)?(?:said\s+)?(?:(?:sub|counter)[-\s]?)?(?:paragraphs?|paras?)\.?\s+\{\{para:[A-Za-z0-9_-]+\}\}(?:\s*(?:,\s*(?:and\s+|&\s+)?|and\s+|&\s+)(?:(?:(?:a|an|the)\s+)?(?:said\s+)?(?:(?:sub|counter)[-\s]?)?(?:paragraphs?|paras?)\.?\s+)?\{\{para:[A-Za-z0-9_-]+\}\})+\s+of\s+(?:this|the(?:\s+(?:said|above|same))?)\s+verification(?![\p{L}\p{M}])/giu,
    (whole: string, offset: number, full: string) => {
      const ids = [...whole.matchAll(/\{\{para:([A-Za-z0-9_-]+)\}\}/g)].map((one) => one[1] ?? '');
      if (!ids.every(isVerification)) return whole;
      return atSentenceStart(full, offset) ? 'The verification' : 'the verification';
    });
  out = out.replace(
    /(?<![\p{L}\p{M}-])(?:(?:a|an|the)\s+)?(?:said\s+)?(?:(?:sub|counter)[-\s]?)?(?:paragraphs?|paras?)\.?\s+\{\{para:([A-Za-z0-9_-]+)\}\}\s+of\s+(?:this|the(?:\s+(?:said|above|same))?)\s+verification(?![\p{L}\p{M}])/giu,
    (whole: string, id: string, offset: number, full: string) => (isVerification(id)
      ? (atSentenceStart(full, offset) ? 'The verification' : 'the verification') : whole));
  out = out.replace(
    /(?<![\p{L}\p{M}])(?:(?:इस|उक्त|कथित)\s+)?(सत्यापन)\s+(?:(?:के|का|की)\s+)?(?:अनुच्छेद|पैरा(?:-?वार)?|पैराग्राफ)\s+\{\{para:([A-Za-z0-9_-]+)\}\}/gu,
    (whole: string, word: string, id: string) => (isVerification(id) ? word : whole));
  const unusual: string[] = [];
  // A mark with a verification phrase after it, with no paragraph word before it: the whole phrase becomes the
  // verification (never "the verification of the verification") and the sentence is reported.
  {
    const spans = sentenceSpans(out);
    out = out.replace(
      /(?:(?:the\s+said\s+|the\s+|said\s+))?\{\{para:([A-Za-z0-9_-]+)\}\}\s+of\s+(?:this|the(?:\s+(?:said|above|same))?)\s+verification(?![\p{L}\p{M}])/giu,
      (whole: string, id: string, offset: number, full: string) => {
        if (!isVerification(id)) return whole;
        if (!unusual.includes(id)) unusual.push(id);
        return targetAt(spans, offset, full);
      });
  }
  // "the mark" with its own determiner directly before it: the determiner is taken too, so no word is doubled.
  {
    const spans = sentenceSpans(out);
    out = out.replace(/(?<![\p{L}\p{M}])(?:the\s+said\s+|the\s+|said\s+)\{\{para:([A-Za-z0-9_-]+)\}\}/giu,
      (whole: string, id: string, offset: number, full: string) => {
        if (!isVerification(id)) return whole;
        if (!unusual.includes(id)) unusual.push(id);
        return targetAt(spans, offset, full);
      });
  }
  // Any other mark of the verification, even one typed against the word before it: the mark alone is replaced.
  {
    const spans = sentenceSpans(out);
    out = out.replace(/\{\{para:([A-Za-z0-9_-]+)\}\}/g, (whole: string, id: string, offset: number, full: string) => {
      if (!isVerification(id)) return whole;
      if (!unusual.includes(id)) unusual.push(id);
      const before = full[offset - 1] ?? '';
      const target = targetAt(spans, offset, full);
      return /[\p{L}\p{M}.,;:!?]/u.test(before) ? ` ${target}` : target;
    });
  }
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
