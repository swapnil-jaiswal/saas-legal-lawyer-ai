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
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter';
import type { IsoDateTime } from './types';
import { revisionInForce } from './sections';

/** The words of a paragraph as they were before an edit, and the mark that stood on them: one step of undo. */
export interface ParagraphSnapshot {
  text: string;
  editedBy: Paragraph['editedBy'];
  editedAt: Paragraph['editedAt'];
}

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
 * Replaces the words of one paragraph in the revision in force.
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
  if (text === paragraph.text) return { ok: false, refused: 'unchanged' };
  const edited: Paragraph = { ...paragraph, text, editedBy: 'advocate', editedAt: input.at };
  return { ok: true, matter: withParagraph(m, draft, revision.rev, edited), before: snapshotOf(paragraph) };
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
  return withParagraph(m, draft, revision.rev, restored);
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

/** The paragraphs of a revision with one replaced, and the section left unapproved by the change. */
const withParagraph = (m: MatterBodyV1, draft: SectionDraft, rev: number, paragraph: Paragraph): MatterBodyV1 => ({
  ...m,
  sections: {
    ...m.sections,
    [draft.sectionId]: {
      ...draft,
      // A text that changed has not been reviewed: the approval lapses exactly as it does on a model revision.
      status: 'drafted',
      staleBecause: null,
      revisions: draft.revisions.map((revision) => revision.rev !== rev ? revision : {
        ...revision,
        paragraphs: revision.paragraphs.map((candidate) => candidate.id === paragraph.id ? paragraph : candidate),
      }),
    },
  },
});
