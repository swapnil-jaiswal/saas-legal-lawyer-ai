// One question asked for several sections is shown once only when it is the same question: the same words after
// lower case, Unicode NFC, spaces, punctuation at the ends and the kind of quotes or dashes are evened out, and the
// same factKey or none. Nothing else is ever joined: every word is kept, including articles, prepositions, tense,
// this or that, wh-words and every Unicode mark such as a Hindi vowel sign. The sections keep the order they were
// first asked in.
import type { MatterBodyV1, Question, SectionId } from '@arzi/core/matter';
import type { IsoDateTime } from '@arzi/core/types';
import { answerQuestion } from '@arzi/core/matterOps';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { UI_CATALOGUE } from '@arzi/core/i18n';
import type { T } from '../../contractNext';

const SINGLE_QUOTES = /[\u2018\u2019\u201a\u201b\u2032\u2035\u0060\u00b4\uff07]/gu;
const DOUBLE_QUOTES = /[\u201c\u201d\u201e\u201f\u2033\u2036\u00ab\u00bb\uff02]/gu;
const DASHES = /[\u2010-\u2015\u2212\u2043\ufe58\ufe63\uff0d]/gu;

// The text read alike: Unicode NFC, lower case, the kind of quotes or dashes evened out, spaces collapsed and
// punctuation at the ends dropped. Punctuation inside the text stays, because it can change what is asked.
const plainText = (text: string): string =>
  text.normalize('NFC').toLowerCase()
    .replace(SINGLE_QUOTES, "'").replace(DOUBLE_QUOTES, '"').replace(DASHES, '-')
    .replace(/\s+/gu, ' ').trim()
    .replace(/^\p{P}+|\p{P}+$/gu, '').trim();

/** The key of a question: its text read alike, and its factKey when it has one, so two questions with the same
 * words are one only when they have the same factKey or none. */
