// Answers to a document type's questions, and the title variant they select. Pure: no I/O, no clock.
import type { DocTitleVariant, DocTypeDefinition } from './doctype';
import { translate } from './i18n';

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
  if (answers === undefined) return [];
  const lines: { question: string; answer: string }[] = [];
  for (const question of definition.questions ?? []) {
    const value = docAnswerOf(answers, question.key);
    if (value === undefined) continue;
    const answer = typeof value === 'boolean' ? (value ? 'Yes' : 'No') : value.trim();
    if (answer !== '') lines.push({ question: question.label, answer });
  }
  return lines;
};

/**
 * Every free-text answer of this document type that a drafting request carries: the typed text of each text question
 * (the default kind) and, for a question reusing a version 1 interview topic (interviewKey), the interview answer
 * that stands in for it. Yes/no answers are not free text and are left out. Read from the definition's own
 * questions, so a question added to a definition is covered without a list of its own.
 */
export const docAnswerFreeTexts = (definition: DocTypeDefinition, answers: DocAnswers | undefined,
  interview: readonly { key: string; answer: string }[] = []): string[] => {
  const out: string[] = [];
  for (const question of definition.questions ?? []) {
    if ((question.kind ?? 'text') !== 'text') continue;
    if (question.interviewKey !== null) {
      for (const entry of interview) {
        if (entry.key === question.interviewKey && entry.answer.trim() !== '') out.push(entry.answer);
      }
    }
    const value = docAnswerOf(answers, question.key);
    if (typeof value === 'string' && value.trim() !== '') out.push(value);
  }
  return out;
};

/** The language a draft is written in: Hindi drafts print the Hindi catalogue word of a variant, all others English. */
export type TitleLanguage = 'en' | 'hi';

/** One variant's title in the draft's language: its Hindi catalogue word for a Hindi draft, else the variant's own title. */
export const titleVariantTextFor = (definition: DocTypeDefinition, variant: DocTitleVariant,
  language: TitleLanguage = 'en'): string => {
  if (language !== 'hi') return variant.title;
  const key = `doctype.title_variant.${definition.id}.${variant.question}.${variant.answer ? 'yes' : 'no'}`;
  const word = translate('hi', key);
  return word === key || word.trim() === '' ? variant.title : word;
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
