import type { IsoDateTime } from '@arzi/core/types';
import type * as M from '@arzi/core/matter';
import { definitionFor, sectionRequiresFacts } from '@arzi/core/buildDocument';
import { docAnswerLines } from '@arzi/core/docAnswers';
import { isNewPaperLayout, sharedWordKeepsOwnMark } from '@arzi/core/paperLayout';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { withDateFacts } from '@arzi/core/dateFacts';
import { promptMatterFreeTexts, revisionInForce, toPromptMatter } from '@arzi/core/sections';
import { translate } from '@arzi/core/i18n';
import type { ClientErrorCode, DraftingResult, RunSection } from '../contract';
import { answersThis } from './answerChecks';
import { hasWording } from './answerDelta';
import { withRequestHidden } from './docAnswerNames';
import { guardLinkedRequest, withLeaveSkip } from './caseGuardRequest';
import { canonicalPartyMarks, settlePartyMarks } from '@arzi/core/partyMarks';
import { wordsChanged } from '@arzi/core/paragraphEdit';
import { mergeSectionChange, parseSectionChangeOutput, refersTo } from '@arzi/core/sectionChange';
import { paragraphPrints } from '@arzi/core/paragraphPrints';

const NO_REGISTER = 'No party name is in the register yet, so no request can be sent';
// The stage 6 words, read from the catalogue: the facts live in the Brief step Check facts and dates, not an Entry tab.
const NO_CONFIRMED_FACT = translate('en', 'workspace.msg.confirm_fact_first');
const CUT_OFF = 'The answer stopped before its end, so it was not used. Your section is as it was. Draft it again, or ask for a shorter section';
const INVALID_OUTPUT = 'The model answer is not a section this app can read';
const NOTHING_SENT = translate('en', 'case_names.answer_first');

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
    ...promptMatterFreeTexts(view),
    // The document-type answers are part of the request's answers, through the same projection the request uses.
    ...(definition === null ? [] : docAnswerLines(definition, m.docAnswers, isNewPaperLayout(m)).map((line) => line.answer)),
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
  const { matterId, matter: givenMatter, sectionId, instruction, passageText, docType } = input;
  const { build, client, core } = deps;
  const draftType = docType ?? givenMatter.docTypeId ?? 'petition';
  const needsFacts = sectionRequiresFacts(draftType, sectionId);

  // A body without the request it was built from cannot be walked for the names it carries: refuse it rather than
  // guess a different map from the matter view.
  if (input.body !== undefined && input.request === undefined) return failed('invalid_output', INVALID_OUTPUT, false);
  // The previewed body is the one that goes out, byte for byte; otherwise this runner builds its own. The built
  // request is also what the mask map is derived from, so the map that masked the wire and the map that unmasks the
  // reply are the same map over the same object.
  const requestId = input.request?.requestId ?? deps.newId();
  const buildRequest = (m: M.MatterBodyV1) => input.request ?? core.buildSectionRequest({
    m, matterId, sectionId, instruction, requestId, passageText,
  });
  const guarded = guardLinkedRequest({ matter: givenMatter, people: input.people ?? null, build: buildRequest,
    newId: deps.newId, names: input.names ?? input.nameGate?.names() ?? { choices: null, leaves: {} } });
  if (guarded.open.length > 0) {
    input.nameGate?.ask(guarded.open, input.retry ?? (() => { void runSection(input, deps); }));
    return failed('unmasked_name', NOTHING_SENT, false);
  }
  const matter = guarded.matter;
  const definition = definitionFor(draftType);

  // An empty register means no name can be masked, so the call is refused before anything is built.
  const registerMap = core.buildMaskMapFromParties(matter.parties, { sharedWordOwnToken: sharedWordKeepsOwnMark(matter) });
  if (registerMap.entries.every((entry) => entry.hidden === true)) return failed('unmasked_name', NO_REGISTER, false);
  // A section its definition marks as needing a fact is refused before anything is sent when the matter holds no
  // confirmed fact (a date the advocate typed in this type's date fields stands as one). A section that needs none
  // is still drafted.
  if (needsFacts && !withDateFacts(matter, definitionFor(draftType)).facts
      .some((fact) => fact.status === 'confirmed')) {
    return failed('invalid_output', NO_CONFIRMED_FACT, false);
  }

  let outgoing = input.body;
  const request = guarded.request;
  // A body without the request it was built from cannot be walked for the names it carries: refuse it rather than
  // guess a different map from the matter view.
  if (request === undefined) return failed('invalid_output', INVALID_OUTPUT, false);
  const map = withLeaveSkip(withRequestHidden(registerMap, definition, matter, request), guarded.leave);
  // A body prepared earlier than a hidden name the guard just added is not trusted: the body is built again from the
  // guarded request and map, so no register name goes out in it.
  if (outgoing !== undefined && guarded.added.length > 0) outgoing = undefined;
  if (outgoing === undefined) {
    const body = build('model', request, map);
    if (!body.ok) return failed(body.code, body.message, false);
    outgoing = body.body;
  }
  if (outgoing === undefined) return failed('invalid_output', INVALID_OUTPUT, false);

  // Closed or another account since the body was built: nothing is sent.
  if (deps.signal?.aborted) return failed('network', '', false);

  const answer = await client.call(outgoing);
  if (deps.signal?.aborted) return failed('network', '', false);
  if (!answer.ok) return failed(answer.code, answer.message, answer.retryable, answer.stop);

  if (!answersThis(outgoing.json, answer.data)) return failed('invalid_output', INVALID_OUTPUT, false);
  // Half a section never replaces a whole one.
  if (answer.data.truncated) return failed('invalid_output', CUT_OFF, false);

  const previousParagraphs = revisionInForce(matter.sections[sectionId])?.paragraphs ?? [];
  type ChangeStep =
    | { kind: 'keep'; paragraph: M.Paragraph }
    | { kind: 'changed'; id: string; original: M.Paragraph }
    | { kind: 'added'; id: string };
  let changeSteps: readonly ChangeStep[] | null = null;
  const parsedAnswer = (() => {
    // Piece C2: a change-only revision (version 2) answers with changed, added and removed paragraphs by id; the
    // pure merge in core puts them onto the section in force. Only the changed and added paragraphs are judged here;
    // the untouched ones are carried through exactly as they are, and a replacement that fails is not applied.
    if (request.task === 'revise_section' && request.reviseVersion === 2) {
      const changeAnswer = parseSectionChangeOutput(answer.data.output);
      if (changeAnswer === null) return null;
      const merged = mergeSectionChange(previousParagraphs, changeAnswer);
      if (!merged.ok) return null;
      // An empty revision is never written: removing every paragraph is refused, not quietly ignored.
      if (merged.paragraphs.length === 0) return null;
      // A removed paragraph that another section's printable text still refers to would print a reference to nothing.
      const removed = new Set(changeAnswer.removed);
      for (const [otherId, otherDraft] of Object.entries(matter.sections)) {
        if (otherId === sectionId || otherDraft === undefined) continue;
        const kept = revisionInForce(otherDraft)?.paragraphs ?? [];
        if (kept.some((p) => paragraphPrints(p) && [...removed].some((gone) => refersTo(p.text, gone)))) return null;
      }
      // Added paragraphs get stable, collision-free ids before the checks, and references to them are rewritten.
      const original = new Map(previousParagraphs.map((p) => [p.id, p]));
      const used = new Set(previousParagraphs.map((p) => p.id));
      const rename = new Map<string, string>();
      for (const entry of changeAnswer.added) {
        let fresh = deps.newId();
        while (used.has(fresh) || fresh.startsWith('new-')) fresh = 'p-' + deps.newId();
        used.add(fresh);
        rename.set(entry.id, fresh);
      }
      const rewrite = (text: string): string =>
        rename.size === 0 ? text
          : text.replace(/\{\{para:([A-Za-z0-9_-]+)\}\}/g, (mark, id: string) =>
            rename.has(id) ? `{{para:${rename.get(id) as string}}}` : mark);
      changeSteps = merged.paragraphs.map((p): ChangeStep => {
        const old = original.get(p.id);
        if (old === p) return { kind: 'keep', paragraph: p };
        if (old !== undefined) return { kind: 'changed', id: p.id, original: old };
        return { kind: 'added', id: rename.get(p.id) ?? p.id };
      });
      const candidates = merged.paragraphs
        .filter((p) => original.get(p.id) !== p)
        .map((p) => ({ id: rename.get(p.id) ?? p.id, text: rewrite(p.text), factIds: [...p.factIds] }));
      return { paragraphs: candidates, questions: changeAnswer.questions };
    }
    return core.parseSectionOutput(answer.data.output);
  })();
  if (parsedAnswer === null) return failed('invalid_output', INVALID_OUTPUT, false);
  // A party mark written in double brackets, in another case or with spaces inside them, is read as the exact token
  // of this request's map before the checks, so the checks run on the mask they know; every other word stays as
  // written. The name itself comes back only after the last check, at the save below.
  const parsed = { ...parsedAnswer, paragraphs: parsedAnswer.paragraphs.map((p) => (
    { ...p, text: canonicalPartyMarks(p.text, map) })) };

  const at = deps.now();
  // A date the advocate typed in this type's date fields is a statement they made, so it stands behind a paragraph
  // the way a confirmed fact does. It is added here for this check only: the matter keeps exactly its own facts.
  const facts = new Map<string, string>(
    withDateFacts(matter, definition).facts.filter((f) => f.status === 'confirmed').map((f) => [f.id, f.text] as [string, string]),
  );
  const knownTokens = new Set(map.entries.map((e) => e.token));
  const previous = previousParagraphs;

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
    existingIds: new Set([...previous.map((p) => p.id),
      ...(changeSteps?.flatMap((step) => (step.kind === 'added' ? [step.id] : [])) ?? [])]),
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

  // Real names come back only here, after every check has run on the masked text. A party mark the model wrote in
  // double brackets, in another case or with spaces inside them, is put back from the very map of this request; every
  // other word stays as written. A paragraph the clean-up left with
  // no words — its marker taken out, or its citation replaced by the placeholder and nothing else — is dropped, so an
  // empty revision is never written; the questions that took its words away are kept below.
  // A paragraph whose words come back exactly as they stood is the one in force, byte for byte: its text, basis
  // (or explicit not set), fact ids, label, citations, confirmation and edited mark. Where only punctuation changed,
  // the returned text is saved and the rest stays as it stood. A changed word clears them, as an edit of a paragraph
  // does, keeping only an explicit not set.
  const spacing = (text: string): string =>
    text.replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, '').replace(/\s+/gu, ' ').trim();
  const reviseOnly = request.task === 'revise_section';
  const previousById = new Map(previous.map((p) => [p.id, p]));
  const savedParagraphs = core.unmaskDeep(paragraphs.filter((p) => hasWording(p.text)), map)
    .map((p) => {
      const text = settlePartyMarks(p.text, map);
      const held = reviseOnly ? previousById.get(p.id) : undefined;
      if (held === undefined) return { ...p, text };
      if (spacing(held.text) === spacing(text)) return held;
      if (!wordsChanged(held.text, text)) return { ...held, text };
      return { ...p, text, ...(held.basisNotSet === true ? { basisNotSet: true as const } : {}) };
    });
  const questions = core.unmaskDeep([...grounded.questions, ...citeQuestions], map);
  // Piece C2: put the change-only answer together — untouched paragraphs exact, kept replacements new, a rejected
  // replacement leaving the original words in force, and a rejected addition left out.
  const savedById = new Map(savedParagraphs.map((p) => [p.id, p]));
  // The answer's own order and its omissions stand: a paragraph it did not return is left out, and a new one stays
  // where the answer put it. An empty answer leaves the revision in force as it was (below).
  const finalParagraphs: M.Paragraph[] = changeSteps === null ? savedParagraphs
    : changeSteps.flatMap((step) => {
      if (step.kind === 'keep') return [step.paragraph];
      const replacement = savedById.get(step.id);
      if (replacement === undefined) return step.kind === 'changed' ? [step.original] : [];
      return [{ ...replacement, factIds: [...replacement.factIds] }];
    });

  // A change-only answer whose every replacement and addition was rejected leaves the section exactly as it was: no
  // revision is written, so an approved or stale state is kept and a duplicate never fills the revision cap.
  const sameRecord = (a: M.Paragraph, b: M.Paragraph): boolean =>
    a.id === b.id && a.text === b.text && a.basis === b.basis && a.editedBy === b.editedBy
    && a.editedAt === b.editedAt && a.factIds.length === b.factIds.length
    && a.factIds.every((id) => b.factIds.includes(id));
  const unchanged = changeSteps !== null && finalParagraphs.length === previousParagraphs.length
    && finalParagraphs.every((p, i) => {
      const before = previousParagraphs[i];
      return before !== undefined && sameRecord(p, before);
    });

  // No paragraph survived the checks: nothing is drafted, and an empty revision must never become the one in force.
  // The questions that say why it came to nothing are kept, so the advocate can answer them.
  if (finalParagraphs.length === 0 || unchanged) {
    return { ok: true, matter: { ...matter, questions: [...matter.questions, ...questions] },
      usage: answer.data.usage, addedQuestions: questions.length };
  }

  const next = core.appendRevision({ ...matter, questions: [...matter.questions, ...questions] }, sectionId,
    finalParagraphs, {
      instruction,
      model: answer.data.usage.model || null,
      promptVersion: answer.data.usage.promptVersion || null,
      at,
    });

  return { ok: true, matter: next, usage: answer.data.usage, addedQuestions: questions.length };
};
