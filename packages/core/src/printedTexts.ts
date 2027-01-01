// The texts of the matter that one document really prints, with the place each can be found at. One list for every
// reader: the download gate (citations, names, references) and the annexure numbering both read it.
import { HINDI_ERA } from './hindiEra';
import type { CaseDetails, ChronologyEntry, DocumentId, InterviewKey, MatterBodyV1, Paragraph, Party, SectionId } from './matter';
import type { BlockSpec, CourtTemplateV1, IndexColumnKey } from './courtFormat';
import { TEMPLATE_PLACEHOLDERS } from './courtFormat';
import type { IsoDate } from './types';
import type { NumeralScript } from './signaturesNext';
import { isIsoDate } from './drafts';
import { revisionInForce } from './sections';
import { formatPaperDate, paperChoicesOf } from './paperChoices';
import type { PaperDateStyle } from './paperChoices';
import { draftNumerals } from './draftLanguage';
import type { DocTypeDefinition, ResolvedSlot } from './doctype';
import { resolveSlots } from './doctypeRegistry';
import { counterAffidavitHeadingFor, definitionFor, documentTitleHeadingFor, noticeSubjectLabelFor, noticeSubjectTextFor, printsBenchLine, printsDeponentSignature, printsIndex, printsListOfDates, requiredPaperDate, templateSectionKey, verificationPrints } from './buildDocument';
import { deponentEntry, deponentOnRegister, deponentOnRegisterFor, earlierPetitionAnswerPrinted, earlierPetitionRefsPrinted, earlierPetitionStatement, otherPartyDeponentIsAdded } from './filingChoices';
import { listsAnnexures, orderedAnnexures } from './indexPlan';
import { readFilingSettings } from './pdfJoinPlan';
import { appealDateRows, appealParticularsView } from './doctypes/appeals';
import { sectionPrintsOnlyWithText } from './doctypes/pleadings';
import { asksFiledUnder, filedUnderAnswer } from './filedUnder';
import { causeTitleQuestionsFor, docAnswerOf, matchingTitleVariant, questionShown, titleHeadingPrintsFor, variantHeadingFor } from './docAnswers';
import { suitCourtAnswerText, suitCourtHeading } from './civilCourts';
import { readStayTitleOverride, stayTitleHasBody } from './stayTitle';
import { dropsBenchLine } from './benchLine';
import { BLANK_DETAIL } from './parts';
import { realParties } from './hiddenWords';
import { hasDraftText, hasVisibleText } from './visibleText';
import { caseNumberFor } from './caseNumber';
import { paragraphPrints } from './paragraphPrints';
import { paragraphLabels } from './paragraphLabels';
import { catalogueHindi, hindiDateLabel, hindiHeading, printLanguageOf } from './hindiPrint';
import { MONTH_NAMES, MONTH_NAMES_HI } from './monthNames';
import { noticePrintedTexts } from './noticeParties';
import { isNewPaperLayout } from './paperLayout';

// The roles the cause title prints. Every other role is left out of it, and the gate says how many there are.
export const PRINTED_ROLES: readonly MatterBodyV1['parties'][number]['role'][] =
  ['petitioner', 'respondent', 'proforma_respondent'];

// The roles one document's cause title prints. A document type that names an other_person side (the impleadment
// application) prints the person to be added in its cause title (parts.ts), so that party is printed text of that
// file; every other document keeps the standard roles and never prints that role.
export const printedRolesFor = (document: DocumentId,
  m: Pick<MatterBodyV1, 'parties'> & { docAnswers?: MatterBodyV1['docAnswers'] }): readonly MatterBodyV1['parties'][number]['role'][] => {
  const definition = definitionFor(document);
  if (definition?.parties.some((side) => side.role === 'other_person') !== true) return PRINTED_ROLES;
  return definition.id === 'other_party_application'
    ? [...PRINTED_ROLES, 'other_person', ...(otherPartyDeponentIsAdded(m) ? ['deponent' as const] : [])]
    : [...PRINTED_ROLES, 'other_person'];
};

// The sections of one document kind, in definition order: what this file may print and what its pointers must
// resolve. A type this build does not know has no sections, and the gate refuses it before that empty answer matters.
export const sectionsOf = (document: DocumentId): SectionId[] =>
  (definitionFor(document)?.sections ?? []).map((section) => section.key);

// The section's own name, from the definition: a fixed phrase, never a value from the matter.
export const titleOf = (document: DocumentId, sectionId: SectionId): string =>
  definitionFor(document)?.sections.find((section) => section.key === sectionId)?.title ?? 'Section';

// The register order every reader uses: the mask map numbers the parties in it and the parts print them in it.
export const byRegisterOrder = (a: Party, b: Party): number =>
  a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// A printed text as a reader sees it, for checks only: every character the file prints as a space or a line break is
// one space, and so is every character that prints nothing at all. The stored and the printed text never change.
// The classes are the Unicode ones, not a chosen list: a zero-width joiner, an Arabic letter mark, a variation
// selector and a figure space all reach the page as nothing or as a space, and a mark that prints nothing keeps the
// words on either side apart on the page as firmly as a space does, so a citation held together by invisible marks is
// read as one citation here. A braille blank prints as a blank cell in the fonts that carry no braille, so it is read
// as a space too.
const PRINTS_NOTHING = /[\p{Default_Ignorable_Code_Point}\u2800]+/gu;
const PRINTS_SPACE = /[\p{Zs}\p{Zl}\p{Zp}\t\n\v\f\r\u0085\u180E]+/gu;
export const asRead = (text: string): string => text.replace(PRINTS_NOTHING, ' ').replace(PRINTS_SPACE, ' ');

// Both ways a text with invisible characters can be read: they hold two words apart, or they stand inside one word. A
// check that looks for something forbidden reads both, so no invisible character can hide it.
const INVISIBLE = /\p{Default_Ignorable_Code_Point}+/gu;
export const readings = (text: string): readonly string[] => {
  const apart = asRead(text);
  const closed = asRead(text.replace(INVISIBLE, ''));
  return apart === closed ? [apart] : [apart, closed];
};

// The case details the court file prints, in the order the Entry form asks for them. The label is a short fixed
// phrase: never a value from the matter, and never a name.
export const DETAIL_LABELS: readonly { field: keyof NonNullable<MatterBodyV1['caseDetails']>; label: string }[] = [
  { field: 'court', label: 'court' },
  { field: 'bench', label: 'bench' },
  { field: 'caseNumber', label: 'case number' },
  { field: 'advocateName', label: 'advocate name' },
  { field: 'advocateEnrolment', label: 'advocate enrolment' },
  { field: 'counselFor', label: 'counsel for' },
  { field: 'deponent', label: 'deponent' },
  { field: 'place', label: 'place' },
  { field: 'date', label: 'date' },
];

