// The guard on Save for the citation marks in a paragraph (phone round, item 6; review 16). The paragraph box holds
// the stored text with its raw {{cite:<authority>#<passage>}} marks, and a phone cursor can easily cut one.
//
// The guard only finds and names problems; it never changes the advocate's text. Two rounds of review showed that no
// automatic repair can prove which characters it changes (a cut mark, a new valid mark like a1#s1 beside a1#s12, and
// prose that merely looks like a piece are indistinguishable by text alone), so the advocate repairs by hand, undoes
// the change to the paragraph, or (only when nothing in the box is broken or unknown) saves without the marks that
// went. Nothing here sends, masks or stores anything.
//
// Final design check, item 2: the box shows each mark as a short numbered token, "{{cite:1}}", numbered draft-wide
// (PR 77 round 3: the number is the citation, see below), and Save puts the exact stored marks back, byte for byte
// (tokenTable, toTokens, fromTokens). The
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
  /** A whole numbered token in a box with no list (legacy text): nothing says which citation it is. */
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

// ---- Short numbered tokens in the box (final design check, item 2; PR 77 round 3) ----------------------------------
//
// The number of a token IS its citation. Tokens are numbered draft-wide: N is the 1-based place of a cited passage in
// one list for the whole draft, built from the draft's authorities (each authority in the order of the Authorities
// list, its passages in their order) when an editor first opens, and only ever added to at its end (a passage marked
// later, a mark a stored paragraph holds that the list does not). The list never re-orders while the draft is open,
// so the same mark has the same number in every paragraph, under every revision, for the whole session. Reading a box
// back needs no memory of where a token came from: any whole {{cite:N}} with N on the list is that exact mark (pasted
// from another paragraph, left after a delete across two tokens, or mended by retyping a lost brace), and a number not
// on the list is unknown and stops the save.

/** A short numbered token, as the box shows a mark: "{{cite:1}}". Digits only, so it is never a whole mark. */
const NUMBERED_CITE_SOURCE = '\\{\\{cite:([0-9]+)\\}\\}';

/** The token for the n-th citation of the draft's list (1-based). */
export const citeToken = (n: number): string => `{{cite:${String(n)}}}`;

/** The mark of each passage of the draft's authorities, in the order of the list and of each authority's passages. */
export const authorityMarks = (entries: readonly AuthorityEntry[]): string[] => {
  const marks: string[] = [];
  for (const entry of entries) {
    for (const passage of entry.passages) marks.push(`{{cite:${entry.authority.id}#${passage.id}}}`);
  }
  return marks;
};

/**
 * The draft's list with `marks` it does not hold yet added at its end, in order (a mark given twice is one entry).
 * Nothing already on the list moves. The same list (the same array) when nothing is new.
 */
export const extendCiteTable = (table: readonly string[], marks: readonly string[]): readonly string[] => {
  const have = new Set(table);
  const added: string[] = [];
  for (const mark of marks) {
    if (have.has(mark)) continue;
    have.add(mark);
    added.push(mark);
  }
  return added.length === 0 ? table : Object.freeze([...table, ...added]);
};

/** Where a run of the read-back text stands in the box. */
interface Swap { boxStart: number; boxEnd: number; textStart: number; textEnd: number }

