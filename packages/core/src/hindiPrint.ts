// The words a Hindi draft prints for its own headings, title and party labels. The choice is made when the
// document is built: the stored template, the stored draft and every English draft stay as they are. A word is
// reused through its catalogue key only when the English it replaces is the same word the key holds. A heading
// with no Hindi word, or with catalogue candidates whose Hindi disagree, stays English; candidates that all hold
// the same Hindi give that word. A catalogue word with its English in brackets is screen text and never prints
// in a court paper.
import { UI_CATALOGUE } from './i18n';
import { hindiFixedLine } from './hindiFixedLines';
import type { PartyRole } from './matter';

export type PrintLanguage = 'en' | 'hi';

const DEVANAGARI = /[\u0900-\u097F]/;
// English text inside brackets, as in the screen titles 'प्रति शपथपत्र (Counter affidavit)'.
const bracketedEnglish = (text: string): boolean =>
  (text.match(/\([^)]*\)|\[[^]]*\]/g) ?? []).some((part) => /[A-Za-z]/.test(part));

/** The language the paper prints in: only a draft that chose Hindi is Hindi; every other draft is English. */
export const printLanguageOf = (matter: { draftLanguage?: 'en' | 'hi' }): PrintLanguage =>
  matter.draftLanguage === 'hi' ? 'hi' : 'en';

/** The catalogue's Hindi word for a key, or null when it has none in Devanagari or carries English in brackets. */
export const catalogueHindi = (key: string): string | null => {
  if (!Object.hasOwn(UI_CATALOGUE, key)) return null;
  const hi = UI_CATALOGUE[key]?.hi;
  if (typeof hi !== 'string' || hi.trim() === '' || !DEVANAGARI.test(hi)) return null;
  // A bracketed English gloss is screen wording, not a court word: the title stays English until a translator confirms it.
  if (bracketedEnglish(hi)) return null;
  return hi;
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
  if (present.length === 0) return null;
  const first = catalogueHindi(present[0] as string);
  if (first === null) return null;
  // Two catalogue entries for one heading are two candidates: the word is used only when both hold the same Hindi.
  return present.every((key) => catalogueHindi(key) === first) ? first : null;
};

/** The Hindi word for a printed heading, or null when the heading has no Hindi word its catalogue candidates agree on. */
export const hindiHeading = (heading: string, sectionId?: string, _definitionTitle?: string): string | null =>
  wordFor(keysFor(heading, sectionId));

// The plain Hindi words for the paper headings added for notices, the general applications and appeals. The screen
// catalogue holds some of them with the English gloss in brackets (screen text) and none for the others; these words
// still wait for a translator: check.
const PRINT_DOCUMENT_TITLES: Readonly<Record<string, string>> = {
  // translator: check
  misc_application: 'विविध आवेदन',
  // translator: check
  condonation_application: 'विलंब की क्षमा',
  // translator: check
  early_hearing_application: 'शीघ्र सुनवाई आवेदन',
  // translator: check
  amendment_application: 'संशोधन आवेदन',
  // translator: check
  substitution_application: 'प्रतिस्थापन आवेदन',
  // translator: check
  interim_relief_application: 'अंतरिम राहत आवेदन',
  // translator: check
  notice_tpa_106: 'विधिक नोटिस',
  // translator: check
  notice_ni_138: 'विधिक नोटिस',
  // translator: check
  first_appeal: 'अपील का ज्ञापन',
  // translator: check
  second_appeal: 'अपील का ज्ञापन',
  // translator: check
  fafo: 'अपील का ज्ञापन',
  // translator: check
  special_appeal: 'अपील का ज्ञापन',
  // The five papers below carried their Hindi in brackets on the screen only; these are their printed titles.
  // translator: check
  injunction_application: 'अस्थायी निषेधाज्ञा आवेदन',
  // translator: check
  other_party_application: 'पक्षकार बनाए जाने हेतु आवेदन',
  // translator: check
  interim_order_application: 'अंतरिम आदेश निरस्त करने हेतु आवेदन',
  // translator: check
  criminal_application: 'ज़मानत आवेदन',
  // translator: check
  writ_rejoinder_affidavit: 'प्रत्युत्तर शपथपत्र',
};

// The plain Hindi words for the printed title variants of those papers.
const PRINT_TITLE_VARIANTS: Readonly<Record<string, string>> = {
  // translator: check
  'doctype.title_variant.substitution_application.setting_aside_abatement.yes':
    'प्रतिस्थापन और अभिहिति को अपास्त करने का आवेदन',
  // translator: check
  'doctype.title_variant.criminal_application.before_arrest.yes': 'अग्रिम ज़मानत हेतु आवेदन',
};

/** The Hindi catalogue title of a document type, or null when the catalogue holds none for print. */
export const hindiDocumentTitle = (documentId: string): string | null =>
  PRINT_DOCUMENT_TITLES[documentId] ?? catalogueHindi(`doctype.title.${documentId}`);

/** The Hindi print word for a title variant's catalogue key, or null when none is marked for the paper. */
export const hindiTitleVariant = (key: string): string | null => PRINT_TITLE_VARIANTS[key] ?? null;

const ROLE_KEY: Readonly<Record<PartyRole, string>> = {
  petitioner: 'parties.role.petitioner',
  respondent: 'parties.role.respondent',
  proforma_respondent: 'parties.role.proforma_respondent',
  deponent: 'parties.role.deponent',
  other_person: 'parties.role.other_person',
};

