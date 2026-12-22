// The side labels of the cause title and the memo of parties where a document type names its sides differently from
// the court template. An appeal names Appellant and Respondent. An application is filed in a main case: when that
// main case is an appeal it takes the appeal's pair, and in a petition the template's own Petitioner and Respondent
// stay. The injunction, stay, replication and evidence affidavit keep the labels they print today.
//
// How the main case is known: a draft holds one document type (an application draft stores the application's own
// id) and no link to another draft, so the one thing the workspace really holds is the advocate's answer to "In
// which pending case is this application filed?" (main_case). An answer that names an appeal ("First Appeal No. 12
// of 2091", "प्रथम अपील ...", "F.A.F.O. 3 of 2091") is read as an appeal; any other or no answer keeps the petition pair.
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

// "appeal" or "अपील" as a word, or the F.A.F.O. abbreviation with or without its full stops.
const NAMES_AN_APPEAL = /(?<![\p{L}\p{M}])(?:appeal|appeals|अपील|f\.?\s?a\.?\s?f\.?\s?o\.?)(?![\p{L}\p{M}])/iu;

/** True when the advocate's main-case answer names an appeal. */
export const mainCaseNamesAppeal = (answer: unknown): boolean =>
  typeof answer === 'string' && NAMES_AN_APPEAL.test(answer);

/**
 * The labels this document type prints instead of the template's, or undefined when the template's own labels
 * stay. `mainCaseIsAppeal` is true when the case the application is filed in is known to be an appeal.
 */
export const causeSideLabelsFor = (
  definition: DocTypeDefinition,
  mainCaseIsAppeal: boolean,
): CauseSideLabels | undefined => {
  if (definition.family === 'appeal') return { ...APPELLANT_RESPONDENT };
  if (definition.family !== 'application') return undefined;
  // The injunction names Plaintiff and Defendant; the stay is filed with its petition and already prints
  // Petitioner and Respondent. Both keep the labels they print today.
  if (definition.id === 'injunction_application' || definition.id === 'stay') return undefined;
  if (mainCaseIsAppeal) return { ...APPELLANT_RESPONDENT };
  return undefined;
};
