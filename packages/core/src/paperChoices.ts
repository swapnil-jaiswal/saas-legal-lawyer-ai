// N12: the parts and the order of the finished paper, as optional choices kept with the draft. Pure: no I/O, no clock,
// no DOM. Nothing here invents a legal wording: a choice either repeats a value the court template already holds or
// changes the order and the look of the parts. A draft saved before these choices existed has no 'paperChoices' key
// and prints exactly as before: every default below is today's paper.
import type { CourtTemplateV1 } from './courtFormat';
import type { DocSection } from './document';
import type { MatterBodyV1 } from './matter';
import type { NumeralScript } from './signaturesNext';
import { dateInWords } from './dateWords';
import { applyNumeralScript } from './devanagari';

/** The three forms of a date the app writes itself. A date inside the advocate's or the model's text is never touched. */
export type PaperDateStyle = 'dmy_dot' | 'dmy_words' | 'dmy_slash';   // 31.01.2026, 31 January 2026, 31/01/2026
export const PAPER_DATE_STYLES: readonly PaperDateStyle[] = ['dmy_dot', 'dmy_words', 'dmy_slash'];

/** The parts whose order the advocate may change: the index, the memo of parties and the cause title. */
export type PaperOrderKey = 'index' | 'memo_of_parties' | 'cause_title';
export const PAPER_ORDER_KEYS: readonly PaperOrderKey[] = ['index', 'memo_of_parties', 'cause_title'];
/** Today's order: the index, then the memo of parties, then the cause title. */
export const DEFAULT_PAPER_ORDER: readonly PaperOrderKey[] = ['index', 'memo_of_parties', 'cause_title'];

/** The three side pairs the cause title and the memo of parties may use. */
export type PartyLabelPair = 'petitioner_respondent' | 'plaintiff_defendant' | 'appellant_respondent';
/** 'automatic' follows the document type and its court; every other value is the advocate's own choice. */
export type PartyLabelsChoice = 'automatic' | PartyLabelPair;
export const PARTY_LABELS_CHOICES: readonly PartyLabelsChoice[] =
  ['automatic', 'petitioner_respondent', 'plaintiff_defendant', 'appellant_respondent'];

export interface PaperChoices {
  indexPageOne?: boolean;                  // b) is the index page counted as page 1 (today: yes)
  order?: readonly PaperOrderKey[];        // b) the order of index, memo of parties and cause title
  breakBeforeFacts?: boolean;              // b) a page break before FACTS (today: no)
  headingBold?: boolean;                   // c) one flag for the court name, MEMO OF PARTIES, INDEX and FACTS
  dateStyle?: PaperDateStyle;              // i) the one form of the dates the app writes itself
  partyLabelsByCount?: boolean;            // e) 'Petitioner(s)' becomes 'Petitioner' or 'Petitioners' (today: the bracket)
  partyLabels?: PartyLabelsChoice;         // the side labels of the cause title and memo of parties (today: automatic)
  leadInSplit?: boolean;                   // g) the opening words stand above paragraph 1 (today: yes)
}

/** The key the draft body carries. It is not one of matterOps KNOWN_KEYS, so a reader that does not know it keeps it. */
export const PAPER_CHOICES_KEY = 'paperChoices' as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const GUARDED: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

const boolAt = (record: Record<string, unknown>, key: string): boolean | undefined => {
  if (GUARDED.has(key) || !Object.prototype.hasOwnProperty.call(record, key)) return undefined;
  const value = record[key];
  return typeof value === 'boolean' ? value : undefined;
};

/**
 * Tolerant read of the stored choices: a value of the wrong type or an unknown key or date style is dropped on its
 * own and the rest is kept. Nothing here throws, so a damaged key never blocks a draft from opening or a file from
 * being built.
 */
