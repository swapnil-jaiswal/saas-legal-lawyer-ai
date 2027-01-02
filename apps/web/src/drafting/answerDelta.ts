// What a model answer ADDS, and how it lands on the newest body.
//
// runSection and runExtract build their answer from the matter they were given, so their `matter` holds that old
// snapshot plus the new part. Copying it back would drop everything the advocate typed while the call ran. These
// functions take the snapshot the call was built from and the answer, and return only the new part; the workspace
// then applies it to the version it was asked for through autosave.editLine.
import { withParty } from '@arzi/core/staleReasons';
import { oldNamesFor, saysAny, wrongNames } from './partyNames';
import type { Party, ChronologyEntry, Fact, MatterBodyV1, ModelSectionId, Question, SectionDraft, SectionId } from '@arzi/core/matter';
import type { DocTypeId } from '@arzi/core/doctype';
import { definitionFor } from '@arzi/core/buildDocument';
import { withDateFacts } from '@arzi/core/dateFacts';
import { basisOf } from '@arzi/core/oneBasis';
import { capRevisions, revisionInForce, SECTION_CATALOGUE, toPromptMatter, v1DefinitionOf } from '@arzi/core/sections';
import { docAnswerLines } from '@arzi/core/docAnswers';
import { isNewPaperLayout } from '@arzi/core/paperLayout';
import { V1_DOC_TYPES } from '@arzi/core/apiNext';
import { EXTRACT_NOTICES } from '@arzi/core/clientQuestions';
import { questionKey } from '../features/questions/questionGroups';

/** The part of an answer that is new; everything else in the answer is the old snapshot. */
export type AnswerDelta =
  | { kind: 'extract'; facts: Fact[]; chronology: ChronologyEntry[]; questions: Question[] }
  | { kind: 'section'; sectionId: ModelSectionId; draft: SectionDraft; questions: Question[] };

const idsOf = (rows: readonly { id: string }[]): Set<string> => new Set(rows.map((row) => row.id));

/**
 * White space, and the characters that are invisible to a reader: a zero-width space, a word joiner, a soft hyphen,
 * the byte-order mark. A paragraph made of these says nothing, whatever its bytes are.
 */
const INVISIBLE = /\s|\u00ad|\u180e|\u200b|\u200c|\u200d|\u2060|\ufeff/g;
/** What the citation clean-up leaves where a citation it took out stood. */
const REMOVED_PLACEHOLDER = /\[\s*citation\s+removed\s*\]/gi;

/**
 * True when a paragraph still says something to a reader.
 *
 * The clean-up can take away every word a paragraph held: an unknown marker leaves nothing at all, and an unlisted
 * citation leaves its placeholder. A paragraph that is only space, only the placeholder and punctuation, or only
 * characters no one can see must not be written into a revision: an empty revision would blank a section on screen.
 */
export const hasWording = (text: string): boolean =>
  typeof text === 'string' && /[\p{L}\p{N}]/u.test(text.replace(REMOVED_PLACEHOLDER, ' ').replace(INVISIBLE, ' '));

/** Rows of `after` whose id is not in `before`. Order and content come from the answer. */
const added = <T extends { id: string }>(before: readonly T[], after: readonly T[]): T[] => {
  const known = idsOf(before);
  return after.filter((row) => !known.has(row.id));
};

/**
 * The key of a question: the section it stands in and the key questionGroups.ts gives its text and factKey (case,
 * white space, end punctuation and the kind of quotes or dashes are of no account). A question the matter already
 * holds is the same question, whether it is open, answered or dismissed.
 */
const questionKeyOf = (question: Question): string =>
  `${question.sectionId ?? ''}\u0000${questionKey(question.text, question.factKey)}`;

