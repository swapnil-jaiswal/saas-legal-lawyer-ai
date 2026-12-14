// One question asked for several sections is shown once: its words decide the group, after lower case, punctuation
// and the small words that carry no topic are dropped. The sections keep the order they were first asked in, and
// two questions with a different word of their own are never put together.
import type { MatterBodyV1, Question, SectionId } from '@arzi/core/matter';
import type { IsoDateTime } from '@arzi/core/types';
import { answerQuestion } from '@arzi/core/matterOps';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { UI_CATALOGUE } from '@arzi/core/i18n';
import type { T } from '../../contractNext';

// Articles, prepositions, conjunctions and helpers, never a word that names a subject or a figure. A question that
// holds only these keeps its own letters as the key, so two such questions are never taken for one.
const SMALL_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'of', 'to', 'in', 'on', 'at', 'by', 'for', 'from', 'with', 'as',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'am', 'do', 'does', 'did', 'has', 'have', 'had',
  'this', 'that', 'these', 'those', 'it', 'its',
]);

const bare = (text: string): string =>
  text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The words of a question that decide whether it is the same question. */
export const questionKey = (text: string): string => {
  const words = bare(text).split(/\s+/).filter((word) => word !== '' && !SMALL_WORDS.has(word));
  if (words.length > 0) return words.join(' ');
  const letters = text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  return `raw:${letters === '' ? text.trim() : letters}`;
};

export interface QuestionGroup {
  key: string;
  question: Question;
  questions: Question[];
  sectionIds: SectionId[];
}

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