export const readPaperChoices = (raw: unknown): PaperChoices => {
  if (!isRecord(raw)) return {};
  const out: PaperChoices = {};
  const indexPageOne = boolAt(raw, 'indexPageOne');
  if (indexPageOne !== undefined) out.indexPageOne = indexPageOne;
  const breakBeforeFacts = boolAt(raw, 'breakBeforeFacts');
  if (breakBeforeFacts !== undefined) out.breakBeforeFacts = breakBeforeFacts;
  const headingBold = boolAt(raw, 'headingBold');
  if (headingBold !== undefined) out.headingBold = headingBold;
  const leadInSplit = boolAt(raw, 'leadInSplit');
  if (leadInSplit !== undefined) out.leadInSplit = leadInSplit;
  const partyLabelsByCount = boolAt(raw, 'partyLabelsByCount');
  if (partyLabelsByCount !== undefined) out.partyLabelsByCount = partyLabelsByCount;
  const labels = raw.partyLabels;
  if (typeof labels === 'string') {
    const chosen = PARTY_LABELS_CHOICES.find((one) => one === labels);
    if (chosen !== undefined) out.partyLabels = chosen;
  }
  const style = raw.dateStyle;
  if (typeof style === 'string' && (PAPER_DATE_STYLES as readonly string[]).includes(style)) {
    out.dateStyle = style as PaperDateStyle;
  }
  const order = raw.order;
  if (Array.isArray(order)) {
    const kept: PaperOrderKey[] = [];
    for (const entry of order) {
      if (typeof entry !== 'string') continue;
      if (!(PAPER_ORDER_KEYS as readonly string[]).includes(entry)) continue;
      const key = entry as PaperOrderKey;
      if (!kept.includes(key)) kept.push(key);      // a part named twice keeps its first place
    }
    if (kept.length > 0) out.order = kept;
  }
  return out;
};

/** The choices one draft holds, or none. A draft made before them has no key and prints as before. */
export const paperChoicesOf = (m: MatterBodyV1): PaperChoices =>
  readPaperChoices((m as unknown as Record<string, unknown>)[PAPER_CHOICES_KEY]);

/**
 * The matter with the side-label choice set, every other choice (named or unknown) kept. Automatic removes the key,
 * so the default stored matter and an older draft keep their bytes and the Automatic default prints as before.
 */
export const withPartyLabelsChoice = (m: MatterBodyV1, choice: PartyLabelsChoice): MatterBodyV1 => {
  const body = m as unknown as Record<string, unknown>;
  const raw = body[PAPER_CHOICES_KEY];
  const all: Record<string, unknown> = isRecord(raw) ? { ...raw } : {};
  if (choice === 'automatic') delete all.partyLabels;
  else all.partyLabels = choice;
  const next: Record<string, unknown> = { ...body };
  if (Object.keys(all).length === 0) delete next[PAPER_CHOICES_KEY];
  else next[PAPER_CHOICES_KEY] = all;
  return next as unknown as MatterBodyV1;
};

/**
 * The order of the three parts as this draft asks it. A part the choice leaves out keeps the place it has today: the
 * order names the parts the advocate moved, and the rest of the file is not disturbed by it.
 */
export const paperOrder = (choices: PaperChoices): readonly PaperOrderKey[] => {
  const asked = choices.order ?? DEFAULT_PAPER_ORDER;
  const out: PaperOrderKey[] = [];
  for (const key of asked) if (!out.includes(key)) out.push(key);
  for (const key of DEFAULT_PAPER_ORDER) if (!out.includes(key)) out.push(key);
  return out;
};

const sectionKey = (s: DocSection): string =>
  (s.part ?? s.sectionId ?? s.id) as string;

/**
 * The file's sections with the three named parts in the chosen order. Only the places those parts already hold are
 * written over: every other section of the file keeps its place, so a choice can never move a pleading's text.
 */
export const applyPaperOrder = (sections: readonly DocSection[], choices: PaperChoices): readonly DocSection[] => {
  const wanted = paperOrder(choices);
  const at: number[] = [];
  sections.forEach((s, i) => { if ((PAPER_ORDER_KEYS as readonly string[]).includes(sectionKey(s))) at.push(i); });
  if (at.length < 2) return sections;
  const present = at.map((i) => sections[i] as DocSection);
  const ranked = [...present].sort((a, b) => wanted.indexOf(sectionKey(a) as PaperOrderKey)
    - wanted.indexOf(sectionKey(b) as PaperOrderKey));
  const same = ranked.every((s, i) => s === present[i]);
  if (same) return sections;
  const out = [...sections];
  at.forEach((slot, i) => { out[slot] = ranked[i] as DocSection; });
  return out;
};

/** True when this draft asks a page break before FACTS. Absent: today's paper, where FACTS runs on. */
export const wantsBreakBeforeFacts = (choices: PaperChoices): boolean => choices.breakBeforeFacts === true;

/**
 * True when the label of a side follows the number of parties. Absent: no. The bracketed label ('Petitioner(s)') is
 * what the court format's own test prints, so it stays the paper's default and the singular form is a choice.
 */
export const labelsByCount = (choices: PaperChoices): boolean => choices.partyLabelsByCount === true;

/** True when the lead-in words of the opening are set above paragraph 1. Absent: yes, they are. */
export const wantsLeadInSplit = (choices: PaperChoices): boolean => choices.leadInSplit !== false;