// ---- what this document really prints -----------------------------------------------------------
// One piece of the matter's own text that this file prints, with the place the advocate can find it at. The place is
// a short fixed phrase and a row or paragraph number: never a value from the matter and never a name.
// sectionId and itemId say the same place to the code: the section it prints in, and the paragraph, row or field.
// checked says whether the citation check reads this text: it reads the paragraphs of the sections, and nothing else.
// A citation marker anywhere else is printed by the file without anything having examined it, so the gate refuses it.
// refsResolved false marks a place the builder prints without resolving paragraph or citation markers (a heading it
// writes as it stands), so a marker there is reported as a leftover instead of being taken for a settled one.
export interface PrintedText { readonly place: string; readonly section: string; readonly text: string;
  readonly sectionId: string; readonly itemId: string; readonly checked: boolean; readonly refsResolved?: boolean
  readonly unfilledPlaceholder?: boolean }

// The field of the matter each column of a table prints. One record for every reader: the writer builds its cells from
// it and the gate reads exactly the fields it names, so a column a template leaves out is neither printed nor checked.
export type ChronologyField = 'serial' | 'dateText' | 'event' | 'annexure' | 'page';
export const CHRONOLOGY_COLUMN_FIELD: Readonly<Record<IndexColumnKey, ChronologyField>> = {
  serial: 'serial', date: 'dateText', description: 'event', annexure: 'annexure', page: 'page',
};
export type IndexField = 'serial' | 'label' | 'description' | 'date' | 'page';
export const INDEX_COLUMN_FIELD: Readonly<Record<IndexColumnKey, IndexField>> = {
  serial: 'serial', description: 'description', date: 'date', annexure: 'label', page: 'page',
};

// ---- the rows of the list of dates -------------------------------------------------------------------------------
// One rule for the writer and for every reader of printed texts: the list is built from what the advocate typed and what
// the advocate confirmed. A row the model proposed carries the passage it was read from (its quote) and waits for that
// confirmation: until then it reaches no page, and the readers of printed texts do not read it either, so the checks
// and the file never disagree. A proposed row the advocate typed carries no passage from a source, so it is their own
// entry and it prints as it always did. A row carried from an earlier paper (carriedFrom 'earlier_paper') is always
// waiting for confirmation again, so it never prints while it is still 'proposed': the advocate confirms it in the new
// paper first. A row whose status is anything but 'proposed', a row stored with no status at all included, prints as
// before: nothing is worked out about it, and no row a file printed before is lost.
// A row the advocate added and left empty — no date chosen, no date written and no event — prints nothing: it is no
// blank row on the page and it is not counted as a row waiting for confirmation. A row with a date or with text
// behaves as the rule above says.
export const chronologyHoldsSomething = (entry: ChronologyEntry): boolean =>
  (typeof entry.date === 'string' && isIsoDate(entry.date)) || hasVisibleText(entry.dateText)
  || hasVisibleText(entry.event);

export const chronologyPrints = (entry: ChronologyEntry): boolean =>
  (entry.status !== 'proposed' || (entry.quote === null && entry.proposedBy !== 'model'
    && entry.carriedFrom !== 'earlier_paper'))
  && chronologyHoldsSomething(entry);

/** The rows of the list of dates one document prints, in the order the matter holds them. */
export const printedChronology = (m: MatterBodyV1): ChronologyEntry[] =>
  (m.chronology ?? []).filter(chronologyPrints);

/** The rows the list leaves out: proposed rows that hold something to print. A row still being typed is no loss. */
export const unconfirmedChronology = (m: MatterBodyV1): ChronologyEntry[] =>
  (m.chronology ?? []).filter((entry) => !chronologyPrints(entry) && chronologyHoldsSomething(entry));

/**
 * The date one row of the list of dates prints: the words the advocate wrote when that box is filled, and otherwise
 * the date chosen in the calendar, written the way this document writes the dates it makes itself (its date style,
 * draft language and numerals), as 01.04.2020 when no style was chosen: never the stored 2020-04-01. One rule for the file and for every reader of the printed texts.
 */
export const chronologyDateText = (entry: ChronologyEntry, style: PaperDateStyle | undefined,
  lang: 'en' | 'hi', numerals: NumeralScript): string => {
  if (hasVisibleText(entry.dateText)) return entry.dateText;
  const date = entry.date;
  return typeof date === 'string' && isIsoDate(date) ? formatPaperDate(date, style ?? 'dmy_dot', lang, numerals) : '';
};

/**
 * The date one kind 'date' answers-table row prints: the stored date written the way this paper writes its own
 * dates (its date style, language and numerals, dmy_words when no style was chosen), or '' when the stored value is
 * empty or not an ISO date (so no row and no blank prints). One function for the builder and the printed texts.
 */
export const answersTableDateText = (field: string, m: MatterBodyV1): string => {
  const value = (m.dateValues?.[field] ?? '').trim();
  if (value === '' || !isIsoDate(value)) return '';
  return formatPaperDate(value, paperChoicesOf(m).dateStyle ?? 'dmy_words', m.draftLanguage ?? 'en', draftNumerals(m));
};

// ---- the written forms of one date -------------------------------------------------------------------------------
// The reader behind one export check: does a printed text hold this date in a form an advocate writes it in? It reads
// the day and month with one or two digits, the English month names and their usual short forms, the month before the
// day, the three-part number with stops, strokes or dashes, the year-first form, the Hindi month names and Devanagari
// digits. It answers about one date only: no period, no deadline and no other date is worked out from it, and the app
// prints no date of its own.
const DEVANAGARI_DIGIT = /[\u0966-\u096F]/g;
const DEVANAGARI_ZERO = 0x0966;
const ASCII_ZERO = 0x30;

/** The same text with every Devanagari digit read as the ASCII digit of the same value. */
export const asciiDigits = (text: string): string => text.replace(DEVANAGARI_DIGIT,
  (digit) => String.fromCharCode(digit.charCodeAt(0) - DEVANAGARI_ZERO + ASCII_ZERO));

// The month names a date may be written with, January first. The usual short forms of English, and the Hindi months.
// One list for every reader of a written date (monthNames.ts).
export { MONTH_NAMES, MONTH_NAMES_HI } from './monthNames';
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True when this text holds the date in one of the usual written forms. */
export const holdsWrittenDate = (text: string, date: IsoDate): boolean => {
  const parts = ISO_DATE.exec(date);
  if (parts === null) return false;
  const year = parts[1] ?? '';
  const month = Number(parts[2]);
  const day = Number(parts[3]);
  // A day or a month no calendar holds is nothing to look for: the check names no date of its own, it only looks for
  // one the advocate entered, and a value that is not a date is the dates screen's business, not this reader's.
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dayNumber = String(day);
  const monthNumber = String(month);
  const monthWord = `(?:${[...MONTH_NAMES[month - 1] ?? [], ...MONTH_NAMES_HI[month - 1] ?? []].map((name) => name.normalize('NFD')).join('|')})\\.?`;
  // One or two digits, with the ordinary ordinal marks after the day: '13', '3rd', '03'.
  const dayPart = `0?${dayNumber}(?:st|nd|rd|th)?`;
  const forms = [
    `${dayPart}\\s+(?:of\\s+)?${monthWord}[\\s,]+${HINDI_ERA}${year}`, // 13 October 2026, 13th of Oct. 2026, १३ अक्टूबर सन् २०२६
    `${dayPart}-${monthWord}-${year}`,                    // 13-Oct-2026
    `${dayPart}\\s+day\\s+of\\s+${monthWord}[\\s,]+${HINDI_ERA}${year}`, // 13th day of October, 2026
    `${monthWord}\\s+${dayPart}[\\s,]+${HINDI_ERA}${year}`,           // October 13 2026
    `0?${dayNumber}[./-]0?${monthNumber}[./-]${year}`,    // 13.10.2026, 13/10/2026, 13-10-2026
    `${year}-0?${monthNumber}-0?${dayNumber}`,            // 2026-10-13
  ];
  // A digit on either side would make a longer number: '113 October 2026' states no thirteenth of October.
  return new RegExp(`(?<!\\d)(?:${forms.join('|')})(?!\\d)`, 'iu').test(asciiDigits(text).normalize('NFD'));
};

