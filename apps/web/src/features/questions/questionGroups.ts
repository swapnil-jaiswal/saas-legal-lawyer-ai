// One question asked for several sections is shown once only when it is the same question: the same words after
// lower case, spacing and the final question mark or full stop. Every word is kept, including articles,
// prepositions, tense and this or that, and every Unicode mark such as a Hindi vowel sign stays in place, because
// dropping any of them can put one question in place of another. The sections keep the order they were first asked
// in.
import type { MatterBodyV1, Question, SectionId } from '@arzi/core/matter';
import type { IsoDateTime } from '@arzi/core/types';
import { answerQuestion } from '@arzi/core/matterOps';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { UI_CATALOGUE } from '@arzi/core/i18n';
import type { T } from '../../contractNext';

// Words that carry no detail: the same question asked with or without them asks the same thing. Words that change
// what is asked (not, no, before, after, first, second, this, that, to, by, from, with, for, and, or, the modal
// verbs, a list's a and b, and the like), every number including एक, date and name stay.
const STOP_WORDS = new Set<string>([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'am', 'do', 'does', 'did', 'has', 'have', 'had',
  'of', 'what', 'when', 'where', 'who', 'whom', 'whose', 'which', 'how', 'why',
  // Hindi: क्या, है, हैं, था, थी, थे, हुआ, हुई, हुए, कि, कब, कहाँ, कौन, कैसे
  'क्या', 'है', 'हैं', 'था', 'थी', 'थे', 'हुआ', 'हुई', 'हुए', 'कि', 'कब', 'कहाँ', 'कौन', 'कैसे',
]);

/** The words of a question that decide whether it is the same question: without case, stop words and punctuation,
 * in English and Hindi alike. Every numeral, date, name and vowel sign stays, so two parties, dates or documents
 * stay two questions. A question of stop words alone keeps its own words so it never disappears. */
export const questionKey = (text: string): string => {
  const plain = text.normalize('NFC').toLocaleLowerCase().replace(/\p{P}+/gu, ' ').replace(/\s+/gu, ' ').trim();
  const words = plain.split(' ').filter((word) => word !== '' && !STOP_WORDS.has(word));
  return words.length === 0 ? plain : words.join(' ');
};

/** Where the words of an open question are already held: the place named in "Seems answered in: ...". */
export type AnsweredPlace = 'parties' | 'dates' | 'caseDetails' | 'impugnedOrder' | 'facts' | 'interview'
  | 'docAnswers' | 'answeredQuestions';

const PLACE_ORDER: readonly AnsweredPlace[] = [
  'parties', 'dates', 'caseDetails', 'impugnedOrder', 'facts', 'interview', 'docAnswers', 'answeredQuestions',
];

const PLACE_LABEL_KEYS: Record<AnsweredPlace, string> = {
  parties: 'interview.seems_answered_place_parties',
  dates: 'interview.seems_answered_place_dates',
  caseDetails: 'interview.seems_answered_place_case_details',
  impugnedOrder: 'interview.seems_answered_place_impugned_order',
  facts: 'interview.seems_answered_place_facts',
  interview: 'interview.seems_answered_place_interview',
  docAnswers: 'interview.seems_answered_place_doc_answers',
  answeredQuestions: 'interview.seems_answered_place_answered_questions',
};

/** The screen name of a place the words were found in, in the screen's language. */
export const answeredPlaceName = (t: T, place: AnsweredPlace): string => t(PLACE_LABEL_KEYS[place]);

export interface QuestionGroup {
  key: string;
  question: Question;
  questions: Question[];
  sectionIds: SectionId[];
  /** Places that already hold every word of the question: shown as "Seems answered in: ...", folded, not counted. */
  seemsAnsweredIn: AnsweredPlace[];
}