export const questionKey = (text: string, factKey: string | null = null): string => {
  const plain = plainText(text);
  return factKey === null ? plain : `${plain}\u0000${factKey}`;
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
  /** Places where one entry already holds every meaningful word of the question: "Seems answered in: ...", folded,
   * not counted. */
  seemsAnsweredIn: AnsweredPlace[];
  /** The answered question with the same text and factKey, when the same question was answered before. Such an
   * open question is never dropped: it folds with "You answered this on ..." and its "Use the same answer" button. */
  answeredBy: Question | null;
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
    const key = questionKey(question.text, question.factKey);
    const found = groups.get(key);
    if (found === undefined) {
      groups.set(key, {
        key,
        question,
        questions: [question],
        sectionIds: question.sectionId === null ? [] : [question.sectionId],
        seemsAnsweredIn: [],
        answeredBy: null,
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

/** The groups that come first: those that stop the paper being complete, whatever else is known or answered. */
export const firstGroups = (groups: readonly QuestionGroup[]): QuestionGroup[] =>
  groups.filter((group) => group.questions.some(stopsThePaper));

/** The groups that stand folded under "More questions (n)", and so do not count. */
export const restGroups = (groups: readonly QuestionGroup[]): QuestionGroup[] =>
  groups.filter((group) => !group.questions.some(stopsThePaper));

// Words that ask or link rather than name a detail. They are read only when looking for a place that "Seems
// answered in"; they never join two questions, whose keys keep every word. A list's "a" is not here: it names.
const LINK_WORDS = new Set<string>([
  'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'am', 'do', 'does', 'did', 'has', 'have', 'had',
  'of', 'what', 'when', 'where', 'who', 'whom', 'whose', 'which', 'how', 'why',
  // Hindi: क्या, है, हैं, था, थी, थे, हुआ, हुई, हुए, कि, कब, कहाँ, कौन, कैसे
  'क्या', 'है', 'हैं', 'था', 'थी', 'थे', 'हुआ', 'हुई', 'हुए', 'कि', 'कब', 'कहाँ', 'कौन', 'कैसे',
]);

// Every word of a text for the "Seems answered in" check: NFC, lower case, quotes and dashes evened, punctuation
// read as a space.
const lookupWords = (text: string): string[] =>
  plainText(text).replace(/\p{P}+/gu, ' ').replace(/\s+/gu, ' ').trim().split(' ').filter((word) => word !== '');

const meaningfulWords = (text: string): string[] =>
  lookupWords(text).filter((word) => !LINK_WORDS.has(word));

// One entry of each place, as the words that entry holds. One fact, one date, one party, one case detail and so on
// is one entry: a place can be named only when a single entry holds every meaningful word of the question.
type PlaceEntries = Map<AnsweredPlace, Set<string>[]>;

const heldByPlace = (matter: MatterBodyV1): PlaceEntries => {
  const entries = new Map<AnsweredPlace, string[]>();
  const add = (place: AnsweredPlace, value: unknown): void => {
    if (typeof value !== 'string' || value.trim() === '') return;
    const list = entries.get(place);
    if (list === undefined) entries.set(place, [value]);
    else list.push(value);
  };
  if (Array.isArray(matter.parties)) {
    for (const party of matter.parties) {
      add('parties', [party.name, party.description, party.age, party.parentage, party.address,
        ...(party.aliases ?? [])].filter((part) => typeof part === 'string' && part.trim() !== '').join(' '));
    }
  }
  if (Array.isArray(matter.chronology)) {
    for (const entry of matter.chronology) {
      add('dates', [entry.dateText, entry.event, entry.date].filter((part) => typeof part === 'string' && part.trim() !== '')
        .join(' '));
    }
  }
  if (matter.caseDetails !== undefined && matter.caseDetails !== null) {
    for (const [key, value] of Object.entries(matter.caseDetails)) {
      if (typeof value !== 'string' || value.trim() === '') continue;
      // The name of the detail and its value are one entry: a question about the case number is answered when the
      // number is filled in.
      add('caseDetails', `${key.replace(/([a-z])([A-Z])/g, '$1 $2')} ${value}`);
    }
  }
  if (matter.impugnedOrder !== null && matter.impugnedOrder !== undefined) {
    add('impugnedOrder', [matter.impugnedOrder.text, matter.impugnedOrder.authority, matter.impugnedOrder.reference,
      matter.impugnedOrder.date].filter((part) => typeof part === 'string' && part.trim() !== '').join(' '));
  }
  if (Array.isArray(matter.facts)) for (const fact of matter.facts) add('facts', fact.text);
  if (Array.isArray(matter.interview)) for (const answer of matter.interview) add('interview', answer.answer);
  if (matter.docAnswers !== undefined && matter.docAnswers !== null) {
    for (const value of Object.values(matter.docAnswers)) add('docAnswers', value);
  }
  if (Array.isArray(matter.questions)) {
    for (const question of matter.questions) {
      if (question.status !== 'answered') continue;
      add('answeredQuestions', [question.text, question.answer].filter((part) => typeof part === 'string' && part.trim() !== '')
        .join(' '));
    }
  }
  const out: PlaceEntries = new Map();
  for (const place of PLACE_ORDER) {
    const list = entries.get(place);
    if (list === undefined) continue;
    out.set(place, list.map((text) => new Set(meaningfulWords(text))));
  }
  return out;
};

/** The places where ONE entry holds every meaningful word of the question, in the order they are read. */
export const seemsAnsweredPlaces = (question: Question, matter: MatterBodyV1,
  byPlace?: ReadonlyMap<AnsweredPlace, readonly ReadonlySet<string>[]>): AnsweredPlace[] => {
  const words = meaningfulWords(question.text);
  if (words.length === 0) return [];
  const places = byPlace ?? heldByPlace(matter);
  return PLACE_ORDER.filter((place) => {
    const entries = places.get(place);
    return entries !== undefined && entries.some((held) => words.every((word) => held.has(word)));
  });
};

/** True when one entry of some place already holds every meaningful word the question asks for: it only seems
 * answered. */
export const alreadyAnswered = (question: Question, matter: MatterBodyV1): boolean =>
  seemsAnsweredPlaces(question, matter).length > 0;

/**
 * The open groups the panel shows, in first-seen order. Nothing is hidden or dropped: a question whose exact text
 * was answered folds beside that answer, a question that stops the paper comes first whatever is known elsewhere,
 * and a question whose words one entry holds elsewhere stays, marked with the place, folded under "More questions".
 */
export const visibleOpenGroups = (questions: readonly Question[], matter?: MatterBodyV1): QuestionGroup[] => {
  const open = questions.filter((question) => question.status === 'open');
  if (matter === undefined) return groupQuestions(open);
  const answered = new Map<string, Question>();
  for (const question of matter.questions) {
    if (question.status !== 'answered') continue;
    const key = questionKey(question.text, question.factKey);
    const held = answered.get(key);
    if (held === undefined || (question.answeredAt ?? '') >= (held.answeredAt ?? '')) answered.set(key, question);
  }
  const groups = groupQuestions(open);
  const byPlace = heldByPlace(matter);
  for (const group of groups) {
    group.answeredBy = answered.get(group.key) ?? null;
    if (group.answeredBy !== null || group.questions.some(stopsThePaper)) continue;
    group.seemsAnsweredIn = seemsAnsweredPlaces(group.question, matter, byPlace);
  }
  return groups;
};

/** Every open question that asks the same question as the one named, the named one included. */
export const questionGroupIds = (questions: readonly Question[], id: string): string[] => {
  const question = questions.find((candidate) => candidate.id === id);
  if (question === undefined) return [];
  const key = questionKey(question.text, question.factKey);
  return questions
    .filter((candidate) => candidate.status === 'open' && questionKey(candidate.text, candidate.factKey) === key)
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

/** The folded groups laid out by the section of the paper that asks them, in first-seen order; a group with no
 * section stands under null. */
export const foldedBySection = (groups: readonly QuestionGroup[]): { sectionId: SectionId | null; groups: QuestionGroup[] }[] => {
  const out: { sectionId: SectionId | null; groups: QuestionGroup[] }[] = [];
  for (const group of groups) {
    const sectionId = group.sectionIds[0] ?? null;
    const found = out.find((entry) => entry.sectionId === sectionId);
    if (found === undefined) out.push({ sectionId, groups: [group] });
    else found.groups.push(group);
  }
  return out;
};

/** Puts back exactly the questions named, dismissed ones only, so an Undo restores what a Dismiss all took. */
export const restoreQuestions = (matter: MatterBodyV1, ids: readonly string[]): MatterBodyV1 => {
  const wanted = new Set(ids);
  return {
    ...matter,
    questions: matter.questions.map((question) =>
      wanted.has(question.id) && question.status === 'dismissed'
        ? { ...question, status: 'open' as const, answeredAt: null } : question),
  };
};

// The title a definition gives each section key; the words on screen are its catalogue line when it has one, as the
// section card reads it, and the definition's own title otherwise.
const titlesOf = (definition: (typeof ALL_DEFINITIONS)[number]): Map<string, string> =>
  new Map(definition.sections.map((section) => [section.key, section.title] as const));
// Where two definitions share a section key with different titles (the replication and the rejoinder both call
// their reply section 'reply'), the section key alone names the first definition's title; a caller that knows the
// document type passes it so the paper's own words are used.
const SECTION_TITLES = new Map<string, string>();
for (const definition of ALL_DEFINITIONS) {
  for (const section of definition.sections) {
    if (!SECTION_TITLES.has(section.key)) SECTION_TITLES.set(section.key, section.title);
  }
}
const SECTION_TITLES_BY_DOC = new Map<string, Map<string, string>>(
  ALL_DEFINITIONS.map((definition) => [definition.id, titlesOf(definition)]),
);

const titleKey = (title: string): string =>
  `sections.title.${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;

export const sectionName = (t: T, sectionId: string, docType?: string): string => {
  const own = docType === undefined ? undefined : SECTION_TITLES_BY_DOC.get(docType);
  const title = own?.get(sectionId) ?? SECTION_TITLES.get(sectionId) ?? sectionId;
  const key = titleKey(title);
  return Object.hasOwn(UI_CATALOGUE, key) ? t(key) : title;
};