/**
 * True when the text states any full date in the forms an advocate writes: a day and a month beside a four-digit year,
 * in figures, English or Hindi month words, or Devanagari digits. The same forms holdsWrittenDate looks for, for a
 * reader that has no date to look for: the body of a paper whose date box was left empty.
 */
export const holdsAnyWrittenDate = (text: string): boolean => {
  const monthWords = MONTH_NAMES.map((names, at) => [...names, ...MONTH_NAMES_HI[at] ?? []]).flat().join('|');
  const monthWord = `(?:${monthWords})\\.?`;
  const monthNumber = '(?:0?[1-9]|1[0-2])';
  const dayNumber = '(?:(?:0?[1-9]|[12]\\d|3[01])(?:st|nd|rd|th)?)';
  const yearNumber = '(?:\\d{4}|\\d{2})';
  const forms = [
    `${dayNumber}\\s+(?:of\\s+)?${monthWord}[\\s,]+${HINDI_ERA}${yearNumber}`,            // 5 January 2030, 5 Jan 30
    `${dayNumber}-${monthWord}-${yearNumber}`,                                           // 5-Jan-2030
    `${dayNumber}\\s+day\\s+of\\s+${monthWord}[\\s,]+${HINDI_ERA}${yearNumber}`,         // 5th day of January, 2030
    `${monthWord}\\s+${dayNumber}[\\s,]+${HINDI_ERA}${yearNumber}`,                      // January 5, 2030
    `${dayNumber}[./-]${monthNumber}[./-]${yearNumber}`,                                 // 5.1.2030, 5.1.30
    `${yearNumber}-${monthNumber}-${dayNumber}`,                                         // 2030-01-05
  ];
  return new RegExp(`(?<!\\d)(?:${forms.join('|')})(?!\\d)`, 'iu').test(asciiDigits(text));
};


// The fields of the matter a table prints, in the order its columns print them, once each. A template that names no
// columns at all prints every field the table can hold, which is what a document written before columns existed does.
export const fieldsOfColumns = <Field extends string>(columns: readonly { readonly key: IndexColumnKey }[] | undefined,
  map: Readonly<Record<IndexColumnKey, Field>>, all: readonly Field[]): Field[] => {
  if (columns === undefined || columns === null) return [...all];
  const out: Field[] = [];
  for (const column of columns) {
    const field: Field | undefined = map[column.key];
    if (field !== undefined && !out.includes(field)) out.push(field);
  }
  return out;
};

// The answers a part prints in the advocate's own words.
const PRINTED_ANSWERS: readonly { key: InterviewKey; slot: ResolvedSlot['kind']; place: string; section: string }[] = [
  { key: 'earlier_proceedings', slot: 'earlier_proceedings', place: 'Earlier proceedings, written answer', section: 'Earlier proceedings' },
  { key: 'maintainability_alternative_remedy', slot: 'alternative_remedy', place: 'Alternative remedy, written answer', section: 'Alternative remedy' },
];

// True when the matter holds no deponent detail, so the verification prints the deponent party's name instead. An empty
// detail counts as none, exactly as the part that prints it reads it.
const deponentFromRegister = (typed: CaseDetails): boolean =>
  !hasVisibleText(typed.deponent);

// True when one of the template's own block lines holds a placeholder. The block is read as data, never as wording.
export const holdsPlaceholder = (block: BlockSpec | undefined, name: string): boolean =>
  (block?.lines ?? []).some((line) => new RegExp(`\\{\\{\\s*${name}\\s*\\}\\}`).test(line));

const linesHoldPlaceholder = (lines: readonly string[] | undefined, name: string): boolean =>
  (lines ?? []).some((line) => new RegExp(`\\{\\{\\s*${name}\\s*\\}\\}`).test(line));

/**
 * True when this document's own layout prints one of the three cause-title details (the court, the bench or the
 * case number) through a placeholder the template actually holds. A fixed court heading that carries no
 * {{court}} or {{bench}} placeholder prints neither detail, so a value typed there reaches no page. A template
 * without the part's data stays conservative: a part the template does not describe is read as before.
 */
export const templatePrintsCaseDetail = (
  m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null,
  field: 'court' | 'bench' | 'caseNumber',
): boolean => {
  const definition = definitionFor(document);
  if (definition === null) return false;
  // The type's own cause-title questions print the court and suit number in place of the template's details: only
  // when this draft really asks them. An old draft without stored answers (or an old evidence affidavit, whose
  // questions it did not ask on 50aecd18) prints them through the template, so the checks read them there.
  if (causeTitleQuestionsFor(definition, m, definition.causeTitleQuestions) !== undefined) return false;
  const slots = resolveSlots(definition);
  const holdsPart = (...parts: string[]): boolean =>
    slots.some((slot) => slot.kind === 'part' && parts.includes(slot.part));
  const name = field === 'caseNumber' ? 'case_number' : field;
  if (holdsPart('cause_title')) {
    const cause = template?.causeTitle;
    if (cause === undefined) return true;
    const lines = [...(cause.courtLines ?? []), ...(cause.caseNumberLine ? [cause.caseNumberLine] : [])];
    if (linesHoldPlaceholder(lines, name)) return true;
  }
  if (holdsPart('stay_title')) {
    const override = readStayTitleOverride(m);
    const spec = template?.parts?.stayTitle;
    if (spec === undefined && override === null) return true;
    const lines = override !== null && stayTitleHasBody(override.lines) ? override.lines : spec?.lines;
    if (lines === undefined || linesHoldPlaceholder(lines, name)) return true;
  }
  return false;
};

/**
 * True when this document's cause-title or stay-title lines would print a blank bench line: the bench placeholder
 * sits on a line the writer keeps even with the bench empty. A bare {{bench}} line the writer drops is no blank:
 * the gate and the writer read the same shared rule (benchLine.ts), so a paper never demands a blank it omits.
 */
