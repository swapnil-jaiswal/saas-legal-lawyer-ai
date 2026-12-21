import type { IsoDateTime } from '@arzi/core/types';
import type * as M from '@arzi/core/matter';
import { definitionFor, sectionRequiresFacts } from '@arzi/core/buildDocument';
import { docAnswerLines } from '@arzi/core/docAnswers';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { withDateFacts } from '@arzi/core/dateFacts';
import { toPromptMatter } from '@arzi/core/sections';
import { translate } from '@arzi/core/i18n';
import type { ClientErrorCode, DraftingResult, RunSection } from '../contract';
import { answersThis } from './answerChecks';
import { hasWording } from './answerDelta';
import { V1_DOC_TYPES } from '@arzi/core/apiNext';
import { withDocAnswerHidden } from './docAnswerNames';

const NO_REGISTER = 'No party name is in the register yet, so no request can be sent';
// The stage 6 words, read from the catalogue: the facts live in the Brief step Facts and dates, not an Entry tab.
const NO_CONFIRMED_FACT = translate('en', 'workspace.msg.confirm_fact_first');
const CUT_OFF = 'The answer stopped before its end, so it was not used. Your section is as it was. Draft it again, or ask for a shorter section';
const INVALID_OUTPUT = 'The model answer is not a section this app can read';

/**
 * The advocate's own texts that a figure in a drafted paragraph may stand on: everything the section request carries
 * from the advocate's own hand — the confirmed facts, the confirmed chronology, the annexure descriptions, the
 * interview answers, the impugned order, the relief and the stay sought, and the answers to questions.
 *
 * They are read through toPromptMatter, the very view buildSectionRequest builds the request from, so the check and
 * the request cannot disagree about which entry is in the matter: a proposed chronology entry is in neither, a
 * confirmed one is in both. The question beside an answer is the model's own text, so only the answer is taken. The
 * instruction for this section is the advocate's too and is added beside the view, since a first draft leaves it out
 * of the body. Nothing read here is sent anywhere: it widens only what a paragraph is judged against.
 */
export const advocateTextsOf = (m: M.MatterBodyV1, instruction: string | null = null,
  definition: DocTypeDefinition | null = null): string[] => {
  const view = toPromptMatter(m);
  return [
    ...view.facts.map((fact) => fact.text),
    ...view.chronology.flatMap((entry) => [entry.dateText, entry.event]),
    ...view.annexures.map((entry) => entry.description),
    ...view.interview.map((entry) => entry.answer),
    ...(view.impugnedOrder === null ? [] : [view.impugnedOrder.text]),
    view.reliefSought,
    view.stay.sought ? view.stay.interimRelief : '',
    ...view.answers.map((entry) => entry.answer),
    // The document-type answers are part of the request's answers, through the same projection the request uses.
    ...(definition === null ? [] : docAnswerLines(definition, m.docAnswers).map((line) => line.answer)),
    ...(instruction === null ? [] : [instruction]),
  ].filter((text) => text.trim() !== '');
};

/** A refusal before or during the call. The matter is never touched on this path. */
const failed = (code: ClientErrorCode, message: string, retryable: boolean,
  stop?: Extract<DraftingResult, { ok: false }>['stop']): DraftingResult =>
  ({ ok: false, code, message, retryable, ...(stop === undefined ? {} : { stop }) });

const openQuestion = (origin: M.QuestionOrigin, text: string, sectionId: M.SectionId, at: IsoDateTime,
  newId: () => string, leftOutReason?: M.LeftOutReason): M.Question =>
  ({ id: newId(), origin, sectionId, text, factKey: null, status: 'open', answer: null, createdAt: at, answeredAt: null,
    ...(leftOutReason === undefined ? {} : { leftOutReason }) });

/**
 * Drafts or revises one section.
 *
 * The order is fixed: mask the whole register, build, mask, call, parse, ground on the masked answer, check
 * markers and unlisted citations, unmask, then append one revision holding the whole section and the new
 * questions. Every check runs on masked text; real names come back only after the last one. The given matter
 * is never changed: a new body is built from it, and any failure leaves it as it was.
 */
