// The guard on Save for the citation marks in a paragraph (phone round, item 6; review 16). The paragraph box holds
// the stored text with its raw {{cite:<authority>#<passage>}} marks, and a phone cursor can easily cut one.
//
// The guard only finds and names problems; it never changes the advocate's text. Two rounds of review showed that no
// automatic repair can prove which characters it changes (a cut mark, a new valid mark like a1#s1 beside a1#s12, and
// prose that merely looks like a piece are indistinguishable by text alone), so the advocate repairs by hand, undoes
// the change to the paragraph, or (only when nothing in the box is broken or unknown) saves without the marks that
// went. Nothing here sends, masks or stores anything.
//
// Final design check, item 2: the box shows each mark as a short numbered token, "{{cite:1}}", numbered as in the
// list under the box, and Save puts the exact stored marks back, byte for byte (tokenTable, toTokens, fromTokens). The
// guard reads the box through boxCiteProblems: tokens are mapped back first, a token whose number is not on the list
// is unknown, and what is left of a token after a cut is broken code. Every position it reports is one in the box.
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

/**
 * A whole mark of the box whose authority#passage is not a known passage of the draft. `token`: it is a short numbered
 * token ("{{cite:9}}") whose number is not on the list under the box.
 */
export interface UnknownMark {
  mark: string; start: number; end: number; authorityId: string; authorityKnown: boolean; token?: boolean;
  /** A token this box never showed for a mark (typed by hand or pasted from elsewhere), whatever its number. */
  foreign?: true;
}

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

// ---- Short numbered tokens in the box (final design check, item 2) ------------------------------------------------

/** A short numbered token, as the box shows a mark: "{{cite:1}}". Digits only, so it is never a whole mark. */
const NUMBERED_CITE_SOURCE = '\\{\\{cite:([0-9]+)\\}\\}';

/** The token for the n-th citation of the list under the box (1-based). */
export const citeToken = (n: number): string => `{{cite:${String(n)}}}`;

/** Where a run of the read-back text stands in the box. */
interface Swap { boxStart: number; boxEnd: number; textStart: number; textEnd: number }

/** The box read back: tokens on the list are their stored marks again. */
export interface TokenRead {
  /** The box with every token on the list put back as its exact stored mark; everything else as it is. */
  text: string;
  /**
   * Whole tokens whose number is not on the list, where they stand in the box. `foreign`: a token whose number is on
   * the list but that this box never showed for a mark (typed by hand, pasted from elsewhere).
   */
  unknown: { token: string; start: number; end: number; foreign?: true }[];
  /** Where the span [start, end) of `text` stands in the box (a span inside a mark put back takes the whole token). */
  boxSpan(start: number, end: number): { start: number; end: number };
}

/** The number of a whole token if it names an entry of the list (written plainly: no 0, no leading zero), else null. */
const listed = (digits: string, size: number): number | null => {
  if (!/^[1-9][0-9]{0,5}$/.test(digits)) return null;
  const n = Number(digits);
  return n <= size ? n : null;
};

/**
 * Reads the box back: each whole token on the list becomes its stored mark again. With no list, the box as it is.
 * `foreign`: where whole tokens stand in the box that this box never showed for a mark (typed by hand, pasted from
 * another paragraph, or left from an earlier list): they stay as they are and are unknown, whatever their number.
 */
export const fromTokens = (box: string, table: readonly string[] | null, foreign: readonly number[] = []): TokenRead => {
  if (table === null) return { text: box, unknown: [], boxSpan: (start, end) => ({ start, end }) };
  const pattern = new RegExp(NUMBERED_CITE_SOURCE, 'g');
  const swaps: Swap[] = [];
  const unknown: TokenRead['unknown'] = [];
  let text = '';
  let from = 0;
  let hit: RegExpExecArray | null;
  while ((hit = pattern.exec(box)) !== null) {
    const onList = listed(hit[1] ?? '', table.length);
    // A foreign token whose number is on the list is unknown too, and says why: it is not this box's own.
    const notOwn = onList !== null && foreign.includes(hit.index);
    const mark = onList === null || notOwn ? undefined : table[onList - 1];
    const end = hit.index + hit[0].length;
    if (mark === undefined) {
      unknown.push({ token: hit[0], start: hit.index, end, ...(notOwn ? { foreign: true as const } : {}) });
      continue;
    }
    text += box.slice(from, hit.index);
    swaps.push({ boxStart: hit.index, boxEnd: end, textStart: text.length, textEnd: text.length + mark.length });
    text += mark;
    from = end;
  }
  text += box.slice(from);
  const at = (p: number, edge: 'start' | 'end'): number => {
    let delta = 0;
    for (const swap of swaps) {
      if (p <= swap.textStart) break;
      if (p >= swap.textEnd) { delta = swap.boxEnd - swap.textEnd; continue; }
      return edge === 'start' ? swap.boxStart : swap.boxEnd;
    }
    return p + delta;
  };
  return { text, unknown, boxSpan: (start, end) => ({ start: at(start, 'start'), end: at(end, 'end') }) };
};

