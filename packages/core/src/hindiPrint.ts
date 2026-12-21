// The words a Hindi draft prints for its own headings, title and party labels. The choice is made when the
// document is built: the stored template, the stored draft and every English draft stay as they are. A word is
// reused through its catalogue key. A heading with no Hindi word, or with two catalogue candidates, stays English.
import { UI_CATALOGUE } from './i18n';
import type { PartyRole } from './matter';

export type PrintLanguage = 'en' | 'hi';

const DEVANAGARI = /[\u0900-\u097F]/;

/** The language the paper prints in: only a draft that chose Hindi is Hindi; every other draft is English. */
export const printLanguageOf = (matter: { draftLanguage?: 'en' | 'hi' }): PrintLanguage =>
  matter.draftLanguage === 'hi' ? 'hi' : 'en';

/** The catalogue's Hindi word for a key, or null when the catalogue holds none in Devanagari. */
export const catalogueHindi = (key: string): string | null => {
  if (!Object.hasOwn(UI_CATALOGUE, key)) return null;
  const hi = UI_CATALOGUE[key]?.hi;
  return typeof hi === 'string' && hi.trim() !== '' && DEVANAGARI.test(hi) ? hi : null;
};

/** The slug the section-title catalogue uses for an English title. */
export const sectionTitleKey = (title: string): string =>
  `sections.title.${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;

const keysFor = (title: string, sectionId?: string): string[] => {
  const keys = [sectionTitleKey(title)];
  if (sectionId !== undefined && sectionId !== '') keys.push(`sections.title.${sectionId}`);
  return [...new Set(keys)];
};

const wordFor = (keys: readonly string[]): string | null => {
  const present = keys.filter((key) => Object.hasOwn(UI_CATALOGUE, key));
  // Two catalogue entries for one heading are two candidates: no choice is made here.
  if (present.length !== 1) return null;
  const key = present[0];
  return key === undefined ? null : catalogueHindi(key);
};

/**
 * The Hindi word for a printed heading, or null when the heading has no single catalogue candidate.
 * The template's own heading is tried first, with its section id; only when neither has a word is the
 * definition's screen title tried, so a template word that the catalogue does not hold keeps its English.
 */
export const hindiHeading = (heading: string, sectionId?: string, definitionTitle?: string): string | null => {
  const own = wordFor(keysFor(heading, sectionId));
  if (own !== null) return own;
  if (keysFor(heading, sectionId).some((key) => Object.hasOwn(UI_CATALOGUE, key))) return null;
  if (definitionTitle === undefined || definitionTitle.trim() === '' || definitionTitle === heading) return null;
  return wordFor(keysFor(definitionTitle, sectionId));
};

/** The Hindi catalogue title of a document type, or null when the catalogue has none. */
export const hindiDocumentTitle = (documentId: string): string | null =>
  catalogueHindi(`doctype.title.${documentId}`);

const ROLE_KEY: Readonly<Record<PartyRole, string>> = {
  petitioner: 'parties.role.petitioner',
  respondent: 'parties.role.respondent',
  proforma_respondent: 'parties.role.proforma_respondent',
  deponent: 'parties.role.deponent',
  other_person: 'parties.role.other_person',
};

/** The Hindi party label for a register role, or null when the catalogue has none. */
export const hindiRoleLabel = (role: PartyRole): string | null => catalogueHindi(ROLE_KEY[role]);
