// Answers to a document type's questions, and the title variant they select. Pure: no I/O, no clock.
import type { DocTitleVariant, DocTypeDefinition } from './doctype';
import { catalogueHindi } from './hindiPrint';

export type DocAnswer = string | boolean;
export type DocAnswers = Readonly<Record<string, DocAnswer>>;

/** One answer this draft holds for a question of its document type, or undefined when it holds none. */
export const docAnswerOf = (answers: DocAnswers | undefined, key: string): DocAnswer | undefined => {
  if (answers === undefined || !Object.hasOwn(answers, key)) return undefined;
  return answers[key];
};

/** The first title variant whose yes/no question is answered with its own answer, or null when none is selected. */
export const matchingTitleVariant = (definition: DocTypeDefinition,
  answers: DocAnswers | undefined): DocTitleVariant | null => {
  if (definition.titleVariants === undefined || answers === undefined) return null;
  for (const variant of definition.titleVariants) {
    if (docAnswerOf(answers, variant.question) === variant.answer) return variant;
  }
  return null;
};

/**
 * The answers a document type's questions hold, as the question and answer lines a drafting request carries like the
 * other answers: a yes is Yes, a no is No, a typed answer is trimmed, and an empty answer is left out. In the order the
 * definition asks the questions.
 */
export const docAnswerLines = (definition: DocTypeDefinition,
  answers: DocAnswers | undefined): { question: string; answer: string }[] => {
  const lines: { question: string; answer: string }[] = [];
  for (const question of definition.questions ?? []) {
    const value = docAnswerOf(answers, question.key) ?? question.defaultAnswer;
    if (value === undefined) continue;
    const answer = typeof value === 'boolean' ? (value ? 'Yes' : 'No') : value.trim();
    if (answer !== '') lines.push({ question: question.label, answer });
  }
  return lines;
};

/**
 * Every free-text answer a drafting request carries: each interview answer, whatever its key, since the request sends
 * the whole interview (an older draft may hold there the answer of a question that now has a box of its own, such as
 * Filed under), and the typed text of each text question (the default kind). Yes/no answers are not free text and are
 * left out. The questions are read from the definition, so a question added to one is covered without a list of its
 * own. A question's own pre-filled wording is the app's, not the advocate's, and holds nothing personal.
 */
export const docAnswerFreeTexts = (definition: DocTypeDefinition, answers: DocAnswers | undefined,
  interview: readonly { key: string; answer: string }[] = []): string[] => {
  const out = interview.map((entry) => entry.answer).filter((answer) => answer.trim() !== '');
  for (const question of definition.questions ?? []) {
    if ((question.kind ?? 'text') !== 'text') continue;
    const value = docAnswerOf(answers, question.key);
    if (typeof value === 'string' && value.trim() !== '') out.push(value);
  }
  return out;
};

/** The language a draft is written in: Hindi drafts print the Hindi catalogue word of a variant, all others English. */
export type TitleLanguage = 'en' | 'hi';

/** One variant's title in the draft's language: a printable Hindi catalogue word for a Hindi draft, else its title. */
export const titleVariantTextFor = (definition: DocTypeDefinition, variant: DocTitleVariant,
  language: TitleLanguage = 'en'): string => {
  if (language !== 'hi') return variant.title;
  const key = `doctype.title_variant.${definition.id}.${variant.question}.${variant.answer ? 'yes' : 'no'}`;
  return catalogueHindi(key) ?? variant.title;
};

/**
 * The one resolver the title, the heading and the index read: the text of the application's own heading when an answer
 * selects a variant, else null. The variant replaces the heading of the definition's first section (the application
 * itself); every other heading is left as it is.
 */
export const variantHeadingFor = (definition: DocTypeDefinition, answers: DocAnswers | undefined,
  sectionId: string, language: TitleLanguage = 'en'): string | null => {
  if (definition.sections[0]?.key !== sectionId) return null;
  const variant = matchingTitleVariant(definition, answers);
  return variant === null ? null : titleVariantTextFor(definition, variant, language);
};

/** The title the document carries: the matching variant when an answer selects one, else its definition title. */
export const documentTitleFor = (definition: DocTypeDefinition, answers: DocAnswers | undefined,
  language: TitleLanguage = 'en'): string => {
  const variant = matchingTitleVariant(definition, answers);
  return variant === null ? definition.title : titleVariantTextFor(definition, variant, language);
};
