// Side labels of the cause title and the memo of parties for the document types that are filed in a main case.
// Automatic follows what the document really says: an appeal is an appeal; an application or a pleading names the
// pair its own court and family imply (a district court suit, a High Court writ, an appellate court appeal). The
// matter stores no link to a separate main-case draft, so nothing is read from free text. A type this rule does not
// name keeps its old labels: the template's own for every English draft, the type's own for a Hindi draft.
import type { DocTypeDefinition } from './doctype';
import type { PartyLabelPair, PartyLabelsChoice, PaperChoices } from './paperChoices';

export interface PartyLabelSet {
  petitioner: string;
  respondent: string;
  proforma?: string;
}

// The court template's own side form: a leading ellipsis and a bracketed plural after the side word. Keeping the
// same form for every pair lets the plural bracket and the label-by-count choice work as they do for Petitioner(s).
const side = (word: string): string => `\u2026${word}(s)`;

const PAIRS: Readonly<Record<PartyLabelPair, PartyLabelSet>> = {
  petitioner_respondent: {
    petitioner: side('Petitioner'),
    respondent: side('Respondent'),
    proforma: side('Proforma Respondent'),
  },
  plaintiff_defendant: {
    petitioner: side('Plaintiff'),
    respondent: side('Defendant'),
    proforma: side('Proforma Defendant'),
  },
  appellant_respondent: {
    petitioner: side('Appellant'),
    respondent: side('Respondent'),
    proforma: side('Proforma Respondent'),
  },
};

/** The exact labels of one pair, with the court template's leading dots and bracketed plural. */
export const partyLabelsOfPair = (pair: PartyLabelPair): PartyLabelSet => ({ ...PAIRS[pair] });

/**
 * True for a document type whose sides follow a main case: the four appeals, every application except the v1 stay
 * (which already prints as before), the replication and the evidence affidavit. A petition, a rejoinder, a counter
 * affidavit and a notice keep the labels they print today.
 */
export const followsMainCase = (definition: DocTypeDefinition): boolean => {
  if (definition.family === 'appeal') return true;
  if (definition.family === 'application' && definition.id !== 'stay') return true;
  return definition.id === 'replication' || definition.id === 'evidence_affidavit';
};

/**
 * The pair automatic uses, from the document type's own structure and court, or null when the main case is not
 * known. An appeal prints Appellant and Respondent because it is an appeal. The injunction application keeps its
 * own old definition labels in Automatic (Plaintiff, Defendant, …Proforma Respondent(s)), so it returns null. Every
 * other main-case document reads its own forum: district court is a suit, High Court a writ, appellate court an
 * appeal. A forum the rule does not name stays unknown.
 */
export const automaticPartyPair = (definition: DocTypeDefinition): PartyLabelPair | null => {
  if (!followsMainCase(definition)) return null;
  if (definition.family === 'appeal') return 'appellant_respondent';
  // Decision (cause-labels-2): Automatic prints the injunction application's old labels with no dots or bracket.
  if (definition.id === 'injunction_application') return null;
  switch (definition.forum) {
    case 'district_court': return 'plaintiff_defendant';
    case 'high_court': return 'petitioner_respondent';
    case 'appellate_court': return 'appellant_respondent';
    default: return null;
  }
};

/** The pair this matter chooses: its own choice when it is not Automatic, else the automatic pair. */
export const chosenPartyPair = (definition: DocTypeDefinition, choices: PaperChoices): PartyLabelPair | null => {
  if (!followsMainCase(definition)) return null;
  const choice: PartyLabelsChoice = choices.partyLabels ?? 'automatic';
  if (choice !== 'automatic') return choice;
  return automaticPartyPair(definition);
};

/** The labels this matter prints for the document type, or undefined when it keeps today's labels. */
export const partyLabelsFor = (definition: DocTypeDefinition, choices: PaperChoices): PartyLabelSet | undefined => {
  const pair = chosenPartyPair(definition, choices);
  return pair === null ? undefined : partyLabelsOfPair(pair);
};
