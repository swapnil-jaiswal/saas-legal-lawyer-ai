// The side labels of the cause title and the memo of parties where a document type names its sides differently from
// the court template. An appeal names Appellant and Respondent. Every other type keeps the labels it prints today:
// an application keeps the template's Petitioner and Respondent even when it is filed in an appeal, because a draft
// holds one document type and no reliable record of the case it is filed in (the main-case answer is free text).
// Choosing the main case explicitly is a later piece.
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
 * stay.
 */
export const causeSideLabelsFor = (
  definition: DocTypeDefinition,
): CauseSideLabels | undefined => {
  if (definition.family === 'appeal') return { ...APPELLANT_RESPONDENT };
  return undefined;
};
