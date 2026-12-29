// The side labels of the cause title and the memo of parties where a document type names its sides differently from
// the court template. An appeal names Appellant and Respondent, a bail application Applicant
// and Opposite party, and the five general applications (misc, condonation, early hearing, amendment, substitution)
// name Applicant and Opposite party while the excluded papers keep the labels they print today.
// An excluded application keeps the template's Petitioner and Respondent even when it is filed in an appeal, because
// a draft holds one document type and no reliable record of the case it is filed in (the main-case answer is free
// text). Choosing the main case explicitly is a later piece.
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

// A bail application is a case of its own, not an application in another one. The opposite party is the State, so its
// label carries no plural bracket.
export const APPLICANT_OPPOSITE_PARTY: CauseSideLabels = { petitioner: side('Applicant'), respondent: '\u2026Opposite party' };

// The five general applications in a pending case: the moving side is the applicant and the other side the
// opposite parties. The bracket plural reads 'Opposite party(ies)' (accepted by finalWord's SIDE_LEADER), and when
// the label follows the party count partyLabel turns it into 'Opposite parties'.
const GENERAL_APPLICATIONS: ReadonlySet<string> = new Set([
  'misc_application', 'condonation_application', 'early_hearing_application', 'amendment_application',
  'substitution_application',
]);
export const GENERAL_APPLICATION_SIDES: CauseSideLabels = {
  petitioner: side('Applicant'),
  respondent: '\u2026Opposite party(ies)',
};

/**
 * The labels this document type prints instead of the template's, or undefined when the template's own labels
 * stay.
 */
export const causeSideLabelsFor = (
  definition: DocTypeDefinition,
): CauseSideLabels | undefined => {
  if (definition.family === 'appeal') return { ...APPELLANT_RESPONDENT };
  if (definition.id === 'criminal_application') return { ...APPLICANT_OPPOSITE_PARTY };
  if (GENERAL_APPLICATIONS.has(definition.id)) return { ...GENERAL_APPLICATION_SIDES };
  return undefined;
};
