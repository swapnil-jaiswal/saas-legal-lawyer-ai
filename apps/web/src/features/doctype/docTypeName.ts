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
  const hindi = translate('hi', key);
  if (english === key && hindi === key) return fallback;
  const word = t === undefined ? english : t(key);
  return word === english || word === hindi ? word : fallback;
};

export const docTypeName = (docType: string, t?: T): string => {
  const definition = definitionFor(docType as DocTypeId);
  if (definition === null) return docType;
  return catalogueWord(`doctype.title.${docType}`, definition.title, t);
};

/** The name of a question a document type asks: the catalogue's word if one is held, else the definition's label. */
export const docQuestionName = (docTypeId: string, question: DocQuestion, t?: T): string => {
  const typed = catalogueWord(`doctype.question.${docTypeId}.${question.key}`, '', t);
  if (typed !== '') return typed;
  return catalogueWord(`doctype.question.${question.key}`, question.label, t);
};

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
export const dateFieldName = (fieldKey: string, fallback: string, t?: T): string => {
  const key = `doctype.date.${fieldKey}`;
  const english = translate('en', key);
  const hindi = translate('hi', key);
  if (english === key && hindi === key) return fallback;
  const word = t === undefined ? english : t(key);
  return word === english || word === hindi ? word : fallback;
};

/** The name of one typed particular of an appeal on the screen: the catalogue's word, else the definition's label. */
export const appealFieldName = (fieldKey: string, fallback: string, t?: T): string =>
  catalogueWord(`doctype.appeal_field.${fieldKey}`, fallback, t);
