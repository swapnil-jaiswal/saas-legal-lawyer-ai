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
import { BASIS_STALE_REASON, namesParty, PARTY_NAME_REASON, withReason } from './staleReasons';
import { basisOf, ONE_BASIS_SECTION, setOneBasis } from './oneBasis';

/** The words of a paragraph as they were before an edit, and the mark that stood on them: one step of undo. */
export interface ParagraphSnapshot {
  text: string;
  editedBy: Paragraph['editedBy'];
  editedAt: Paragraph['editedAt'];
  /** The new parts a split made, in order. Undo removes them so the one paragraph comes back. */
  added?: { id: string; text: string }[];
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
  // The screens carry the draft-wide choice through the one existing basis callback, with no paragraph; it writes the
  // top-level field only and never a paragraph.
  if (sectionId === ONE_BASIS_SECTION) return paragraphId === null ? setOneBasis(m, basis) : m;
  const draft = m.sections[sectionId];
  if (draft === undefined) return m;
  let target = -1;
  draft.revisions.forEach((revision, index) => { if (revision.rev === draft.currentRev) target = index; });
  if (target < 0) return m;
  // The contract's null ("not set") is an explicit choice on a paragraph that had no basis of its own yet: it keeps
  // the paragraph apart from an untouched one and blocks beside a draft-wide basis. On a paragraph holding its own
  // basis, null clears that basis so the paragraph follows the draft-wide choice again.
  const sameChoice = (paragraph: Paragraph): boolean => {
    if (basis === null) return paragraph.basis === null && paragraph.basisNotSet === true;
    return paragraph.basis === basis && paragraph.basisNotSet !== true;
  };
  const nextParagraph = (paragraph: Paragraph): Paragraph => {
    if (basis === null) {
      if (paragraph.basis === null) return { ...paragraph, basis: null, basisNotSet: true };
      if (paragraph.basisNotSet === undefined) return { ...paragraph, basis: null };
      const { basisNotSet: _cleared, ...rest } = paragraph;
      return { ...rest, basis: null };
    }
    const { basisNotSet: _chosen, ...rest } = paragraph;
    return { ...rest, basis };
  };
  let changed = false;
  let effectiveChanged = false;
  const revisions = draft.revisions.map((revision, index) => index !== target ? revision : {
    ...revision,
    paragraphs: revision.paragraphs.map((paragraph) => {
      const targetParagraph = paragraphId === null
        ? paragraph.basis === null && paragraph.basisNotSet !== true
        : paragraph.id === paragraphId;
      if (!targetParagraph || sameChoice(paragraph)) return paragraph;
      changed = true;
      const next = nextParagraph(paragraph);
      // Only a change in the basis the paragraph is actually sworn on lapses an approval: a stored basis that reads
      // the same draft-wide choice as the one it replaces leaves the words sworn on the same basis as before.
      if (basisOf(m, paragraph) !== basisOf(m, next)) effectiveChanged = true;
      return next;
    }),
  });
  if (!changed) return m;
  const nextDraft = draft.status === 'approved' && effectiveChanged
    ? withReason({ ...draft, revisions }, BASIS_STALE_REASON)
    : { ...draft, revisions };
  return { ...m, sections: { ...m.sections, [sectionId]: nextDraft } };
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
      before: snapshotOf(paragraph),
    };
  }
  const later = parts.slice(1);
  const made = later.map((part): Paragraph => ({
    id: part.id, text: part.text, factIds: [], basis: null, editedBy: 'advocate', editedAt: input.at,
  }));
  const kept: Paragraph = { ...paragraph, text: first.text, editedBy: 'advocate', editedAt: input.at };
  const before: ParagraphSnapshot = {
    ...snapshotOf(paragraph),
    added: later.map((part) => ({ id: part.id, text: part.text })),
  };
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
  return withParagraphs(m, draft, revision, (paragraphs) => paragraphs
    .filter((candidate) => candidate.id === paragraphId || addedText.get(candidate.id) !== candidate.text)
    .map((candidate) => candidate.id === paragraphId ? restored : candidate));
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

/** The paragraphs of a revision as a change leaves them, and the section left unapproved by the change. */
const withParagraphs = (m: MatterBodyV1, draft: SectionDraft, target: SectionDraft['revisions'][number],
  edit: (paragraphs: Paragraph[]) => Paragraph[]): MatterBodyV1 => ({
  ...m,
  sections: {
    ...m.sections,
    [draft.sectionId]: {
      ...draft,
      // A text that changed has not been reviewed: the approval lapses exactly as it does on a model revision.
      // Except a party name mark: the old name may stand in another paragraph. The app ends it when it knows none does.
      ...(draft.status === 'stale' && namesParty(draft.staleBecause)
        ? { status: 'stale' as const, staleBecause: PARTY_NAME_REASON }
        : { status: 'drafted' as const, staleBecause: null }),
      // Only the revision in force is changed. An older record may hold two revisions with the same number;
      // the later one is the one in force, so the earlier one stays as it was instead of being edited with it.
      revisions: draft.revisions.map((revision) => revision !== target ? revision : {
        ...revision,
        paragraphs: edit(revision.paragraphs),
      }),
    },
  },
});
