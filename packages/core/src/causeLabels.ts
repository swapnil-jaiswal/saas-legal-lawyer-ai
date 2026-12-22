// The side labels of the cause title and the memo of parties where a document type names its sides differently from
// the court template. An appeal names Appellant and Respondent. An application is filed in a main case: when that
// main case is an appeal it takes the appeal's pair, and in a petition the template's own Petitioner and Respondent
// stay. The injunction, stay, replication and evidence affidavit keep the labels they print today.
import type { DocTypeDefinition } from './doctype';

export interface CauseSideLabels {
  petitioner: string;
  respondent: string;
  proforma?: string;
}

// The court template's side form: a leading ellipsis and a bracketed plural, so the plural bracket and the
// label-by-count choice work exactly as they do for the template's own Petitioner(s).
const side = (word: string): string => `\u2026${word}(s)`;

export const APPELLANT_RESPONDENT: CauseSideLabels = {
  petitioner: side('Appellant'),
  respondent: side('Respondent'),
};

/**
 * The labels this document type prints instead of the template's, or undefined when the template's own labels
 * stay. `mainCase` is the definition of the case the application is filed in, or null when it is not known.
 */
export const causeSideLabelsFor = (
  definition: DocTypeDefinition,
  mainCase: DocTypeDefinition | null,
): CauseSideLabels | undefined => {
  if (definition.family === 'appeal') return { ...APPELLANT_RESPONDENT };
  if (definition.family !== 'application') return undefined;
  // The injunction names Plaintiff and Defendant; the stay is filed with its petition and already prints
  // Petitioner and Respondent. Both keep the labels they print today.
  if (definition.id === 'injunction_application' || definition.id === 'stay') return undefined;
  if (mainCase !== null && mainCase.family === 'appeal') return { ...APPELLANT_RESPONDENT };
  return undefined;
};
