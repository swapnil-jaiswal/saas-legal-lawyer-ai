// One petitioner row that may name several persons in the earlier-petition sentence ("no earlier petition was filed
// by the petitioner(s)"). The count comes from the row's name today; where the name may hold several persons the
// party sheet asks the advocate one question ("Is this one person or several?"), and the answer decides the word.
// What is found only starts the question: no choice prints exactly as today. The stored choice lives in docAnswers
// under a key that is no question of any paper, holds the exact name it was given for, and never reaches a model.
// Pure: no I/O, no clock, no DOM.
import type { MatterBodyV1 } from './matter';
import { docAnswerOf } from './docAnswers';
import { isNewPaperLayout } from './paperLayout';
import { realParties } from './hiddenWords';
import { hasVisibleText } from './visibleText';

export type RowPersons = 'one' | 'several';

/** Stored beside the answers of the paper, but no question of its own: it never travels to a model. */
export const PARTY_ROW_PERSONS_KEY = 'party_row_persons';

// A register row that names more than one party: "and others", "& Ors.", "and another", "A and B", "व अन्य",
// "एवं अन्य". A firm or a ministry whose own name carries "and" ("Quill and Sons", "Ministry of ...") is one party.
const NAMES_SEVERAL = /(?:\b(?:and\s+(?:others?|another)|and\s+ors?\.?)|&\s*ors?\.?)\s*$/iu;
const NAMES_SEVERAL_HINDI = /(?:^|\s)(?:व|एवं)\s*अन्य\s*$/u;
const FIRM_OR_BODY = /\b(?:Sons|Brothers|Bros?\.?|Co\.?|Company|Pvt\.?|Private|Ltd\.?|Limited|LLP|Associates|Enterprises|Industries|Traders|Agencies|Agency)\b/i;
const BODY_HEAD = /^(?:Ministry|Department|Government|State|Union|Board|Council|Commission|Corporation|Bank|University|Institute)\b/i;
export const countInRow = (name: string): number => {
  const text = name.trim();
  if (!hasVisibleText(name)) return 0;
  if (NAMES_SEVERAL.test(text) || NAMES_SEVERAL_HINDI.test(text)) return 2;
  const joined = /\s+and\s+/i.exec(text);
  if (joined === null || BODY_HEAD.test(text) || FIRM_OR_BODY.test(text)) return 1;
  const left = text.slice(0, joined.index).trim();
  const right = text.slice(joined.index + joined[0].length).trim();
  return /^\p{Lu}/u.test(left) && /^\p{Lu}/u.test(right) ? 2 : 1;
};

// A separate word or sign in a name that may join more than one person. It only starts the question; it never
// decides what the name means.
const SEPARATE_JOIN = /&|(?<![\p{L}\p{M}])(?:and|व|एवं|तथा)(?![\p{L}\p{M}])/iu;

/** True when a row's name asks the one-person-or-several question: today's count is two, or it holds a joining word. */
export const rowAsksPersons = (name: string): boolean =>
  hasVisibleText(name) && (countInRow(name) === 2 || SEPARATE_JOIN.test(name));

/** The stored choice for this exact name, or null: the key holds the choice and the exact name it was given for. */
export const partyRowChoiceOf = (matter: MatterBodyV1, name: string): RowPersons | null => {
  if (!isNewPaperLayout(matter)) return null;
  const stored = docAnswerOf(matter.docAnswers, PARTY_ROW_PERSONS_KEY);
  if (typeof stored !== 'string') return null;
  const cut = stored.indexOf('|');
  if (cut <= 0) return null;
  const choice = stored.slice(0, cut);
  if (stored.slice(cut + 1) !== name) return null;
  return choice === 'one' || choice === 'several' ? choice : null;
};

/** Stores or takes back the choice for one exact name; an old draft or a name that asks nothing stores nothing. */
export const withPartyRowChoice = (matter: MatterBodyV1, name: string, choice: RowPersons | null): MatterBodyV1 => {
  if (!isNewPaperLayout(matter)) return matter;
  const answers = { ...(matter.docAnswers ?? {}) };
  if (choice === null || !hasVisibleText(name) || !rowAsksPersons(name)) delete answers[PARTY_ROW_PERSONS_KEY];
  else answers[PARTY_ROW_PERSONS_KEY] = `${choice}|${name}`;
  const next: MatterBodyV1 = { ...matter };
  if (Object.keys(answers).length > 0) next.docAnswers = answers;
  else delete next.docAnswers;
  return next;
};

export interface PartyRowPersonsQuestion {
  readonly partyId: string;
  readonly name: string;
  /** Today's count for this row, preselected: English reads the name; a Hindi draft with its fixed lines on prints one row as one. */
  readonly today: RowPersons;
  /** The stored choice for this exact name, else null. */
  readonly chosen: RowPersons | null;
}

/**
 * The question under one petitioner row's name, or null where it is not asked: only for a new draft whose paper
 * prints the earlier-petition sentence, with exactly one named petitioner row whose name asks.
 */
export const partyRowPersonsQuestion = (matter: MatterBodyV1,
  options: { printsEarlierStatement: boolean; hindiLines?: boolean }): PartyRowPersonsQuestion | null => {
  if (!isNewPaperLayout(matter) || !options.printsEarlierStatement) return null;
  const named = realParties(matter.parties)
    .filter((party) => party.role === 'petitioner' && party.roleChosen !== false && hasVisibleText(party.name));
  if (named.length !== 1) return null;
  const row = named[0]!;
  if (!rowAsksPersons(row.name)) return null;
  const hindiToday = matter.draftLanguage === 'hi' && options.hindiLines === true;
  const today: RowPersons = !hindiToday && countInRow(row.name) === 2 ? 'several' : 'one';
  return { partyId: row.id, name: row.name, today, chosen: partyRowChoiceOf(matter, row.name) };
};
