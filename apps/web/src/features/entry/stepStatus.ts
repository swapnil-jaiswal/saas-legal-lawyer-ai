// The status of each Brief step, from the matter alone (decision 6.1 rail). Each step says done, started,
// not started or needs attention in words; the rail draws the same words with an icon.
import type { DocumentId, MatterBodyV1 } from '@arzi/core/matter';
import { asRead } from '@arzi/core/printedTexts';
import { neededCaseDetailsFor } from '@arzi/core/neededCaseDetails';
import { definitionFor } from '@arzi/core/buildDocument';
import type { EntryStep, StepStatus } from '../../app/stages';
import { hasNamedParty } from '../matter/partyNames';
import { caseNumberFor } from '@arzi/core/caseNumber';
import { BLANK_DETAIL, printedDeponentFor } from '@arzi/core/parts';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { questionRequired, docAnswerOf, questionShown } from '@arzi/core/docAnswers';
import { asksFiledUnder, filedUnderAnswer, filedUnderHasBlank, filedUnderRequired } from '@arzi/core/filedUnder';
import { hasVisibleText } from '@arzi/core/visibleText';

export interface StepStatusExtra {
  diaryCount: number;
  hasOverview?: boolean;
  /** The document whose questions are on screen, when it is not the draft's own type (a petition's stay application). */
  paper?: DocumentId;
}

const DONE: StepStatus = { kind: 'done' };
const STARTED: StepStatus = { kind: 'started' };
const NOT_STARTED: StepStatus = { kind: 'not_started' };

/** A field with words in it: spaces and invisible marks alone do not count. */
const filled = (text: string | undefined): boolean => typeof text === 'string' && asRead(text).trim() !== '';

// Typed words alone are a start, not Done: the step is Done once a fact has been brought back from the extraction.
const mainOrder = (matter: MatterBodyV1): StepStatus => {
  if (matter.facts.length > 0) return DONE;
  return filled(matter.bareFacts) || filled(matter.impugnedOrder?.text) ? STARTED : NOT_STARTED;
};

const interviewStatus = (matter: MatterBodyV1): StepStatus => {
  if (matter.interview.length === 0) return NOT_STARTED;
  const answered = matter.interview.filter((entry) => entry.notApplicable || filled(entry.answer)).length;
  if (answered === matter.interview.length) return DONE;
  return answered > 0 ? STARTED : NOT_STARTED;
};

// A question the document type marks required that still has no answer, the same rule the download gate reads: a
// required text box needs a visible word, a yes/no needs a choice, and Filed under is read the way its own block
// reads it (so an older draft whose answer sits in the interview or an empty provision is not called missing here).
const requiredOwnQuestionMissing = (matter: MatterBodyV1, definition: DocTypeDefinition | null): boolean => {
  if (definition === null) return false;
  return definition.questions.some((question) => {
    if (!questionRequired(question, matter) || question.interviewKey !== null) return false;
    if (!questionShown(question, matter.docAnswers)) return false;
    if (question.key === 'filed_under') {
      // Filed under of a stay or interim order application is not mandatory: the gate leaves it open, so the
      // step does not ask for it either. Where it is mandatory, the answer is read the way its own block reads it.
      if (!asksFiledUnder(definition) || !filedUnderRequired(definition)) return false;
      return filedUnderAnswer(matter, definition) === '' || filedUnderHasBlank(matter, definition);
    }
    const held = docAnswerOf(matter.docAnswers, question.key);
    if (question.kind === 'yes_no') return held !== true && held !== false;
    return typeof held !== 'string' || !hasVisibleText(held);
  });
};

// The step also shows the document type's own questions and the stay boxes. A required question left empty asks
// for attention before the paper can be filed; an answered own question is a start even with no topic answered; an
// answer to a question this document does not ask is not shown, so it does not count.
const questionsStatus = (matter: MatterBodyV1, paper: DocumentId): StepStatus => {
  const definition = definitionFor(paper);
  if (requiredOwnQuestionMissing(matter, definition)) {
    return { kind: 'attention', messageKey: 'polish_entry.status.questions_required' };
  }
  const topics = interviewStatus(matter);
  if (topics !== NOT_STARTED) return topics;
  const own = (definitionFor(paper)?.questions ?? []).some((question) => {
    if (question.interviewKey !== null) return false;
    const held = matter.docAnswers?.[question.key];
    return typeof held === 'boolean' || filled(held);
  });
  return own || matter.stay.sought || filled(matter.stay.interimRelief) ? STARTED : NOT_STARTED;
};

// The same fields the download gate names for this document type: all filled is done, any one filled is started.
const courtStatus = (matter: MatterBodyV1): StepStatus => {
  const details = matter.caseDetails ?? {};
  const document = matter.docTypeId ?? 'petition';
  const needed = neededCaseDetailsFor(document, matter);
  // The deponent detail is filled by the file itself when the file prints a deponent with no detail typed (a
  // deponent-role party, or a replication's named plaintiff), the same way the download gate reads it.
  const printedDeponent = printedDeponentFor(matter,
    { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    document) !== BLANK_DETAIL;
  const count = needed.filter(({ field }) => filled(field === 'caseNumber'
    ? caseNumberFor(matter, document) : details[field]) || (field === 'deponent' && printedDeponent)).length;
  if (count === 0) return { kind: 'not_started', messageKey: 'polish_entry.status.needed' };
  return count === needed.length ? DONE : STARTED;
};

const factsStatus = (matter: MatterBodyV1): StepStatus => {
  if (matter.facts.length === 0) return NOT_STARTED;
  return matter.facts.every((fact) => fact.status === 'confirmed')
    ? DONE
    : { kind: 'attention', messageKey: 'stagesix_brief.status.facts_need_check' };
};

// A named party whose role the advocate has not chosen yet keeps the step from Done: the file cannot print the
// party under a role nobody picked. The step says so in words (design_k3.status.parties_need_role).
const partiesStatus = (matter: MatterBodyV1): StepStatus => {
  if (!hasNamedParty(matter.parties)) return NOT_STARTED;
  const waiting = matter.parties.some((party) => party.roleChosen === false && party.name.trim() !== '');
  return waiting ? { kind: 'attention', messageKey: 'design_k3.status.parties_need_role' } : DONE;
};

export const stepStatusOf = (step: EntryStep, matter: MatterBodyV1, extra: StepStatusExtra): StepStatus => {
  switch (step) {
    case 'overview': return DONE;
    case 'order': return mainOrder(matter);
    case 'parties': return partiesStatus(matter);
    case 'questions': return questionsStatus(matter, extra.paper ?? matter.docTypeId ?? 'petition');
    case 'court': return courtStatus(matter);
    case 'annexures': return matter.annexures.length > 0 ? STARTED : NOT_STARTED;
    case 'facts': return factsStatus(matter);
    case 'diary': return extra.diaryCount > 0 ? STARTED : NOT_STARTED;
    default: return NOT_STARTED;
  }
};
