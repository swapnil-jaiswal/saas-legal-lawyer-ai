// The side labels of the cause title and the memo of parties where a document type names its sides differently from
// the court template. An appeal names Appellant and Respondent, a bail application Applicant
// and Opposite party, and the five general applications (misc, condonation, early hearing, amendment, substitution)
// name Applicant and Opposite party while the excluded papers keep the labels they print today.
// An excluded application keeps the template's Petitioner and Respondent even when it is filed in an appeal, because
// a draft holds one document type and no reliable record of the case it is filed in (the main-case answer is free
// text). Choosing the main case explicitly is a later piece.
import type { DocTypeDefinition } from './doctype';
import { sameEnglishLabel } from './hindiPrint';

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

/** True for the five general applications whose side words depend on the stored mark. */
export const isGeneralApplicationDocType = (id: string | undefined): boolean =>
  id !== undefined && GENERAL_APPLICATIONS.has(id);

/** True when a matter carries the stored mark for the new side words of a general application. */
export const hasApplicantSideLabels = (matter: { applicationSides?: 'applicant' } | undefined): boolean =>
  matter?.applicationSides === 'applicant';

// Party objects whose role the advocate chose in the party sheet of an older general application. The mark lives on
// the draft; this only carries the choice from the sheet to the one edit that stores it.
const chosenSideParties = new WeakSet<object>();
export const markApplicationSidesChosen = (party: object): void => { chosenSideParties.add(party); };
export const applicationSidesChosen = (party: object): boolean => chosenSideParties.has(party);

// The side words of the one open draft, told by the autosave hook so the party sheet reads the same labels as the
// paper without the workspace passing the mark down. Null when no draft is open: a component on its own shows the
// current words.
let openDraftApplicationSides: boolean | null = null;
export const rememberOpenDraftApplicationSides = (newSides: boolean | null): void => {
  openDraftApplicationSides = newSides;
};
export const applicationSidesShownNow = (): boolean => openDraftApplicationSides ?? true;

/**
 * The labels this document type prints instead of the template's, or undefined when the template's own labels
 * stay. The five general applications print Applicant and Opposite party only when the draft carries the mark (a
 * draft begun with this version, or one whose side role was chosen); before the mark their labels stay the template's.
 */
export const causeSideLabelsFor = (
  definition: DocTypeDefinition,
  matter?: { applicationSides?: 'applicant' },
): CauseSideLabels | undefined => {
  // The sides the definition itself names, when they differ from the court template's Petitioner and Respondent.
  // A revision's Revisionist and Opposite party print as the definition says; a suit's Plaintiff and Defendant
  // keep the template's Petitioner and Respondent pair below.
  const own = (): CauseSideLabels | undefined => {
    const p = definition.parties.find((side) => side.role === 'petitioner');
    const r = definition.parties.find((side) => side.role === 'respondent');
    if (p === undefined || r === undefined) return undefined;
    if (sameEnglishLabel(p.label, 'Petitioner') && sameEnglishLabel(r.label, 'Respondent')) return undefined;
    const proforma = definition.parties.find((side) => side.role === 'proforma_respondent');
    return { petitioner: p.label, respondent: r.label,
      ...(proforma === undefined ? {} : { proforma: proforma.label }) };
  };
  if (definition.family === 'appeal') {
    const given = own();
    if (given !== undefined && !sameEnglishLabel(given.petitioner, 'Appellant')) return { ...given };
    return { ...APPELLANT_RESPONDENT };
  }
  if (definition.id === 'criminal_application') return { ...APPLICANT_OPPOSITE_PARTY };
  const explicit = own();
  if (explicit !== undefined && sameEnglishLabel(explicit.petitioner, 'Revisionist')) return { ...explicit };
  // An application in a pending case keeps the template's pair: the app does not know which side filed it (see the
  // comment at the head of this file). A notice and the writ petition keep their own labels as before.
  if (GENERAL_APPLICATIONS.has(definition.id)) {
    // A draft saved before this version carries no mark and keeps the template's Petitioner and Respondent.
    if (matter !== undefined && !hasApplicantSideLabels(matter)) return undefined;
    return { ...GENERAL_APPLICATION_SIDES };
  }
  if (definition.family === 'application' || definition.family === 'petition' || definition.family === 'notice') {
    return undefined;
  }
  if (explicit !== undefined && sameEnglishLabel(explicit.petitioner, 'Plaintiff')
    && sameEnglishLabel(explicit.respondent, 'Defendant')) return undefined;
  return explicit;
};
