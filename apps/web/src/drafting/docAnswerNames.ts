// The unregistered names a document type's typed answers hold. The send preview offers them the way the masking preview
// offers the names of the facts: the same two suggestion functions, read over the answers that are sent.
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { docAnswerLines, docAnswerOf } from '@arzi/core/docAnswers';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { personalNumberRuns, suggestNames } from '@arzi/core/masking';
import type { MaskEntry, MaskMap } from '@arzi/core/masking';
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

/**
 * The register's map with the personal text of the document answers hidden the way the advocate's own hidden words
 * are hidden: an unregistered name and a phone-like or Aadhaar-like number stand in the outgoing body as a token,
 * never in clear text. The matter and its register are not changed; the entries live only on this request's map.
 */
export const withDocAnswerHidden = (map: MaskMap, definition: DocTypeDefinition | null,
  answers: DocAnswers | undefined): MaskMap => {
  if (definition === null) return map;
  const texts = docAnswerLines(definition, answers).map((line) => line.answer);
  if (texts.length === 0) return map;
  const held = new Set(map.entries.map((entry) => entry.original.trim().toLowerCase()));
  const add: string[] = [];
  const remember = (text: string): void => {
    const key = text.trim().toLowerCase();
    if (key === '' || held.has(key) || add.some((one) => one.toLowerCase() === key)) return;
    add.push(text.trim());
  };
  for (const text of texts) {
    for (const name of [...suggestNames(text), ...suggestHindiNames(text)]) remember(name);
    for (const digits of personalNumberRuns(text)) remember(digits);
  }
  // The suit number is a case identifier: it is hidden whole, the same way the mask map hides a case number, while the
  // court name beside it may stay in clear.
  const suitKey = definition.causeTitleQuestions?.suitNumber;
  const suitNumber = suitKey === undefined ? undefined : docAnswerOf(answers, suitKey);
  if (typeof suitNumber === 'string' && suitNumber.trim() !== '') remember(suitNumber);
  if (add.length === 0) return map;
  let next = 0;
  for (const entry of map.entries) {
    const match = /^\[\[PARTY_(\d+)\]\]$/.exec(entry.token);
    if (match !== null) next = Math.max(next, Number(match[1]));
  }
  const extra: MaskEntry[] = add.map((original) => {
    next += 1;
    return { original, token: `[[PARTY_${String(next)}]]`, hidden: true };
  });
  return { entries: [...map.entries, ...extra] };
};