/** Words as a reader compares them: white space and capitals are of no account. Every other difference counts. */
const sameWords = (text: string | null | undefined): string => (text ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();

const factKey = (fact: Fact): string => JSON.stringify([fact.source, sameWords(fact.text)]);
/** The words of a row of dates. A row without written words has only its calendar date to tell it by. */
const entryKey = (entry: ChronologyEntry): string =>
  JSON.stringify([sameWords(entry.dateText) || entry.date, sameWords(entry.event)]);
/** Written words that name their year settle the day; "5th January" does not. */
const NAMES_YEAR = /\p{Nd}{4}|\p{Nd}\s*[./-]\s*\p{Nd}{1,2}\s*[./-]\s*\p{Nd}{2}/u;
/**
 * Two rows with the same words are one row, whatever day the advocate chose in the calendar since. Only when the words
 * name no year and each row has another calendar day are they two: "5th January" of two years.
 */
const sameDay = (one: ChronologyEntry, other: ChronologyEntry): boolean =>
  one.date === null || other.date === null || one.date === other.date || NAMES_YEAR.test(one.dateText);

/**
 * The rows that say something no row of `before` says, each once. A second reading of the same facts brings the same
 * rows under new ids. A row the advocate reworded no longer matches, so the reading's words come back beside it; a row
 * removed before the reading was asked for is no longer in `before`, so it comes back as proposed.
 */
const unsaid = <T extends { id: string }>(before: readonly T[], rows: readonly T[], key: (row: T) => string,
  alike: (one: T, other: T) => boolean = () => true): T[] => {
  const seen = new Map<string, T[]>();
  const add = (row: T): void => { seen.set(key(row), [...(seen.get(key(row)) ?? []), row]); };
  before.forEach(add);
  return rows.filter((row) => {
    if ((seen.get(key(row)) ?? []).some((one) => alike(one, row))) return false;
    add(row);
    return true;
  });
};

const READING_NOTES: readonly string[] = Object.values(EXTRACT_NOTICES);

/**
 * The answer's questions that the newest body does not already hold, by id and by the question itself: the same
 * question for the same section is asked once, so a new draft that doubts the same figure does not add a second copy
 * of a question the advocate already answered, and two identical questions of one answer land as one.
 */
const freshQuestions = (before: readonly Question[], after: readonly Question[]): Question[] => {
  // A note about what one reading left out or cut off is about that reading: only one still open stands for it.
  const seen = new Set(before.filter((row) => row.status === 'open' || !READING_NOTES.includes(row.text)).map(questionKeyOf));
  const kept: Question[] = [];
  for (const question of after) {
    if (before.some((row) => row.id === question.id)) continue;
    const key = questionKeyOf(question);
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(question);
  }
  return kept;
};

/** The extraction answer's new facts, chronology entries and questions. */
export const extractDelta = (sent: MatterBodyV1, answer: MatterBodyV1): AnswerDelta => ({
  kind: 'extract',
  facts: unsaid(sent.facts, added(sent.facts, answer.facts), factKey),
  chronology: unsaid(sent.chronology, added(sent.chronology, answer.chronology), entryKey, sameDay),
  questions: added(sent.questions, answer.questions),
});

/**
 * The section answer's new draft and questions.
 *
 * appendRevision puts the new revision last and leaves every earlier one as it was, so the last revision of the
 * answer's section is the new one. An answer equal to the revision in force (same words and fact links) is not added
 * twice: a double click on Confirm must not make two identical revisions.
 */
export const sectionDelta = (sent: MatterBodyV1, answer: MatterBodyV1, sectionId: ModelSectionId): AnswerDelta | null => {
  const drafted = answer.sections[sectionId];
  if (drafted === undefined) return null;
  const last = drafted.revisions[drafted.revisions.length - 1];
  if (last === undefined) return null;
  // An answer with nothing to draft still carries the draft it was asked from. Its last revision is one already held,
  // and adding it again would put an old text over the revision the advocate chose.
  const held = (sent.sections[sectionId]?.revisions ?? []).some((revision) => JSON.stringify(revision) === JSON.stringify(last));
  if (held) return null;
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
  && a.paragraphs.every((p, i) => {
    const other = b.paragraphs[i];
    if (other === undefined || p.id !== other.id || p.text !== other.text) return false;
    const factIds = new Set(p.factIds);
    const otherIds = new Set(other.factIds);
    return factIds.size === otherIds.size && [...otherIds].every((factId) => factIds.has(factId));
  });

// Every stored field of a paragraph compared: a basis or hand-edit mark set while the call ran is a change too.
const sameParagraphRecords = (a: SectionDraft['revisions'][number], b: SectionDraft['revisions'][number]): boolean =>
  a.paragraphs.length === b.paragraphs.length
  && a.paragraphs.every((p, i) => {
    const other = b.paragraphs[i];
    if (other === undefined || p.id !== other.id || p.text !== other.text || p.basis !== other.basis
      || p.editedBy !== other.editedBy || p.editedAt !== other.editedAt) return false;
    const factIds = new Set(p.factIds);
    const otherIds = new Set(other.factIds);
    return factIds.size === otherIds.size && [...otherIds].every((factId) => factIds.has(factId));
  });

/** Facts that differ, by id or text, between the snapshot the call used and the newest body. */
const changedFactIds = (sent: MatterBodyV1, current: MatterBodyV1): string[] => {
  const before = new Map(sent.facts.map((fact) => [fact.id, fact.text] as [string, string]));
  const changed = current.facts.filter((fact) => before.get(fact.id) !== fact.text).map((fact) => fact.id);
  for (const fact of sent.facts) if (!current.facts.some((row) => row.id === fact.id)) changed.push(fact.id);
  return changed;
};

const registerChanged = (sent: MatterBodyV1, current: MatterBodyV1): boolean =>
  JSON.stringify(sent.parties.filter((party) => party.hidden !== true))
  !== JSON.stringify(current.parties.filter((party) => party.hidden !== true));

/**
 * True when anything else the section request carries moved: the confirmed chronology, the annexures, the interview
 * answers, the impugned order, the relief, the stay, the answered questions and the dates the advocate typed in this
 * document type's date fields. Read through the request builder's own view of the matter (toPromptMatter), so this
 * compares exactly the text the model was given and nothing it was not: the bare facts and a proposed entry are not in
 * a request and never mark an answer out of date.
 *
 * The typed dates are added the same way runSection adds them (withDateFacts), and from the same document type, so the
 * two cannot judge one draft against two sets of dates: `docType` is the type the call was made for, exactly as
 * runSection takes it, and a matter that names none falls back to its own. A date corrected while the call ran
 * therefore marks the answer stale, where before the section read as current and could be approved over a date it was
 * never judged against.
 */
type PassageText = (authorityId: string, passageId: string) => string | null;

/**
 * The interview, stay and document-type answers one section's drafting request carries, as one comparable text. The
 * interview and the stay travel with every section; a document type's answers go where its request builder puts them.
 * The order of the interview entries, an empty entry and the space around an answer say nothing, so none of them counts.
 *
 * A typed date that the paper's own table prints counts like an answer: corrected after the drafting, it would print
 * beside the older date in the text. Only in a new draft, whose table holds the date.
 */
export const answersSentTo = (m: MatterBodyV1, sectionId: SectionId,
  docType: DocTypeId | undefined = m.docTypeId): string => {
  const view = toPromptMatter(m);
  const definition = docType !== undefined && !V1_DOC_TYPES.includes(docType)
    ? definitionFor(docType) : v1DefinitionOf(sectionId);
  const newDraft = isNewPaperLayout(m);
  const tableDates = newDraft
    ? (definition?.answersTable?.rows ?? []).flatMap((row) => (row.kind === 'date'
      ? [[row.field, (m.dateValues?.[row.field] ?? '').trim()]] : [])).filter(([, value]) => value !== '') : [];
  return JSON.stringify([
    view.interview.map((entry) => ({ ...entry, answer: entry.answer.trim() })).filter((entry) => entry.answer !== '')
      .sort((a, b) => a.key.localeCompare(b.key)),
    { ...view.stay, interimRelief: view.stay.interimRelief.trim() },
    definition === null ? [] : docAnswerLines(definition, m.docAnswers, newDraft),
    ...(tableDates.length === 0 ? [] : [tableDates]),
  ]);
};

const promptView = (m: MatterBodyV1, docType: DocTypeId | undefined, sectionId: ModelSectionId,
  passageText?: PassageText): string => {
  const spec = SECTION_CATALOGUE.find((row) => row.id === sectionId);
  const context = (spec?.contextFrom ?? []).flatMap((id) => {
    const rev = revisionInForce(m.sections[id]);
    if (rev === null) return [];
    return [{ sectionId: id, paragraphs: rev.paragraphs.map((p) => ({
      id: p.id, text: p.text, factIds: [...p.factIds], basis: basisOf(m, p) })) }];
  });
  // Only the passages the request builder would carry: one whose text is not verified is left out, and an
  // authority left with no passage never reaches the request, so its changes never mark an answer out of date.
  const authorities = m.authorities.flatMap((entry) => {
    const passages = entry.passages
      .filter((p) => passageText === undefined || passageText(entry.authority.id, p.id) !== null)
      .map((p) => ({ id: p.id, sha256: p.sha256 }));
    return passages.length === 0 ? []
      : [{ id: entry.authority.id, title: entry.authority.title, citation: entry.authority.citation, passages }];
  });
  // A word hidden while the call ran is no party (hidden: true): the guard may add one at Confirm, and it changes
  // nothing the draft rested on, so it is left out of the comparison on both sides.
  const named = { ...m, parties: m.parties.filter((party) => party.hidden !== true) };
  return JSON.stringify({
    matter: toPromptMatter(withDateFacts(named, definitionFor(docType ?? m.docTypeId ?? ''))),
    language: m.draftLanguage === 'hi' ? 'hi' : null,
    context,
    authorities,
    answers: answersSentTo(m, sectionId, docType ?? m.docTypeId),
  });
};

const inputsMoved = (sent: MatterBodyV1, current: MatterBodyV1, docType: DocTypeId | undefined,
  sectionId: ModelSectionId, passageText?: PassageText): boolean =>
  promptView(sent, docType, sectionId, passageText) !== promptView(current, docType, sectionId, passageText);

/**
 * The newest section draft with the answer's new revision added.
 *
 * The revision number comes from the highest stored revision of the NEWEST body, never from the snapshot, so a
 * revision made in another tab in the meantime never shares its number. When the facts or the register moved while
 * the call ran, the new revision is marked stale, because it was drafted from text that is no longer current.
 *
 * `docType` is the document type runSection drafted under, so the typed dates it judged the answer against are the
 * same dates weighed here. Left out, the matter's own type is used, as before.
 */
export const withSectionAnswer = (current: MatterBodyV1, sent: MatterBodyV1, answer: MatterBodyV1,
  sectionId: ModelSectionId, reason: string, docType?: DocTypeId, passageText?: PassageText,
  opened: readonly Party[] = [], reviseVersion?: 2): MatterBodyV1 | null => {
  const adding = sectionDelta(sent, answer, sectionId);
  const incoming = adding !== null && adding.kind === 'section'
    ? adding.draft.revisions[adding.draft.revisions.length - 1]
    : undefined;
  // Piece C2: a change-only answer carries the whole merged section, so if the section in force moved while the call
  // ran its untouched paragraphs would be put back to older words. Refuse the write on any mismatch.
  if (reviseVersion === 2) {
    const was = revisionInForce(sent.sections[sectionId]);
    const now = revisionInForce(current.sections[sectionId]);
    // Called again on the body this same answer already made: the idempotent return below handles it and writes
    // only questions the body does not hold yet.
    const already = incoming !== undefined && now !== null && sameParagraphRecords(now, incoming);
    if (!already && (was === null ? now !== null : now === null || !sameParagraphRecords(was, now))) return null;
  }
  // The answer brought no revision at all, or one with no word left in it after the citation clean-up. An empty
  // revision must never become the one in force: the section stays exactly as it is, and the questions that say why
  // are still worth keeping, once each.
  if (adding === null || adding.kind !== 'section' || incoming === undefined
    || !incoming.paragraphs.some((paragraph) => hasWording(paragraph.text))) {
    const kept = freshQuestions(current.questions, added(sent.questions, answer.questions));
    return kept.length === 0 ? null : { ...current, questions: [...current.questions, ...kept] };
  }

  const existing = current.sections[sectionId];
  // Only the revision in force is compared: words the model brings back that match an older, replaced revision are a
  // new draft of the section, while the same words as the text on screen are the same revision asked twice.
  const inForce = revisionInForce(existing);
  if (inForce !== null && sameParagraphs(inForce, incoming)) {
    // Already on the newest body: only the questions the body does not hold yet can still be new. Called a second time
    // on the body this call made, it writes nothing at all, which is what a store that runs it twice needs.
    const fresh = freshQuestions(current.questions, adding.questions);
    return fresh.length === 0 ? current : { ...current, questions: [...current.questions, ...fresh] };
  }

  const rev = highestRev(existing) + 1;
  const stale = changedFactIds(sent, current).length > 0 || registerChanged(sent, current)
    || inputsMoved(sent, current, docType, sectionId, passageText);
  // The text may say a name changed while it was drafted, or one the draft was opened with that facts still hold. A
  // side changed before the request is in the request, so the opening register is read for names alone.
  const named = saysAny(incoming.paragraphs,
    [...wrongNames(sent.parties, current.parties), ...oldNamesFor(opened, current.parties, existing, false)]);
  const landed: SectionDraft = {
    sectionId,
    status: stale ? 'stale' : 'drafted',
    currentRev: rev,
    staleBecause: stale ? reason : null,
    revisions: capRevisions([...(existing?.revisions ?? []), { ...incoming, rev }], inForce),
  };
  const draft = named ? withParty(landed) : landed;
  return {
    ...current,
    sections: { ...current.sections, [sectionId as SectionId]: draft },
    questions: [...current.questions, ...freshQuestions(current.questions, adding.questions)],
  };
};

/** The newest body with the extraction answer's new facts, chronology entries and questions added, each once. */
export const withExtractAnswer = (current: MatterBodyV1, sent: MatterBodyV1, answer: MatterBodyV1): MatterBodyV1 => {
  const adding = extractDelta(sent, answer);
  if (adding.kind !== 'extract') return current;
  return {
    ...current,
    facts: [...current.facts,
      ...unsaid(current.facts, added(current.facts, adding.facts), factKey)],
    chronology: [...current.chronology,
      ...unsaid(current.chronology, added(current.chronology, adding.chronology), entryKey, sameDay)],
    questions: [...current.questions, ...freshQuestions(current.questions, adding.questions)],
  };
};
