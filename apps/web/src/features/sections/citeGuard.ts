// The guard on Save for the citation marks in a paragraph (phone round, item 6; review 16). The paragraph box holds
// the stored text with its raw {{cite:<authority>#<passage>}} marks, and a phone cursor can easily cut one.
//
// The guard only finds and names problems; it never changes the advocate's text. Two rounds of review showed that no
// automatic repair can prove which characters it changes (a cut mark, a new valid mark like a1#s1 beside a1#s12, and
// prose that merely looks like a piece are indistinguishable by text alone), so the advocate repairs by hand, undoes
// the change to the paragraph, or (only when nothing in the box is broken or unknown) saves without the marks that
// went. Nothing here sends, masks or stores anything.
import { CITE_MARKER_SOURCE } from '@arzi/core/citations';
import type { AuthorityEntry } from '@arzi/core/citations';

/** Every whole citation mark in a text, in order, with where it starts. */
export const citeMarks = (text: string): { mark: string; start: number }[] => {
  const marker = new RegExp(CITE_MARKER_SOURCE, 'g');
  const found: { mark: string; start: number }[] = [];
  let hit: RegExpExecArray | null;
  while ((hit = marker.exec(text)) !== null) {
    // A mark is never empty; the loop still moves on a whole step so it can never stand still.
    if (hit[0].length === 0) { marker.lastIndex += 1; continue; }
    found.push({ mark: hit[0], start: hit.index });
  }
  return found;
};

/**
 * The marks of `before` that `after` no longer holds whole, counted (a mark used twice and kept once is one gone),
 * in the order they stood in `before`. `allowed` marks were removed on purpose and are not reported.
 */
export const marksGone = (before: string, after: string, allowed: readonly string[] = []): string[] => {
  const left = new Map<string, number>();
  for (const { mark } of citeMarks(after)) left.set(mark, (left.get(mark) ?? 0) + 1);
  for (const mark of allowed) left.set(mark, (left.get(mark) ?? 0) + 1);
  const gone: string[] = [];
  for (const { mark } of citeMarks(before)) {
    const count = left.get(mark) ?? 0;
    if (count > 0) left.set(mark, count - 1);
    else gone.push(mark);
  }
  return gone;
};

/** A span of the box that is not a whole mark but is citation code: an unclosed or brace-damaged mark. */
export interface MalformedSpan { start: number; end: number; text: string }

// Whole marks are blanked with a character no text holds, so a whole mark is never read as broken code.
const BLANK = '\u0000';
// Citation code that is not a whole mark, one span each (an unclosed or brace-damaged "{{cite:" piece):
//   - "{{" with "cite" (its colon kept or lost) and what of the ids and closing braces follows it: "{{cite:au1#p1}",
//     "{{cite:au1#p1held", "{{cite: examples", "{{cite au1#p1}}";
//   - "{{" with a start of "cite" cut short: "{{cit", "{{c";
//   - one opening brace lost: "{cite:au1#p1}}";
//   - both opening braces lost: "cite:au1#p1}}".
// Prose is never code: a single closing brace ("XYZ#lot}"), a lone "#" ("Exhibit#1"), "{cite me}" (one brace, no
// colon), "We cite: the order", "Section 5#a}}" and a lone "{{" or "}}" name no citation.
const IDS = '[^\\S\\n]*[A-Za-z0-9_-]*(?:[^\\S\\n]*#[^\\S\\n]*[A-Za-z0-9_-]*)?(?:[^\\S\\n]*\\}{1,2})?';
const MALFORMED = new RegExp([
  `\\{\\{[^\\S\\n]*(?:cite(?![A-Za-z0-9_-])[^\\S\\n]*:?${IDS}|(?:cit|ci|c)(?![A-Za-z]))`,
  `\\{[^\\S\\n]*cite[^\\S\\n]*:${IDS}`,
  '(?<![A-Za-z0-9_-])cite[^\\S\\n]*:[^\\S\\n]*[A-Za-z0-9_-]+#[A-Za-z0-9_-]*\\}{1,2}',
].join('|'), 'g');

/** Every span of `text` that is citation code but not a whole, well-formed mark, in order. */
export const malformedMarks = (text: string): MalformedSpan[] => {
  const blanked = text.replace(new RegExp(CITE_MARKER_SOURCE, 'g'), (whole) => BLANK.repeat(whole.length));
  const found: MalformedSpan[] = [];
  const pattern = new RegExp(MALFORMED.source, 'g');
  let hit: RegExpExecArray | null;
  while ((hit = pattern.exec(blanked)) !== null) {
    if (hit[0].length === 0) { pattern.lastIndex += 1; continue; }
    found.push({ start: hit.index, end: hit.index + hit[0].length, text: text.slice(hit.index, hit.index + hit[0].length) });
  }
  return found;
};