/** The stored paragraph as the box shows it: each whole mark on the list as its token. */
export const toTokens = (stored: string, table: readonly string[] | null): string =>
  (table === null ? stored : stored.replace(new RegExp(CITE_MARKER_SOURCE, 'g'), (mark) => {
    const at = table.indexOf(mark);
    return at < 0 ? mark : citeToken(at + 1);
  }));

/**
 * The list the box numbers its tokens by: each distinct whole mark of the stored paragraph, in the order it first
 * stands, so token n is entry n - 1 (a mark used twice is one number). null when the stored text already holds text
 * shaped like a token, or when showing it as tokens would not read back byte for byte: the box then holds the stored
 * text as it is, as before, so nothing could ever be read back as a mark it was not.
 */
export const tokenTable = (stored: string): readonly string[] | null => {
  if (new RegExp(NUMBERED_CITE_SOURCE).test(stored)) return null;
  const table: string[] = [];
  for (const { mark } of citeMarks(stored)) if (!table.includes(mark)) table.push(mark);
  if (table.length === 0) return table;
  return fromTokens(toTokens(stored, table), table).text === stored ? table : null;
};

/** The stored paragraph as the box opens on it. */
export const boxForm = (stored: string): string => toTokens(stored, tokenTable(stored));

// ---- The box's words while it is open (review 22, B1 and B2) -------------------------------------------------------
//
// The words the advocate is editing are held read back (`raw`: every token this box showed is its full stored mark),
// so they never depend on a list that may change under them: another revision taking effect under the same paragraph
// id, or the words coming back after a switch of tab. The box shows them as tokens only for display, numbered by the
// list of the stored text in force. A mark not on that list stays a full mark in the box, and the guard on Save
// checks it as any mark the advocate wrote. A whole token that this box never showed for a mark (typed by hand,
// pasted from another paragraph, or a number that meant something else under an earlier list) is `foreign`: it
// stays as it is in `raw` and the guard stops on it as unknown, so it is never read as this paragraph's citation.

/** The words of an open box: read back (`raw`), as the box shows them (`box`), and where foreign tokens stand in it. */
export interface BoxText { raw: string; box: string; foreign: readonly number[] }

/**
 * The box for words held read back: each whole mark on the list is its token; every whole token already in `raw` is
 * foreign (a token the box showed is never held as a token). With no list, the words as they are.
 */
export const boxOf = (raw: string, table: readonly string[] | null): BoxText => {
  if (table === null) return { raw, box: raw, foreign: [] };
  const pattern = new RegExp(`${CITE_MARKER_SOURCE}|${NUMBERED_CITE_SOURCE}`, 'g');
  const foreign: number[] = [];
  let box = '';
  let from = 0;
  let hit: RegExpExecArray | null;
  while ((hit = pattern.exec(raw)) !== null) {
    if (hit[0].length === 0) { pattern.lastIndex += 1; continue; }
    box += raw.slice(from, hit.index);
    from = hit.index + hit[0].length;
    const at = table.indexOf(hit[0]);
    if (at >= 0) { box += citeToken(at + 1); continue; }
    if (new RegExp(`^${NUMBERED_CITE_SOURCE}$`).test(hit[0])) foreign.push(box.length);
    box += hit[0];
  }
  box += raw.slice(from);
  return { raw, box, foreign };
};

/** The words held read back, re-read under another list (the stored text changed under an open box). */
export const rebaseBox = (held: BoxText, table: readonly string[] | null): BoxText => boxOf(held.raw, table);

/**
 * The new words of the box after a change in [start, before.box.length - tail) became `next`'s
 * [start, next.length - tail): a token outside the change keeps what it was; a token inside it is the box's own only
 * as `own(token, offset)` says; anything else (a token formed across an edge of the change) is foreign.
 */
const rebuild = (
  before: BoxText, next: string, start: number, tail: number, table: readonly string[],
  own: (token: string, offset: number) => boolean,
): BoxText => {
  const oldForeign = new Set(before.foreign);
  const shift = next.length - before.box.length;
  const nextEnd = next.length - tail;
  const foreign: number[] = [];
  for (const { token, start: at } of citeTokens(next)) {
    const end = at + token.length;
    if (end <= start) { if (oldForeign.has(at)) foreign.push(at); continue; }
    if (at >= nextEnd) { if (oldForeign.has(at - shift)) foreign.push(at); continue; }
    if (at >= start && end <= nextEnd && own(token, at - start)) continue;
    foreign.push(at);
  }
  return { raw: fromTokens(next, table, foreign).text, box: next, foreign };
};