// The opening words an old draft may hold at the head of its first paragraph. Detection only: the words are the
// advocate's own stored text and nothing is added to them. Matched with any number of parties, either spelling.
const LEAD_IN = /^((?:the\s+)?petitioners?\s+most\s+respectfully\s+showeth\s+that)\s+/i;

export interface LeadInSplit { lead: string; rest: string }
/**
 * The lead-in line of a paragraph that opens with the words, and the text after them, or null when the paragraph does
 * not open that way. The stored text is never changed: this only says where the line ends.
 */
export const splitLeadIn = (text: string): LeadInSplit | null => {
  const found = LEAD_IN.exec(text);
  if (found === null) return null;
  const rest = text.slice(found[0].length);
  if (rest.trim() === '') return null;             // nothing but the words: there is no paragraph to stand above
  return { lead: (found[1] as string).trim(), rest };
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
  'November', 'December'] as const;
const MONTHS_HI = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर',
  'दिसंबर'] as const;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
// A Gregorian leap year: every fourth year, except a century that four hundred does not divide.
const isLeapYear = (year: number): boolean => year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
const daysInMonth = (year: number, month: number): number =>
  (month === 2 && isLeapYear(year) ? 29 : DAYS_IN_MONTH[month - 1] ?? 0);

/**
 * A date the app writes itself, in the one form the draft asks for. Text that is not a plain stored date is returned
 * as it stands: a date the advocate typed into a sentence stays exactly as written.
 */
export const formatPaperDate = (text: string, style: PaperDateStyle | undefined,
  lang: 'en' | 'hi' = 'en', numerals: NumeralScript = 'latin'): string => {
  if (style === undefined) return text;
  const found = ISO_DATE.exec(text.trim());
  if (found === null) return text;
  const yearText = found[1] ?? '';
  const year = Number(yearText);
  const month = Number(found[2]);
  const day = Number(found[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return text;
  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  // A Hindi draft that asked for Devanagari numerals gets them in every form of the date.
  const script: NumeralScript = lang === 'hi' ? numerals : 'latin';
  switch (style) {
    case 'dmy_dot': return applyNumeralScript(`${dd}.${mm}.${yearText}`, script);
    case 'dmy_slash': return applyNumeralScript(`${dd}/${mm}/${yearText}`, script);
    case 'dmy_words': {
      // A Hindi draft writes the month with the Hindi name the catalogue already holds. The default lang keeps the
      // English words for every existing caller.
      if (lang === 'hi') {
        const words = dateInWords(`${yearText}-${mm}-${dd}`, 'hi');
        if (words !== null) return applyNumeralScript(words, script);
      }
      const monthWord = lang === 'hi' ? MONTHS_HI[month - 1] as string : MONTHS[month - 1] as string;
      return applyNumeralScript(`${day} ${monthWord} ${yearText}`, script);
    }
  }
};

/**
 * The template the file is built from, with the choices laid over it. Only the two values a choice can name are
 * written: whether the index pages are numbered as pages 1, and one flag for the bold of every heading. Every other
 * value is the template's, and the template given is never changed.
 */
export const paperTemplate = (t: CourtTemplateV1, choices: PaperChoices): CourtTemplateV1 => {
  const indexPageOne = choices.indexPageOne;
  const headingBold = choices.headingBold;
  if (indexPageOne === undefined && headingBold === undefined) return t;
  const numbers = indexPageOne === undefined ? t.pageNumbers : { ...t.pageNumbers, numberIndexPages: indexPageOne };
  let bold = t.emphasis.bold;
  if (headingBold !== undefined) {
    const rest = bold.filter((use) => use !== 'heading');
    bold = headingBold ? [...rest, 'heading'] : rest;
  }
  return { ...t, pageNumbers: numbers, emphasis: { ...t.emphasis, bold } };
};

/**
 * The one flag every heading reads for bold: the court name, MEMO OF PARTIES, INDEX and FACTS. A choice of the
 * advocate's wins; else the template's own list decides, and a template that does not name 'heading' prints none of
 * them bold.
 */
export const headingBoldFlag = (t: CourtTemplateV1, choices: PaperChoices): boolean =>
  choices.headingBold ?? t.emphasis.bold.includes('heading');

/**
 * Whether the court template carries words for the number line of the cause title, apart from the number itself and
 * the year. The paper never invents a legal wording, so a template that holds only {{case_number}} is reported to the
 * lawyer instead of being filled with words nobody confirmed.
 */
export const causeTitleNumberWords = (t: CourtTemplateV1): string | null => {
  const line = t.causeTitle.caseNumberLine.trim();
  if (line === '') return null;
  const words = line.replace(/\{\{[a-z_]+\}\}/g, '').trim();
  return words === '' ? null : words;
};
