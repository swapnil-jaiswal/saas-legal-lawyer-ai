// Answers to a document type's questions, and the title variant they select. Pure: no I/O, no clock.
import type { DocTitleVariant, DocTypeDefinition } from './doctype';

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

/** The title the document carries: the matching variant when an answer selects one, else its definition title. */
export const documentTitleFor = (definition: DocTypeDefinition, answers: DocAnswers | undefined): string => {
  const variant = matchingTitleVariant(definition, answers);
  return variant === null ? definition.title : variant.title;
};