/**
 * The box after the advocate changed its words to `next` (typing, cutting, dictation, an input method): the change is
 * the run between the longest common start and end. A token there is the box's own only up to the number of the same
 * token this box showed in the run it replaced (an input method or a convert that rewrote words around a token keeps
 * it); every other token there (typed by hand, dropped from elsewhere) is foreign.
 */
export const editBox = (before: BoxText, next: string, table: readonly string[] | null): BoxText => {
  if (table === null) return { raw: next, box: next, foreign: [] };
  const prev = before.box;
  const most = Math.min(prev.length, next.length);
  let start = 0;
  while (start < most && prev.charCodeAt(start) === next.charCodeAt(start)) start += 1;
  let tail = 0;
  while (tail < most - start && prev.charCodeAt(prev.length - 1 - tail) === next.charCodeAt(next.length - 1 - tail)) tail += 1;
  const prevEnd = prev.length - tail;
  const oldForeign = new Set(before.foreign);
  const spare = new Map<string, number>();
  for (const { token, start: at } of citeTokens(prev)) {
    if (at + token.length <= start || at >= prevEnd || oldForeign.has(at)) continue;
    spare.set(token, (spare.get(token) ?? 0) + 1);
  }
  return rebuild(before, next, start, tail, table, (token) => {
    const left = spare.get(token) ?? 0;
    if (left === 0) return false;
    spare.set(token, left - 1);
    return true;
  });
};

/**
 * The box after `pasted` (text from the clipboard) replaced its [start, end): marks on the list show as their tokens,
 * other marks stay full marks, and a whole token pasted bare is foreign (it did not come from this box: a copy from
 * the box carries full marks). Returns the words and where the caret goes.
 */
export const pasteIntoBox = (
  before: BoxText, start: number, end: number, pasted: string, table: readonly string[] | null,
): { text: BoxText; caret: number } => {
  const inserted = boxOf(pasted, table);
  const next = before.box.slice(0, start) + inserted.box + before.box.slice(end);
  const caret = start + inserted.box.length;
  if (table === null) return { text: { raw: next, box: next, foreign: [] }, caret };
  const foreignIn = new Set(inserted.foreign);
  return {
    text: rebuild(before, next, start, before.box.length - end, table, (_token, offset) => !foreignIn.has(offset)),
    caret,
  };
};

/** The words of the box's [start, end) read back, as a copy or a cut carries them: full marks, foreign tokens as they are. */
export const readSlice = (held: BoxText, start: number, end: number, table: readonly string[] | null): string => {
  const slice = held.box.slice(start, end);
  const foreign = held.foreign.filter((at) => at >= start && at < end).map((at) => at - start);
  return fromTokens(slice, table, foreign).text;
};

/** Every whole token in a text, in order, with its number and where it starts (on the list or not). */
export const citeTokens = (text: string): { token: string; n: number; start: number }[] => {
  const pattern = new RegExp(NUMBERED_CITE_SOURCE, 'g');
  const found: { token: string; n: number; start: number }[] = [];
  let hit: RegExpExecArray | null;
  while ((hit = pattern.exec(text)) !== null) found.push({ token: hit[0], n: Number(hit[1] ?? '0'), start: hit.index });
  return found;
};

// What is left of a token after a cut ("{{cite:1}", "{{cite:1", "{cite:1}}", "cite:1}}", "1}}", "{{cte:1}}", "cite:1"),
// read in the box with whole tokens, whole marks and paragraph references blanked. Prose is never code: a lone
// number, "{1}" or "see 1}" names no token.
const TOKEN_DEBRIS = new RegExp([
  `\\{\\{\\{?${SPACE}(?:[A-Za-z]+${SPACE})?:?${SPACE}[0-9]+(?![A-Za-z0-9_#-])(?:${SPACE}\\}{1,3})?`,
  `\\{${SPACE}[A-Za-z]+${SPACE}:${SPACE}[0-9]+(?![A-Za-z0-9_#-])(?:${SPACE}\\}{1,3})?`,
  `(?<![A-Za-z0-9_-])(?:[A-Za-z]+${SPACE}:${SPACE})?[0-9]+${SPACE}\\}\\}\\}?`,
  '(?<![A-Za-z0-9_-])cite:[0-9]+(?![A-Za-z0-9_#-])',
].join('|'), 'g');