export const templatePrintsBlankBenchLine = (
  m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null,
): boolean => {
  const definition = definitionFor(document);
  if (definition === null) return false;
  if (!templatePrintsCaseDetail(m, document, template, 'bench')) return false;
  const slots = resolveSlots(definition);
  const holdsPart = (...parts: string[]): boolean =>
    slots.some((slot) => slot.kind === 'part' && parts.includes(slot.part));
  const lines: string[] = [];
  if (holdsPart('cause_title')) {
    const cause = template?.causeTitle;
    if (cause === undefined) return true;
    lines.push(...(cause.courtLines ?? []), ...(cause.caseNumberLine !== '' ? [cause.caseNumberLine] : []));
  }
  if (holdsPart('stay_title')) {
    const override = readStayTitleOverride(m);
    const spec = template?.parts?.stayTitle;
    if (spec === undefined && override === null) return true;
    const stay = override !== null && stayTitleHasBody(override.lines) ? override.lines : spec?.lines;
    if (stay === undefined) return true;
    lines.push(...stay);
  }
  const benchLines = lines.filter((line) => /\{\{\s*bench\s*\}\}/i.test(line));
  return benchLines.some((line) => !dropsBenchLine(line, m, document));
};

// The 1-based line of the block that holds a placeholder, or null when the block holds none: the place a reader names
// is a fixed phrase and a number, never a value from the matter.
const lineOfPlaceholder = (block: BlockSpec | undefined, name: string): number | null => {
  const at = (block?.lines ?? []).findIndex((line) => new RegExp(`\\{\\{\\s*${name}\\s*\\}\\}`).test(line));
  return at < 0 ? null : at + 1;
};

// The sections an affidavit's opening line is set in or above: the builder sets it inside the section (SECTION_LINES
// in buildDocument) or above the first of the narrative sections that has text (SHARED_OPENING). The checks and the
// notes read this one list for the deponent, his particulars and the blank they leave.
export const AFFIDAVIT_OPENING_SECTIONS: readonly SectionId[] = [
  'affidavit', 'stay_affidavit', 'application_affidavit', 'rejoinder_affidavit', 'rejoinder_para_wise',
  'rejoinder_preliminary', 'deponent_particulars', 'preliminary_submissions', 'para_wise_reply',
];

// The deponent's particulars, each with the template placeholder that prints it and the words the place names it by.
const DEPONENT_PARTICULARS: readonly { placeholder: string; field: 'age' | 'parentage' | 'address'; label: string }[] = [
  { placeholder: 'deponent_age', field: 'age', label: 'deponent age' },
  { placeholder: 'deponent_parentage', field: 'parentage', label: 'deponent parentage' },
  { placeholder: 'deponent_address', field: 'address', label: 'deponent address' },
];

// The name the file prints for the deponent: the detail the advocate typed, else the first party with the role
// 'deponent' in register order, exactly as the export fills it.
const printedDeponentName = (typed: CaseDetails, register: readonly Party[],
  definition: DocTypeDefinition | null, answers: MatterBodyV1['docAnswers'], newLayout: boolean): string | null =>
  deponentFromRegister(typed)
    ? (newLayout
      ? deponentOnRegisterFor({ parties: [...register], docAnswers: answers }, definition)?.name ?? null
      : deponentOnRegister({ parties: [...register] })?.name ?? null)
    : typed.deponent ?? null;