/** The box read back: tokens on the list are their marks again. */
export interface TokenRead {
  /** The box with every token on the list put back as its exact mark; everything else as it is. */
  text: string;
  /** Whole tokens whose number is not on the list, where they stand in the box. */
  unknown: { token: string; start: number; end: number }[];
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
 * Reads the box back: each whole token whose number is on the list becomes that exact mark, wherever it came from.
 * A whole token whose number is not on the list stays as it is and is unknown. With no list, the box as it is.
 */
export const fromTokens = (box: string, table: readonly string[] | null): TokenRead => {
  if (table === null) return { text: box, unknown: [], boxSpan: (start, end) => ({ start, end }) };
  const pattern = new RegExp(NUMBERED_CITE_SOURCE, 'g');
  const swaps: Swap[] = [];
  const unknown: TokenRead['unknown'] = [];
  let text = '';
  let from = 0;
  let hit: RegExpExecArray | null;
  while ((hit = pattern.exec(box)) !== null) {
    const onList = listed(hit[1] ?? '', table.length);
    const mark = onList === null ? undefined : table[onList - 1];
    const end = hit.index + hit[0].length;
    if (mark === undefined) {
      unknown.push({ token: hit[0], start: hit.index, end });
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

/** Text as the box shows it: each whole mark on the list as its token; a mark not on the list stays a full mark. */
export const toTokens = (stored: string, table: readonly string[] | null): string =>
  (table === null ? stored : stored.replace(new RegExp(CITE_MARKER_SOURCE, 'g'), (mark) => {
    const at = table.indexOf(mark);
    return at < 0 ? mark : citeToken(at + 1);
  }));

/**
 * The list the box of a paragraph numbers its tokens by: the draft's list `draft`, with any mark of the stored
 * paragraph it does not hold yet added at its end (so with no draft list, the paragraph's distinct marks in the order
 * they first stand). null when the stored text already holds text shaped like a token (legacy text), or when showing
 * it as tokens would not read back byte for byte: the box then holds the stored text as it is, full marks and all, so
 * nothing could ever be read back as a mark it was not.
 */
export const tokenTable = (stored: string, draft: readonly string[] = []): readonly string[] | null => {
  if (new RegExp(NUMBERED_CITE_SOURCE).test(stored)) return null;
  const table = extendCiteTable(draft, citeMarks(stored).map(({ mark }) => mark));
  if (table.length === 0) return table;
  return fromTokens(toTokens(stored, table), table).text === stored ? table : null;
};

/** The stored paragraph as the box opens on it (with no draft list: numbered by its own marks). */
export const boxForm = (stored: string, draft: readonly string[] = []): string => toTokens(stored, tokenTable(stored, draft));

// ---- The box's words while it is open (review 22, B1 and B2; PR 77 round 3) ----------------------------------------
//
// The words the advocate is editing are held read back (`raw`: every token on the list is its full mark), so they
// never depend on a list a reader has to remember: the box shows them as tokens only for display. Because a number
// is its citation draft-wide, the read back is a plain function of what the box shows: no change is diffed, and no
// token carries a history. Copy and cut carry full marks; Save writes `raw`.

/** The words of an open box: read back (`raw`) and as the box shows them (`box`). */
export interface BoxText { raw: string; box: string }

/** The box for words given read back: each whole mark on the list is its token. With no list, the words as they are. */
export const boxOf = (raw: string, table: readonly string[] | null): BoxText => {
  if (table === null) return { raw, box: raw };
  const box = toTokens(raw, table);
  return { raw: fromTokens(box, table).text, box };
};

/** The words held read back, shown again under the list of the stored text now in force. */
export const rebaseBox = (held: BoxText, table: readonly string[] | null): BoxText => boxOf(held.raw, table);

/** The box after the advocate changed its words to `next` (typing, cutting, dictation, an input method, a drop). */
export const editBox = (next: string, table: readonly string[] | null): BoxText =>
  ({ raw: fromTokens(next, table).text, box: next });

/**
 * The box after `pasted` (text from the clipboard) replaced its [start, end): marks on the list show as their tokens,
 * other marks stay full marks, and a whole token is read by its number like any other. Returns the words and where
 * the caret goes.
 */
export const pasteIntoBox = (
  before: BoxText, start: number, end: number, pasted: string, table: readonly string[] | null,
): { text: BoxText; caret: number } => {
  const inserted = toTokens(pasted, table);
  const next = before.box.slice(0, start) + inserted + before.box.slice(end);
  return { text: editBox(next, table), caret: start + inserted.length };
};

/** The words of the box's [start, end) read back, as a copy or a cut carries them: full marks. */
export const readSlice = (held: BoxText, start: number, end: number, table: readonly string[] | null): string =>
  fromTokens(held.box.slice(start, end), table).text;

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
 * what is left of a token is broken code when it is new against the stored text (mended to a whole token on the list,
 * it is that mark again). Every span is where it stands in the box. Reads only: no text is ever changed.
 */
export const boxCiteProblems = (
  stored: string, box: string, known: KnownPassages | null, table: readonly string[] | null,
): CiteProblems => {
  const read = fromTokens(box, table);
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
  const unknownTokens: UnknownMark[] = read.unknown.map(({ token, start, end }) => ({
    mark: token, start, end, authorityId: '', authorityKnown: false, token: true,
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
