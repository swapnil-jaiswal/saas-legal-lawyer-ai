// P4-CORE-INDEX: plan the index honestly. One row per document section and per annexure, each pointing at a bookmark.
// Page numbers are never estimated here: the template chooses a PAGEREF field or a blank page column.
// Pure: no I/O, no clock, no DOM. Bookmark names are Word-safe and unique; wording comes from the template only.
import type { BuildIndexPlanFn, BookmarkNameFn } from './signatures45';
import type { CourtTemplateV1 } from './courtFormat';
import type { DocSection } from './document';
import type { IndexPlan, IndexRow } from './export';
import { suggestedAnnexuresFor } from './doctypes/appeals';
import { readFilingSettings } from './pdfJoinPlan';

/** True when the index of this paper lists the annexures. They belong to the writ: the stay's own index lists none. The
 *  download gate asks the same question, so it reads exactly the rows the file prints. */
export const listsAnnexures = (document: string): boolean => document !== 'stay';

/** True for the four appeals: the advocate must tick which annexure is the impugned order or decree. */
export const requiresImpugnedAnnexure = (document: string): boolean => suggestedAnnexuresFor(document).length > 0;

/** The annexures the advocate ticked as the impugned order or decree, in list order. Empty for any other document,
 *  and for an appeal with no tick (an old draft): the description is never read to guess one. */
export const impugnedAnnexuresOf = <A extends { id: string; impugned?: boolean }>(document: string, annexures: readonly A[]): readonly A[] =>
  requiresImpugnedAnnexure(document) ? annexures.filter((annexure) => annexure.impugned === true) : [];

/** THE rule for the annexures of a file, read by the index, the printed texts, the export gate and the PDF panel.
 *  Every annexure is listed and none is dropped. An appeal lists the ticked impugned order or decree first, then the
 *  others in their own order; any other document lists them as entered. */
export const listedAnnexures = <A extends { id: string; impugned?: boolean }>(document: string, annexures: readonly A[]): readonly A[] => {
  const ticked = impugnedAnnexuresOf(document, annexures);
  if (ticked.length === 0) return annexures;
  return [...ticked, ...annexures.filter((annexure) => annexure.impugned !== true)];
};

/** The annexures in the order the PDF panel files them: the saved order first (an id it does not hold, or one named
 *  twice, is skipped), then every annexure the saved order does not name, in list order. The appeals' rule then moves
 *  the ticked impugned order or decree first, exactly as listedAnnexures does. The index and the PDF both call this. */
export const orderedAnnexures = <A extends { id: string; impugned?: boolean }>(document: string, annexures: readonly A[], savedOrder: readonly string[]): readonly A[] => {
  const byId = new Map(annexures.map((annexure) => [annexure.id, annexure] as const));
  const named: A[] = [];
  const namedIds = new Set<string>();
  for (const id of savedOrder) {
    const annexure = byId.get(id);
    if (annexure === undefined || namedIds.has(id)) continue;
    namedIds.add(id);
    named.push(annexure);
  }
  return listedAnnexures(document, [...named, ...annexures.filter((annexure) => !namedIds.has(annexure.id))]);
};

const MAX_NAME = 40;
const WORD_START = /^[A-Za-z]/;
const WORD_CHAR = /[A-Za-z0-9_]/;
const WORD_SAFE = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const FALLBACK_SEED = 'bm';

// Structural parts that are never listed in the index: the heads of both files, the index itself and the signature of the
// advocate. They have no title of their own, and printed a blank line or the name of the court as their description.
const UNLISTED_PARTS: ReadonlySet<string> = new Set(['cause_title', 'index', 'advocate_block', 'stay_title']);

const baseName = (seed: string): string => {
  let out = '';
  for (const ch of seed) out += WORD_CHAR.test(ch) ? ch : '_';
  out = out.replace(/_+/g, '_').replace(/^_+|_+$/g, '');
  if (out === '') out = FALLBACK_SEED;
  if (!WORD_START.test(out)) out = `b${out}`;
  return out.slice(0, MAX_NAME);
};

export const bookmarkName: BookmarkNameFn = (seed, taken) => {
  const base = baseName(seed);
  let name = base;
  for (let n = 2; taken.has(name); n += 1) {
    const suffix = `_${n}`;
    name = `${base.slice(0, Math.max(0, MAX_NAME - suffix.length))}${suffix}`;
  }
  if (!WORD_SAFE.test(name)) throw new Error('bookmark name is not Word-safe');
  return name;
};

const runText = (runs: readonly { text: string }[]): string =>
  runs.map((r) => r.text).join('').replace(/\s+/g, ' ').trim();

// The name the file prints above this section: the heading block it carries, else the template's title for it. The
// printed heading wins, because the row must name the line the reader will find in the file and not the template's
// other title for the same part. A paragraph is never a name: the first paragraph of the facts is a sentence of the
// pleading, not its title, and the index that printed it sent the reader to a line the file gives no name for. Empty
// when the file prints no name.
const sectionName = (s: DocSection, t: CourtTemplateV1): string => {
  for (const b of s.blocks) if (b.kind === 'heading') return runText(b.runs).trim();
  const title = s.sectionId ? t.sectionTitles[s.sectionId] : undefined;
  return title === undefined ? '' : title.trim();
};

const firstBookmark = (s: DocSection): string | null => {
  for (const b of s.blocks) if (b.kind !== 'pageBreak' && b.bookmark) return b.bookmark;
  return null;
};

export const buildIndexPlan: BuildIndexPlanFn = (sections, m, t, document = 'petition') => {
  const taken = new Set<string>();
  const rows: IndexRow[] = [];

  for (const s of sections) {
    if (s.blocks.length === 0) continue;                              // a skipped part gets no row
    if (s.part !== null && UNLISTED_PARTS.has(s.part)) continue;      // the index never lists itself
    if (s.sectionId === 'cause_title') continue;
    // A section the file gives no name has nothing to list, whether it is a part (the earlier-petition statement,
    // the alternative remedy) or a model section whose template title is empty: its first paragraph would stand in
    // for a title the file never prints, and its page cell would send the reader to a line under a borrowed name.
    const name = sectionName(s, t);
    if (name === '') continue;

    const stated = firstBookmark(s);
    const usable = stated !== null && !taken.has(stated);
    const target = usable ? (stated as string) : bookmarkName(`section_${s.id}`, taken);
    taken.add(target);
    rows.push({ serial: rows.length + 1, description: name, dateText: '',
      annexureLabel: null, targetBookmark: target });
  }

  // An annexure has no pages in this file: the file lists it, but Word has nothing to point at, so the row carries no
  // target and its page cell stays empty. Inventing a name here is what printed the error in the Page column.
  // Only the petition file carries the matter's annexures; the stay application is filed without an index of them.
  if (listsAnnexures(document)) {
    for (const a of orderedAnnexures(document, m.annexures, readFilingSettings(m)?.order ?? [])) {
      rows.push({ serial: rows.length + 1, description: a.description, dateText: a.date ?? '',
        annexureLabel: a.label, targetBookmark: null });
    }
  }

  const pageSource = t.index.pageSource;
  const plan: IndexPlan = { rows, pageSource, noteKey: pageSource === 'blank' ? 'index_blank' : 'index_by_field' };
  return plan;
};
