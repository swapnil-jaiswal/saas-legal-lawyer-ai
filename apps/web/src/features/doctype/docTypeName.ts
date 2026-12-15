// The name of a document type on the screen: the catalogue's word for a type this build knows, else its
// definition's title, else the id itself. The stored id and the printed title never change with the language.
import { definitionFor } from '@arzi/core/buildDocument';
import type { DocTypeId } from '@arzi/core/doctype';
import { translate } from '@arzi/core/i18n';
import type { T } from '../../contractNext';

export const docTypeName = (docType: string, t?: T): string => {
  const definition = definitionFor(docType as DocTypeId);
  if (definition === null) return docType;
  const key = `doctype.title.${docType}`;
  const english = translate('en', key);
  const hindi = translate('hi', key);
  const word = t === undefined ? english : t(key);
  // A reader that does not know the key (a stand-in in a test) leaves the definition's own title.
  return word === english || word === hindi ? word : definition.title;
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
