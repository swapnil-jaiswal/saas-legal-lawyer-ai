// The advocate's own words in one drafted paragraph (piece N1).
//
// An edit changes the words of ONE paragraph of the revision in force. It adds no revision: the section keeps its
// revision list and its current revision number, because the advocate changed a paragraph, not the draft around it.
// What lapses is what lapses when any text changes: the section's approval goes back to 'drafted', and every record
// that is checked against the paragraph's own words (an Indian Kanoon confirmation, the advocate's own check) lapses
// by its stored hash of that text. Nothing here touches those records: they compare a hash of the text as it stands,
// so replacing the words is enough, exactly as a model revision is enough today.
//
// The paragraph keeps what belongs to it: its fact links, its basis, and every marker still written in the new text.
// The stored text is what the draft keeps, so real names stay real names and are never masked here. Nothing in this
// module prints, sends or numbers anything, and nothing is invented: the words are the advocate's own.
//
// Pure: no I/O, no clock, no id. The time of an edit arrives from the caller.
import type { Basis, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter';
import type { IsoDateTime } from './types';
import { revisionInForce } from './sections';

/** The words of a paragraph as they were before an edit, and the mark that stood on them: one step of undo. */
export interface ParagraphSnapshot {
  text: string;
  editedBy: Paragraph['editedBy'];
  editedAt: Paragraph['editedAt'];
  /** The new parts a split made, in order. Undo removes them so the one paragraph comes back. */
  added?: { id: string; text: string }[];
  /** A basis change: the paragraph's basis before it. Undo puts it back with the words. */
  basis?: Basis | null;
  /** A basis change, one paragraph or "set all": every basis the change touched, as it stood before. */
  bases?: { id: string; basis: Basis | null }[];
  /** The section's mark before the change. Undo gives it back only while nothing else in the section changed since. */
  sectionStatus?: SectionDraft['status'];
  staleBecause?: SectionDraft['staleBecause'];
  /** A fingerprint of everything else in the section at that moment; Undo compares it before giving the mark back. */
  sectionRest?: string;
}

/** One part of an edited paragraph: the first keeps the paragraph's id, a later part gets a new one. */
export interface ParagraphEditPart {
  id: string;
  text: string;
}

// A blank line separates paragraphs. Any run of blank lines (lines holding only spaces or tabs count as blank) is one
// break; empty parts are dropped. A single line break stays inside the part as a line break.
const splitParagraphText = (text: string): string[] => {
  const trimmed = text.trim();
  if (trimmed === '') return [];
  const parts: string[] = [];
  let lines: string[] = [];
  const flush = (): void => {
    if (lines.length === 0) return;
    const part = lines.join('\n').trim();
    if (part !== '') parts.push(part);
    lines = [];
  };
  for (const line of trimmed.split(/\r?\n/)) {
    if (line.trim() === '') flush();
    else lines.push(line);
  }
  flush();
  return parts;
};

// A short, stable fingerprint of the part's words, so a new part's id is the same whenever the same words are typed
// into the same paragraph. Pure: no clock and no random source.
const partFingerprint = (text: string): string => {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
};

const newPartId = (paragraphId: string, index: number, text: string): string =>
  `${paragraphId}-part-${String(index + 1)}-${partFingerprint(text)}`;

// Every paragraph id already in the matter, in any section and any revision. A split's new part takes an id none
// of them holds, also when the same words are split from the same paragraph a second time.
const takenParagraphIds = (m: MatterBodyV1): Set<string> => {
  const ids = new Set<string>();
  for (const draft of Object.values(m.sections)) {
    if (draft === undefined) continue;
    for (const revision of draft.revisions) {
      for (const paragraph of revision.paragraphs) ids.add(paragraph.id);
    }
  }
  return ids;
};

const allocatePartId = (base: string, taken: Set<string>): string => {
  let id = base;
  let copy = 1;
  while (taken.has(id)) {
    copy += 1;
    id = `${base}-${String(copy)}`;
  }
  taken.add(id);
  return id;
};

/**
 * The paragraphs one edit makes: one part per run of non-blank lines. The first keeps the paragraph's id; each later
 * part gets a new id. When `taken` holds the ids already in the matter, a new id avoids every one of them.
 */
export const splitEditedParagraph = (paragraphId: string, text: string, taken?: Set<string>): ParagraphEditPart[] =>
  splitParagraphText(text).map((partText, index) => {
    const base = index === 0 ? paragraphId : newPartId(paragraphId, index, partText);
    return {
      id: index === 0 || taken === undefined ? base : allocatePartId(base, taken),
      text: partText,
    };
  });

/** Why an edit was not written. Each one is a plain situation the screen says in words. */
export type ParagraphEditRefusal = 'no_section' | 'no_paragraph' | 'empty_text' | 'unchanged';

export interface ParagraphEditInput {
  sectionId: SectionId;
  paragraphId: string;
  /** What the advocate typed, as typed. The ends are trimmed; the words inside are kept exactly. */
  text: string;
  at: IsoDateTime;
}

export type ParagraphEditOutcome =
  | { ok: true; matter: MatterBodyV1; before: ParagraphSnapshot }
  | { ok: false; refused: ParagraphEditRefusal };

/** What undo needs to put back. */
export const snapshotOf = (paragraph: Paragraph): ParagraphSnapshot =>
  ({ text: paragraph.text, editedBy: paragraph.editedBy, editedAt: paragraph.editedAt });

/** The revision a section is working from; also the only revision an edit may reach. */
const revisionOf = (draft: SectionDraft | undefined): SectionDraft['revisions'][number] | null => revisionInForce(draft);

/**
 * Sets the basis of one paragraph, or of every paragraph with no basis yet when `paragraphId` is null, in the
 * revision in force only. An older stored revision that shares the current number is left as it was stored.
 */
export const setParagraphBasis = (m: MatterBodyV1, sectionId: SectionId, paragraphId: string | null,
  basis: Basis | null): MatterBodyV1 => {
  const draft = m.sections[sectionId];
  if (draft === undefined) return m;
  let target = -1;
  draft.revisions.forEach((revision, index) => { if (revision.rev === draft.currentRev) target = index; });
  if (target < 0) return m;
  const revision = draft.revisions[target];
  if (revision === undefined) return m;
  const named = (paragraph: Paragraph): boolean => paragraphId === null ? paragraph.basis === null : paragraph.id === paragraphId;
  // Setting the same basis again changes no printed word, so it changes nothing: no approval lapses.
  if (!revision.paragraphs.some((paragraph) => named(paragraph) && paragraph.basis !== basis)) return m;
  // A stale mark rests on something outside this paragraph (case facts or an answer that changed): choosing a
  // basis does not make that mark good again, so it stays with its reason.
  const stale = draft.status === 'stale';
  return {
    ...m,
    sections: {
      ...m.sections,
      [sectionId]: {
        ...draft,
        // The printed verification changed, so the approval lapses exactly as it does when the words change.
        status: stale ? 'stale' : 'drafted',
        staleBecause: stale ? draft.staleBecause : null,
        revisions: draft.revisions.map((other, index) => index !== target ? other : {
          ...other,
          paragraphs: other.paragraphs.map((paragraph) =>
            named(paragraph) ? { ...paragraph, basis } : paragraph),
        }),
      },
    },
  };
};

interface StampOptions {
  blankText?: ReadonlySet<string>;
  blankBasis?: ReadonlySet<string>;
  blankMark?: ReadonlySet<string>;
}

// A fingerprint of the section's revision in force, leaving out exactly what the snapshot puts back, so Undo can
// tell whether anything else in the section changed since (another paragraph's words, a basis, a redraft).
const sectionRestStamp = (draft: SectionDraft, options: StampOptions): string | undefined => {
  const revision = revisionInForce(draft);
  if (revision === null) return undefined;
  const rows: string[] = [`${revision.rev}/${draft.currentRev}/${draft.revisions.length}`];
  for (const paragraph of revision.paragraphs) {
    const text = options.blankText?.has(paragraph.id) === true ? '*' : paragraph.text;
    const basis = options.blankBasis?.has(paragraph.id) === true ? '*' : paragraph.basis ?? '';
    const mark = options.blankMark?.has(paragraph.id) === true ? '*' : `${paragraph.editedBy ?? ''}/${paragraph.editedAt ?? ''}`;
    rows.push(`${paragraph.id}\u0001${text}\u0001${basis}\u0001${mark}`);
  }
  return partFingerprint(rows.join('\u0002'));
};

const stampFor = (draft: SectionDraft, before: ParagraphSnapshot, paragraphId: string | null): string | undefined => {
  if (before.bases !== undefined) {
    return sectionRestStamp(draft, { blankBasis: new Set(before.bases.map((entry) => entry.id)) });
  }
  const target = new Set(paragraphId === null ? [] : [paragraphId]);
  return sectionRestStamp(draft, { blankText: target, blankMark: target });
};

/** What Undo needs to put back after a basis change: the paragraph's words, its basis and the section's mark. */
export const basisSnapshotOf = (paragraph: Paragraph, draft: SectionDraft): ParagraphSnapshot => {
  const before: ParagraphSnapshot = {
    ...snapshotOf(paragraph), basis: paragraph.basis, bases: [{ id: paragraph.id, basis: paragraph.basis }],
    sectionStatus: draft.status, staleBecause: draft.staleBecause,
  };
  before.sectionRest = stampFor(draft, before, paragraph.id);
  return before;
};

/**
 * What Undo needs to put back after "set every paragraph that has no basis": every such paragraph's basis and the
 * section's mark. null when the section has no revision in force or nothing to set.
 */
export const setAllBasisSnapshotOf = (draft: SectionDraft | undefined): ParagraphSnapshot | null => {
  if (draft === undefined) return null;
  const revision = revisionInForce(draft);
  if (revision === null) return null;
  const changed = revision.paragraphs.filter((paragraph) => paragraph.basis === null);
  const first = changed[0];
  if (first === undefined) return null;
  const before: ParagraphSnapshot = {
    text: first.text, editedBy: first.editedBy, editedAt: first.editedAt,
    bases: changed.map((paragraph) => ({ id: paragraph.id, basis: paragraph.basis })),
    sectionStatus: draft.status, staleBecause: draft.staleBecause,
  };
  before.sectionRest = stampFor(draft, before, null);
  return before;
};

// The snapshot a word edit leaves for Undo: its words, its mark and the section's, and the fingerprint.
const wordSnapshotOf = (paragraph: Paragraph, draft: SectionDraft,
  added?: { id: string; text: string }[]): ParagraphSnapshot => {
  const before: ParagraphSnapshot = {
    ...snapshotOf(paragraph), sectionStatus: draft.status, staleBecause: draft.staleBecause,
    ...(added === undefined ? {} : { added }),
  };
  before.sectionRest = stampFor(draft, before, paragraph.id);
  return before;
};

/**
 * Replaces the words of one paragraph in the revision in force. A blank line in the typed text makes a new paragraph
 * for each part: the first part keeps the paragraph's id, its fact links and its basis; each later part is a new
 * paragraph, with a new id and no basis until the advocate states one. A single line break stays a line break.
 *
 * Refused: a section with no draft, a paragraph that is not in that revision (an older text is never edited in
 * place: the advocate chooses it first, as before), blank words, and words that are already stored. A refusal
 * returns no matter, so the caller writes nothing and nothing lapses.
 */
export const editParagraph = (m: MatterBodyV1, input: ParagraphEditInput): ParagraphEditOutcome => {
  const draft = m.sections[input.sectionId];
  if (draft === undefined) return { ok: false, refused: 'no_section' };
  const revision = revisionOf(draft);
  if (revision === null) return { ok: false, refused: 'no_paragraph' };
  const paragraph = revision.paragraphs.find((candidate) => candidate.id === input.paragraphId);
  if (paragraph === undefined) return { ok: false, refused: 'no_paragraph' };
  const text = input.text.trim();
  if (text === '') return { ok: false, refused: 'empty_text' };
  if (text === paragraph.text.trim()) return { ok: false, refused: 'unchanged' };
  const parts = splitEditedParagraph(paragraph.id, input.text, takenParagraphIds(m));
  if (parts.length === 0) return { ok: false, refused: 'empty_text' };
  const first = parts[0];
  if (first === undefined) return { ok: false, refused: 'empty_text' };
  if (parts.length === 1) {
    const edited: Paragraph = { ...paragraph, text, editedBy: 'advocate', editedAt: input.at };
    return {
      ok: true,
      matter: withParagraphs(m, draft, revision,
        (paragraphs) => paragraphs.map((candidate) => candidate.id === paragraph.id ? edited : candidate)),
      before: wordSnapshotOf(paragraph, draft),
    };
  }
  const later = parts.slice(1);
  const made = later.map((part): Paragraph => ({
    id: part.id, text: part.text, factIds: [], basis: null, editedBy: 'advocate', editedAt: input.at,
  }));
  const kept: Paragraph = { ...paragraph, text: first.text, editedBy: 'advocate', editedAt: input.at };
  const before: ParagraphSnapshot = wordSnapshotOf(paragraph, draft,
    later.map((part) => ({ id: part.id, text: part.text })));
  return {
    ok: true,
    matter: withParagraphs(m, draft, revision,
      (paragraphs) => paragraphs.flatMap((candidate) => candidate.id === paragraph.id ? [kept, ...made] : [candidate])),
    before,
  };
};

/**
 * Puts the words of one paragraph back as a snapshot holds them: one step of undo. The section stays unapproved,
 * because the approval lapsed when the words changed and the advocate approves the text again if they want it back.
 * A paragraph that has gone since is left alone: there is nothing to put the words into.
 */
export const undoEdit = (m: MatterBodyV1, sectionId: SectionId, paragraphId: string,
  before: ParagraphSnapshot): MatterBodyV1 => {
  const draft = m.sections[sectionId];
  if (draft === undefined) return m;
  const revision = revisionOf(draft);
  if (revision === null) return m;
  const paragraph = revision.paragraphs.find((candidate) => candidate.id === paragraphId);
  if (paragraph === undefined) return m;
  const restored: Paragraph = { ...paragraph, text: before.text };
  if (Object.hasOwn(before, 'basis')) restored.basis = before.basis ?? null;
  if (before.bases !== undefined) {
    const own = before.bases.find((entry) => entry.id === paragraphId);
    if (own !== undefined) restored.basis = own.basis;
  }
  if (before.editedBy === undefined) {
    delete restored.editedBy;
    delete restored.editedAt;
  } else {
    restored.editedBy = before.editedBy;
    if (before.editedAt !== undefined) restored.editedAt = before.editedAt;
    else delete restored.editedAt;
  }
  // A split made new parts after this one. Undo removes them (while they still hold the words the split gave them)
  // and puts the one paragraph back as it was.
  const addedText = new Map((before.added ?? []).map((part) => [part.id, part.text]));
  const otherBases = new Map((before.bases ?? []).map((entry) => [entry.id, entry.basis]));
  const undone = withParagraphs(m, draft, revision, (paragraphs) => paragraphs
    .filter((candidate) => candidate.id === paragraphId || addedText.get(candidate.id) !== candidate.text)
    .map((candidate) => candidate.id === paragraphId ? restored
      : otherBases.has(candidate.id) ? { ...candidate, basis: otherBases.get(candidate.id) ?? null } : candidate),
  true);
  return withMarkBack(undone, sectionId, before, paragraphId);
};

/**
 * Puts back every basis a "set all" changed and, by the same rule as any Undo, the section's mark while nothing
 * else in the section changed since.
 */
export const undoSetBasis = (m: MatterBodyV1, sectionId: SectionId, before: ParagraphSnapshot): MatterBodyV1 => {
  const draft = m.sections[sectionId];
  if (draft === undefined || before.bases === undefined) return m;
  const revision = revisionOf(draft);
  if (revision === null) return m;
  const byId = new Map(before.bases.map((entry) => [entry.id, entry.basis]));
  const undone = withParagraphs(m, draft, revision, (paragraphs) => paragraphs
    .map((paragraph) => byId.has(paragraph.id) ? { ...paragraph, basis: byId.get(paragraph.id) ?? null } : paragraph),
  true);
  return withMarkBack(undone, sectionId, before, null);
};

// Undo gives the section's mark back only while the section still carries the mark its change left and nothing
// else in it changed since; otherwise the section stays as it is now, to be approved again. A mark that is not the
// one the change left (approved again, or made stale since) is left alone: Undo never takes an approval away or
// drops a stale mark and its reason.
const withMarkBack = (undone: MatterBodyV1, sectionId: SectionId, before: ParagraphSnapshot,
  paragraphId: string | null): MatterBodyV1 => {
  if (before.sectionStatus === undefined) return undone;
  const section = undone.sections[sectionId];
  if (section === undefined) return undone;
  // A basis change on a stale section keeps that mark; every other change leaves the section drafted.
  const keptStale = before.bases !== undefined && before.sectionStatus === 'stale';
  const leftStatus = keptStale ? 'stale' : 'drafted';
  const leftReason = keptStale ? before.staleBecause ?? null : null;
  if (section.status !== leftStatus || (section.staleBecause ?? null) !== leftReason) return undone;
  if (before.sectionRest !== undefined && stampFor(section, before, paragraphId) !== before.sectionRest) return undone;
  return {
    ...undone,
    sections: { ...undone.sections, [sectionId]: { ...section, status: before.sectionStatus,
      staleBecause: before.staleBecause ?? null } },
  };
};

/**
 * True while a section's words in force were written by the advocate. The screen asks before a new draft by the
 * model replaces them; nothing is ever replaced quietly.
 */
export const hasAdvocateEdits = (m: MatterBodyV1, sectionId: SectionId): boolean => {
  const revision = revisionOf(m.sections[sectionId]);
  return revision === null ? false : paragraphsEditedByAdvocate(revision.paragraphs);
};

/** The same rule for a card that already holds the revision in force, never a second search of its own. */
export const paragraphsEditedByAdvocate = (paragraphs: readonly Paragraph[]): boolean =>
  paragraphs.some((paragraph) => paragraph.editedBy === 'advocate');

/** The paragraphs of a revision as a change leaves them, and the section left unapproved by the change. Undo keeps
 *  the mark the section carries now (`keepMark`) and lets withMarkBack decide whether the old mark comes back. */
const withParagraphs = (m: MatterBodyV1, draft: SectionDraft, target: SectionDraft['revisions'][number],
  edit: (paragraphs: Paragraph[]) => Paragraph[], keepMark = false): MatterBodyV1 => ({
  ...m,
  sections: {
    ...m.sections,
    [draft.sectionId]: {
      ...draft,
      // A text that changed has not been reviewed: the approval lapses exactly as it does on a model revision.
      ...(keepMark ? {} : { status: 'drafted', staleBecause: null }),
      // Only the revision in force is changed. An older record may hold two revisions with the same number;
      // the later one is the one in force, so the earlier one stays as it was instead of being edited with it.
      revisions: draft.revisions.map((revision) => revision !== target ? revision : {
        ...revision,
        paragraphs: edit(revision.paragraphs),
      }),
    },
  },
});