export const runSection: RunSection = async (input, deps) => {
  const { matterId, matter, sectionId, instruction, passageText, docType } = input;
  const { build, client, core } = deps;
  const draftType = docType ?? matter.docTypeId ?? 'petition';
  const needsFacts = sectionRequiresFacts(draftType, sectionId);

  // An empty register means no name can be masked, so the call is refused before anything is built.
  const registerMap = core.buildMaskMapFromParties(matter.parties);
  if (registerMap.entries.every((entry) => entry.hidden === true)) return failed('unmasked_name', NO_REGISTER, false);
  const definition = definitionFor(draftType);
  // One mask map for the request and the reply: the register's entries plus the hidden document-answer names and
  // numbers the body builder masks on the wire, so every token sent can be read back and unmasked here.
  const map = !V1_DOC_TYPES.includes(draftType)
    ? withDocAnswerHidden(registerMap, definition, matter.docAnswers, matter.facts) : registerMap;
  // A section its definition marks as needing a fact is refused before anything is sent when the matter holds no
  // confirmed fact (a date the advocate typed in this type's date fields stands as one). A section that needs none
  // is still drafted.
  if (needsFacts && !withDateFacts(matter, definitionFor(draftType)).facts
      .some((fact) => fact.status === 'confirmed')) {
    return failed('invalid_output', NO_CONFIRMED_FACT, false);
  }

  // The previewed body is the one that goes out, byte for byte; otherwise this runner builds its own.
  let outgoing = input.body;
  if (outgoing === undefined) {
    const request = core.buildSectionRequest({
      m: matter, matterId, sectionId, instruction, requestId: deps.newId(), passageText,
    });
    const body = build('model', request, map);
    if (!body.ok) return failed(body.code, body.message, false);
    outgoing = body.body;
  }

  // Closed or another account since the body was built: nothing is sent.
  if (deps.signal?.aborted) return failed('network', '', false);

  const answer = await client.call(outgoing);
  if (deps.signal?.aborted) return failed('network', '', false);
  if (!answer.ok) return failed(answer.code, answer.message, answer.retryable, answer.stop);

  if (!answersThis(outgoing.json, answer.data)) return failed('invalid_output', INVALID_OUTPUT, false);
  // Half a section never replaces a whole one.
  if (answer.data.truncated) return failed('invalid_output', CUT_OFF, false);

  const parsed = core.parseSectionOutput(answer.data.output);
  if (parsed === null) return failed('invalid_output', INVALID_OUTPUT, false);

  const at = deps.now();
  // A date the advocate typed in this type's date fields is a statement they made, so it stands behind a paragraph
  // the way a confirmed fact does. It is added here for this check only: the matter keeps exactly its own facts.
  const facts = new Map<string, string>(
    withDateFacts(matter, definition).facts.filter((f) => f.status === 'confirmed').map((f) => [f.id, f.text] as [string, string]),
  );
  const knownTokens = new Set(map.entries.map((e) => e.token));
  const previous = matter.sections[sectionId]?.revisions.at(-1)?.paragraphs ?? [];

  // The texts of the advocate's own that a figure may stand on but that are no confirmed fact: the chronology, the
  // annexure descriptions, the interview answers, the impugned order, the relief and the stay sought, the answers and
  // this section's instruction. They are read through the request's own view of the matter, so a proposed entry is in
  // neither and a confirmed one is in both. Read here for this check only; the body that goes out is built as before.
  const advocateTexts = advocateTextsOf(matter, instruction, definition);

  // Grounding judges the masked answer against confirmed facts only; a paragraph it drops becomes a question.
  const grounded = core.enforceGrounding(parsed, {
    sectionId,
    requiresFacts: needsFacts,
    facts,
    advocateTexts,
    knownTokens,
    existingIds: new Set(previous.map((p) => p.id)),
    now: at,
    newId: deps.newId,
  });

  // Markers and citations are checked on masked text too, and each one taken out becomes a question.
  const authorities = matter.authorities.map((entry) => entry.authority);
  const citeQuestions: M.Question[] = [];
  const paragraphs = grounded.paragraphs.map((p) => {
    const markers = core.validateCiteMarkers(p.text, matter.authorities);
    for (const marker of markers.removed) {
      citeQuestions.push(openQuestion('citation',
        `A citation marker was removed because it could not be checked: ${marker}. Add the authority and its passage again, or take the reference out.`,
        sectionId, at, deps.newId, 'citation_marker'));
    }
    const unlisted = core.stripUnlisted(markers.text, authorities, matter.earlierProceedingRefs);
    for (const hit of unlisted.removed) {
      citeQuestions.push(openQuestion('citation',
        `A citation was removed because it is not on the authorities list: ${hit.text}. Add it to the list, or take the reference out.`,
        sectionId, at, deps.newId, 'citation_not_listed'));
    }
    return { ...p, text: unlisted.text };
  });

  // Real names come back only here, after every check has run on the masked text. A paragraph the clean-up left with
  // no words — its marker taken out, or its citation replaced by the placeholder and nothing else — is dropped, so an
  // empty revision is never written; the questions that took its words away are kept below.
  const savedParagraphs = core.unmaskDeep(paragraphs.filter((p) => hasWording(p.text)), map);
  const questions = core.unmaskDeep([...grounded.questions, ...citeQuestions], map);

  // No paragraph survived the checks: nothing is drafted, and an empty revision must never become the one in force.
  // The questions that say why it came to nothing are kept, so the advocate can answer them.
  if (savedParagraphs.length === 0) {
    return { ok: true, matter: { ...matter, questions: [...matter.questions, ...questions] },
      usage: answer.data.usage, addedQuestions: questions.length };
  }

  const next = core.appendRevision({ ...matter, questions: [...matter.questions, ...questions] }, sectionId,
    savedParagraphs, {
      instruction,
      model: answer.data.usage.model || null,
      promptVersion: answer.data.usage.promptVersion || null,
      at,
    });

  return { ok: true, matter: next, usage: answer.data.usage, addedQuestions: questions.length };
};