// Review 17 (Opus n2): a whole mark with a brace too many on either side ("{{{cite:a1#s1}}", "{{cite:a1#s1}}}") prints a
// stray brace. The span is the mark with its extra braces.
const bracedMarks = (text: string): MalformedSpan[] => {
  const found: MalformedSpan[] = [];
  for (const { mark, start } of citeMarks(text)) {
    let from = start;
    while (from > 0 && text[from - 1] === '{') from -= 1;
    let to = start + mark.length;
    while (to < text.length && text[to] === '}') to += 1;
    if (from < start || to > start + mark.length) found.push({ start: from, end: to, text: text.slice(from, to) });
  }
  return found;
};

const SPACE = '[^\\S\\n]*';

/** A whole paragraph reference, as core numbering.ts and exportRefs.ts read it. */
const PARA_REF_SOURCE = '\\{\\{para:[A-Za-z0-9_-]+\\}\\}';

// Review 17 (Sol Major 2, Opus n1): what is left of a stored mark after a cut that took more than a brace. Each is
// tied to the authority and passage of a mark the stored paragraph holds, so ordinary prose ("Held s1}} and", "He
// cites: a#b}}") is never read as code unless it repeats the very ids of one of its marks:
//   - its authority#passage with what is left of the braces or of "cite:" around it: "{{cte:au1#p1}}", "a1#s1}}",
//     "{a1#s1", "a1#s1";
//   - its passage with the closing braces: "s1}}", "#s1}";
//   - opening braces with its authority: "{{cte:au1", "{{au1#".
// The ids hold only letters, digits, "_" and "-" (the mark's own pattern), so they stand in a pattern as they are.
const debrisPattern = (a: string, p: string): RegExp => {
  const edge = '(?<![A-Za-z0-9_-])';
  const end = '(?![A-Za-z0-9_-])';
  return new RegExp([
    `(?:\\{{1,3}${SPACE}(?:[A-Za-z]+${SPACE}:?${SPACE})?|[A-Za-z]+${SPACE}:${SPACE})?${edge}${a}${SPACE}#${SPACE}${p}${end}(?:${SPACE}\\}{1,3})?`,
    `${edge}#?${SPACE}${p}${SPACE}\\}{1,3}`,
    `\\{{1,3}${SPACE}(?:[A-Za-z]+${SPACE}:?${SPACE})?${edge}${a}${end}(?:${SPACE}#)?`,
  ].join('|'), 'g');
};

/** What is left of the marks of `stored` in `text` after a cut, not counting whole marks (see debrisPattern). */
const debrisOf = (stored: string, text: string): MalformedSpan[] => {
  // Review 18: a whole paragraph reference ({{para:<id>}}) is its own namespace (core exportRefs.ts), so it is blanked
  // too: "See {{para:p1}}." beside a stored "{{cite:au1#p1}}" holds no debris of that mark.
  const blanked = text
    .replace(new RegExp(CITE_MARKER_SOURCE, 'g'), (whole) => BLANK.repeat(whole.length))
    .replace(new RegExp(PARA_REF_SOURCE, 'g'), (whole) => BLANK.repeat(whole.length));
  const pairs = new Set<string>();
  const found: MalformedSpan[] = [];
  const marker = new RegExp(CITE_MARKER_SOURCE, 'g');
  let mark: RegExpExecArray | null;
  while ((mark = marker.exec(stored)) !== null) {
    if (mark[0].length === 0) { marker.lastIndex += 1; continue; }
    const pair = `${mark[1] ?? ''}#${mark[2] ?? ''}`;
    if (pairs.has(pair)) continue;
    pairs.add(pair);
    const pattern = debrisPattern(mark[1] ?? '', mark[2] ?? '');
    let hit: RegExpExecArray | null;
    while ((hit = pattern.exec(blanked)) !== null) {
      if (hit[0].length === 0) { pattern.lastIndex += 1; continue; }
      found.push({ start: hit.index, end: hit.index + hit[0].length, text: text.slice(hit.index, hit.index + hit[0].length) });
    }
  }
  return found;
};

/** Spans in order of where they start, the longest first at one start, with any span inside an earlier one left out. */
const ordered = (spans: readonly MalformedSpan[]): MalformedSpan[] => {
  const sorted = [...spans].sort((x, y) => x.start - y.start || y.end - x.end);
  const kept: MalformedSpan[] = [];
  for (const span of sorted) {
    const last = kept[kept.length - 1];
    if (last !== undefined && span.start < last.end) continue;
    kept.push(span);
  }
  return kept;
};

