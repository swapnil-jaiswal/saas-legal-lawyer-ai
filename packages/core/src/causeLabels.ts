// The side labels of the cause title and the memo of parties where a document type names its sides differently from
// the court template. An appeal names Appellant and Respondent, a bail application Applicant
// and Opposite party, the five general applications (misc, condonation, early hearing, amendment, substitution)
// name Applicant and Opposite party, and a suit paper (injunction, replication, evidence affidavit) Plaintiff and
// Defendant while the excluded papers keep the labels they print today.
// An excluded application keeps the template's Petitioner and Respondent even when it is filed in an appeal, because
// a draft holds one document type and no reliable record of the case it is filed in (the main-case answer is free
// text). Choosing the main case explicitly is a later piece.
import type { DocTypeDefinition } from './doctype';
import { ALL_DEFINITIONS } from './doctypes';
import { sameEnglishLabel } from './hindiPrint';
import { isNewPaperLayout } from './paperLayout';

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

// The side-word setting of the open draft, carried on the party objects it hands to the party sheet. Each draft's
// parties belong to that draft alone, so opening or closing another draft never changes what this one shows.
const partyApplicationSides = new WeakMap<object, boolean>();
export const rememberPartiesApplicationSides = (parties: readonly object[], newSides: boolean): void => {
  for (const party of parties) partyApplicationSides.set(party, newSides);
};
export const applicationSidesOfParty = (party: object | null | undefined): boolean | undefined =>
  party === null || party === undefined ? undefined : partyApplicationSides.get(party);

// True when the definition is one of the app's own shipped definitions with its own shipped side labels. Anything
// else is a type whose labels the advocate typed or confirmed, so its words are text like any other advocate text.
const shippedDefinition = (definition: DocTypeDefinition): boolean => {
  const base = ALL_DEFINITIONS.find((entry) => entry.id === definition.id);
  if (base === undefined || base.parties.length !== definition.parties.length) return false;
  return definition.parties.every((side) =>
    base.parties.some((one) => one.role === side.role && one.label === side.label));
};

export interface CauseSideLabelsWithOrigin {
  labels: CauseSideLabels;
  /** True only when every label word is the app's own, from a shipped definition or a fixed pair. */
  appWords: boolean;
}

/** The labels and where they came from: a fixed app pair or a shipped definition's own labels are the app's own. */
export const causeSideLabelsWithOrigin = (
  definition: DocTypeDefinition,
  matter?: { applicationSides?: 'applicant'; paperLayout?: unknown },
): CauseSideLabelsWithOrigin | undefined => {
  const fromDefinition: CauseSideLabelsWithOrigin['appWords'] = shippedDefinition(definition);
  // The sides the definition itself names, when they differ from the court template's Petitioner and Respondent.
  // A revision's Revisionist and Opposite party and a suit's Plaintiff and Defendant print as the definition says.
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
    if (given !== undefined && !sameEnglishLabel(given.petitioner, 'Appellant')) {
      return { labels: { ...given }, appWords: fromDefinition };
    }
    return { labels: { ...APPELLANT_RESPONDENT }, appWords: true };
  }
  if (definition.id === 'criminal_application') return { labels: { ...APPLICANT_OPPOSITE_PARTY }, appWords: true };
  const explicit = own();
  if (explicit !== undefined && sameEnglishLabel(explicit.petitioner, 'Revisionist')) {
    return { labels: { ...explicit }, appWords: fromDefinition };
  }
  // A suit paper's own Plaintiff and Defendant print as the definition declares, in both languages, and its
  // proforma side is called Proforma defendant as the role list calls it. An old draft (no paperLayout 2) keeps the
  // template's Petitioner and Respondent as 50aecd18 printed them.
  if (explicit !== undefined && sameEnglishLabel(explicit.petitioner, 'Plaintiff')
    && sameEnglishLabel(explicit.respondent, 'Defendant')) {
    if (matter !== undefined && !isNewPaperLayout(matter)) return undefined;
    // A pleading (the replication) prints its sides with the court format's ellipsis and plural bracket.
    if (definition.family === 'pleading') {
      return { labels: { petitioner: side(explicit.petitioner), respondent: side(explicit.respondent),
        proforma: side(explicit.proforma ?? 'Proforma defendant') }, appWords: fromDefinition };
    }
    return { labels: { ...explicit, proforma: explicit.proforma ?? side('Proforma defendant') }, appWords: fromDefinition };
  }
  // An application in a pending case keeps the template's pair: the app does not know which side filed it (see the
  // comment at the head of this file). A notice and the writ petition keep their own labels as before.
  if (GENERAL_APPLICATIONS.has(definition.id)) {
    // A draft saved before this version carries no mark and keeps the template's Petitioner and Respondent.
    if (matter !== undefined && !hasApplicantSideLabels(matter)) return undefined;
    return { labels: { ...GENERAL_APPLICATION_SIDES }, appWords: true };
  }
  if (definition.family === 'application' || definition.family === 'petition' || definition.family === 'notice') {
    return undefined;
  }
  if (definition.family === 'pleading' && explicit !== undefined) {
    return { labels: { petitioner: side(explicit.petitioner), respondent: side(explicit.respondent),
      ...(explicit.proforma === undefined ? {} : { proforma: side(explicit.proforma) }) }, appWords: fromDefinition };
  }
  if (explicit !== undefined && sameEnglishLabel(explicit.petitioner, 'Plaintiff')
    && sameEnglishLabel(explicit.respondent, 'Defendant')) {
    return { labels: { ...explicit, proforma: explicit.proforma ?? side('Proforma defendant') }, appWords: fromDefinition };
  }
  return explicit === undefined ? undefined : { labels: explicit, appWords: fromDefinition };
};

/**
 * The labels this document type prints instead of the template's, or undefined when the template's own labels
 * stay. The five general applications print Applicant and Opposite party only when the draft carries the stored
 * side-words answer (a draft begun with this version, or one carrying that answer); before it their labels stay the
 * template's. Adding, editing or removing a party never changes the answer.
 */
export const causeSideLabelsFor = (
  definition: DocTypeDefinition,
  matter?: { applicationSides?: 'applicant'; paperLayout?: unknown },
): CauseSideLabels | undefined => causeSideLabelsWithOrigin(definition, matter)?.labels;