/** Token debris and whole tokens with a brace too many, in a text. */
const tokenSpans = (text: string): MalformedSpan[] => {
  const blank = (whole: string): string => BLANK.repeat(whole.length);
  const blanked = text
    .replace(new RegExp(NUMBERED_CITE_SOURCE, 'g'), blank)
    .replace(new RegExp(CITE_MARKER_SOURCE, 'g'), blank)
    .replace(new RegExp(PARA_REF_SOURCE, 'g'), blank);
  const found: MalformedSpan[] = [];
  const pattern = new RegExp(TOKEN_DEBRIS.source, 'g');
  let hit: RegExpExecArray | null;
  while ((hit = pattern.exec(blanked)) !== null) {
    if (hit[0].length === 0) { pattern.lastIndex += 1; continue; }
    found.push({ start: hit.index, end: hit.index + hit[0].length, text: text.slice(hit.index, hit.index + hit[0].length) });
  }
  for (const { token, start } of citeTokens(text)) {
    let from = start;
    while (from > 0 && text[from - 1] === '{') from -= 1;
    let to = start + token.length;
    while (to < text.length && text[to] === '}') to += 1;
    if (from < start || to > start + token.length) found.push({ start: from, end: to, text: text.slice(from, to) });
  }
  return found;
};

/**
 * The number a piece of broken token code names ("{{cite:1}" names 1), or null when it is not token code. Lets the
 * guard name the citation the advocate broke.
 */
export const tokenNumberOf = (code: string): number | null => {
  // A word before the number is a cut "cite" only with its colon: "s1}}" is what is left of a mark's passage id.
  const hit = /^\{{0,3}[^\S\n]*(?:[A-Za-z]+[^\S\n]*:[^\S\n]*|:[^\S\n]*)?([0-9]+)[^\S\n]*\}{0,3}$/.exec(code);
  return hit === null ? null : Number(hit[1]);
};

/**
 * Finds every citation problem of the box (which shows tokens) against the `stored` paragraph. Tokens on the list are
 * read back first, so the guard on Save stays as it is; a whole token whose number is not on the list is unknown, and
 * what is left of a token is broken code when it is new against the stored text. Every span is where it stands in the
 * box. Reads only: no text is ever changed.
 */
export const boxCiteProblems = (
  stored: string, box: string, known: KnownPassages | null, table: readonly string[] | null,
  foreign: readonly number[] = [],
): CiteProblems => {
  const read = fromTokens(box, table, foreign);
  const base = citeProblems(stored, read.text, known);
  if (table === null) {
    // Review 22 (Major 3): stored text that already held text shaped like a token opens as it is, with no list. A
    // changed save that still holds a whole numbered token stops, even where the token was there before (moved, it
    // would print at its new place): nothing says which citation it is, so the advocate deletes or resolves it.
    const reported = base.malformed;
    const literal: UnknownMark[] = citeTokens(box)
      .filter(({ token, start }) => !reported.some((span) => span.start <= start && span.end >= start + token.length))
      .map(({ token, start }) => ({
        mark: token, start, end: start + token.length, authorityId: '', authorityKnown: false, token: true, foreign: true as const,
      }));
    return literal.length === 0 ? base : { ...base, unknown: [...base.unknown, ...literal].sort((x, y) => x.start - y.start) };
  }
  const inBox = (span: { start: number; end: number }): { start: number; end: number } => read.boxSpan(span.start, span.end);
  const unknownTokens: UnknownMark[] = read.unknown.map(({ token, start, end, foreign: notOwn }) => ({
    mark: token, start, end, authorityId: '', authorityKnown: false, token: true, ...(notOwn === true ? { foreign: true as const } : {}),
  }));
  const isUnknownToken = (span: MalformedSpan): boolean =>
    unknownTokens.some((entry) => entry.start === span.start && entry.end === span.end);
  const mapped = base.malformed.map((span) => {
    const at = inBox(span);
    return { start: at.start, end: at.end, text: box.slice(at.start, at.end) };
  });
  // Token code the stored paragraph already held as the box shows it, unchanged, is not the advocate's change (as
  // newMalformed): prose like "Rule 7}}", or a stored mark with a brace too many, shown as a token.
  const held = new Map<string, number>();
  for (const { text } of tokenSpans(toTokens(stored, table))) held.set(text, (held.get(text) ?? 0) + 1);
  const debris: MalformedSpan[] = [];
  for (const span of tokenSpans(box)) {
    const count = held.get(span.text) ?? 0;
    if (count > 0) { held.set(span.text, count - 1); continue; }
    debris.push(span);
  }
  return {
    gone: base.gone,
    malformed: ordered([...mapped, ...debris]).filter((span) => !isUnknownToken(span)),
    unknown: [...base.unknown.map((entry) => ({ ...entry, ...inBox(entry) })), ...unknownTokens]
      .sort((x, y) => x.start - y.start),
  };
};