// The texts of the matter this file really prints, in the order the file prints them. Facts, the bare facts, the
// impugned order, the relief, the questions and the sections of the other document are never printed here, so a
// citation in one of them is no reason to stop a download.
export function printedTexts(m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null): PrintedText[] {
  const out: PrintedText[] = [];
  // A component the template leaves out is not printed; a template that does not carry the flags prints it.
  const prints = (component: boolean | undefined): boolean => component !== false;
  const typed: CaseDetails = m.caseDetails ?? {};
  // What the filing order of this document type holds: a piece it does not hold is never printed.
  const definition = definitionFor(document);
  const slots: readonly ResolvedSlot[] = definition === null ? [] : resolveSlots(definition);
  const holds = (kind: ResolvedSlot['kind']): boolean => slots.some((slot) => slot.kind === kind);
  const holdsPart = (...parts: string[]): boolean => slots.some((slot) => slot.kind === 'part' && parts.includes(slot.part));
  // The register in register order, without hidden words: what the party parts print.
  const register = [...realParties(m.parties)].sort(byRegisterOrder);
  const printedRoles = printedRolesFor(document, m);
  // A notice prints its fixed opening and closing blocks (date, addressees, opening sentence, signature):
  // their matter text is read here, beside the sections, so the checks see what the builder prints.
  out.push(...noticePrintedTexts(m, definition));
  const LIST_LINE = /^\{\{\s*(parties|petitioners|respondents)\s*\}\}$/;
  const sideHas = (which: 'parties' | 'petitioners' | 'respondents'): boolean => {
    const roles: readonly string[] = which === 'petitioners' ? ['petitioner']
      : which === 'respondents' ? ['respondent', 'proforma_respondent']
        : [...printedRoles];
    return register.some((party) => roles.includes(party.role) && hasDraftText(m, party.name));
  };
  const sideCovers = (which: 'parties' | 'petitioners' | 'respondents', role: string): boolean =>
    which === 'parties' ? printedRoles.includes(role as Party['role'])
      : which === 'petitioners' ? role === 'petitioner' : role === 'respondent' || role === 'proforma_respondent';
  // One template line prints when it is a list line with a named party on its side, or any other non-blank line (the
  // builder fills its placeholders with a value or the blank). A blank line prints nothing.
  const linePrints = (raw: string): boolean => {
    const line = raw.trim();
    if (line === '') return false;
    const list = LIST_LINE.exec(line);
    if (list !== null) return sideHas(list[1] as 'parties' | 'petitioners' | 'respondents');
    if (/\{\{\s*[a-z_]+\s*\}\}/.test(line)) return true;
    return hasVisibleText(line);
  };
  const linesHaveBody = (lines: readonly string[] | undefined): boolean => (lines ?? []).some(linePrints);
  const specHasBody = (spec: BlockSpec | undefined, extra = 0): boolean => extra > 0 || linesHaveBody(spec?.lines);
  // The typed particulars of an appeal print with the memo of parties, even when the template leaves out that
  // component; the gate reads the value exactly as printed.
  if (holdsPart('memo_of_parties')) {
    for (const row of appealParticularsView(document, m.fieldValues).rows) {
      if (row.value === '') continue;
      out.push({ place: `Appeal particulars, ${row.key}`, section: 'Appeal particulars', text: row.value,
        sectionId: 'memo_of_parties', itemId: row.key, checked: false });
    }
    for (const row of isNewPaperLayout(m) ? appealDateRows(document, m.dateValues) : []) {
      const written = formatPaperDate(row.date, paperChoicesOf(m).dateStyle ?? 'dmy_words',
        m.draftLanguage ?? 'en', draftNumerals(m));
      const label = printLanguageOf(m) === 'hi' ? (hindiDateLabel(row.key) ?? row.label) : row.label;
      out.push({ place: `Appeal dates, ${row.key}`, section: 'Appeal dates', text: `${label}: ${written}`,
        sectionId: 'memo_of_parties', itemId: `date_${row.key}`, checked: false });
    }
  }

  // The provision the document is filed under prints as the centred UNDER line, so its answer is matter text the
  // checks read like any other. An empty optional stay answer prints no line and is no text of the file.
  if (definition !== null && asksFiledUnder(definition)) {
    const filedUnder = filedUnderAnswer(m, definition);
    if (filedUnder !== '') {
      out.push({ place: 'Filed under, provision', section: 'Filed under', text: filedUnder,
        sectionId: 'filed_under', itemId: 'filed_under', checked: false,
        refsResolved: holdsPart('cause_title', 'stay_title') });
    }
  }

  // The stay title's editable lines print in the stay file: the draft's own override when one is stored, else the
  // template's lines. A known template placeholder, written with or without spaces inside the braces, is filled by
  // the builder, so it is not a literal the checks read; anything else in the line is matter text and is read as it
  // stands, including an unknown placeholder, which the builder does not fill.
  if (holdsPart('stay_title')) {
    const knownPlaceholder = new RegExp(`\\{\\{\\s*(?:${TEMPLATE_PLACEHOLDERS.map((token) => token.slice(2, -2)).join('|')})\\s*\\}\\}`, 'g');
    const override = readStayTitleOverride(m);
    const lines = override !== null && stayTitleHasBody(override.lines) ? override.lines
      : template?.parts?.stayTitle.lines ?? [];
    lines.forEach((line, at) => {
      const withoutKnown = line.replace(knownPlaceholder, ' ');
      const unknownTokens = withoutKnown.match(/\{\{[^{}]*\}\}/g) ?? [];
      const hasMalformed = unknownTokens.some((token) => !/^\{\{\s*[a-z_]+\s*\}\}$/.test(token));
      const text = (hasMalformed ? withoutKnown.replace(/\{\{[^{}]*\}\}/g, BLANK_DETAIL) : withoutKnown).trim();
      if (!hasVisibleText(text)) return;
      out.push({ place: `Stay title, line ${String(at + 1)}`, section: 'Stay title', text,
        sectionId: 'stay_title', itemId: `stay_title_line_${String(at + 1)}`, checked: false,
        ...(hasMalformed ? { unfilledPlaceholder: true } : {}) });
    });
  }

  // A heading is printed as it stands by the builder: template placeholders are not filled in a heading, so every
  // heading the file prints is matter text the checks read, and a placeholder-like text in one is reported. A section
  // the builder leaves out (no revision in force, or an optional or printOnlyWithText section with nothing to print) contributes no
  // heading, so a placeholder in that heading is not a printed text. The title is the one the builder chooses: a
  // variant answer first, then the template title (empty for no heading), then the definition title.
  const hindiDraft = printLanguageOf(m) === 'hi';
  const headingTitleOf = (sectionId: SectionId): string | null => {
    if (definition === null) return null;
    if (definition.family === 'notice' && (sectionId === 'notice_subject' || sectionId === 'notice_body')) return null;
    if (titleHeadingPrintsFor(definition, m) && (definition.answersTable === undefined
      || (!isNewPaperLayout(m) && definition.answersTable.rows.every((row) => row.newLayoutOnly === true)))
      && definition.sections[0]?.key === sectionId && matchingTitleVariant(definition, m.docAnswers) !== null) {
      return null;
    }
    const fromVariant = variantHeadingFor(definition, m.docAnswers, sectionId, m.draftLanguage);
    if (fromVariant !== null) return fromVariant;
    const fromTemplate = template?.sectionTitles?.[isNewPaperLayout(m) ? templateSectionKey(definition, sectionId) : sectionId];
    const english = fromTemplate !== undefined
      ? (fromTemplate.trim() === '' ? null : fromTemplate)
      : (definition.sections.find((section) => section.key === sectionId)?.title ?? null);
    if (english === null || english.trim() === '' || !hindiDraft) return english;
    if (definition.family === 'appeal' && sectionId === 'grounds_of_appeal') {
      return catalogueHindi('sections.title.grounds_of_appeal') ?? english;
    }
    return hindiHeading(english, sectionId) ?? english;
  };
  const draftedText = (sectionId: SectionId): boolean => {
    const revision = revisionInForce(m.sections[sectionId]);
    return revision !== null && revision.paragraphs.some(paragraphPrints);
  };
  if (definition !== null) {
    const sectionSlots = slots.filter((slot) => slot.kind === 'model').map((slot) => slot.section);
    const partSections = slots.flatMap((slot) => slot.kind === 'part' && slot.part === 'verification_block'
      && slot.sectionId !== null ? [slot.sectionId] : []);
    const templateVerificationHeading = template?.parts?.verification?.heading;
    const templateHasVerificationHeading = typeof templateVerificationHeading === 'string'
      && templateVerificationHeading.trim() !== '' && specHasBody(template?.parts?.verification);
    for (const sectionId of sectionsOf(document)) {
      const section = definition.sections.find((one) => one.key === sectionId);
      if (section === undefined) continue;
      const revision = revisionInForce(m.sections[sectionId]);
      let printed = false;
      if (sectionSlots.includes(sectionId)) {
        printed = revision !== null && (revision.paragraphs.some(paragraphPrints)
          || (!isNewPaperLayout(m) && section.required === true && !sectionPrintsOnlyWithText(definition, section, m)));
      } else if (partSections.includes(sectionId)) {
        printed = section.source === 'model' && draftedText(sectionId) && !templateHasVerificationHeading;
      }
      if (!printed) continue;
      const title = headingTitleOf(sectionId);
      if (typeof title === 'string' && hasVisibleText(title)) {
        out.push({ place: `Section heading, ${sectionId}`, section: 'Headings', text: title,
          sectionId, itemId: `${sectionId}_heading`, checked: false, refsResolved: false });
      }
    }
    if (printsListOfDates(definition, template) && printedChronology(m).length > 0) {
      const rawTitle = template?.sectionTitles?.list_of_dates ?? template?.listOfDates?.title;
      const title = typeof rawTitle === 'string' && hindiDraft
        ? (hindiHeading(rawTitle, 'list_of_dates') ?? rawTitle) : rawTitle;
      if (typeof title === 'string' && hasVisibleText(title)) {
        out.push({ place: 'Section heading, list_of_dates', section: 'Headings', text: title,
          sectionId: 'list_of_dates', itemId: 'list_of_dates_heading', checked: false, refsResolved: false });
      }
    }
    // The index page's title is the template's own heading and the builder prints it as it stands.
    if (printsIndex(definition, template)) {
      const title = template?.index?.title;
      if (typeof title === 'string' && hasVisibleText(title)) {
        out.push({ place: 'Section heading, index', section: 'Headings', text: title,
          sectionId: 'index', itemId: 'index_title', checked: false, refsResolved: false });
      }
    }
    // A type that prints its own title in the body (titleHeading) prints the heading the builder chooses: the
    // variant when an answer selects one, else the Hindi catalogue title for a Hindi draft, else the definition title.
    if (titleHeadingPrintsFor(definition, m)) {
      const title = documentTitleHeadingFor(definition, m);
      if (title.trim() !== '') {
        out.push({ place: 'Document title, heading', section: 'Headings', text: title,
          sectionId: 'document_title', itemId: 'document_title_heading', checked: false, refsResolved: false });
      }
    }
    if (definition.id === 'counter_affidavit' && (draftedText('preliminary_submissions') || draftedText('para_wise_reply'))) {
      out.push({ place: 'Document title, heading', section: 'Headings', text: counterAffidavitHeadingFor(m),
        sectionId: 'document_title', itemId: 'counter_affidavit_title', checked: false, refsResolved: false });
    }
  }

  // The typed court line and suit number of a type that asks for its own (the injunction application) print in the
  // cause title. They are the advocate's own text, so the checks read them like any other printed text.
  const causeTitleQuestions = definition !== null
    ? causeTitleQuestionsFor(definition, m, definition.causeTitleQuestions) : undefined;
  if (causeTitleQuestions !== undefined && holdsPart('cause_title')) {
    for (const [key, label] of [[causeTitleQuestions.court, 'court line'], [causeTitleQuestions.suitNumber, 'suit number']] as const) {
      const value = docAnswerOf(m.docAnswers, key);
      if (typeof value === 'string' && hasVisibleText(value)) {
        const text = key === causeTitleQuestions.court
          ? (suitCourtHeading(value, printLanguageOf(m), isNewPaperLayout(m)) ?? value) : value;
        out.push({ place: `Cause title, ${label}`, section: 'Cause title', text,
          sectionId: 'cause_title', itemId: key, checked: false });
      }
    }
  }

  // The index lists one row per annexure: its label, its description and, where the template has the column, its date.
  // The file prints that page only where the type's own filing order holds an index part (printsIndex, buildDocument.ts),
  // so the rows are read here under the same answer: what the gate reads and what the file prints are one list.
  if (printsIndex(definition, template) && listsAnnexures(document)) {
    // The columns are the writer's own, so a field the index does not print is not read.
    const fields = fieldsOfColumns(template?.index?.columns, INDEX_COLUMN_FIELD, ['label', 'description', 'date'] as const);
    orderedAnnexures(document, m.annexures, readFilingSettings(m)?.order ?? []).forEach((annexure, at) => {
      const place = `Annexure list, row ${String(at + 1)}`;
      for (const field of fields) {
        // A serial and a page are numbers the file makes, not text of the matter: they print nothing of it.
        const text = field === 'label' ? annexure.label : field === 'description' ? annexure.description
          : field === 'date' ? annexure.date : '';
        if (typeof text === 'string' && hasVisibleText(text)) out.push({ place, section: 'Annexure list', text, sectionId: 'index', itemId: annexure.id, checked: false });
      }
    });
  }

  // A case detail reaches the page only through a part of this document that prints it. The cause title and the stay
  // title print the court, the bench and the case number; the advocate's block prints the advocate's name, enrolment
  // and side, with the place and the date; the verification prints the place and the date; the affidavit's opening line
  // prints the deponent. A detail no part of this document prints is no text of the file, so no check reads it: a
  // notice, which leaves the sender and reaches the addressee, prints no court, and a date standing only in that field
  // is not in the notice.
  const printsAdvocate = holdsPart('advocate_block');
  const printsVerification = holdsPart('verification_block');
  const notice = definition?.family === 'notice';
  // An affidavit's opening line names the deponent, and every affidavit section that carries it (see SECTION_LINES and
  // SHARED_OPENING in buildDocument) prints it. The verification's closing signature alone does not name anyone.
  const printsAffidavitOpening = sectionsOf(document).some((id) => AFFIDAVIT_OPENING_SECTIONS.includes(id));
  const detailPrinted = (field: (typeof DETAIL_LABELS)[number]['field']): boolean => {
    switch (field) {
      // Only the parts that print the detail through their own placeholders read it: a fixed court heading that
      // never places {{court}} or {{bench}} does not read a value typed in those boxes.
      case 'court': case 'caseNumber':
        return templatePrintsCaseDetail(m, document, template, field);
      // A bench line prints for a High Court or tribunal paper alone: the bench of any other paper is not printed text.
      // An old draft printed its bench line in every paper, as parts.ts still does for it (50aecd18 printed any
      // filled bench), so the checks read it there too.
      case 'bench': return templatePrintsCaseDetail(m, document, template, 'bench')
        && (!isNewPaperLayout(m) || printsBenchLine(definition));
      case 'advocateName': case 'advocateEnrolment': case 'counselFor': return printsAdvocate;
      case 'deponent': return printsAffidavitOpening
        || (isNewPaperLayout(m) && definition !== null && printsDeponentSignature(definition));
      case 'date': return notice && isNewPaperLayout(m) ? false : printsAdvocate || printsVerification;
      case 'place': return printsAdvocate || printsVerification;
      default: return false;
    }
  };

  // A template's own lines may name a detail anywhere (a case number in the advocate's block), so each block this
  // document prints is asked as well.
  const parts = template?.parts;
  const paragraphLabelsHere = definition === null ? new Map<string, string>()
    : paragraphLabels(m, document, template?.numbering);
  const verificationPrintsHere = (): boolean => definition !== null && slots.some((slot) => slot.kind === 'part'
    && slot.part === 'verification_block'
    && verificationPrints(m, definition, { sectionId: slot.sectionId, closes: slot.closes },
      (paragraph) => paragraphLabelsHere.get(paragraph.id) ?? null));
  const affidavitOpeningPrints = sectionsOf(document).some((id) => AFFIDAVIT_OPENING_SECTIONS.includes(id)
    && draftedText(id));
  const prayerLeadPrints = sectionsOf(document).some((id) => id === 'prayer') && draftedText('prayer');
  // Only a block the builder really prints contributes its heading: a block with no printed body leaves its heading
  // out. Every block here is printed through the builder's part route, which resolves references in its text.
  const overrideStayLines = readStayTitleOverride(m)?.lines;
  const stayTitleLines = overrideStayLines !== undefined && stayTitleHasBody(overrideStayLines) ? overrideStayLines
    : parts?.stayTitle?.lines ?? [];
  const stayTitlePrints = holdsPart('stay_title') && linesHaveBody(stayTitleLines);
  const verificationHeadingPrints = printsVerification && verificationPrintsHere();
  const earlierSlot = holds('earlier_proceedings');
  const earlierStatement = earlierPetitionStatement(m);
  const earlierAnswerVisible = m.interview.some((given) => given.key === 'earlier_proceedings'
    && !given.notApplicable && hasVisibleText(given.answer));
  const earlierBody = earlierStatement === 'filed'
    ? specHasBody(parts?.earlierProceedings) || earlierPetitionRefsPrinted(m).length > 0 || earlierAnswerVisible
    : earlierStatement === 'none_filed'
      ? specHasBody(parts?.earlierProceedings) || specHasBody(parts?.noEarlierPetition) || earlierAnswerVisible
      : false;
  const earlierHeadingPrints = earlierSlot && (earlierStatement === 'filed' || earlierStatement === 'none_filed')
    && earlierBody;
  const alternativeWanted = m.interview.some((given) => given.key === 'maintainability_alternative_remedy'
    && !given.notApplicable && hasVisibleText(given.answer));
  const alternativeHeadingPrints = holds('alternative_remedy') && alternativeWanted
    && (specHasBody(parts?.alternativeRemedy) || alternativeWanted);
  const closeSignatureSections = sectionsOf(document).some((id) => (id === 'affidavit' || id === 'stay_affidavit'
    || id === 'application_affidavit' || id === 'rejoinder_affidavit') && draftedText(id));
  const printedBlocks = [
    ...(holdsPart('memo_of_parties') && template?.components?.memoOfParties === true
      && specHasBody(parts?.memoOfParties) ? [parts?.memoOfParties] : []),
    ...(stayTitlePrints ? [parts?.stayTitle] : []),
    ...(printsAdvocate && specHasBody(parts?.advocateBlock) ? [parts?.advocateBlock] : []),
    ...(prayerLeadPrints && specHasBody(parts?.prayerLead) ? [parts?.prayerLead] : []),
    ...(verificationHeadingPrints && specHasBody(parts?.verification) ? [parts?.verification] : []),
    ...((verificationHeadingPrints || closeSignatureSections) && specHasBody(parts?.deponentSignature)
      ? [parts?.deponentSignature] : []),
    ...(affidavitOpeningPrints && specHasBody(parts?.affidavitOpening) ? [parts?.affidavitOpening] : []),
    ...(earlierHeadingPrints ? [parts?.earlierProceedings] : []),
    ...(alternativeHeadingPrints ? [parts?.alternativeRemedy] : []),
  ];
  // A part heading is printed as it stands, so a placeholder-like text in one is read by the checks too.
  printedBlocks.forEach((block, at) => {
    const rawHeading = block?.heading;
    if (typeof rawHeading === 'string' && hasVisibleText(rawHeading)) {
      const heading = hindiDraft ? (hindiHeading(rawHeading) ?? rawHeading) : rawHeading;
      out.push({ place: `Template heading, line ${String(at + 1)}`, section: 'Headings', text: heading,
        sectionId: 'headings', itemId: `template_heading_${String(at + 1)}`, checked: false });
    }
  });
  const namedInPrintedBlock = (field: string): boolean => {
    const placeholder = field.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
    return printedBlocks.some((block) => holdsPlaceholder(block, placeholder));
  };

  for (const { field, label } of DETAIL_LABELS) {
    // A new notice prints its one date at the head (noticePrintedTexts) and never the signature date box, so no date
    // typed in the case details is printed text of a notice; an old notice printed it as on 50aecd18.
    if (notice && field === 'date' && isNewPaperLayout(m)) continue;
    if (!detailPrinted(field) && !namedInPrintedBlock(field)) continue;
    const value = field === 'caseNumber' ? caseNumberFor(m, document) : typed[field];
    if (typeof value === 'string' && hasVisibleText(value)) {
      out.push({ place: `Case details, ${label}`, section: 'Case details', text: value, sectionId: 'cause_title', itemId: field, checked: false });
    }
  }

  // A paper date the file prints on its date line is text of the file, in the same form the builder writes it.
  // A new draft prints the paper date line; an old draft prints as on 50aecd18, with no such line.
  const paperDate = definition === null || definition.family === 'notice' || !isNewPaperLayout(m)
    ? null : requiredPaperDate(m, definition);
  if (paperDate?.text !== null && paperDate?.text !== undefined) {
    out.push({ place: 'Advocate block, date line', section: 'Case details', text: paperDate.text,
      sectionId: 'advocate_block', itemId: paperDate.key, checked: false });
  }

  // The stay application's own number prints in the stay title alone, and only when the template's title asks for it by
  // name. The petition never prints it, so a number there is no reason to stop either download.
  if (holdsPart('stay_title')) {
    const at = lineOfPlaceholder(template?.parts?.stayTitle, 'application_number');
    const number = typed.applicationNumber;
    if (at !== null && typeof number === 'string' && hasVisibleText(number)) {
      out.push({ place: `Stay title, line ${String(at)}, application number`, section: 'Stay title', text: number,
        sectionId: 'stay_title', itemId: 'application_number', checked: false });
    }
  }

  // A party's name prints in the cause title and the memo of parties; the stay title prints the parties only where
  // its own lines name them, and only in a document that holds a stay title. The deponent's name prints in the
  // verification when no deponent detail was typed. An alias is never printed. A hidden word is no party, so it
  // prints nowhere (hiddenWords.ts). The memo of parties prints each party's address and description under its name.
  const stayTitleNames = holdsPart('stay_title') && ['petitioners', 'respondents', 'parties'].some((name) =>
    stayTitleLines.some((line) => new RegExp(`\\{\\{\\s*${name}\\s*\\}\\}`).test(line)));
  const memoNames = holdsPart('memo_of_parties') && template?.components?.memoOfParties === true
    && template?.causeTitle?.partyLayout !== undefined;
  const memoListCovers = (role: Party['role']): boolean => (parts?.memoOfParties?.lines ?? []).some((raw) => {
    const list = LIST_LINE.exec(raw.trim());
    return list !== null && sideCovers(list[1] as 'parties' | 'petitioners' | 'respondents', role);
  });
  const memoPrintsParticulars = memoNames && specHasBody(parts?.memoOfParties);
  register.forEach((party, at) => {
    const here = ((holdsPart('cause_title', 'memo_of_parties') || stayTitleNames) && printedRoles.includes(party.role))
      || (party.role === 'deponent' && deponentFromRegister(typed));
    if (here && hasVisibleText(party.name)) {
      out.push({ place: `Party register, row ${String(at + 1)}, name`, section: 'Party register', text: party.name, sectionId: 'cause_title', itemId: party.id, checked: false });
    }
    if (memoPrintsParticulars && printedRoles.includes(party.role) && hasDraftText(m, party.name)
      && memoListCovers(party.role)) {
      for (const [field, label] of [['address', 'address'], ['description', 'description']] as const) {
        const raw = party[field];
        const text = typeof raw === 'string' ? raw.trim() : '';
        if (!hasVisibleText(text)) continue;
        out.push({ place: `Party register, row ${String(at + 1)}, ${label}`, section: 'Party register',
          text, sectionId: 'memo_of_parties', itemId: `${party.id}_${label}`, checked: false });
      }
    }
  });

  // The deponent's particulars print in the affidavit's opening line, in both files, and one at a time: only where the
  // template's own line holds that placeholder. The entry is the one the filing choice names for the deponent the file
  // prints, so a party who is not the deponent never prints them, and a particular the register does not hold prints
  // as the blank (parts.BLANK_DETAIL), never another's.
  const deponent = deponentEntry(m, printedDeponentName(typed, register, definition, m.docAnswers, isNewPaperLayout(m)));
  if (deponent !== null && printsAffidavitOpening) {
    for (const { placeholder, field, label } of DEPONENT_PARTICULARS) {
      const at = lineOfPlaceholder(template?.parts?.affidavitOpening, placeholder);
      const text = deponent[field];
      if (at === null || typeof text !== 'string' || !hasVisibleText(text)) continue;
      out.push({ place: `Affidavit opening, line ${String(at)}, ${label}`, section: 'Affidavit', text,
        sectionId: 'affidavit', itemId: placeholder, checked: false });
    }
  }

  // The list of dates prints one row per confirmed chronology entry: its date, its event and the annexure it names,
  // each one only where the template has the column for it. A citation in a field no column prints reaches no page and
  // stops nothing, and a row the advocate has not confirmed reaches no page at all (printedChronology).
  if (holds('list_of_dates') && prints(template?.components?.listOfDates)) {
    const fields = fieldsOfColumns(template?.listOfDates?.columns, CHRONOLOGY_COLUMN_FIELD, ['dateText', 'event', 'annexure'] as const);
    printedChronology(m).forEach((entry, at) => {
      const place = `List of dates, row ${String(at + 1)}`;
      const label = m.annexures.find((annexure) => annexure.id === entry.annexureId)?.label ?? '';
      for (const field of fields) {
        // A serial and a page are numbers the file makes, not text of the matter: they print nothing of it.
        const text = field === 'dateText'
          ? chronologyDateText(entry, paperChoicesOf(m).dateStyle, m.draftLanguage ?? 'en', draftNumerals(m))
          : field === 'event' ? entry.event
          : field === 'annexure' ? label : '';
        if (typeof text === 'string' && hasVisibleText(text)) out.push({ place, section: 'List of dates', text, sectionId: 'list_of_dates', itemId: entry.id, checked: false,
          ...(field === 'annexure' ? { refsResolved: false } : {}) });
      }
    });
  }

  // The paragraphs in force of this document's own sections.
  // The label map names one label per paragraph id, so two printed paragraphs that share an id collide in it, and the
  // id's label is the one the paper prints on both copies. Where this document prints a duplicate id, ask for labels
  // again under a temporary id per paragraph, keeping the printed order and text, so each place carries its own
  // paragraph's number in the run rather than both taking the one collided label.
  const printedIds = new Set<string>();
  let sharedIdPrinted = false;
  for (const sectionId of sectionsOf(document)) {
    const revision = revisionInForce(m.sections[sectionId]);
    if (revision === null) continue;
    for (const paragraph of revision.paragraphs) {
      if (!paragraphPrints(paragraph)) continue;
      if (printedIds.has(paragraph.id)) sharedIdPrinted = true;
      printedIds.add(paragraph.id);
    }
  }
  let labelsByParagraph: Map<Paragraph, string> | null = null;
  if (sharedIdPrinted) {
    const temporaryId = new Map<Paragraph, string>();
    let next = 0;
    const sections = Object.fromEntries(Object.entries(m.sections).map(([key, draft]) => draft === undefined ? [key, draft]
      : [key, { ...draft, revisions: draft.revisions.map((revision) => ({
        ...revision, paragraphs: revision.paragraphs.map((paragraph) => {
          const id = `printed_paragraph_${String(++next)}`;
          temporaryId.set(paragraph, id);
          return { ...paragraph, id };
        }),
      })) }]));
    const temporaryLabels = paragraphLabels({ ...m, sections } as MatterBodyV1, document, template?.numbering);
    labelsByParagraph = new Map([...temporaryId].flatMap(([paragraph, id]) => {
      const label = temporaryLabels.get(id);
      return label === undefined ? [] : [[paragraph, label] as const];
    }));
  }
  for (const sectionId of sectionsOf(document)) {
    const revision = revisionInForce(m.sections[sectionId]);
    if (revision === null) continue;
    // The subject of a notice prints as one unnumbered line, its paragraphs joined by a space. Each paragraph is read
    // under its own id, so a citation or reference in a later paragraph is keyed to the paragraph it stands in.
    if (definition?.family === 'notice' && sectionId === 'notice_subject') {
      revision.paragraphs.forEach((paragraph, at) => {
        if (!hasVisibleText(paragraph.text)) return;
        const text = noticeSubjectTextFor(paragraph.text, isNewPaperLayout(m));
        if (!hasVisibleText(text)) return;
        out.push({ place: `${titleOf(document, sectionId)}, paragraph ${String(at + 1)}`,
          section: titleOf(document, sectionId), text: `${noticeSubjectLabelFor(m)} ${text}`,
          sectionId, itemId: paragraph.id, checked: true });
      });
      continue;
    }
    let printedAt = 0;
    revision.paragraphs.forEach((paragraph) => {
      if (!paragraphPrints(paragraph)) return;
      printedAt += 1;
      // The place names the number the paragraph prints as, which skips a paragraph the builder leaves out.
      const label = labelsByParagraph === null ? paragraphLabelsHere.get(paragraph.id) : labelsByParagraph.get(paragraph);
      // Where no label is printed (no template, or a template with no numbering rule for this section), the
      // paragraph's visible position still names its place.
      const placed = label ?? String(printedAt);
      const title = titleOf(document, sectionId);
      const place = `${title}, paragraph ${placed}`;
      out.push({ place, section: title, text: paragraph.text,
        sectionId, itemId: paragraph.id, checked: true });
    });
  }

  // The declaration on an earlier petition prints the references the advocate listed, one to a line, and the written
  // answer, and only where the writer prints them: one rule for both (filingChoices.earlierPetitionRefsPrinted,
  // filingChoices.earlierPetitionAnswerPrinted). The references print with no choice made as well, because a draft made
  // before the choice existed recorded them and its file printed them; the answer is a sentence about an earlier
  // petition and prints only where the advocate declared one.
  const earlierRefs = holds('earlier_proceedings') ? earlierPetitionRefsPrinted(m) : [];
  earlierRefs.forEach((ref, at) => {
    out.push({ place: `Earlier proceedings, row ${String(at + 1)}`, section: 'Earlier proceedings', text: ref,
      sectionId: 'earlier_proceedings', itemId: `ref-${String(at + 1)}`, checked: false });
  });
  const declaresEarlier = holds('earlier_proceedings') && earlierPetitionAnswerPrinted(m);

  // The two written answers a part prints, when the part prints at all.
  for (const answer of PRINTED_ANSWERS) {
    if (holds(answer.slot)) {
      if (answer.key === 'earlier_proceedings' && !declaresEarlier) continue;
      for (const given of m.interview) {
        if (given.key === answer.key && !given.notApplicable && hasVisibleText(given.answer)) {
          out.push({ place: answer.place, section: answer.section, text: given.answer,
            sectionId: answer.key === 'earlier_proceedings' ? 'earlier_proceedings' : 'alternative_remedy', itemId: given.key, checked: false });
        }
      }
    }
  }

  // The typed answers of the table of particulars print word for word, each once under the table's own place. A yes or
  // no is no text of the matter, so only a typed answer is read here.
  if (holds('answers_table')) {
    const newLayout = isNewPaperLayout(m);
    for (const row of definition?.answersTable?.rows ?? []) {
      if (row.newLayoutOnly === true && !newLayout) continue;
      if (row.kind === 'date') {
        const text = answersTableDateText(row.field, m);
        if (hasVisibleText(text)) {
          out.push({ place: 'Table of particulars', section: 'Table of particulars', text,
            sectionId: 'answers_table', itemId: row.field, checked: false });
        }
        continue;
      }
      if (row.kind !== 'answer') continue;
      const question = definition?.questions.find((one) => one.key === row.question);
      if (question === undefined || !questionShown(question, m.docAnswers)) continue;
      const value = docAnswerOf(m.docAnswers, row.question);
      if (typeof value === 'string' && hasVisibleText(value)) {
        out.push({ place: 'Table of particulars', section: 'Table of particulars', text: suitCourtAnswerText(value),
          sectionId: 'answers_table', itemId: row.question, checked: false });
      }
    }
  }

  return out;
}
