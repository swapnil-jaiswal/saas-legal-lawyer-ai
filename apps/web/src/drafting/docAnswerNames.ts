// The unregistered names a document type's typed answers hold. The send preview offers them the way the masking preview
// offers the names of the facts: the same two suggestion functions, read over the answers that are sent.
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { docAnswerLines } from '@arzi/core/docAnswers';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { suggestNames } from '@arzi/core/masking';
import { suggestHindiNames } from '../features/hindi/hindiNames';

/** The names in the answers that the register does not hold, in the order found; none when the type has no definition. */
export const docAnswerNamesNotInRegister = (definition: DocTypeDefinition | null, answers: DocAnswers | undefined,
  registerNames: readonly string[]): string[] => {
  if (definition === null) return [];
  // Each answer is read on its own: two answers side by side would read as one name ("Zorvan Quillfeather Ravi ...").
  const texts = docAnswerLines(definition, answers).map((line) => line.answer);
  if (texts.length === 0) return [];
  const known = new Set(registerNames.map((name) => name.toLowerCase()));
  const found = texts.flatMap((text) => [...suggestNames(text), ...suggestHindiNames(text)]);
  return [...new Set(found)].filter((name) => !known.has(name.toLowerCase()));
};