/** Every suspect span of `text`: broken citation code, a whole mark with a brace too many, and debris of the marks of `stored`. */
const suspectSpans = (stored: string, text: string): MalformedSpan[] =>
  ordered([...malformedMarks(text), ...bracedMarks(text), ...debrisOf(stored, text)]);

/**
 * The suspect spans of `box` that are new or changed against the `stored` paragraph (review 17, Sol Major 1): a span
 * whose exact text the stored paragraph already holds as a suspect span (counted) is the stored text unchanged and is
 * not reported, so an unrelated edit can still be saved.
 */
export const newMalformed = (stored: string, box: string): MalformedSpan[] => {
  const held = new Map<string, number>();
  for (const { text } of suspectSpans(stored, stored)) held.set(text, (held.get(text) ?? 0) + 1);
  const found: MalformedSpan[] = [];
  for (const span of suspectSpans(stored, box)) {
    const count = held.get(span.text) ?? 0;
    if (count > 0) { held.set(span.text, count - 1); continue; }
    found.push(span);
  }
  return found;
};

/** The authority id a piece of citation code names ("{{cite:au1#p1held" names au1), or null when it names none. */
export const authorityOf = (code: string): string | null =>
  /cite[^\S\n]*:[^\S\n]*([A-Za-z0-9_-]+)/.exec(code)?.[1] ?? null;

/** The passages the draft knows, by authority id. */
export type KnownPassages = ReadonlyMap<string, ReadonlySet<string>>;

/** The known passages of an authorities list. */
export const knownPassages = (entries: readonly AuthorityEntry[]): KnownPassages => {
  const known = new Map<string, Set<string>>();
  for (const entry of entries) {
    const ids = known.get(entry.authority.id) ?? new Set<string>();
    for (const passage of entry.passages) ids.add(passage.id);
    known.set(entry.authority.id, ids);
  }
  return known;
};

/** A whole mark of the box whose authority#passage is not a known passage of the draft. */
export interface UnknownMark { mark: string; start: number; end: number; authorityId: string; authorityKnown: boolean }

/**
 * The whole marks of `box` that name no known passage. A mark the stored paragraph already holds (counted) is not the
 * advocate's change and is not reported. With no list (`known` null) every whole, well-formed mark is valid.
 */
export const unknownMarks = (stored: string, box: string, known: KnownPassages | null): UnknownMark[] => {
  if (known === null) return [];
  const held = new Map<string, number>();
  for (const { mark } of citeMarks(stored)) held.set(mark, (held.get(mark) ?? 0) + 1);
  const found: UnknownMark[] = [];
  const marker = new RegExp(CITE_MARKER_SOURCE, 'g');
  let hit: RegExpExecArray | null;
  while ((hit = marker.exec(box)) !== null) {
    if (hit[0].length === 0) { marker.lastIndex += 1; continue; }
    const mark = hit[0];
    const count = held.get(mark) ?? 0;
    if (count > 0) { held.set(mark, count - 1); continue; }
    const authorityId = hit[1] ?? '';
    const passages = known.get(authorityId);
    if (passages?.has(hit[2] ?? '') === true) continue;
    found.push({ mark, start: hit.index, end: hit.index + mark.length, authorityId, authorityKnown: passages !== undefined });
  }
  return found;
};

/** What Save found wrong with the citations of the box. Empty lists: nothing, and the save goes ahead. */
export interface CiteProblems {
  /** (a) Marks of the stored paragraph no longer whole in the box. */
  gone: string[];
  /** (b) Citation code in the box that is unclosed, brace-damaged or left of a stored mark, new against the stored text. */
  malformed: MalformedSpan[];
  /** (c) Whole marks the advocate added whose passage the draft does not know. */
  unknown: UnknownMark[];
}

/** Finds every citation problem of `box` against the `stored` paragraph. Reads only: no text is ever changed. */
export const citeProblems = (stored: string, box: string, known: KnownPassages | null): CiteProblems => ({
  gone: marksGone(stored, box),
  malformed: newMalformed(stored, box),
  unknown: unknownMarks(stored, box, known),
});

/** Whether Save must stop for these problems. */
export const hasCiteProblems = (problems: CiteProblems): boolean =>
  problems.gone.length > 0 || problems.malformed.length > 0 || problems.unknown.length > 0;

/** Whether "Save without" may be offered: only marks went, and nothing in the box is broken or unknown. */
export const mayDropGone = (problems: CiteProblems): boolean =>
  problems.gone.length > 0 && problems.malformed.length === 0 && problems.unknown.length === 0;
