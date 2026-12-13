// What a model answer ADDS, and how it lands on the newest body.
//
// runSection and runExtract build their answer from the matter they were given, so their `matter` holds that old
// snapshot plus the new part. Copying it back would drop everything the advocate typed while the call ran. These
// functions take the snapshot the call was built from and the answer, and return only the new part; the workspace
// then applies it to the newest body through autosave.editWith.
import type { ChronologyEntry, Fact, MatterBodyV1, ModelSectionId, Question, SectionDraft, SectionId } from '@arzi/core/matter';

/** The part of an answer that is new; everything else in the answer is the old snapshot. */
export type AnswerDelta =
  | { kind: 'extract'; facts: Fact[]; chronology: ChronologyEntry[]; questions: Question[] }
  | { kind: 'section'; sectionId: ModelSectionId; draft: SectionDraft; questions: Question[] };

const idsOf = (rows: readonly { id: string }[]): Set<string> => new Set(rows.map((row) => row.id));

/** Rows of `after` whose id is not in `before`. Order and content come from the answer. */
const added = <T extends { id: string }>(before: readonly T[], after: readonly T[]): T[] => {
  const known = idsOf(before);
  return after.filter((row) => !known.has(row.id));
};

/** The extraction answer's new facts, chronology entries and questions. */
export const extractDelta = (sent: MatterBodyV1, answer: MatterBodyV1): AnswerDelta => ({
  kind: 'extract',
  facts: added(sent.facts, answer.facts),
  chronology: added(sent.chronology, answer.chronology),
  questions: added(sent.questions, answer.questions),
});

/**
 * The section answer's new draft and questions.
 *
 * appendRevision puts the new revision last and leaves every earlier one as it was, so the last revision of the
 * answer's section is the new one. A revision the newest body already holds (same paragraph texts) is not added
 * twice: a double click on Confirm must not make two identical revisions.
 */
export const sectionDelta = (sent: MatterBodyV1, answer: MatterBodyV1, sectionId: ModelSectionId): AnswerDelta | null => {
  const drafted = answer.sections[sectionId];
  if (drafted === undefined || drafted.revisions.length === 0) return null;
  return {
    kind: 'section',
    sectionId,
    draft: drafted,
    questions: added(sent.questions, answer.questions),
  };
};

/** The highest revision number the matter holds for a section, 0 when it holds none. */
const highestRev = (draft: SectionDraft | undefined): number =>
  (draft?.revisions ?? []).reduce((top, revision) => Math.max(top, revision.rev), 0);

const sameParagraphs = (a: SectionDraft['revisions'][number], b: SectionDraft['revisions'][number]): boolean =>
  a.paragraphs.length === b.paragraphs.length
  && a.paragraphs.every((p, i) => p.id === b.paragraphs[i]?.id && p.text === b.paragraphs[i]?.text);

/** Facts that differ, by id or text, between the snapshot the call used and the newest body. */
const changedFactIds = (sent: MatterBodyV1, current: MatterBodyV1): string[] => {
  const before = new Map(sent.facts.map((fact) => [fact.id, fact.text] as [string, string]));
  const changed = current.facts.filter((fact) => before.get(fact.id) !== fact.text).map((fact) => fact.id);
  for (const fact of sent.facts) if (!current.facts.some((row) => row.id === fact.id)) changed.push(fact.id);
  return changed;
};

const registerChanged = (sent: MatterBodyV1, current: MatterBodyV1): boolean =>
  JSON.stringify(sent.parties) !== JSON.stringify(current.parties);

/**
 * The newest section draft with the answer's new revision added.
 *
 * The revision number comes from the highest stored revision of the NEWEST body, never from the snapshot, so a
 * revision made in another tab in the meantime never shares its number. When the facts or the register moved while
 * the call ran, the new revision is marked stale, because it was drafted from text that is no longer current.
 */
export const withSectionAnswer = (current: MatterBodyV1, sent: MatterBodyV1, answer: MatterBodyV1,
  sectionId: ModelSectionId, reason: string): MatterBodyV1 | null => {
  const adding = sectionDelta(sent, answer, sectionId);
  if (adding === null || adding.kind !== 'section') {
    // The answer brought no revision at all (every paragraph was dropped): the section stays as it is, and the
    // questions that say why are still worth keeping, once each.
    const kept = added(sent.questions, answer.questions)
      .filter((question) => !current.questions.some((row) => row.id === question.id));
    return kept.length === 0 ? null : { ...current, questions: [...current.questions, ...kept] };
  }
  const incoming = adding.draft.revisions[adding.draft.revisions.length - 1];
  if (incoming === undefined) return null;

  const existing = current.sections[sectionId];
  if (existing !== undefined && existing.revisions.some((revision) => sameParagraphs(revision, incoming))) {
    // Already on the newest body: only the questions can still be new.
    return { ...current, questions: [...current.questions, ...adding.questions] };
  }

  const rev = highestRev(existing) + 1;
  const stale = changedFactIds(sent, current).length > 0 || registerChanged(sent, current);
  const draft: SectionDraft = {
    sectionId,
    status: stale ? 'stale' : 'drafted',
    currentRev: rev,
    staleBecause: stale ? reason : null,
    revisions: [...(existing?.revisions ?? []), { ...incoming, rev }],
  };
  return {
    ...current,
    sections: { ...current.sections, [sectionId as SectionId]: draft },
    questions: [...current.questions, ...adding.questions],
  };
};

/** The newest body with the extraction answer's new facts, chronology entries and questions added, by id. */
export const withExtractAnswer = (current: MatterBodyV1, sent: MatterBodyV1, answer: MatterBodyV1): MatterBodyV1 => {
  const adding = extractDelta(sent, answer);
  if (adding.kind !== 'extract') return current;
  return {
    ...current,
    facts: [...current.facts, ...adding.facts.filter((fact) => !current.facts.some((row) => row.id === fact.id))],
    chronology: [...current.chronology,
      ...adding.chronology.filter((entry) => !current.chronology.some((row) => row.id === entry.id))],
    questions: [...current.questions,
      ...adding.questions.filter((question) => !current.questions.some((row) => row.id === question.id))],
  };
};