// A blank printed in the text meant for a pen: a run of underscores, a stand-in token, an unsettled marker or a
// citation the app took out.
const BLANK_PRINTED = /_{2,}|\[\[|\{\{|\[\s*citation\s+removed\s*\]/iu;

/** True when the question stops the paper being complete: a paragraph or citation was left out and prints as a
 * blank, the question names a blank already printed, or it asks for a required detail (a fact it stands on). */
export const stopsThePaper = (question: Question): boolean =>
  question.origin === 'grounding' || question.origin === 'citation'
  || question.leftOutReason !== undefined || question.factKey !== null
  || BLANK_PRINTED.test(question.text);

/** One group per question asked, in first-seen order, with every question and section that shares it. */
export const groupQuestions = (questions: readonly Question[]): QuestionGroup[] => {
  const groups = new Map<string, QuestionGroup>();
  for (const question of questions) {
    const key = questionKey(question.text);
    const found = groups.get(key);
    if (found === undefined) {
      groups.set(key, {
        key,
        question,
        questions: [question],
        sectionIds: question.sectionId === null ? [] : [question.sectionId],
        seemsAnsweredIn: [],
      });
      continue;
    }
    found.questions.push(question);
    if (question.sectionId !== null && !found.sectionIds.includes(question.sectionId)) {
      found.sectionIds.push(question.sectionId);
    }
  }
  return [...groups.values()];
};

/** The groups that come first: those that stop the paper being complete and are not merely seeming answered. */
export const firstGroups = (groups: readonly QuestionGroup[]): QuestionGroup[] =>
  groups.filter((group) => group.seemsAnsweredIn.length === 0 && group.questions.some(stopsThePaper));

/** The groups that stand folded under "More questions (n)", and so do not count. */
export const restGroups = (groups: readonly QuestionGroup[]): QuestionGroup[] =>
  groups.filter((group) => group.seemsAnsweredIn.length > 0 || !group.questions.some(stopsThePaper));

// Every word the matter already holds from the party sheet, the list of dates, the case details, the impugned order,
// the facts, the interview answers, the document answers and the questions already answered; read the same way a
// question is. Kept per place so a question that seems answered can name where.
const heldByPlace = (matter: MatterBodyV1): Map<AnsweredPlace, Set<string>> => {
  const texts = new Map<AnsweredPlace, string[]>();
  const add = (place: AnsweredPlace, value: unknown): void => {
    if (typeof value !== 'string' || value.trim() === '') return;
    const list = texts.get(place);
    if (list === undefined) texts.set(place, [value]);
    else list.push(value);
  };
  if (Array.isArray(matter.parties)) {
    for (const party of matter.parties) {
      add('parties', party.name); add('parties', party.description); add('parties', party.age);
      add('parties', party.parentage); add('parties', party.address);
      for (const alias of party.aliases ?? []) add('parties', alias);
    }
  }
  if (Array.isArray(matter.chronology)) {
    for (const entry of matter.chronology) { add('dates', entry.dateText); add('dates', entry.event); add('dates', entry.date); }
  }
  if (matter.caseDetails !== undefined && matter.caseDetails !== null) {
    for (const [key, value] of Object.entries(matter.caseDetails)) {
      add('caseDetails', value);
      // The name of the detail itself: a question about the case number is answered when the number is filled in.
      add('caseDetails', key.replace(/([a-z])([A-Z])/g, '$1 $2'));
    }
  }
  if (matter.impugnedOrder !== null && matter.impugnedOrder !== undefined) {
    add('impugnedOrder', matter.impugnedOrder.text); add('impugnedOrder', matter.impugnedOrder.authority);
    add('impugnedOrder', matter.impugnedOrder.reference); add('impugnedOrder', matter.impugnedOrder.date);
  }
  if (Array.isArray(matter.facts)) for (const fact of matter.facts) add('facts', fact.text);
  if (Array.isArray(matter.interview)) for (const answer of matter.interview) add('interview', answer.answer);
  if (matter.docAnswers !== undefined && matter.docAnswers !== null) {
    for (const value of Object.values(matter.docAnswers)) add('docAnswers', value);
  }
  if (Array.isArray(matter.questions)) {
    for (const question of matter.questions) {
      if (question.status !== 'answered') continue;
      add('answeredQuestions', question.text); add('answeredQuestions', question.answer);
      add('answeredQuestions', questionKey(question.text));
    }
  }
  const out = new Map<AnsweredPlace, Set<string>>();
  for (const place of PLACE_ORDER) {
    const list = texts.get(place);
    if (list === undefined) continue;
    const words = new Set<string>();
    for (const text of list) {
      for (const word of questionKey(text).split(' ')) if (word !== '') words.add(word);
    }
    out.set(place, words);
  }
  return out;
};

// Every word held anywhere in the matter, the union of the places.
const heldWords = (matter: MatterBodyV1): Set<string> => {
  const words = new Set<string>();
  for (const placeWords of heldByPlace(matter).values()) for (const word of placeWords) words.add(word);
  return words;
};

const wordsOf = (text: string): string[] => questionKey(text).split(' ').filter((word) => word !== '');

/** True when every word the question asks for is already held elsewhere in the matter: it only seems answered. */
export const alreadyAnswered = (question: Question, matter: MatterBodyV1, held?: ReadonlySet<string>): boolean => {
  const words = wordsOf(question.text);
  if (words.length === 0) return false;
  const known = held ?? heldWords(matter);
  return words.every((word) => known.has(word));
};

/** The places that hold the words of a question that seems answered, in the order they are read. */
export const seemsAnsweredPlaces = (question: Question, matter: MatterBodyV1,
  byPlace?: ReadonlyMap<AnsweredPlace, ReadonlySet<string>>): AnsweredPlace[] => {
  const words = wordsOf(question.text);
  if (words.length === 0) return [];
  const places = byPlace ?? heldByPlace(matter);
  return PLACE_ORDER.filter((place) => {
    const known = places.get(place);
    return known !== undefined && words.some((word) => known.has(word));
  });
};

/**
 * The open groups the panel shows, in first-seen order. Nothing is hidden: only a question whose exact key was
 * answered is left out, and a question whose words are merely held elsewhere stays, marked with the place, to be
 * folded under "More questions" and not counted.
 */
export const visibleOpenGroups = (questions: readonly Question[], matter?: MatterBodyV1): QuestionGroup[] => {
  const open = questions.filter((question) => question.status === 'open');
  if (matter === undefined) return groupQuestions(open);
  const answeredKeys = new Set(matter.questions.filter((question) => question.status === 'answered')
    .map((question) => questionKey(question.text)));
  const groups = groupQuestions(open.filter((question) => !answeredKeys.has(questionKey(question.text))));
  const byPlace = heldByPlace(matter);
  const held = new Set<string>();
  for (const placed of byPlace.values()) for (const word of placed) held.add(word);
  for (const group of groups) {
    const words = wordsOf(group.question.text);
    if (words.length > 0 && words.every((word) => held.has(word))) {
      group.seemsAnsweredIn = seemsAnsweredPlaces(group.question, matter, byPlace);
    }
  }
  return groups;
};

/** Every open question that asks the same question as the one named, the named one included. */
export const questionGroupIds = (questions: readonly Question[], id: string): string[] => {
  const question = questions.find((candidate) => candidate.id === id);
  if (question === undefined) return [];
  const key = questionKey(question.text);
  return questions
    .filter((candidate) => candidate.status === 'open' && questionKey(candidate.text) === key)
    .map((candidate) => candidate.id);
};

/**
 * Answers every open question of the shown one in one write: the answer becomes one confirmed fact, every question
 * of the group is marked answered with it, and each section that asked goes stale as answering one would make it.
 */
export const answerQuestionGroup = (matter: MatterBodyV1, id: string, answer: string, at: IsoDateTime,
  newId: () => string): MatterBodyV1 => {
  const question = matter.questions.find((candidate) => candidate.id === id);
  if (question === undefined || question.status !== 'open') return matter;
  const ids = questionGroupIds(matter.questions, id);
  const before = new Set(matter.facts.map((fact) => fact.id));
  let next = matter;
  let keptFactId: string | null = null;
  for (const groupId of ids) {
    next = answerQuestion(next, groupId, answer, at, newId);
    if (keptFactId === null) {
      keptFactId = next.facts.find((fact) => !before.has(fact.id))?.id ?? null;
    }
  }
  if (ids.length <= 1) return next;
  // One answer is one fact, however many sections asked the same question.
  return { ...next, facts: next.facts.filter((fact) => before.has(fact.id) || fact.id === keptFactId) };
};

/** Dismisses every open question of the shown one, so the group leaves the open list whole. */
export const dismissQuestionGroup = (matter: MatterBodyV1, id: string): MatterBodyV1 => {
  const question = matter.questions.find((candidate) => candidate.id === id);
  if (question === undefined || question.status !== 'open') return matter;
  const ids = new Set(questionGroupIds(matter.questions, id));
  return {
    ...matter,
    questions: matter.questions.map((candidate) =>
      ids.has(candidate.id) ? { ...candidate, status: 'dismissed' as const } : candidate),
  };
};

// The title a definition gives each section key; the words on screen are its catalogue line when it has one, as the
// section card reads it, and the definition's own title otherwise.
const SECTION_TITLES = new Map<string, string>(
  ALL_DEFINITIONS.flatMap((definition) => definition.sections.map((section) => [section.key, section.title] as const)),
);

const titleKey = (title: string): string =>
  `sections.title.${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;

export const sectionName = (t: T, sectionId: string): string => {
  const title = SECTION_TITLES.get(sectionId) ?? sectionId;
  const key = titleKey(title);
  return Object.hasOwn(UI_CATALOGUE, key) ? t(key) : title;
};