/** The Hindi party label for a register role, or null when the catalogue has none. */
export const hindiRoleLabel = (role: PartyRole): string | null => catalogueHindi(ROLE_KEY[role]);

// The English forms of a party label that mean the same word: leading ellipsis and trailing plural bracket dropped,
// and a plain plural 's' accepted for the singular catalogue word.
const englishForms = (label: string): Set<string> => {
  const base = label.replace(/^[\s.\u2026]+/, '').replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
  const out = new Set<string>();
  if (base === '') return out;
  out.add(base);
  if (base.endsWith('s')) out.add(base.slice(0, -1));
  if (base.endsWith('es')) out.add(base.slice(0, -2));
  return out;
};

/** The single printable Hindi word the catalogue holds for an English word, or null when none or two disagree. */
const hindiWordForEnglish = (label: string): string | null => {
  const forms = englishForms(label);
  if (forms.size === 0) return null;
  // A party role has one chosen key first, so the side word never drifts to another screen's synonym for it.
  for (const key of Object.values(ROLE_KEY)) {
    const entry = UI_CATALOGUE[key];
    if (entry === undefined || !forms.has(entry.en.trim().toLowerCase())) continue;
    const hi = catalogueHindi(key);
    if (hi !== null) return hi;
  }
  const words = new Set<string>();
  for (const [key, entry] of Object.entries(UI_CATALOGUE)) {
    // Words of the screen alone (parties.shown) never decide what a paper prints.
    if (entry === undefined || key.startsWith('parties.shown.') || !forms.has(entry.en.trim().toLowerCase())) continue;
    const hi = catalogueHindi(key);
    if (hi !== null) words.add(hi);
  }
  if (words.size !== 1) return null;
  return [...words][0] ?? null;
};

/** True when two English side labels mean the same word, whatever their ellipsis or plural bracket. */
export const sameEnglishLabel = (a: string, b: string): boolean => {
  const left = englishForms(a);
  for (const form of englishForms(b)) if (left.has(form)) return true;
  return false;
};

// An English side label with the Hindi word given, keeping the leading ellipsis and the bracketed plural of the
// court format, with '(s)' or '(ies)' written as '(गण)' so the label of a side still follows the number of parties.
const labelWithWord = (englishLabel: string, wordHindi: string): string | null => {
  const label = englishLabel.trim();
  if (label === '') return null;
  const plural = /^(.*?)(\s*\([^)]*\))\s*$/.exec(label);
  const stem = (plural === null ? label : (plural[1] ?? '')).trim();
  const lead = /^[\s.\u2026]*/.exec(stem)?.[0] ?? '';
  const bracket = plural === null ? ''
    : /^\(\s*(?:s|es|ies)\s*\)$/.test((plural[2] ?? '').trim()) ? '(गण)' : (plural[2] ?? '');
  return `${lead}${wordHindi}${bracket}`;
};

/**
 * The Hindi form of one English party label, or null when the catalogue holds no exact word for it. The leading
 * ellipsis and the bracketed plural of the court format are kept, with '(s)' or '(ies)' written as '(गण)' so the
 * label of a side still follows the number of parties.
 */
export const hindiPartyLabel = (englishLabel: string, hindiLines = false): string | null => {
  const label = englishLabel.trim();
  if (label === '') return null;
  const plural = /^(.*?)(\s*\([^)]*\))\s*$/.exec(label);
  const stem = (plural === null ? label : (plural[1] ?? '')).trim();
  const lead = /^[\s.\u2026]*/.exec(stem)?.[0] ?? '';
  const word = stem.slice(lead.length).trim();
  const fromTable = hindiLines && word !== ''
    ? hindiFixedLine(word, { language: 'hi', hindiLines: true })
    : word;
  // The fixed-line table is the proposed wording for a Hindi paper and comes before the catalogue's screen word.
  const wordHindi = fromTable !== word ? fromTable : hindiWordForEnglish(word);
  if (wordHindi === null) return null;
  return labelWithWord(englishLabel, wordHindi);
};

// The Hindi word of the side a paper answers to; the proforma side is named after it with प्रपत्र before it.
const wordOfHindiLabel = (hindiLabel: string): string =>
  hindiLabel.replace(/^[\s.\u2026]+/, '').replace(/\s*\([^)]*\)\s*$/, '').trim();

/**
 * The Hindi form of a proforma side label: प्रपत्र before the word the same paper prints for its respondent side
 * (प्रपत्र प्रत्यर्थी in petitions and appeals, प्रपत्र विपक्षी in criminal papers), or null when that word is empty.
 */
export const hindiProformaLabel = (englishLabel: string, respondentHindiLabel: string): string | null => {
  const word = wordOfHindiLabel(respondentHindiLabel);
  return word === '' ? null : labelWithWord(englishLabel, `प्रपत्र ${word}`);
};

/**
 * The Hindi side word of one role: the type's own label when the catalogue holds a Hindi word for it, else the role's
 * own Hindi word (the word the Hindi papers already print). Never English.
 */
export const hindiSideLabel = (role: 'petitioner' | 'respondent' | 'proforma_respondent',
  ownLabel?: string): string => {
  const own = ownLabel === undefined ? null : hindiPartyLabel(ownLabel);
  return own ?? hindiRoleLabel(role) ?? (role === 'petitioner' ? 'याचिकाकर्ता'
    : role === 'respondent' ? 'प्रतिवादी' : 'प्रपत्र प्रतिवादी');
};
