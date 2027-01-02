// The advocate's own words in one drafted paragraph (piece N1).
//
// An edit changes the words of ONE paragraph of the revision in force. It adds no revision: the section keeps its
// revision list and its current revision number, because the advocate changed a paragraph, not the draft around it.
// What lapses is what lapses when any text changes: the section's approval goes back to 'drafted', and every record
// that is checked against the paragraph's own words (an Indian Kanoon confirmation, the advocate's own check) lapses
// by its stored hash of that text. Nothing here touches those records: they compare a hash of the text as it stands,
// so replacing the words is enough, exactly as a model revision is enough today.
//
// The paragraph keeps what belongs to it: its fact links, its basis while its words stay the same, and every marker
// still written in the new text. An edit that changes the words clears the basis, so the check 'Basis of sworn
// paragraphs' is never passed on words nobody swore to on that basis; a change of spacing, of a listed mark
// outside a number, or of invisible signs alone keeps it. The stored text is
// what the draft keeps, so real names stay real names and are never masked here. Nothing in this module prints,
// sends or numbers anything, and nothing is
// invented: the words are the advocate's own.
//
// Pure: no I/O, no clock, no id. The time of an edit arrives from the caller.
import type { Basis, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter';
import type { IsoDateTime } from './types';
import { revisionInForce } from './sections';
import { BASIS_STALE_REASON, namesParty, PARTY_NAME_REASON, withReason } from './staleReasons';
import { basisOf, ONE_BASIS_SECTION, setOneBasis } from './oneBasis';
import { definitionFor, VERIFICATION_SOURCE_CHANGED_REASON, verificationRuleNeedsReview,
  verificationRulePromptVersion } from './buildDocument';
import { foldPastedPunctuation } from './pastedText';

/** The words of a paragraph as they were before an edit, and the mark that stood on them: one step of undo. */
export interface ParagraphSnapshot {
  text: string;
  basis: Paragraph['basis'];
  editedBy: Paragraph['editedBy'];
  editedAt: Paragraph['editedAt'];
  /** The new parts a split made, in order. Undo removes them so the one paragraph comes back. */
  added?: { id: string; text: string }[];
  /** The section's state before the change, so Undo brings back the whole earlier state, its stale reason included. */
  section?: { status: SectionDraft['status']; staleBecause: string | null };
  /** The state the change left: Undo restores `section` only while nothing else has changed since. */
  after?: { status: SectionDraft['status']; staleBecause: string | null; fingerprint: string };
  /** The revision's stamp before a hand change of a rule clause, so Undo puts that stamp back. */
  promptVersion?: string | null;
  /** The stamp the hand change wrote: Undo puts `promptVersion` back only while this one is still in force. */
  promptVersionWrote?: string;
}

// The words are compared character by character after one clean-up, the same on both texts:
// 1. NFC, then every invisible sign (\p{Cf}, such as a soft hyphen, ZWNJ, ZWJ or zero-width space) is dropped.
// 2. Every space that stands beside a character that is neither a letter, a digit nor a combining mark is taken
//    out. Brackets, quotes, signs and currency signs stay as characters, so a space between two letters or digits
//    always counts, while "dated (2026)" and "dated(2026)", "Section 5 (1)" and "Section 5(1)", "₹ 500" and
//    "₹500" read alike.
// 3. The marks . , ; : ? ! । ॥ become a space unless they stand between two digits ("2:1", "1.5" keep the
//    mark, so a sign between digits still tells the numbers apart); spaces around the mark do not matter.
//    Spaces that step 2 does not take beside a bracket or quote after a mark became a space go the same way.
// 4. Runs of whitespace become one space; a space before a combining mark is joined to it and NFC runs again.
// 5. Trim. If what is left differs by any character (a digit, a letter, a sign between digits, a minus sign, a
//    bracket, a quote, an added or removed word), the words have changed.
const PUNCTUATION_TO_SPACE = new Set(['.', ',', ';', ':', '?', '!', '।', '॥']);
const WORD_CHAR = /[\p{L}\p{N}\p{M}]/u;
const DIGIT = /\p{Nd}/u;
const isWordChar = (ch: string | undefined): boolean => ch !== undefined && WORD_CHAR.test(ch);
const isDigit = (ch: string | undefined): boolean => ch !== undefined && DIGIT.test(ch);

// Step 2: a run of spaces goes unless both its neighbours are a letter, a digit or a combining mark.
const dropSpacesBesideOther = (text: string): string => {
  const chars = Array.from(text);
  const out: string[] = [];
  let index = 0;
  while (index < chars.length) {
    const ch = chars[index]!;
    if (/\s/u.test(ch)) {
      let end = index;
      while (end < chars.length && /\s/u.test(chars[end]!)) end += 1;
      if (isWordChar(chars[index - 1]) && isWordChar(chars[end])) out.push(ch);
      index = end;
      continue;
    }
    out.push(ch);
    index += 1;
  }
  return out.join('');
};

// Step 3: a listed mark between two digits keeps the mark; in every other place it becomes a space. Spaces
// around the mark do not matter ("2 : 1" keeps it). The decision reads the text before step 2.
const marksToSpaces = (text: string): string => {
  const chars = Array.from(text);
  return chars.map((ch, index) => {
    if (!PUNCTUATION_TO_SPACE.has(ch)) return ch;
    let left = index - 1;
    while (left >= 0 && /\s/u.test(chars[left]!)) left -= 1;
    let right = index + 1;
    while (right < chars.length && /\s/u.test(chars[right]!)) right += 1;
    return isDigit(chars[left]) && isDigit(chars[right]) ? ch : ' ';
  }).join('');
};

// What is left of the words for a comparison: NFC, invisibles dropped, spaces beside any character that is not
// a letter, digit or combining mark gone, listed marks not between digits turned to space, runs of whitespace
// one space, trimmed. Compared character by character.
const normalisedForBasis = (text: string): string => {
  const visible = foldPastedPunctuation(text).normalize('NFC').replace(/\p{Cf}/gu, '');
  const spaced = dropSpacesBesideOther(marksToSpaces(visible)).replace(/\s+/gu, ' ');
  // A space that only stood between a letter and its combining mark is not a word break.
  return spaced.replace(/ (?=\p{M})/gu, '').normalize('NFC').trim();
};

/**
 * True when an edit changes the words of a paragraph: what is left of the two texts after the clean-up above
 * (NFC; invisibles dropped; spaces beside any character that is not a letter, digit or combining mark ignored;
 * a listed mark not between digits a space; brackets, quotes, signs and currency
 * signs kept as characters) differs by any character. A change of spacing or of a listed mark alone is false; a
 * changed digit, letter, sign between digits, minus sign, bracket, quote, or an added or removed word is true.
 */
export const wordsChanged = (before: string, after: string): boolean =>
  normalisedForBasis(before) !== normalisedForBasis(after);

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

/** What undo needs to put back: the paragraph, its basis, and when given the section's own state before the change. */
export const snapshotOf = (paragraph: Paragraph, draft?: SectionDraft): ParagraphSnapshot =>
  ({ text: paragraph.text, basis: paragraph.basis, editedBy: paragraph.editedBy, editedAt: paragraph.editedAt,
    ...(draft === undefined ? {} : { section: { status: draft.status, staleBecause: draft.staleBecause } }) });

/** The revision a section is working from; also the only revision an edit may reach. */
const revisionOf = (draft: SectionDraft | undefined): SectionDraft['revisions'][number] | null => revisionInForce(draft);

// What the section's words and marks are now: a change since is a different fingerprint, so Undo then keeps the
// section unapproved instead of bringing an old status back.
const sectionFingerprint = (m: MatterBodyV1, sectionId: SectionId): string => {
  const revision = revisionOf(m.sections[sectionId]);
  return JSON.stringify({
    rev: revision?.rev ?? null,
    paragraphs: (revision?.paragraphs ?? []).map((paragraph) => [paragraph.id, paragraph.text,
      paragraph.editedBy ?? null, paragraph.editedAt ?? null, paragraph.factIds ?? [], paragraph.basis ?? null]),
  });
};

/** The state a change leaves behind, for an Undo that restores the section only while nothing else changed since. */
export const afterSnapshotOf = (m: MatterBodyV1, sectionId: SectionId): NonNullable<ParagraphSnapshot['after']> => {
  const draft = m.sections[sectionId];
  return { status: draft?.status ?? 'drafted', staleBecause: draft?.staleBecause ?? null,
    fingerprint: sectionFingerprint(m, sectionId) };
};

/**
 * Sets the basis of one paragraph, or of every paragraph with no basis yet when `paragraphId` is null, in the
 * revision in force only. An older stored revision that shares the current number is left as it was stored.
 * A verification written by rule whose source paragraphs or bases no longer match its stamp is marked for review
 * (never rewritten), so the card says so at once.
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
  // The contract's null ("not set") is always an explicit choice: it keeps the paragraph apart from an untouched one,
  // clears any basis it held on its own, and blocks beside a draft-wide basis.
  const sameChoice = (paragraph: Paragraph): boolean => {
    if (basis === null) return paragraph.basis === null && paragraph.basisNotSet === true;
    return paragraph.basis === basis && paragraph.basisNotSet !== true;
  };
  const nextParagraph = (paragraph: Paragraph): Paragraph => {
    if (basis === null) return { ...paragraph, basis: null, basisNotSet: true };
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
  if (!changed) return withRuleVerificationReview(m);
  const nextDraft = draft.status === 'approved' && effectiveChanged
    ? withReason({ ...draft, revisions }, BASIS_STALE_REASON)
    : { ...draft, revisions };
  return withRuleVerificationReview({ ...m, sections: { ...m.sections, [sectionId]: nextDraft } });
};

// A verification written by the petition rule is flagged for review when the facts, the affidavit or their basis
// no longer match what it was written from. Its stored words are never replaced here.
const withRuleVerificationReview = (m: MatterBodyV1): MatterBodyV1 => {
  const draft = m.sections.verification;
  if (draft === undefined) return m;
  const definition = definitionFor('petition');
  // A mark is never lifted here: the status it replaced is not stored, so lifting it could call an unapproved
  // verification approved. The advocate approves it again with one click.
  if (definition === null || !verificationRuleNeedsReview(m, definition)) return m;
  const marked = withReason(draft, VERIFICATION_SOURCE_CHANGED_REASON);
  return marked === draft ? m : { ...m, sections: { ...m.sections, verification: marked } };
};

const RULE_VERIFICATION_PREFIX = 'rule-verification:v1:';

// A hand change of the rule's verification clause is stamped with the sources as they stand at that moment, the
// same stamp the rule writes, so the review block ends and returns only when a source changes again. A change that
// leaves the words the same writes no new stamp.
const restampOfRuleClause = (m: MatterBodyV1, sectionId: SectionId,
  revision: SectionDraft['revisions'][number], wordsReallyChanged: boolean): { value: string } | undefined => {
  if (sectionId !== 'verification' || !wordsReallyChanged) return undefined;
  if (!(revision.promptVersion ?? '').startsWith(RULE_VERIFICATION_PREFIX)) return undefined;
  const definition = definitionFor('petition');
  return definition === null ? undefined : { value: verificationRulePromptVersion(m, definition) };
};

/**
 * Replaces the words of one paragraph in the revision in force. An edit that changes the words (any character left
 * after the comparison clean-up differs) clears the paragraph's basis; a change of spacing, of a listed mark
 * outside a number, or of invisible signs alone keeps it. A blank line in the
 * typed text makes a new paragraph for each part: the first part keeps the paragraph's id, its fact links and its basis only when all the parts together
 * hold the old words; each later part is a new paragraph, with a new id and no basis until the advocate states one.
 * A single line break stays a line break.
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
    const realChange = wordsChanged(paragraph.text, text);
    const edited: Paragraph = {
      ...paragraph, text,
      basis: realChange ? null : paragraph.basis,
      editedBy: 'advocate', editedAt: input.at,
    };
    const stamp = restampOfRuleClause(m, input.sectionId, revision, realChange);
    const next = withRuleVerificationReview(withParagraphs(m, draft, revision,
      (paragraphs) => paragraphs.map((candidate) => candidate.id === paragraph.id ? edited : candidate),
      undefined, stamp));
    return {
      ok: true,
      matter: next,
      before: { ...snapshotOf(paragraph, draft),
        ...(stamp === undefined ? {} : { promptVersion: revision.promptVersion ?? null,
          promptVersionWrote: stamp.value }),
        after: afterSnapshotOf(next, input.sectionId) },
    };
  }
  const later = parts.slice(1);
  const made = later.map((part): Paragraph => ({
    id: part.id, text: part.text, factIds: [], basis: null, editedBy: 'advocate', editedAt: input.at,
  }));
  // The first part keeps the basis only when all parts together hold the old words; the later parts ask for one.
  const together = parts.map((part) => part.text).join(' ');
  const realChange = normalisedForBasis(paragraph.text) !== normalisedForBasis(together);
  const kept: Paragraph = {
    ...paragraph, text: first.text,
    basis: realChange ? null : paragraph.basis,
    editedBy: 'advocate', editedAt: input.at,
  };
  const stamp = restampOfRuleClause(m, input.sectionId, revision, realChange);
  const next = withRuleVerificationReview(withParagraphs(m, draft, revision,
    (paragraphs) => paragraphs.flatMap((candidate) => candidate.id === paragraph.id ? [kept, ...made] : [candidate]),
    undefined, stamp));
  const before: ParagraphSnapshot = {
    ...snapshotOf(paragraph, draft),
    added: later.map((part) => ({ id: part.id, text: part.text })),
    ...(stamp === undefined ? {} : { promptVersion: revision.promptVersion ?? null,
      promptVersionWrote: stamp.value }),
    after: afterSnapshotOf(next, input.sectionId),
  };
  return { ok: true, matter: next, before };
};

/**
 * Puts the words of one paragraph back as a snapshot holds them: one step of undo. The words and the basis come
 * back together, since the snapshot holds both. The section stays unapproved,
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
  // The basis comes back with the words unless the advocate set a new basis after the edit; that one is kept.
  const restored: Paragraph = { ...paragraph, text: before.text, basis: paragraph.basis ?? before.basis };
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
  // The section's earlier status comes back only while nothing else has changed since the change being undone.
  // Otherwise the section stays unapproved, and a stale reason it now carries is kept.
  let kept = before.section;
  if (kept !== undefined) {
    const after = before.after;
    const unchanged = after !== undefined && draft.status === after.status
      && draft.staleBecause === after.staleBecause && sectionFingerprint(m, sectionId) === after.fingerprint;
    if (!unchanged) {
      kept = draft.status === 'stale'
        ? { status: 'stale', staleBecause: draft.staleBecause }
        : { status: 'drafted', staleBecause: null };
    }
  }
  // The former stamp comes back only while the stamp the change wrote is still in force and the words in force
  // are those the change left. In doubt (another edit since, a saved snapshot without the stamp it wrote) the stop
  // must not end: a stamp that differs from the present sources is kept so review stays on.
  let restoredStamp: { value: string | null } | undefined;
  if (before.promptVersion !== undefined) {
    const inForce = revision.promptVersion ?? null;
    const former = before.promptVersion;
    const wrote = before.promptVersionWrote;
    const unchangedSince = before.after !== undefined
      && sectionFingerprint(m, sectionId) === before.after.fingerprint;
    if (wrote !== undefined && inForce === wrote && unchangedSince) {
      restoredStamp = { value: former };
    } else {
      const definition = sectionId === 'verification' ? definitionFor('petition') : null;
      const present = definition === null ? undefined : verificationRulePromptVersion(m, definition);
      if (inForce === present && former !== present) restoredStamp = { value: former };
    }
  }
  return withRuleVerificationReview(withParagraphs(m, draft, revision, (paragraphs) => paragraphs
    .filter((candidate) => candidate.id === paragraphId || addedText.get(candidate.id) !== candidate.text)
    .map((candidate) => candidate.id === paragraphId ? restored : candidate), kept,
  restoredStamp));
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
  edit: (paragraphs: Paragraph[]) => Paragraph[],
  kept?: { status: SectionDraft['status']; staleBecause: string | null },
  promptVersion?: { value: string | null }): MatterBodyV1 => ({
  ...m,
  sections: {
    ...m.sections,
    [draft.sectionId]: {
      ...draft,
      // A text that changed has not been reviewed: the approval lapses exactly as it does on a model revision.
      // Except a party name mark: the old name may stand in another paragraph. The app ends it when it knows none does.
      // An Undo puts the section back to the very state it held before the change, stale reason and all.
      ...(kept !== undefined
        ? { status: kept.status, staleBecause: kept.staleBecause }
        : draft.status === 'stale' && namesParty(draft.staleBecause)
          ? { status: 'stale' as const, staleBecause: PARTY_NAME_REASON }
          : { status: 'drafted' as const, staleBecause: null }),
      // Only the revision in force is changed. An older record may hold two revisions with the same number;
      // the later one is the one in force, so the earlier one stays as it was instead of being edited with it.
      revisions: draft.revisions.map((revision) => revision !== target ? revision : {
        ...revision,
        ...(promptVersion === undefined ? {} : { promptVersion: promptVersion.value }),
        paragraphs: edit(revision.paragraphs),
      }),
    },
  },
});
