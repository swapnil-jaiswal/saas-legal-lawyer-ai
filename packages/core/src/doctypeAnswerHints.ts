// The answers a draft already holds for the questions of two applications: the impleadment application and the
// application to vacate an interim order. Pure and on the device: no model call, no clock, no I/O.
//
// Every hint is only an offer: nothing is written into a question until the advocate presses 'Use this answer'.
// What comes from where:
//   - main_case: the case number in the case details, else the reference of the order read in.
//   - interim_order: the text of the order read in, else the confirmed facts read from the order.
//   - added_as: the answer the application holds to who makes it (made_by_new_party); never counsel's own side.
// Everything else holds no answer here and is asked as usual.
import type { DocTypeDefinition } from './doctype';
import type { Fact, MatterBodyV1 } from './matter';

export type AnswerHintOrigin = 'facts' | 'order' | 'case_details' | 'answers';
export type AnswerHintConfidence = 'held' | 'likely';

export interface DocAnswerHint {
  key: string;
  answer: string;
  origin: AnswerHintOrigin;
  confidence: AnswerHintConfidence;
}

export type DocAnswerHintMatter = Pick<MatterBodyV1, 'facts' | 'impugnedOrder' | 'caseDetails' | 'docAnswers'>;

/** The two papers whose questions read what the draft already holds. */
export const ANSWER_HINT_DOCTYPES: readonly string[] = ['other_party_application', 'interim_order_application'];

const trimmed = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

// The side the answer to "Is the person to be added making this application?" names for the person to be added.
const addedSideOf = (docAnswers: Readonly<Record<string, string | boolean>> | undefined): 'petitioner' | 'respondent' | null => {
  const answer = docAnswers?.made_by_new_party;
  if (answer === true) return 'petitioner';
  if (answer === false) return 'respondent';
  if (typeof answer === 'string') {
    if (/^(?:yes|true|हाँ|हां)$/i.test(answer.trim())) return 'petitioner';
    if (/^(?:no|false|नहीं)$/i.test(answer.trim())) return 'respondent';
  }
  return null;
};

const factsOf = (matter: DocAnswerHintMatter): Fact[] => {
  const facts: unknown = matter.facts;
  return Array.isArray(facts) ? facts.filter((one): one is Fact => typeof one === 'object' && one !== null) : [];
};

const textOf = (one: unknown): string => {
  const text: unknown = (one as { text?: unknown } | null)?.text;
  return typeof text === 'string' ? text : '';
};

/** Every hint the two applications take from the draft, in the order of the definition's questions. */
export const docAnswerHints = (definition: DocTypeDefinition, matter: DocAnswerHintMatter): DocAnswerHint[] => {
  if (!ANSWER_HINT_DOCTYPES.includes(definition.id)) return [];
  const facts = factsOf(matter);
  const caseNumber = trimmed(matter.caseDetails?.caseNumber);
  const reference = trimmed(matter.impugnedOrder?.reference);
  const orderText = trimmed(matter.impugnedOrder?.text);
  const confirmedOrderFacts = facts.filter((fact) => fact.source === 'impugned_order' && fact.status === 'confirmed')
    .map((fact) => textOf(fact).trim()).filter((text) => text !== '');
  const addedSide = addedSideOf(matter.docAnswers);

  const found = new Map<string, DocAnswerHint>();
  if (caseNumber !== '') found.set('main_case', { key: 'main_case', answer: caseNumber, origin: 'case_details', confidence: 'held' });
  else if (reference !== '') found.set('main_case', { key: 'main_case', answer: reference, origin: 'order', confidence: 'likely' });

  if (definition.id === 'interim_order_application') {
    if (orderText !== '') {
      found.set('interim_order', { key: 'interim_order', answer: orderText, origin: 'order', confidence: 'held' });
    } else if (confirmedOrderFacts.length > 0) {
      found.set('interim_order', { key: 'interim_order', answer: confirmedOrderFacts.join(' '), origin: 'facts', confidence: 'held' });
    }
  }

  if (definition.id === 'other_party_application' && addedSide !== null && matter.docAnswers?.added_as === undefined) {
    found.set('added_as', { key: 'added_as', answer: addedSide, origin: 'answers', confidence: 'likely' });
  }

  return definition.questions.map((question) => found.get(question.key))
    .filter((hint): hint is DocAnswerHint => hint !== undefined);
};

/** The hint for one question of the definition, or null when the draft holds none. */
export const docAnswerHintFor = (definition: DocTypeDefinition, matter: DocAnswerHintMatter, key: string): DocAnswerHint | null =>
  docAnswerHints(definition, matter).find((hint) => hint.key === key) ?? null;
