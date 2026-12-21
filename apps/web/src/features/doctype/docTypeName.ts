// The name of a document type on the screen: the catalogue's word for a type this build knows, else its
// definition's title, else the id itself. The stored id and the printed title never change with the language.
import { definitionFor } from '@arzi/core/buildDocument';
import type { DocQuestion, DocTitleVariant, DocTypeId, DocTypeDefinition } from '@arzi/core/doctype';
import { matchingTitleVariant } from '@arzi/core/docAnswers';
import { translate } from '@arzi/core/i18n';
import type { T } from '../../contractNext';

/** The word the catalogue holds for a key, else the fallback. An unknown key keeps the fallback's own language. */
const catalogueWord = (key: string, fallback: string, t?: T): string => {
  const english = translate('en', key);
  const englishWord = english !== key && english.trim() !== '' ? english : null;
  if (t === undefined) return englishWord ?? fallback;
  const word = t(key);
  // A missing or blank word in the interface language falls back to the English word, never to an empty label.
  if (word === key || word.trim() === '') return englishWord ?? fallback;
  // Only a word the catalogue itself holds is shown; anything else keeps the definition's own label.
  return word === english || word === translate('hi', key) ? word : fallback;
};

export const docTypeName = (docType: string, t?: T): string => {
  const definition = definitionFor(docType as DocTypeId);
  if (definition === null) return docType;
  return catalogueWord(`doctype.title.${docType}`, definition.title, t);
};

/** The name of a question a document type asks: the catalogue's word if one is held, else the definition's label. */
export function docQuestionName(questionKey: string, fallback: string, t?: T): string;
export function docQuestionName(docTypeId: string, question: DocQuestion, t?: T): string;
export function docQuestionName(first: string, second: string | DocQuestion, t?: T): string {
  if (typeof second === 'string') return catalogueWord(`doctype.question.${first}`, second, t);
  const typed = catalogueWord(`doctype.question.${first}.${second.key}`, '', t);
  if (typed !== '') return typed;
  return catalogueWord(`doctype.question.${second.key}`, second.label, t);
}

/** The name of one of a document type's typed particulars (appeal fields), else the definition's own label. */
export const docFieldName = (fieldKey: string, fallback: string, t?: T): string =>
  catalogueWord(`doctype.field.${fieldKey}`, fallback, t);

/** The catalogue key of an annexure description such as "Impugned decree": its snake_case words. */
const annexureKey = (description: string): string =>
  `doctype.annexure.${description.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;

/** The name of an annexure a document type suggests, else its description as given. */
export const annexureName = (description: string, t?: T): string =>
  catalogueWord(annexureKey(description), description, t);

/** The title a matching variant carries, in the interface language, else the variant's own English title. */
export const docTitleVariantName = (docTypeId: string, variant: DocTitleVariant, t?: T): string =>
  catalogueWord(`doctype.title_variant.${docTypeId}.${variant.question}.${variant.answer ? 'yes' : 'no'}`,
    variant.title, t);

/** The title the draft's document carries: its matching variant when an answer selects one, else the type's name. */
export const docTypeDisplayTitle = (definition: DocTypeDefinition,
  answers: Readonly<Record<string, string | boolean>> | undefined, t?: T): string => {
  const variant = matchingTitleVariant(definition, answers);
  return variant === null ? docTypeName(definition.id, t) : docTitleVariantName(definition.id, variant, t);
};

/**
 * The name of one of a document type's date fields on the screen: the catalogue's word for the field, else the
 * definition's own English label. The stored key and the printed label never change with the language.
 */
export const dateFieldName = (dateKey: string, fallback: string, t?: T): string =>
  catalogueWord(`doctype.date.${dateKey}`, fallback, t);
