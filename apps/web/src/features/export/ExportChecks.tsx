// The part the two Export screens share: the checks before the file is written, the paper control, the note on a
// layout nobody has confirmed and the one Download with its reason. Both the version 1 panel and the panel of a
// document type draw these, so the two screens can never say different words about the same file.
// Nothing here knows a court, a paper size or a format value: every action is a prop and every word is a catalogue key.
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../../ui/Icon';
import { Fold } from '../../ui/Fold';
import type { CSSProperties, FC } from 'react';
import { CHEQUE_COMPARE, CHEQUE_COMPARED } from '@arzi/core/chequeSum';
import type { ExportGate, ExportGateItem, ExportGateItemId } from '@arzi/core/export';
import type { PaperSize } from '@arzi/core/types';
import type { MarginOverride, MarginOverrideKey } from '@arzi/core/margins';
import { MARGIN_OVERRIDE_KEYS, marginRangeProblem, parseMarginText } from '@arzi/core/margins';
import { PLACEHOLDER_TEXT, type DetailBlocker, type ExportGateSaid } from '@arzi/core/exportGate';
import { sideOfDetail } from '@arzi/core/partySides';
import { DETAIL_LABELS } from '@arzi/core/printedTexts';
import { isIsoDate } from '@arzi/core/drafts';
import { hasVisibleText } from '@arzi/core/visibleText';
import { UI_CATALOGUE } from '@arzi/core/i18n';
import { messageIn } from '@arzi/core/messages';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import type { UiLang } from '@arzi/core/signaturesNext';
import type { T } from '../../contractNext';
import { useT, useUiLang } from '../../i18n/language';
import { useS2T } from '../authorities/s2Words';
import type { OpenPoint } from './notReady';
import './checkDownload.css';

/**
 * The items whose detail is a list of places in the advocate's own file, with the name the list is read out as. Each
 * entry is a short fixed phrase: never a value from the matter and never a name.
 */
export const PLACES: Partial<Record<ExportGateItemId, string>> = {
  citations: 'export_panel.places.citations',
  details_missing: 'export_panel.places.details_missing',
  required_date_missing: 'export_panel.places.required_date_missing',
  party_role_missing: 'design_k3.party_roles_places',
  party_side_missing: 'export_panel.places.party_side_missing',
  refs_missing: 'export_panel.places.refs_missing',
  token_unknown: 'export_panel.places.token_unknown',
  placeholder_left: 'export_panel.places.placeholder_left',
  register_redraft: 'export_panel.places.register_redraft',
  dates_not_printed: 'export_panel.places.dates_not_printed',
  sworn_basis: 'export_panel.places.sworn_basis',
  sections_missing: 'export_panel.places.sections_missing',
  required_answer_missing: 'export_panel.places.required_answer_missing',
  verification_numbers: 'export_panel.places.verification_numbers',
  cheque_demand_amount: 'export_panel.places.cheque_demand_amount',
  notice_side_words: 'export_panel.check.notice_side_words',
  notice_court_words: 'export_panel.check.notice_court_words',
};

/** The catalogue key of a section title the gate names, the same slug the section card uses for its heading. */
const sectionTitleKey = (title: string): string =>
  `sections.title.${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;

/**
 * The words the Brief stage names each case detail by, keyed by the field whose label the gate reports when it is blank.
 * The label itself is read from printedTexts, so the two lists cannot drift: the gate keeps its own value and only the
 * screen reads it in the words of the field an advocate fills in.
 */
const DETAIL_WORD_KEY: Readonly<Record<string, string>> = {
  court: 'parties.case.court',
  bench: 'parties.case.bench',
  caseNumber: 'parties.case.case_number',
  advocateName: 'parties.case.advocate_name',
  advocateEnrolment: 'parties.case.advocate_enrolment',
  counselFor: 'parties.case.counsel_for',
  deponent: 'parties.case.deponent',
  place: 'parties.case.place',
  date: 'parties.case.date',
};

/** A detail the gate reports that is not a field of the form: the two sides, the stay application's number. */
const OTHER_WORD_KEY: Readonly<Record<string, string>> = {
  petitioner: 'parties.role.petitioner',
  respondent: 'parties.role.respondent',
  sender: 'parties.shown.sender',
  addressee: 'parties.shown.addressee',
  appellant: 'parties.side.appellant',
  applicant: 'doctype.side.criminal_application.applicant',
  'opposite party': 'doctype.side.criminal_application.opposite_party',
  'stay application number': 'parties.case.application_number',
  plaintiff: 'parties.side.plaintiff',
  defendant: 'parties.side.defendant',
  revisionist: 'parties.shown.revisionist',
  'sender address': 'export_panel.detail.sender_address',
  'addressee address': 'export_panel.detail.addressee_address',
  'Filed under': 'doctype.question.filed_under',
  'Impugned order or decree': 'export_panel.check.impugned_order_missing',
  'earlier petition': 'export_panel.check.earlier_petition',
  'deponent age': 'parties.register.age',
  'deponent parentage': 'parties.register.parentage',
  'deponent address': 'parties.register.address',
};

/** The catalogue key of each label the gate reports for a blank case detail. */
const DETAIL_WORD: ReadonlyMap<string, string> = new Map([
  ...DETAIL_LABELS.flatMap(({ field, label }) => {
    const key = DETAIL_WORD_KEY[field];
    return key === undefined ? [] : [[label, key] as const];
  }),
  ...Object.entries(OTHER_WORD_KEY),
]);

/** The key of each date field a document type asks for, by the definition's own English label. */
const DATE_WORD_KEY: ReadonlyMap<string, string> = new Map(
  ALL_DEFINITIONS.flatMap((definition) =>
    definition.dateFields.map((field) => [field.label, `doctype.date.${field.key}`] as const)),
);

/** The catalogue key of each typed particular of a paper (an appeal's court fee), by its definition label. */
const FIELD_WORD_KEY: ReadonlyMap<string, string> = new Map(
  ALL_DEFINITIONS.flatMap((definition) => {
    const fields = (definition as { fields?: readonly { key: string; label: string }[] }).fields ?? [];
    return fields.flatMap((field) => {
      const key = `doctype.field.${field.key}`;
      return Object.hasOwn(UI_CATALOGUE, key) ? [[field.label, key] as const] : [];
    });
  }),
);

/** The catalogue key of each document-type question, by its definition label, so a Hindi check reads it in Hindi. */
const QUESTION_WORD_KEY: ReadonlyMap<string, string> = new Map(
  ALL_DEFINITIONS.flatMap((definition) =>
    definition.questions.flatMap((question) => {
      const typed = `doctype.question.${definition.id}.${question.key}`;
      const key = Object.hasOwn(UI_CATALOGUE, typed) ? typed : `doctype.question.${question.key}`;
      return Object.hasOwn(UI_CATALOGUE, key) ? [[question.label, key] as const] : [];
    })),
);

/**
 * The heading of each section key a definition holds: the gate names an empty or broken section by its key. A key two
 * types head differently is read as its own words.
 */
const SECTION_TITLE_OF_KEY: ReadonlyMap<string, string> = new Map(
  ALL_DEFINITIONS.flatMap((definition) => definition.sections).map(({ key }) => {
    const titles = new Set(ALL_DEFINITIONS.flatMap((definition) =>
      definition.sections.filter((section) => section.key === key).map((section) => section.title)));
    const words = key.replace(/_/g, ' ');
    return [key, titles.size === 1 ? [...titles][0] ?? words : words.charAt(0).toUpperCase() + words.slice(1)] as const;
  }),
);

/** The catalogue key of each side word the gate names for a paper's missing side. */
export const SIDE_WORDS: Readonly<Record<string, string>> = {
  petitioner: 'parties.role.petitioner',
  respondent: 'parties.role.respondent',
  plaintiff: 'parties.side.plaintiff',
  defendant: 'parties.side.defendant',
  sender: 'parties.shown.sender',
  addressee: 'parties.shown.addressee',
  appellant: 'parties.side.appellant',
  applicant: 'parties.side.applicant',
  'opposite party': 'parties.side.opposite_party',
  revisionist: 'parties.shown.revisionist',
};

/** A party whose role is not printed on the file: the gate reports the count, the screen counts it in its own words. */
const ROLE_NOT_PRINTED = /^(\d+) (?:party whose role is not printed|parties whose role is not printed)$/;

/** A named party still without a role: the gate names the party, the screen speaks its own words around it. */
const PARTY_ROLE_REPAIR = /^Choose a role for (.+)$/;

/** One line of the counter affidavit's or rejoinder's paragraph-number warning: a part name and its present numbers. */
const VERIFICATION_NUMBERS = /^(Preliminary submissions|Para-wise reply to the writ petition|Reply to the preliminary submissions|Para-wise reply to the counter affidavit): (.+)$/;
/** The catalogue key of each part name the paragraph-number warning carries. */
const VERIFICATION_NUMBERS_WORD: Readonly<Record<string, string>> = {
  'Preliminary submissions': 'export_panel.detail.preliminary_numbers',
  'Para-wise reply to the writ petition': 'export_panel.detail.parawise_numbers',
  'Reply to the preliminary submissions': 'export_panel.detail.rejoinder_preliminary_numbers',
  'Para-wise reply to the counter affidavit': 'export_panel.detail.rejoinder_parawise_numbers',
};
/** The heading of each numbered section the paragraph-number warning can name, in English, as the gate writes it. */
const NUMBERED_SECTION_TITLES: ReadonlySet<string> = new Set(
  ALL_DEFINITIONS.flatMap((definition) => definition.sections.flatMap((section) =>
    definition.numbering[section.key] === undefined ? [] : [section.title])));

/** The catalogue key of each sentence the placeholder check writes after the place. */
const PLACEHOLDER_KEY: readonly (readonly [string, string])[] = [
  [`: ${PLACEHOLDER_TEXT.citation_removed}`, 'export_panel.detail.citation_removed'],
  [`: ${PLACEHOLDER_TEXT.marker}`, 'export_panel.detail.marker_left'],
];

/** The subject of each written answer of the interview, as its catalogue key ends. */
const ANSWER_SUBJECT_KEY: Readonly<Record<string, string>> = {
  'Earlier proceedings': 'answer_earlier_proceedings',
  'Alternative remedy': 'answer_alternative_remedy',
  'Maintainability and alternative remedy': 'answer_maintainability_alternative_remedy',
  'Territorial jurisdiction': 'answer_territorial_jurisdiction',
  Delay: 'answer_delay',
  'Necessary parties': 'answer_necessary_parties',
  Urgency: 'answer_urgency',
  "Deponent's authority": 'answer_deponent_authority',
  'Filed under': 'answer_filed_under',
  'Late appeal': 'answer_late_appeal',
};

/** The catalogue key of each place a check line names (printedTexts.ts, annexures.ts), with its parameters. */
const PLACE_RULES: readonly { re: RegExp; catalog: string;
  params(m: RegExpExecArray, t: T): Record<string, string> }[] = [
  { re: /^Facts, row (\d+)$/, catalog: 'export_panel.place.facts_row', params: (m) => ({ n: m[1] ?? '' }) },
  { re: /^List of dates, row (\d+)$/, catalog: 'export_panel.place.list_dates_row', params: (m) => ({ n: m[1] ?? '' }) },
  { re: /^Annexure list, row (\d+)$/, catalog: 'export_panel.place.annexure_list_row', params: (m) => ({ n: m[1] ?? '' }) },
  { re: /^Earlier proceedings, row (\d+)$/, catalog: 'export_panel.place.earlier_row', params: (m) => ({ n: m[1] ?? '' }) },
  { re: /^Answered questions, row (\d+), question$/, catalog: 'export_panel.place.answered_question', params: (m) => ({ n: m[1] ?? '' }) },
  { re: /^Answered questions, row (\d+), answer$/, catalog: 'export_panel.place.answered_answer', params: (m) => ({ n: m[1] ?? '' }) },
  { re: /^Section heading, (.+)$/, catalog: 'export_panel.place.section_heading',
    params: (m, t) => ({ section: sectionKeyWords(t, m[1] ?? '') }) },
  { re: /^Document title, heading$/, catalog: 'export_panel.place.document_title', params: () => ({}) },
  { re: /^Template heading, line (\d+)$/, catalog: 'export_panel.place.template_heading', params: (m) => ({ n: m[1] ?? '' }) },
  { re: /^Stay title, line (\d+), application number$/, catalog: 'export_panel.place.stay_title_app_number', params: (m) => ({ n: m[1] ?? '' }) },
  { re: /^Stay title, line (\d+)$/, catalog: 'export_panel.place.stay_title_line', params: (m) => ({ n: m[1] ?? '' }) },
  { re: /^Party register, row (\d+), name$/, catalog: 'export_panel.place.party_row_name', params: (m) => ({ n: m[1] ?? '' }) },
  { re: /^Party register, row (\d+), address$/, catalog: 'export_panel.place.party_row_address', params: (m) => ({ n: m[1] ?? '' }) },
  { re: /^Party register, row (\d+), description$/, catalog: 'export_panel.place.party_row_description', params: (m) => ({ n: m[1] ?? '' }) },
  { re: /^Affidavit opening, line (\d+), deponent age$/, catalog: 'export_panel.place.affidavit_age', params: (m) => ({ n: m[1] ?? '' }) },
  { re: /^Affidavit opening, line (\d+), deponent parentage$/, catalog: 'export_panel.place.affidavit_parentage', params: (m) => ({ n: m[1] ?? '' }) },
  { re: /^Affidavit opening, line (\d+), deponent address$/, catalog: 'export_panel.place.affidavit_address', params: (m) => ({ n: m[1] ?? '' }) },
  { re: /^Cause title, court line$/, catalog: 'export_panel.place.cause_title_court', params: () => ({}) },
  { re: /^Cause title, suit number$/, catalog: 'export_panel.place.cause_title_suit', params: () => ({}) },
  { re: /^Filed under, provision$/, catalog: 'export_panel.place.filed_under_provision', params: () => ({}) },
  { re: /^Bare facts, typed text$/, catalog: 'export_panel.place.bare_facts', params: () => ({}) },
  { re: /^Impugned order, typed text$/, catalog: 'export_panel.place.impugned_order', params: () => ({}) },
  { re: /^Relief sought, typed text$/, catalog: 'export_panel.place.relief_sought', params: () => ({}) },
  { re: /^Interim relief, typed text$/, catalog: 'export_panel.place.interim_relief', params: () => ({}) },
  { re: /^Table of particulars$/, catalog: 'export_panel.place.table_of_particulars', params: () => ({}) },
  { re: /^Appeal particulars, (.+)$/, catalog: 'export_panel.place.appeal_particulars',
    params: (m, t) => ({ row: fieldWords(t, m[1] ?? '') }) },
  { re: /^(.+), written answer$/, catalog: '', params: (m) => ({ key: ANSWER_SUBJECT_KEY[m[1] ?? ''] ?? '' }) },
  { re: /^(.+), paragraph (\d+)$/, catalog: 'export_panel.place.paragraph',
    params: (m, t) => ({ section: sectionWords(t, m[1] ?? ''), n: m[2] ?? '' }) },
  { re: /^Cheque amount: (.+)$/, catalog: 'export_panel.detail.cheque_amount', params: (m) => ({ amount: m[1] ?? '' }) },
  { re: /^Amount demanded: (.+)$/, catalog: 'export_panel.detail.demand_amount', params: (m) => ({ amount: m[1] ?? '' }) },
  { re: /^Check that both amounts are the same$/, catalog: 'export_panel.detail.amount_check_same', params: () => ({}) },
  { re: /^Check the amount in the demand yourself$/, catalog: 'export_panel.detail.amount_check_demand', params: () => ({}) },
  { re: /^Counter paragraph (\d+) is not answered$/, catalog: 'export_panel.detail.counter_not_answered', params: (m) => ({ n: m[1] ?? '' }) },
];

/** The words of a document-type field, when the catalogue names it; a row key the catalogue does not name stays as it is. */
const fieldWords = (t: T, key: string): string => {
  const catalogKey = `doctype.field.${key}`;
  return Object.hasOwn(UI_CATALOGUE, catalogKey) ? t(catalogKey) : key;
};

/** The words of a section key: the key's own heading when the catalogue has one, else its single title's words. */
const sectionKeyWords = (t: T, key: string): string => {
  for (const direct of [`export_panel.section_id.${key}`, `sections.title.${key}`]) {
    if (Object.hasOwn(UI_CATALOGUE, direct)) return t(direct);
  }
  return sectionWords(t, SECTION_TITLE_OF_KEY.get(key) ?? key);
};

/** The words of a section title in the reader's language, when the catalogue names it. */
const sectionWords = (t: T, name: string): string => {
  const key = sectionTitleKey(name);
  return Object.hasOwn(UI_CATALOGUE, key) ? t(key) : name;
};

/** The words of one case detail of the Entry form, and of a date or question label, in the reader's language. */
const detailWords = (t: T, label: string): string => {
  const key = DETAIL_WORD.get(label);
  if (key !== undefined) return t(key);
  const dateKey = DATE_WORD_KEY.get(label);
  if (dateKey !== undefined && Object.hasOwn(UI_CATALOGUE, dateKey)) return t(dateKey);
  const fieldKey = FIELD_WORD_KEY.get(label);
  if (fieldKey !== undefined) return t(fieldKey);
  const questionKey = QUESTION_WORD_KEY.get(label);
  if (questionKey !== undefined) return t(questionKey);
  return label;
};

/**
 * The place a check line names, read on a Hindi screen through the catalogue; the English screen keeps the check's own
 * phrase word for word. The words of a place are never a value from the matter.
 */
export const shownPlace = (lang: UiLang, t: T, place: string): string => {
  if (lang === 'en') return place;
  const details = /^Case details, (.+)$/.exec(place);
  if (details !== null) return t('export_panel.place.case_details', { detail: detailWords(t, details[1] ?? '') });
  for (const rule of PLACE_RULES) {
    const match = rule.re.exec(place);
    if (match === null) continue;
    const params = rule.params(match, t);
    if (rule.catalog === '') {
      const key = `export_panel.place.${params.key ?? ''}`;
      if (Object.hasOwn(UI_CATALOGUE, key)) return t(key);
      continue;
    }
    return t(rule.catalog, params);
  }
  return place;
};

/** One line of the broken references check: the section it stands in and the count. */
const REFERENCE_COUNT = /^(.+): (\d+) references?$/;

/**
 * One label of the gate, in the words of the screen. The English screen shows the label exactly as the check reports it
 * (only a section key is read as its heading), and a Hindi screen names the case details in the words of the Entry form,
 * so a list of fields still to fill in is never half English. A label this file has no words for is shown as it is.
 */
export const shownLabel = (lang: UiLang, t: T, label: string): string => {
  const heading = SECTION_TITLE_OF_KEY.get(label);
  const placeholder = PLACEHOLDER_KEY.find(([sentence]) => label.endsWith(sentence));
  if (placeholder !== undefined) {
    const place = shownPlace(lang, t, label.slice(0, -placeholder[0].length));
    return t(placeholder[1], { place });
  }
  if (lang === 'en') return heading ?? label;
  const count = ROLE_NOT_PRINTED.exec(label);
  if (count !== null) {
    return t(Number(count[1]) === 1 ? 'export_panel.detail.role_not_printed_one' : 'export_panel.detail.role_not_printed_many',
      { count: count[1] ?? '' });
  }
  const repair = PARTY_ROLE_REPAIR.exec(label);
  if (repair !== null) return t('design_k3.choose_role_for', { party: repair[1] ?? '' });
  const references = REFERENCE_COUNT.exec(label);
  if (references !== null) {
    return t(Number(references[2]) === 1 ? 'export_panel.detail.references_one' : 'export_panel.detail.references_many',
      { section: shownLabel(lang, t, references[1] ?? ''), count: references[2] ?? '' });
  }
  const numbers = VERIFICATION_NUMBERS.exec(label);
  if (numbers !== null) {
    const raw = numbers[2] === 'none' ? t('export_panel.detail.no_numbers') : (numbers[2] ?? '');
    return t(VERIFICATION_NUMBERS_WORD[numbers[1] ?? ''] ?? 'export_panel.detail.parawise_numbers', { numbers: raw });
  }
  // The same warning for every other numbered type: a numbered section's own heading and the numbers it now prints.
  const sectionNumbers = /^(.+): (.+)$/.exec(label);
  if (sectionNumbers !== null && NUMBERED_SECTION_TITLES.has(sectionNumbers[1] ?? '')) {
    const raw = sectionNumbers[2] === 'none' ? t('export_panel.detail.no_numbers') : (sectionNumbers[2] ?? '');
    return t('export_panel.detail.section_numbers', {
      section: sectionWords(t, sectionNumbers[1] ?? ''), numbers: raw,
    });
  }
  const key = DETAIL_WORD.get(label);
  if (key !== undefined) return t(key);
  const dateKey = DATE_WORD_KEY.get(label);
  if (dateKey !== undefined && Object.hasOwn(UI_CATALOGUE, dateKey)) return t(dateKey);
  const fieldKey = FIELD_WORD_KEY.get(label);
  if (fieldKey !== undefined) return t(fieldKey);
  const questionKey = QUESTION_WORD_KEY.get(label);
  if (questionKey !== undefined) return t(questionKey);
  const placed = shownPlace(lang, t, label);
  if (placed !== label) return placed;
  // A sworn_basis detail names a section by its title: the heading reads in the reader's words, as on the card.
  const titleKey = sectionTitleKey(heading ?? label);
  return Object.hasOwn(UI_CATALOGUE, titleKey) ? t(titleKey) : heading ?? label;
};

/** Status is always a word, so it never depends on colour alone. */
const STATUS_KEY: Readonly<Record<ExportGateItem['status'], string>> = {
  pass: 'export_panel.status.pass',
  warn: 'export_panel.status.warn',
  block: 'export_panel.status.block',
  empty: 'export_panel.status.empty',
  not_checked: 'export_panel.status.not_checked',
};

/** The name of a check, in the reader's words: every id the gate can report has one. */
export const checkName = (id: ExportGateItemId): string => `export_panel.check.${id}`;
/**
 * The name of one row. A new cheque notice is compared by the advocate, so its row never claims that the sums are equal,
 * whatever its state. Only a new draft can stop here: the gate turns this stop into a warning for an old one.
 */
const rowName = (item: ExportGateItem): string =>
  item.id === 'cheque_demand_amount' && (item.status === 'block' || item.detail[0] === CHEQUE_COMPARE || item.detail[0] === CHEQUE_COMPARED)
    ? 'export_panel.check.cheque_compare' : checkName(item.id);

const pageStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 };

const lineStyle: CSSProperties = { ...pageStyle, margin: '0 0 6px', overflowWrap: 'anywhere' };

const listStyle: CSSProperties = { ...pageStyle, listStyle: 'none', margin: 0, padding: 0 };

const itemStyle: CSSProperties = {
  ...pageStyle,
  padding: '6px 0',
};

// The first line of a row: icon, check name and status on one line. The explanation stands below at full width.
const headStyle: CSSProperties = { ...pageStyle, display: 'flex', alignItems: 'center', gap: 8 };

const bodyStyle: CSSProperties = { ...pageStyle, marginTop: 4 };

// A link-style button: still a 44 px target, still shows the focus ring, and carries its colour by its words.
const linkButtonStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'inline-block',
  maxWidth: '100%',
  minHeight: 44,
  marginTop: 4,
  padding: '8px 0',
  fontSize: '1rem',
  color: 'var(--accent)',
  background: 'transparent',
  border: 0,
  textDecoration: 'underline',
  textUnderlineOffset: '0.15em',
  textAlign: 'start',
  overflowWrap: 'anywhere',
};

const passRowStyle: CSSProperties = { borderBottom: '1px solid var(--line)' };

/** A row that needs something: a box with room inside and a gap to the next one, so each reads as one point. */
const needRowStyle: CSSProperties = { padding: '10px 12px', margin: '0 0 8px' };

const nameStyle: CSSProperties = { ...pageStyle, flex: '1 1 auto', fontWeight: 600, overflowWrap: 'anywhere' };

/**
 * The stage that fixes each blocked check whose screen is known. A blocked check with no stage here shows no
 * repair link. The stage name is read from the workspace words, so it reads in the same words as the stage strip.
 */
const REPAIR_TARGET: Partial<Record<ExportGateItemId, string>> = {
  citations: 'authorities',
  details_missing: 'entry',
  sworn_basis: 'sections',
  sections_missing: 'sections',
  verification_missing: 'sections',
  counter_paragraphs_unanswered: 'sections',
  revision_missing: 'sections',
  placeholder_left: 'sections',
  import_pending: 'entry',
  token_unknown: 'entry',
  dates_unconfirmed: 'entry',
  annexures: 'export',
  impugned_order_missing: 'entry',
  required_answer_missing: 'entry',
  required_date_missing: 'entry',
  cheque_demand_missing: 'sections',
  cheque_demand_unclear: 'sections',
  cheque_demand_amount: 'entry',
  party_role_missing: 'entry',
  party_side_missing: 'entry',
  filed_under_missing: 'entry',
  appeal_particulars: 'entry',
  refs_missing: 'sections',
};

/**
 * The Brief step that holds the fix of each check repaired on Brief: case details, the import box, the parties or the
 * facts and dates. A check with no fold of its own only opens Brief.
 */
const REPAIR_FOLD: Partial<Record<ExportGateItemId, string>> = {
  details_missing: 'case',
  import_pending: 'import',
  token_unknown: 'parties',
  dates_unconfirmed: 'facts',
  required_date_missing: 'case',
  party_role_missing: 'parties',
  party_side_missing: 'parties',
  impugned_order_missing: 'annexures',
  appeal_particulars: 'case',
  cheque_demand_amount: 'questions',
};

/** More empty case-detail fields than this fold behind their count, so a long list never fills the panel. */
const LONG_DETAILS = 3;

/** The screen a blocked check is repaired on, and the Brief fold where that screen has one. */
interface Repair {
  target: string;
  fold?: string;
}

/**
 * A placeholder or a name code is taken out where it stands, so its repair follows the place the check names, not the
 * check: a party's address is mended in the party register and a paragraph in Draft. A place with no screen named
 * here keeps the check's own stage.
 */
const PLACE_REPAIRS: readonly (readonly [RegExp, Repair])[] = [
  [/^(?:Facts|List of dates), row /, { target: 'entry', fold: 'facts' }],
  [/^(?:Party register, row |Affidavit opening, )/, { target: 'entry', fold: 'parties' }],
  [/^(?:Case details, |Appeal particulars, )/, { target: 'entry', fold: 'case' }],
  [/^Annexure list, row /, { target: 'entry', fold: 'annexures' }],
  [/^(?:Cause title, (?:court line|suit number)|Filed under, provision|Answered questions, row |.+, written answer)/, { target: 'entry', fold: 'questions' }],
  [/^(?:Impugned order|Bare facts), typed text/, { target: 'entry', fold: 'import' }],
  [/^(?:Section heading, |.+, paragraph \d+)/, { target: 'sections' }],
];

/** The side words a missing party name is reported under: each type's own label for its two sides, in lower case. */
const PARTY_NAME_WORDS: ReadonlySet<string> = new Set(['petitioner', 'respondent', 'appellant', 'applicant',
  'plaintiff', 'defendant', 'sender', 'addressee', 'opposite party', 'revisionist']);

/** An affidavit opening line's deponent particular as the gate names it for a blank in the case details. */
const AFFIDAVIT_OPENING_PARTICULAR = /^Affidavit opening, line \d+, deponent (age|parentage|address)$/;

/**
 * A case-detail line that belongs to the party register, not the Case details step: a missing side name or its
 * address, a deponent's particulars (age, parentage and address on the party entry), or a party whose role the title
 * does not print. The deponent's own name is a Case details field and opens the Case step at its box.
 */
const partyDetail = (detail: string): boolean =>
  PARTY_NAME_WORDS.has(detail) || detail === 'sender address' || detail === 'addressee address'
  || detail.startsWith('deponent ')
  || AFFIDAVIT_OPENING_PARTICULAR.test(detail)
  || /^\d+ part(?:y|ies) whose role is not printed$/.test(detail);

/** The party box a party detail of the case-details check names: a deponent's particular box, a side's address box,
 *  or the side to add (the same party-add token the missing-side buttons use). */
const partyDetailField = (detail: string): string | undefined => {
  const opening = AFFIDAVIT_OPENING_PARTICULAR.exec(detail);
  if (opening !== null) return `party-detail:deponent:${opening[1] ?? ''}`;
  if (detail === 'deponent age' || detail === 'deponent parentage' || detail === 'deponent address') {
    return `party-detail:deponent:${detail.slice('deponent '.length)}`;
  }
  if (detail === 'sender address') return 'party-detail:petitioner:address';
  if (detail === 'addressee address') return 'party-detail:respondent:address';
  if (/^\d+ part(?:y|ies) whose role is not printed$/.test(detail)) return 'party-detail:unprinted:role';
  if (PARTY_NAME_WORDS.has(detail)) {
    const side = sideOfDetail(`No ${detail} is named yet`);
    return side === null ? undefined : `party-add:${side.role}`;
  }
  return undefined;
};

/** The party box the parties repair of a case-details check names: the first blocking party detail, or the first party
 *  detail when none blocks (as repairsOf chooses the fold). */
const partyDetailOf = (item: ExportGateItem, repair: Repair, blocks?: DetailBlocker): string | undefined => {
  if (item.id !== 'details_missing' || repair.fold !== 'parties') return undefined;
  const blocking = item.detail.filter((line) => blocks !== undefined && blocks(line) && partyDetail(line));
  const pick = blocking[0] ?? item.detail.find((line) => partyDetail(line));
  return pick === undefined ? undefined : partyDetailField(pick);
};

/** The sentence of an earlier-petition stop, or null when the row is no stop. */
const earlierStopWords = (detail: string | undefined): string | null =>
  detail === 'conflict_none' ? 'export_panel.earlier.conflict_none_answer'
    : detail === 'conflict_none_record' ? 'export_panel.earlier.conflict_none_recorded'
      : detail === 'conflict_filed_no' ? 'export_panel.earlier.conflict_filed_no' : null;

const repairOfOther = ({ id, detail }: Pick<ExportGateItem, 'id' | 'detail'>): Repair | undefined => {
  // An earlier-petition stop opens the choice in Case details; its open question and warning open the Brief answer.
  if (id === 'earlier_petition') {
    return earlierStopWords(detail[0]) !== null ? { target: 'entry', fold: 'case' } : undefined;
  }
  if (id === 'placeholder_left' || id === 'token_unknown') {
    const place = detail[0] ?? '';
    const found = PLACE_REPAIRS.find(([re]) => re.test(place));
    if (found !== undefined) return found[1];
  }
  const target = REPAIR_TARGET[id];
  if (target === undefined) return undefined;
  return { target, fold: target === 'entry' ? REPAIR_FOLD[id] : undefined };
};

/**
 * The repairs of a blocked check, shared by the checks row and the phone's red verdict panel. A case-details check
 * goes by the details that block, never by an advisory detail that stands first, and gives one repair for each Brief
 * step that holds a blocking detail: Case details for the court, bench or other case detail, Parties for a side, a
 * deponent or the deponent's particulars. With no blocking detail named, the first detail still chooses the step.
 */
export const repairsOf = ({ id, detail }: ExportGateItem, blocks?: DetailBlocker): Repair[] => {
  if (id === 'details_missing') {
    const blocking = blocks === undefined ? [] : detail.filter((one) => blocks(one));
    const places = blocking.length > 0 ? blocking : detail.slice(0, 1);
    const out: Repair[] = [];
    for (const one of places) {
      const fold = partyDetail(one) ? 'parties' : 'case';
      if (!out.some((repair) => repair.fold === fold)) out.push({ target: 'entry', fold });
    }
    return out;
  }
  // The confirmation of a new cheque notice stands beside the notice text; the cheque amount is the other place.
  if (id === 'cheque_demand_amount' && detail[0] === CHEQUE_COMPARE) {
    return [{ target: 'sections' }, { target: 'entry', fold: 'questions' }];
  }
  // Filed against a bare no: both places can be wrong, so both are named.
  if (id === 'earlier_petition' && detail[0] === 'conflict_filed_no') {
    return [{ target: 'entry', fold: 'case' }, { target: 'entry', fold: 'questions' }];
  }
  if (id === 'earlier_petition') {
    const out: Repair[] = [];
    if (detail.includes('Case details, earlier petition')) out.push({ target: 'entry', fold: 'case' });
    if (detail.some((one) => one.startsWith('Earlier proceedings, '))) out.push({ target: 'entry', fold: 'questions' });
    if (out.length > 0) return out;
  }
  const only = repairOfOther({ id, detail });
  return only === undefined ? [] : [only];
};

/** The repair of a blocked check: the first step, where a check can need more than one (see repairsOf). */
export const repairOf = (item: ExportGateItem, blocks?: DetailBlocker): Repair | undefined =>
  repairsOf(item, blocks)[0];

/** The Brief step words that name a fold on a repair button, when a check needs two steps and each button says its own. */
const STEP_LABEL: Partial<Record<string, string>> = {
  case: 'stagesix_brief.step.court',
  parties: 'stagesix_brief.step.parties',
  questions: 'stagesix_brief.step.questions',
};

/** The words a repair button names for its destination: the stage alone for one step, the stage and its Brief step for two. */
const repairTab = (one: Repair, manySteps: boolean, t: T): string => {
  const tab = t(`workspace.tab.${one.target}`);
  const step = manySteps && one.fold !== undefined ? STEP_LABEL[one.fold] : undefined;
  return step === undefined ? tab : `${tab} · ${t(step)}`;
};

/**
 * The place a repair must land on, handed to the workspace as a short token: the section title or key a blocked check
 * names, the paragraph of a place, the party a party check names. Empty when the check names only its stage.
 */
export const repairAnchorOf = ({ id, detail }: ExportGateItem): string | undefined => {
  const first = detail[0] ?? '';
  if (first === '') return undefined;
  if (id === 'placeholder_left' || id === 'token_unknown') return `place:${first}`;
  if (id === 'sworn_basis') return `sworn:${first}`;
  if (id === 'verification_missing') return `verification:${first}`;
  if (id === 'revision_missing') return `revision:${first}`;
  if (id === 'refs_missing') return `refs:${first}`;
  if (id === 'sections_missing') return `section:${first}`;
  if (id === 'party_role_missing') return `partyrole:${first}`;
  return undefined;
};

type RepairCallback = (target: string, fold?: string, fieldId?: string, anchor?: string) => void;

/**
 * The questions of a document type live on the Questions about the case step of Brief. A repair pass names the field
 * that needs typing to the workspace (`onRepair(target, fold, fieldId)`), so EntrySteps opens the step and puts the
 * keyboard on that field after its own reveal, on a laptop and a phone. When the pane is already shown and no
 * workspace step is in front (a standalone checks screen), the field itself takes the focus here (runRepair).
 */

/** The box a label of this step names, or null when the label names none. */
const fieldOfLabel = (label: HTMLLabelElement | null | undefined): HTMLElement | null =>
  label === null || label === undefined || label.htmlFor === ''
    ? null : globalThis.document.getElementById(label.htmlFor);

/** The cheque amount box and the demanded amount box of a section 138 notice: the first of the two found. */
const chequeAmountBox = (pane: HTMLElement): HTMLElement | null =>
  pane.querySelector<HTMLElement>('input[id$="-cheque_amount"], textarea[id$="-cheque_amount"], '
    + 'input[id$="-demand_amount"], textarea[id$="-demand_amount"]');

const filedUnderField = (pane: HTMLElement): HTMLElement | null =>
  fieldOfLabel(pane.querySelector<HTMLLabelElement>('label[for$="-filed_under"]'))
  ?? pane.querySelector<HTMLElement>('textarea[id$="-filed_under"], input[id$="-filed_under"]');

/** The annexure box an appeal's missing impugned order needs: the Attached tick of a ticked impugned order not yet
 *  attached, else the first impugned tick, else the add-annexure button when the list has no annexure row. */
const impugnedBox = (pane: HTMLElement): HTMLElement | null => {
  const first = pane.querySelector<HTMLElement>('[id$="-impugned"]');
  if (first === null) return pane.querySelector<HTMLElement>('#annexure-add');
  const ticked = pane.querySelector<HTMLElement>('[id$="-impugned"]:checked');
  if (ticked !== null && ticked.id !== '') {
    const attached = pane.querySelector<HTMLElement>(`[id="${ticked.id.slice(0, -'-impugned'.length)}-attached"]`);
    if (attached instanceof HTMLInputElement && !attached.checked) return attached;
  }
  return first;
};

/** The first of the named required answers (or dates) whose box is still empty. */
const firstEmptyAnswer = (pane: HTMLElement, words: readonly string[], date = false): HTMLElement | null => {
  const labels = Array.from(pane.querySelectorAll<HTMLLabelElement>('label[for]'));
  for (const word of words) {
    const field = fieldOfLabel(labels.find((one) => {
      const text = (one.textContent ?? '').trim();
      return text === word || text.startsWith(`${word} `);
    }));
    // The Brief stage and its steps are hidden while Check is in front: only a box hidden inside its own step is skipped.
    const hidden = field?.closest('[hidden]') ?? null;
    if (field === null || (hidden !== null && hidden !== pane && pane.contains(hidden))) continue;
    // A date box that holds a real date is filled in; a shaped non-date (2030-02-31) counts as empty, as the gate
    // reads it. A value holding no visible character (an unclear mark alone) is empty under the gate's own rule.
    if ((field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) && hasVisibleText(field.value)
      && (!date || (field instanceof HTMLInputElement && isIsoDate(field.value.trim())))) continue;
    return field;
  }
  return null;
};

const runRepair = (item: ExportGateItem, repair: Repair, onRepair: RepairCallback,
  t: T, lang: UiLang, blocksDetail?: DetailBlocker): void => {
  const isDate = item.id === 'required_date_missing';
  const wordsWithShown = (labels: readonly string[]): string[] => labels.flatMap((label) => {
    const shown = shownLabel(lang, t, label);
    return shown === label ? [label] : [label, shown];
  });
  const find = item.id === 'filed_under_missing'
    ? filedUnderField
    : item.id === 'required_answer_missing' || isDate
      ? (pane: HTMLElement) => firstEmptyAnswer(pane, wordsWithShown(item.detail), isDate)
      : item.id === 'appeal_particulars'
        ? (pane: HTMLElement) => firstEmptyAnswer(pane, wordsWithShown(item.detail), false)
        : item.id === 'details_missing' && repair.fold === 'case'
          ? (pane: HTMLElement) => firstEmptyAnswer(pane, item.detail.filter((label) => !partyDetail(label))
            .flatMap((label) => {
              const words = detailWords(t, label);
              return words === label ? [label] : [label, words];
            }), false)
          : item.id === 'impugned_order_missing'
            ? impugnedBox
            // The section 138 amounts: when the notice's own cheque amount box is empty, the Questions step's box for it;
            // otherwise the cheque amount box and the demanded amount box of the Questions step, the first one found.
            : item.id === 'cheque_demand_amount' && repair.target !== 'sections'
              ? (pane: HTMLElement) => (item.detail[0] === 'enter_cheque_amount'
                ? pane.querySelector<HTMLElement>('[data-question-key="cheque_amount"]') : chequeAmountBox(pane))
              : null;
  // A date field and an appeal's particulars live on the Court step of Brief, the answers of a document type and an
  // annexure tick on the Questions and Annexures steps.
  const courtPane = isDate || item.id === 'appeal_particulars'
    || (item.id === 'details_missing' && repair.fold === 'case');
  const paneId = courtPane ? 'step-court' : item.id === 'impugned_order_missing' ? 'step-annexures' : 'step-questions';
  const pane = find === null ? null : globalThis.document.getElementById(paneId);
  const field = pane === null || find === null ? null : find(pane);
  // A party box named by a party detail of the case details check: the workspace opens that party's sheet.
  const fieldId = field !== null && field.id !== '' ? field.id : partyDetailOf(item, repair, blocksDetail);
  const anchor = item.id === 'cheque_demand_amount' && repair.target === 'sections' ? 'section:notice_body' : repairAnchorOf(item);
  const fold = repair.fold ?? (isDate ? 'case' : undefined);
  if (fieldId !== undefined) {
    // A named box wins over the fold: the repair lands the keyboard in the box itself (the Questions fold has its
    // own step, so a Questions fold is dropped with the box named).
    const namedFold = fold === 'questions' ? undefined : fold;
    if (anchor === undefined) onRepair(repair.target, namedFold, fieldId);
    else onRepair(repair.target, namedFold, fieldId, anchor);
  } else if (fold === undefined) {
    // An answer whose box cannot be found still opens its step.
    if (anchor === undefined) {
      if (find !== null) onRepair(repair.target, 'questions');
      else onRepair(repair.target);
    } else if (find !== null) onRepair(repair.target, 'questions', undefined, anchor);
    else onRepair(repair.target, undefined, undefined, anchor);
  } else if (anchor === undefined) onRepair(repair.target, fold);
  else onRepair(repair.target, fold, undefined, anchor);
  if (pane !== null && pane.closest('[hidden]') === null && field !== null) {
    if (typeof field.scrollIntoView === 'function') field.scrollIntoView({ block: 'center' });
    field.focus();
  }
};

const statusStyle: CSSProperties = { flex: '0 0 auto', fontWeight: 600 };

const pathStyle: CSSProperties = { ...pageStyle, display: 'block', overflowWrap: 'anywhere' };

/** The self-check line of a row: quieter than the check it stands under, and it wraps on any screen. */
const noteStyle: CSSProperties = { ...lineStyle, margin: '4px 0 0', fontSize: '0.9em' };

/** A control is 44 px high whatever the text around it does, and it never sets a colour of its own. */
const buttonStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'inline-block',
  maxWidth: '100%',
  minHeight: 'var(--tap-target, 44px)',
  padding: '10px 16px',
  fontSize: '1rem',
};

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  maxWidth: 320,
  minWidth: 0,
  minHeight: 44,
  padding: '8px 10px',
  fontSize: '1rem',
};

// 13 px on a wider screen, 14 px on a phone (--small-text): no 13 px text below 640 px.
const labelStyle: CSSProperties = { display: 'block', fontSize: 'var(--small-text, 13px)', marginBottom: 4 };

/**
 * One row of the checks. A blocked or warning check says its name and its status word on one line, then the step to
 * take, the places it stands at and, on a blocked check whose screen is known, the link to that screen, all below at
 * full width. A check that passed says its name and its status word alone, never a step it does not have.
 */
const CheckRow: FC<{ item: ExportGateItem; sentence: string; note?: string; definition?: DocTypeDefinition | null;
  blocksDetail?: DetailBlocker;
  onRepair?: RepairCallback; onAddDemand?(): void; onOpenDemandParagraph?(): void;
  onOpenParagraph?(sectionId: string, paragraphId: string): void;
  openQuestionId?: string; onOpenQuestion?(questionId: string): void }> = ({
  item,
  sentence,
  note,
  definition,
  blocksDetail,
  onRepair,
  onAddDemand,
  onOpenDemandParagraph,
  onOpenParagraph,
  openQuestionId,
  onOpenQuestion,
}) => {
  const t = useT();
  const lang = useUiLang();
  const placesKey = PLACES[item.id];
  const tone = item.status === 'block' ? 'callout callout--danger' : item.status === 'warn' ? 'callout callout--warn' : '';
  const statusIcon = item.status === 'block' ? 'circle-x' : item.status === 'warn' ? 'triangle-alert'
    : item.status === 'not_checked' ? 'info' : 'circle-check';
  const statusColour = item.status === 'block' ? 'var(--danger)' : item.status === 'warn' ? 'var(--warn)'
    : item.status === 'empty' ? 'var(--ink-soft)' : item.status === 'not_checked' ? 'var(--muted)' : 'var(--ok)';
  const repairs = item.status === 'block' || (item.status === 'warn' && item.id === 'citations')
    || item.id === 'cheque_demand_unclear' ? repairsOf(item, blocksDetail) : [];
  const repair = repairs[0];
  // The two amount-check sentinels are already said in the row's sentence: they are never shown as a label.
  // The comparison of a new cheque notice is said in the row's sentence too.
  const compares = item.id === 'cheque_demand_amount' && (item.detail[0] === CHEQUE_COMPARE || item.detail[0] === CHEQUE_COMPARED);
  const detailLabels = compares ? [] : item.id === 'cheque_demand_amount'
    ? item.detail.filter((label) => label !== 'enter_cheque_amount' && label !== 'demand_amount_blank')
    : item.detail;
  const sideWord = (side: string): string => {
    const key = SIDE_WORDS[side];
    const word = key === undefined ? side : t(key);
    // English marks no case on the side in a sentence: "No respondent is named yet", "Yes, petitioner".
    return lang === 'en' ? word.charAt(0).toLowerCase() + word.slice(1) : word;
  };
  const sideLine = (line: string): string => {
    const one = sideOfDetail(line, definition);
    if (one === null) return shownLabel(lang, t, line);
    const side = sideWord(one.side);
    return one.kind === 'missing'
      ? t('parties.side_missing.no_side', { side })
      : t('parties.side_missing.ask_other', { name: one.name ?? '', side });
  };
  const sideAction = (item: ExportGateItem, line: string):
    { label: string; fieldId: string } | null => {
    if (item.id !== 'party_side_missing') return null;
    const one = sideOfDetail(line, definition);
    if (one === null) return null;
    const side = sideWord(one.side);
    const addKey = lang === 'en' && /^[aeiou]/i.test(side) ? 'parties.side_missing.add_side_an' : 'parties.side_missing.add_side';
    return one.kind === 'missing'
      ? { label: t(addKey, { side }), fieldId: `party-add:${one.role}` }
      : { label: t('parties.side_missing.yes_role', { side }), fieldId: `party-set:${one.role}:${one.name ?? ''}` };
  };
  const detailList = placesKey !== undefined && detailLabels.length > 0 ? (
    <ul style={{ ...listStyle, marginTop: 4 }} aria-label={t(placesKey)}>
      {detailLabels.map((label) => {
        const action = sideAction(item, label);
        return (
          <li style={pathStyle} key={label}>
            {item.id === 'party_side_missing' ? sideLine(label) : shownLabel(lang, t, label)}
            {action === null || onRepair === undefined ? null : (
              <>
                {' '}
                <button type="button" style={linkButtonStyle}
                  onClick={() => onRepair('entry', 'parties', action.fieldId)}>
                  {action.label}
                </button>
              </>
            )}
          </li>
        );
      })}
    </ul>
  ) : null;
  // A long list of blank case details folds behind its count, so the panel stays readable before the file is written.
  const longDetails = item.id === 'details_missing' && item.detail.length > LONG_DETAILS;
  const earlierQuestion = item.id === 'earlier_petition' && item.status === 'warn' && item.detail.includes('question');
  const earlierStop = item.id !== 'earlier_petition' ? null : earlierStopWords(item.detail[0]);
  // L1's three contradictions keep their own sentence; a stop of the writ statement (nothing stated about earlier
  // petitions) says its own message, naming both places.
  const earlierStopKey = item.id === 'earlier_petition' && item.status === 'block' && earlierStop === null
    ? 'earlier_petition_no_statement' : null;
  return (
    <li className={tone === '' ? undefined : tone} style={{ ...itemStyle, ...(tone === '' ? passRowStyle : needRowStyle) }}
      data-export-stop={item.status === 'block' ? '' : undefined}>
      <div style={headStyle}>
        <span style={{ display: 'inline-flex', color: statusColour }}>
          <Icon name={statusIcon} size={18} />
        </span>
        <span style={nameStyle}>{t(rowName(item))}</span>
        <span className="export-check-status" style={{ ...statusStyle, color: statusColour }}>{t(STATUS_KEY[item.status])}</span>
      </div>
      <div style={bodyStyle}>
        {sentence === '' && earlierStopKey === null ? null
          : <p style={lineStyle}>{earlierStopKey === null ? sentence : messageIn(lang, earlierStopKey)}</p>}
        {earlierStop === null ? null : <p style={lineStyle}>{t(earlierStop)}</p>}
        {earlierQuestion ? <p style={noteStyle}>{t('export_panel.earlier.question_note')}</p> : null}
        {item.id === 'earlier_petition' && item.detail.includes('none_stated')
          ? <p style={noteStyle}>{t('export_panel.earlier.none_stated')}</p> : null}
        {earlierQuestion && onRepair !== undefined ? (
          <button type="button" style={linkButtonStyle} onClick={() => { onRepair('entry', 'questions'); }}>
            {t('export_panel.action.open_question_on_brief')}
          </button>
        ) : null}
        {/* S2-6: one line of the self-check, under the check it belongs to, so it is read with that row. */}
        {note === undefined || note === '' ? null : <p className="muted" style={noteStyle}>{note}</p>}
        {/* The details still to fill in and the places a citation, a reference or a missing name stands at are named one
            by one, so the advocate knows what is blank before the file is written. Labels only: never a value and
            never a name. A blank case detail is named in the words of the field the advocate fills in. */}
        {detailList === null ? null : longDetails ? (
          <Fold
            title={t(item.detail.length === 1 ? 'design_x.export.details_fold_one' : 'design_x.export.details_fold_many',
              { count: String(item.detail.length) })}
            defaultOpen={false}
          >
            {detailList}
          </Fold>
        ) : detailList}
        {/* A warning about the wording of a notice points at the paragraph it found, and opens it in Draft. */}
        {item.paragraph !== undefined && onOpenParagraph !== undefined && item.status === 'warn'
          && (item.id === 'notice_court_words' || item.id === 'notice_side_words') ? (
          <button type="button" style={linkButtonStyle}
            onClick={() => { onOpenParagraph(item.paragraph!.sectionId, item.paragraph!.paragraphId); }}>
            {t('export_panel.action.open_paragraph')}
          </button>
        ) : null}
        {(item.id === 'cheque_demand_missing' || item.id === 'cheque_demand_unclear') ? (
          <>
            {item.id === 'cheque_demand_unclear' ? (
              onOpenDemandParagraph !== undefined ? (
                <button type="button" style={linkButtonStyle} onClick={onOpenDemandParagraph}>
                  {t('export_panel.action.open_demand_days')}
                </button>
              ) : repair !== undefined && onRepair !== undefined ? (
                <button
                  type="button"
                  style={linkButtonStyle}
                  onClick={() => { runRepair(item, repair, onRepair, t, lang, blocksDetail); }}
                >
                  {t('design_x.export.fix_in', { tab: t(`workspace.tab.${repair.target}`) })}
                </button>
              ) : null
            ) : onAddDemand !== undefined ? (
              <button type="button" style={linkButtonStyle} onClick={onAddDemand}>{t('export_panel.action.add_demand')}</button>
            ) : onOpenDemandParagraph !== undefined ? (
              <button type="button" style={linkButtonStyle} onClick={onOpenDemandParagraph}>
                {t('export_panel.action.open_notice_body')}
              </button>
            ) : repair !== undefined && onRepair !== undefined ? (
              <button
                type="button"
                style={linkButtonStyle}
                onClick={() => { runRepair(item, repair, onRepair, t, lang, blocksDetail); }}
              >
                {t('design_x.export.fix_in', { tab: t(`workspace.tab.${repair.target}`) })}
              </button>
            ) : null}
          </>
        ) : repairs.length > 0 && onRepair !== undefined ? (
        <>
          {repairs.map((one) => (
            <button
              key={`${one.target}:${one.fold ?? ''}`}
              type="button"
              style={linkButtonStyle}
              onClick={() => { runRepair(item, one, onRepair, t, lang, blocksDetail); }}
            >
              {t('design_x.export.fix_in', { tab: repairTab(one, repairs.length > 1, t) })}
            </button>
          ))}
        </>
        ) : null}
        {/* A citation taken out leaves its question open in the Draft stage: the row is the link to that question. */}
        {item.id === 'citations' && item.status === 'warn' && openQuestionId !== undefined && onOpenQuestion !== undefined ? (
          <button
            type="button"
            style={linkButtonStyle}
            onClick={() => { onOpenQuestion(openQuestionId); }}
          >
            {t('export_panel.open_citation_question')}
          </button>
        ) : null}
      </div>
    </li>
  );
};

// The verdict's way to the checks card: the words of the line, underlined, still a 44 px target with the focus ring.
const verdictLinkStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  minHeight: 44,
  padding: 0,
  margin: 0,
  font: 'inherit',
  color: 'inherit',
  background: 'transparent',
  border: 0,
  textAlign: 'start',
  textDecoration: 'underline',
  textUnderlineOffset: '0.15em',
  cursor: 'pointer',
};

// The red panel names each blocker under the count, with its repair button beside the name, on every screen.
const countStyle: CSSProperties = { margin: 0, font: 'inherit', lineHeight: 'inherit' };

const blockerListStyle: CSSProperties = { ...listStyle, marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 };

const blockerItemStyle: CSSProperties = {
  ...pageStyle,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
};

const blockerNameStyle: CSSProperties = { ...pageStyle, flex: '1 1 auto', fontWeight: 600, fontSize: '1rem' };

/** A repair button of the red panel: a full 48 px target, never the quiet link the row below uses. */
const repairButtonStyle: CSSProperties = { ...buttonStyle, minHeight: 48 };

/**
 * The verdict line of the screen: ready with the count of things to look at first, or the number of blocked checks.
 * It stands at the very top of the check and download screen (Fable 2 = Astra 6), in serif 22 px.
 * The red panel names each blocker with its repair button on every screen, laptop and phone alike (final design check,
 * item 3), so the laptop panel never counts a blocker it does not name.
 */
/**
 * The sentences the open points say, in order, each one link: shared by the verdict that names them and the deliberate
 * button that asks once with the same words.
 */
const joinedWords = (t: T, items: readonly string[]): string =>
  items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} ${t('export_panel.verdict.and')} ${items[items.length - 1]}`;

export const openPointSentences = (t: T, points: readonly OpenPoint[]): { key: string; text: string }[] =>
  points.map((point) => {
    if (point.kind === 'cheque') {
      const cheque = point.cheque;
      if (cheque === undefined) return { key: point.key, text: '' };
      if (cheque.issue !== 'date_problem') {
        return { key: point.key, text: t(`export_panel.verdict.cheque_${cheque.issue}`,
          { date: cheque.noticeDate, last_day: cheque.lastDay }) };
      }
      const problem = t(`cheque.problem.${cheque.problem.problem}`, {
        field: t(`cheque.field.${cheque.problem.key}`),
        than: cheque.problem.than === undefined ? '' : t(`cheque.field.${cheque.problem.than}`),
      });
      return { key: point.key, text: t('export_panel.verdict.cheque_dates', { problem }) };
    }
    if (point.kind === 'facts') {
      const facts = point.facts ?? 0;
      const dates = point.dates ?? 0;
      const factWords = facts > 0 ? t(facts === 1 ? 'export_panel.verdict.fact_one' : 'export_panel.verdict.fact_many',
        { count: String(facts) }) : '';
      const dateWords = dates > 0 ? t(dates === 1 ? 'export_panel.verdict.date_one' : 'export_panel.verdict.date_many',
        { count: String(dates) }) : '';
      const what = factWords !== '' && dateWords !== ''
        ? `${factWords} ${t('export_panel.verdict.and')} ${dateWords}` : factWords || dateWords;
      const text = t(facts + dates === 1 ? 'export_panel.verdict.left_out_one' : 'export_panel.verdict.left_out_many',
        { what });
      return { key: point.key, text };
    }
    const sections = joinedWords(t, point.sectionIds.map((id) => sectionKeyWords(t, id)));
    if (point.kind === 'renamed') {
      const side = point.side ?? 'party';
      const one = point.sectionIds.length === 1;
      return { key: point.key, text: t(`export_panel.verdict.renamed_${side}_${one ? 'one' : 'many'}`, { sections }) };
    }
    const whyKey = point.why === 'fact' ? 'export_panel.verdict.stale_fact'
      : point.why === 'basis' ? 'export_panel.verdict.stale_basis'
        : point.why === 'verification' ? 'export_panel.verdict.stale_verification_source'
          : 'export_panel.verdict.stale_case';
    const why = t(whyKey);
    const text = t(point.sectionIds.length === 1 ? 'export_panel.verdict.stale_one' : 'export_panel.verdict.stale_many',
      { sections, why });
    return { key: point.key, text };
  });

/** The empty required parts or no party at all, named in plain words, or null when neither. */
export const lackingSentence = (t: T, gate: ExportGate): string | null => {
  const parts = (gate.items.find((item) => item.id === 'sections_missing' && item.status === 'warn')?.detail ?? [])
    .map((key) => sectionKeyWords(t, key)).join(', ');
  const noParty = (gate as ExportGateSaid).noParty === true;
  if (noParty) return parts === '' ? t('export_panel.verdict.no_party') : t('export_panel.verdict.no_party_empty', { parts });
  return parts === '' ? null : t('export_panel.verdict.empty_parts', { parts });
};

/** The one line over the drafted sections nobody approved yet, in plain words. */
export const unapprovedSentence = (t: T, ids: readonly string[]): string =>
  `${t(ids.length === 1 ? 'export_panel.unapproved_one' : 'export_panel.unapproved_many', { count: String(ids.length) })} ${ids.map((id) => sectionKeyWords(t, id)).join(', ')}`;

/** The facts and dates not confirmed and left out of the draft, in plain words, or '' when none. */
export const unconfirmedSentence = (t: T, factsCount: number, datesCount: number): string => {
  const facts = factsCount > 0
    ? t(factsCount === 1 ? 'export_panel.verdict.fact_one' : 'export_panel.verdict.fact_many', { count: String(factsCount) }) : '';
  const dates = datesCount > 0
    ? t(datesCount === 1 ? 'export_panel.verdict.date_one' : 'export_panel.verdict.date_many', { count: String(datesCount) }) : '';
  if (facts === '' && dates === '') return '';
  const what = facts !== '' && dates !== '' ? `${facts} ${t('export_panel.verdict.and')} ${dates}` : facts || dates;
  return t(factsCount + datesCount === 1 ? 'export_panel.verdict.left_out_one' : 'export_panel.verdict.left_out_many', { what });
};

export const ExportVerdict: FC<{ gate: ExportGate; notesCount?: number; onChecks?: () => void;
  gateText?(id: ExportGateItemId): string;
  onRepair?(target: string, fold?: string, fieldId?: string): void;
  /** Drafted sections nobody has approved yet, by key: one warning under the verdict, never a stop. */
  unapproved?: readonly string[];
  onOpenSection?(sectionId: string): void;
  /** Facts and dates the advocate has not confirmed: the draft leaves them out, said in the verdict, never a stop. */
  unconfirmedFacts?: number;
  unconfirmedDates?: number;
  /** What still stands open: the verdict begins "Not ready" and names each point first, each a link. */
  openPoints?: readonly OpenPoint[]
  /** The notice time could not be checked: a warning under the verdict, never a stop. */
  noticeTimeWarning?: boolean
  /** The section 138 notice has no demand paragraph: the workspace adds it to the body. */
  /** The gate's own rule for a case-detail blank that blocks, handed over so a button never opens an advisory. */
  blocksDetail?: DetailBlocker
  onAddDemand?(): void }> = ({ gate, notesCount = 0, onChecks, gateText, onRepair, blocksDetail,
  unapproved = [], onOpenSection, unconfirmedFacts = 0, unconfirmedDates = 0, openPoints = [],
  noticeTimeWarning = false, onAddDemand }) => {
  const t = useT();
  const lang = useUiLang();
  const blocked = gate.items.filter((item) => item.status === 'block');
  const ready = blocked.length === 0;
  // Blanks to fill by hand: a case detail left empty prints as a line to fill in by hand. They fold under Ready and
  // never make the paper Not ready.
  const blanks: { text: string; fold: string; detail: string }[] = [];
  const detailsItem = gate.items.find((item) => item.id === 'details_missing');
  const details = detailsItem?.detail ?? [];
  const sideLabel = (label: string): boolean => Object.hasOwn(SIDE_WORDS, label);
  for (const label of details) {
    if (sideLabel(label)) {
      const word = detailWords(t, label).trim() || label;
      const side = lang === 'en' ? word.charAt(0).toLowerCase() + word.slice(1) : word;
      const text = t('export_panel.verdict.no_side', { side });
      if (!blanks.some((one) => one.text === text)) blanks.push({ text, fold: 'parties', detail: label });
    } else {
      const text = t('export_panel.verdict.blank_detail', { detail: detailWords(t, label).trim() || label });
      if (!blanks.some((one) => one.text === text)) {
        blanks.push({ text, fold: partyDetail(label) ? 'parties' : 'case', detail: label });
      }
    }
  }
  // A blocked details_missing row already names each blank in the red panel; the fold would name the same blank twice.
  const detailsBlocked = blocked.some((item) => item.id === 'details_missing');
  const blanksFold = blanks.length === 0 || detailsBlocked ? null : (
    <Fold title={t(blanks.length === 1 ? 'export_panel.verdict.blanks_one' : 'export_panel.verdict.blanks_many',
      { count: String(blanks.length) })} defaultOpen={false}>
      <ul style={{ ...listStyle, marginTop: 0 }} aria-label={t('export_panel.verdict.missing_label')}>
        {blanks.map((one) => (
          <li key={one.text} style={lineStyle}>
            {onRepair === undefined ? one.text : (
              <button type="button" style={verdictLinkStyle} onClick={() => {
                // A blank case detail opens its box with the same repair the blocking row uses, so the keyboard lands
                // in the box itself; the party details keep their own token path.
                if (one.fold === 'case' && detailsItem !== undefined) {
                  runRepair({ ...detailsItem, detail: [one.detail] }, { target: 'entry', fold: 'case' },
                    onRepair, t, lang, blocksDetail);
                } else onRepair('entry', one.fold);
              }}>
                {one.text}
              </button>
            )}
          </li>
        ))}
      </ul>
    </Fold>
  );
  // What still stands open, named first in plain words: a section out of date, a party renamed after a section was
  // drafted, the facts and dates not confirmed. Each a link to its own place.
  const openList = openPointSentences(t, openPoints);
  // A missing required detail or date that stops the download is named first, before a stale or unapproved section,
  // and its link opens the box the blocker itself names. One line alone, and only where such a section would otherwise
  // come first: every other missing detail stands in the list of checks just below, as before.
  const missingFirst: { key: string; text: string; act?: () => void }[] = (gateText === undefined || openPoints.length === 0 ? [] : blocked
    .filter((item) => MISSING_DETAIL_FIRST.includes(item.id) && item.detail[0] !== CHEQUE_COMPARE)
    .map((item): { key: string; text: string; act?: () => void } => {
      const repair = repairsOf(item, blocksDetail)[0];
      return { key: `missing:${item.id}`, text: gateText(item.id),
        act: onRepair === undefined || repair === undefined
          ? undefined : (): void => { runRepair(item, repair, onRepair, t, lang, blocksDetail); } };
    })
    .filter((row) => row.text !== '').slice(0, 1));
  // The open earlier-petition question stands in the verdict too, with its link to the Brief answer, and never stops.
  const earlierQuestionRow = gate.items.some((item) => item.id === 'earlier_petition' && item.status === 'warn'
    && item.detail.includes('question'))
    ? [{ key: 'earlier_question', text: t('export_panel.earlier.question_note'),
      ...(onRepair === undefined ? {} : { act: (): void => { onRepair('entry', 'questions'); } }) }]
    : gate.items.some((item) => item.id === 'earlier_petition' && item.detail.includes('none_stated'))
      ? [{ key: 'earlier_none_stated', text: t('export_panel.earlier.none_stated'),
        ...(onRepair === undefined ? {} : { act: (): void => { onRepair('entry', 'case'); } }) }]
      : [];
  const openRows: { key: string; text: string; act?: () => void }[] = [...earlierQuestionRow, ...missingFirst, ...openPoints.map((point, index) => ({
    key: openList[index]?.key ?? point.key,
    text: openList[index]?.text ?? '',
    act: point.kind === 'facts'
      ? onRepair === undefined ? undefined : (): void => { onRepair('entry', 'facts'); }
      : point.kind === 'cheque'
        ? onRepair === undefined ? undefined : (): void => { onRepair('entry', 'case'); }
        : onOpenSection === undefined ? undefined : (): void => { onOpenSection(point.sectionIds[0]!); },
  }))];
  const unconfirmed = openPoints.length === 0 ? unconfirmedSentence(t, unconfirmedFacts, unconfirmedDates) : '';
  if (unconfirmed !== '') {
    openRows.push({ key: 'facts', text: unconfirmed,
      act: onRepair === undefined ? undefined : (): void => { onRepair('entry', 'facts'); } });
  }
  // The empty parts stand in the verdict on a blocked paper too: the folded checks no longer draw that row again.
  const lacking = lackingSentence(t, gate);
  if (lacking !== null) openRows.push({ key: 'lacking', text: lacking });
  const openWarning = openRows.length === 0 ? null : (
    <ul className="check-verdict__open" style={{ ...listStyle, marginTop: 6 }} aria-label={t('export_panel.verdict.open_label')}>
      {openRows.map((one) => (
        <li key={one.key} style={lineStyle}>
          {one.act === undefined ? one.text
            : <button type="button" style={verdictLinkStyle} onClick={one.act}>{one.text}</button>}
        </li>
      ))}
    </ul>
  );
  const notReady = openRows.length > 0 || unapproved.length > 0;
  const verdict = ready
    ? notReady ? t('export_panel.verdict.not_ready')
      : notesCount === 1
        ? t('polish_q2.verdict.things_one')
        : notesCount > 1
          ? t('polish_q2.verdict.things_many', { count: String(notesCount) })
          : t('polish_q2.verdict.ready')
    : blocked.length === 1
      ? t('stagesix_check.verdict.fix_one')
      : t('stagesix_check.verdict.fix_many', { count: String(blocked.length) });
  // A blocked verdict takes the reader to the checks under their own heading. It is a button that looks like a link:
  // a fragment link would overwrite the draft's own address (#/draft/<id>/check) and add a history entry, so a reload
  // or Back would lose the draft. The panel hands in `onChecks`, which opens the fold and puts the keyboard on its
  // button; the address stays.
  // One warning over every drafted section not approved yet: each name is a link to its own section, and the line
  // never holds the download back.
  const unapprovedWarning = unapproved.length === 0 ? null : (
    <p className="check-verdict__unapproved callout callout--warn" style={lineStyle}>
      {t(unapproved.length === 1 ? 'export_panel.unapproved_one' : 'export_panel.unapproved_many',
        { count: String(unapproved.length) })}{' '}
      {unapproved.map((sectionId, index) => (
        <Fragment key={sectionId}>
          {index > 0 ? ', ' : null}
          {onOpenSection === undefined ? sectionKeyWords(t, sectionId) : (
            <button
              type="button"
              style={verdictLinkStyle}
              onClick={() => { onOpenSection(sectionId); }}
            >
              {sectionKeyWords(t, sectionId)}
            </button>
          )}
        </Fragment>
      ))}
    </p>
  );
  const noticeWarning = noticeTimeWarning ? (
    <p className="check-verdict__notice-time callout callout--warn" style={lineStyle}>
      {t('export_panel.verdict.cheque_unchecked')}
    </p>
  ) : null;
  if (ready) {
    return <>
      <p className={`check-verdict callout callout--${notReady ? 'warn' : 'ok'}`}>{verdict}</p>
      {noticeWarning}
      {openWarning}
      {unapprovedWarning}
      {blanksFold}
    </>
  }
  const link = !ready && onChecks !== undefined;
  const countLine = link ? (
    <button type="button" className="check-verdict__link" style={verdictLinkStyle} onClick={onChecks}>
      {verdict}
    </button>
  ) : verdict;
  return (
    <div className="check-verdict check-verdict--blocked callout callout--danger">
      <p className="check-verdict__count" style={countStyle}>{countLine}</p>
      {noticeWarning}
      {/* A blocked paper still names what stands open and the blanks to fill by hand: a block never hides them. */}
      {openWarning}
      {blanksFold}
      {unapprovedWarning}
      <ul className="check-verdict__blockers" style={blockerListStyle} aria-label={t('design_m.blockers_label')}>
        {blocked.map((item) => {
          const repairs = repairsOf(item, blocksDetail);
          const rich = onChecks !== undefined;
          const sentence = rich && gateText !== undefined ? gateText(item.id) : '';
          const placesKey = PLACES[item.id];
          const earlierStop = item.id !== 'earlier_petition' ? null : earlierStopWords(item.detail[0]);
          const repairButtons = item.id === 'cheque_demand_missing' && onAddDemand !== undefined ? (
            <button type="button" style={repairButtonStyle} onClick={onAddDemand}>
              {t('export_panel.action.add_demand')}
            </button>
          ) : repairs.length === 0 || onRepair === undefined ? null : (
            <>
              {repairs.map((one) => (
                <button
                  key={`${one.target}:${one.fold ?? ''}`}
                  type="button"
                  style={repairButtonStyle}
                  onClick={() => { runRepair(item, one, onRepair, t, lang, blocksDetail); }}
                >
                  {t('design_m.repair_in', { tab: repairTab(one, repairs.length > 1, t) })}
                </button>
              ))}
            </>
          );
          if (!rich) {
            return (
              <li key={item.id} style={blockerItemStyle} data-export-stop="">
                <span className="check-verdict__blocker" style={blockerNameStyle}>{t(rowName(item))}</span>
                {repairButtons}
              </li>
            );
          }
          return (
            <li key={item.id} className="callout callout--danger" style={blockerItemStyle} data-export-stop="">
              <div style={headStyle}>
                <span style={{ display: 'inline-flex', color: 'var(--danger)' }}>
                  <Icon name="circle-x" size={18} />
                </span>
                <span className="check-verdict__blocker" style={blockerNameStyle}>{t(rowName(item))}</span>
                <span className="export-check-status" style={{ ...statusStyle, color: 'var(--danger)' }}>
                  {t(STATUS_KEY.block)}
                </span>
              </div>
              {sentence === '' && !(item.id === 'earlier_petition' && item.status === 'block') ? null : (
                <p style={lineStyle}>
                  {earlierStop !== null ? t(earlierStop)
                    : item.id === 'earlier_petition' && item.status === 'block'
                      ? messageIn(lang, 'earlier_petition_no_statement') : sentence}
                </p>
              )}
              {placesKey === undefined || item.detail.length === 0 ? null : (
                <ul style={{ ...listStyle, marginTop: 4 }} aria-label={t(placesKey)}>
                  {item.detail.map((label) => (
                    <li style={pathStyle} key={label}>{shownLabel(lang, t, label)}</li>
                  ))}
                </ul>
              )}
              {repairButtons}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

/**
 * The warnings the verdict above and the layout note already name once: a list of checks never draws them again.
 * Blanks to fill by hand, the unconfirmed layout, the sections still to write and the dates not confirmed each stand
 * in one wording with one link there.
 */
export const SAID_IN_VERDICT: readonly ExportGateItemId[] = [
  'details_missing', 'format_unconfirmed', 'sections_missing', 'dates_unconfirmed',
];

/**
 * The blocked checks that stop the download because a required detail or date is missing. The verdict names them
 * before any stale or unapproved section, each a link to the box it names. The comparison of a cheque notice is no
 * missing detail: a section drafted again would end it, so the sections come first.
 */
export const MISSING_DETAIL_FIRST: readonly ExportGateItemId[] = [
  'details_missing', 'filed_under_missing', 'required_answer_missing', 'required_date_missing',
  'party_role_missing', 'party_side_missing', 'impugned_order_missing', 'appeal_particulars',
  'cheque_demand_amount',
];

/**
 * The checks of one export, shared by both panels: the blocked rows first, then the warnings, in the order the gate
 * reports them, then one quiet button that counts the checks that passed and unfolds their rows. A blocked or warning
 * row is never folded: what holds the file back stays in sight.
 *
 * `selfChecked` says some citations carry the advocate's own check. It adds one line under the citations row while
 * that row warns, and nothing at all otherwise, so a screen that does not pass it reads exactly as it did before.
 * `hideVerdict` lets the check and download panel draw the verdict once at the top of the screen, with the count of
 * notes beside it, instead of repeating it inside the checks card.
 */
export const ExportChecks: FC<{
  gate: ExportGate;
  gateText(id: ExportGateItemId): string;
  /** The paper's own definition: its side words name their roles, not another paper's. */
  definition?: DocTypeDefinition | null;
  /** The gate's own rule for a case-detail blank that blocks, handed over so a button never opens an advisory. */
  blocksDetail?: DetailBlocker;
  selfChecked?: boolean;
  onRepair?: RepairCallback;
  onAddDemand?(): void;
  onOpenDemandParagraph?(): void;
  /** Opens a paragraph a notice wording warning names, in Draft. */
  onOpenParagraph?(sectionId: string, paragraphId: string): void;
  hideVerdict?: boolean;
  /** Leave the blocked rows out of the list, where the screen above already names each of them once. */
  hideBlocked?: boolean;
  notesCount?: number;
  /** Drafted sections nobody has approved yet, by key: one warning under the verdict, never a stop. */
  unapproved?: readonly string[];
  onOpenSection?(sectionId: string): void;
  /** Facts and dates the advocate has not confirmed: named under the verdict, never a stop. */
  unconfirmedFacts?: number;
  unconfirmedDates?: number;
  /** What still stands open: named first under the verdict, each a link. */
  openPoints?: readonly OpenPoint[];
  /** The notice time could not be checked: a warning under the verdict, never a stop. */
  noticeTimeWarning?: boolean;
  /** The open question a citation taken out left behind, and the link that opens it in the Questions panel. */
  openQuestionId?: string;
  onOpenQuestion?(questionId: string): void;
  /** True on the Check and download page: a check that passed is not listed there. */
  hidePassed?: boolean;
  /** Warning rows the screen above already names once, in its verdict or its layout note: never drawn twice. */
  alreadySaid?: readonly ExportGateItemId[];
}> = ({
  gate,
  gateText,
  definition,
  blocksDetail,
  selfChecked,
  onRepair,
  onAddDemand,
  onOpenDemandParagraph,
  onOpenParagraph,
  hideVerdict,
  hideBlocked,
  notesCount,
  unapproved,
  onOpenSection,
  unconfirmedFacts,
  unconfirmedDates,
  openPoints,
  noticeTimeWarning,
  openQuestionId,
  onOpenQuestion,
  hidePassed,
  alreadySaid,
}) => {
  const t = useT();
  const t2 = useS2T();
  const of = (status: ExportGateItem['status']): readonly ExportGateItem[] =>
    gate.items.filter((item) => item.status === status);
  const blocked = of('block');
  const warnings = of('warn').filter((item) => alreadySaid === undefined || !alreadySaid.includes(item.id));
  const empties = of('empty');
  const passed = of('pass');
  const notChecked = of('not_checked');
  const needing = [...(hideBlocked === true ? [] : blocked), ...warnings, ...empties];
  // The line belongs to a warning on the citations: a blocked row already says what holds the file back.
  const citationsWarns = gate.items.some((item) => item.id === 'citations' && item.status === 'warn');
  const selfCheckNote = selfChecked === true && citationsWarns ? t2('s2cite.export.self_checked') : undefined;

  return (
    <>
      {/* The verdict first: what the screen says before any row is read. Colour never carries it alone. */}
      {hideVerdict === true ? null : <ExportVerdict gate={gate} notesCount={notesCount} gateText={gateText} onRepair={onRepair}
        blocksDetail={blocksDetail} onAddDemand={onAddDemand}
        unapproved={unapproved} onOpenSection={onOpenSection}
        unconfirmedFacts={unconfirmedFacts} unconfirmedDates={unconfirmedDates} openPoints={openPoints}
        noticeTimeWarning={noticeTimeWarning} />}
      {needing.length === 0 ? null : (
        <ul style={listStyle} aria-label={t('export_panel.checks_label')}>
          {needing.map((item) => (
            <CheckRow key={item.id} item={item} sentence={gateText(item.id)} definition={definition}
              blocksDetail={blocksDetail}
              note={item.id === 'citations' ? selfCheckNote : undefined} onRepair={onRepair} onAddDemand={onAddDemand}
              onOpenParagraph={onOpenParagraph}
              onOpenDemandParagraph={onOpenDemandParagraph} openQuestionId={openQuestionId} onOpenQuestion={onOpenQuestion} />
          ))}
        </ul>
      )}
      {notChecked.length === 0 ? null : (
        <ul style={listStyle} aria-label={t('export_panel.checks_label')}>
          {notChecked.map((item) => (
            <CheckRow key={item.id} item={item} sentence="" definition={definition} />
          ))}
        </ul>
      )}
      {passed.length === 0 || hidePassed === true ? null : (
        <Fold
          title={t(passed.length === 1 ? 'stagesix_check.passed_fold_one' : 'stagesix_check.passed_fold_many',
            { count: String(passed.length) })}
          defaultOpen={false}
        >
          <ul style={listStyle} aria-label={t('export_panel.passed_label')}>
            {passed.map((item) => (
              <CheckRow key={item.id} item={item} sentence="" />
            ))}
          </ul>
        </Fold>
      )}
    </>
  );
};

/** The sentinel a paper list carries for the draft's own size: never one of the named sizes, never sent back out. */
export const OWN_SIZE = 'own_paper_size';
type PaperListValue = PaperSize | typeof OWN_SIZE;

/**
 * The paper control of both panels. A draft whose page values really print on a size of their own shows that size as
 * the chosen one, so the list never says A4 beside a file that is 203 by 330 mm; a named size still calls back with
 * the same value as before, and the own size is only a reading aid of the list.
 */
export const PaperField: FC<{
  id: string;
  label: string;
  value: PaperSize;
  options: readonly { value: PaperSize; label: string }[];
  customPaper?: { widthMm: number; heightMm: number } | null;
  disabled?: boolean;
  onPaperSize(paper: PaperSize): void;
}> = ({ id, label, value, options, customPaper, disabled, onPaperSize }) => {
  const t = useT();
  const own = customPaper ?? null;
  const chosen: PaperListValue = own === null ? value : OWN_SIZE;
  return (
    <div style={{ ...pageStyle, marginBottom: 12 }}>
      <label style={labelStyle} htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        style={controlStyle}
        value={chosen}
        disabled={disabled === true}
        onChange={(event) => {
          // The own size names what the file already prints on: it is not a choice the export can be changed to.
          if (event.target.value === OWN_SIZE) return;
          onPaperSize(event.target.value as PaperSize);
        }}
      >
        {own === null ? null : (
          <option value={OWN_SIZE}>
            {t('export_panel.own_paper', { width: String(own.widthMm), height: String(own.heightMm) })}
          </option>
        )}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
};

/**
 * The four per-document margins in inches beside the paper size, with a reset to the effective defaults (the page
 * settings laid over the court template, stored in mm). A value outside 0.25 to 3 inches (a comma may be the decimal separator) is named beside its field
 * and nothing is sent; when all four are usable the whole override leaves as one value, and values equal to the
 * defaults mean no override (null).
 */
const MARGIN_LABELS: Readonly<Record<MarginOverrideKey, string>> = {
  topIn: 'export_panel.margin_top', bottomIn: 'export_panel.margin_bottom',
  leftIn: 'export_panel.margin_left', rightIn: 'export_panel.margin_right',
};
const marginText = (value: MarginOverride): Record<MarginOverrideKey, string> => ({
  topIn: String(value.topIn), bottomIn: String(value.bottomIn), leftIn: String(value.leftIn), rightIn: String(value.rightIn),
});
const textAsOverride = (text: Record<MarginOverrideKey, string>): MarginOverride | null => {
  const out: Record<string, number> = {};
  for (const key of MARGIN_OVERRIDE_KEYS) {
    const parsed = parseMarginText(text[key]);
    if (parsed === null || marginRangeProblem(parsed) !== null) return null;
    out[key] = parsed;
  }
  return out as unknown as MarginOverride;
};
const sameMarginOverride = (a: MarginOverride, b: MarginOverride): boolean =>
  MARGIN_OVERRIDE_KEYS.every((key) => a[key] === b[key]);

export const MarginFields: FC<{
  value: MarginOverride | null;
  defaults: MarginOverride;
  disabled?: boolean;
  /** Stored sides outside 0.25 to 3 inches: named here, since the fields then show the court default. */
  outOfRange?: readonly number[];
  onMargins(next: MarginOverride | null): void;
}> = ({ value, defaults, disabled, outOfRange, onMargins }) => {
  const t = useT();
  const id = useId();
  const target = value ?? defaults;
  const external = JSON.stringify(target);
  const [local, setLocal] = useState<{ snapshot: string; text: Record<MarginOverrideKey, string> }>(() =>
    ({ snapshot: external, text: marginText(target) }));
  if (local.snapshot !== external) {
    // A change from outside (a reset, or the draft loading another margin): keep what was typed while it already
    // reads as the value that arrived, otherwise show the new value.
    const typed = textAsOverride(local.text);
    const same = typed !== null && sameMarginOverride(typed, target);
    setLocal({ snapshot: external, text: same ? local.text : marginText(target) });
  }
  const text = local.snapshot === external ? local.text : marginText(target);
  const problems = Object.fromEntries(MARGIN_OVERRIDE_KEYS.map((key) => {
    const parsed = parseMarginText(text[key]);
    return [key, parsed === null ? 'not_a_number' : marginRangeProblem(parsed)];
  })) as Record<MarginOverrideKey, string | null>;
  const allValid = MARGIN_OVERRIDE_KEYS.every((key) => problems[key] === null);

  const change = (key: MarginOverrideKey, nextText: string): void => {
    const next = { ...text, [key]: nextText };
    setLocal({ snapshot: local.snapshot, text: next });
    if (disabled === true) return;
    const parsed = textAsOverride(next);
    if (parsed === null) return;
    onMargins(sameMarginOverride(parsed, defaults) ? null : parsed);
  };

  const reset = (): void => {
    setLocal({ snapshot: external, text: marginText(defaults) });
    if (disabled !== true) onMargins(null);
  };

  const outside = outOfRange ?? [];
  const outsideIds = outside.map((_, index) => `${id}-outside-${index}`);

  return (
    <fieldset style={{ border: 'none', padding: 0, margin: '0 0 12px', minWidth: 0 }}>
      <legend style={{ ...labelStyle, padding: 0, marginBottom: 6 }}>{t('export_panel.margins')}</legend>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        {MARGIN_OVERRIDE_KEYS.map((key) => {
          const fieldId = `${id}-${key}`;
          const problemId = `${fieldId}-problem`;
          const bad = problems[key] !== null;
          const describedBy = [...(bad ? [problemId] : []), ...outsideIds].join(' ') || undefined;
          return (
            <div key={key} style={{ flex: '1 1 120px', minWidth: 0 }}>
              <label style={labelStyle} htmlFor={fieldId}>{t(MARGIN_LABELS[key])}</label>
              <input
                id={fieldId}
                style={controlStyle}
                type="text"
                inputMode="decimal"
                value={text[key]}
                disabled={disabled === true}
                aria-invalid={bad}
                aria-describedby={describedBy}
                onChange={(event) => { change(key, event.target.value); }}
              />
              {bad ? <p id={problemId} role="alert" style={{ margin: '4px 0 0', fontSize: 'var(--small-text, 13px)', color: 'var(--danger)' }}>
                {t('export_panel.margin_range')}
              </p> : null}
            </div>
          );
        })}
      </div>
      {allValid ? null : <p role="status" style={{ ...lineStyle, fontSize: 'var(--small-text, 13px)' }}>{t('export_panel.margin_range')}</p>}
      {(outOfRange ?? []).map((inches, index) => (
        <p key={`${index}-${inches}`} id={outsideIds[index]} role="status"
          style={{ ...lineStyle, fontSize: 'var(--small-text, 13px)' }}>
          {t('export_panel.margin_outside_range', { value: String(inches) })}
        </p>
      ))}
      <button type="button" style={{ ...buttonStyle, marginTop: 8 }} disabled={disabled === true} onClick={reset}>
        {t('export_panel.margin_reset')}
      </button>
    </fieldset>
  );
};

/**
 * The note stands on the warn ground with the alert triangle and --warn words, so a provisional layout reads as
 * something to check rather than as one more paragraph. It keeps the plain callout box, its own padding and its
 * 4 px warn stripe, with no negative margins, so it sits inside a padded card and a bare column alike.
 */
const layoutNoteStyle: CSSProperties = {
  boxSizing: 'border-box', maxWidth: '100%', overflowWrap: 'anywhere',
};

const layoutNoteHeadingStyle: CSSProperties = {
  display: 'flex', alignItems: 'flex-start', gap: 8, margin: '0 0 4px', maxWidth: 'none',
  color: 'var(--warn)', fontWeight: 600, overflowWrap: 'anywhere',
};

/**
 * The layout the file prints with when nobody has confirmed it: one sentence naming the layout and its revision. The
 * list of its settings stays in Settings, never on the check and download page.
 */
export const ExportLayoutNote: FC<{
  templateName: string;
  templateRevision: number;
}> = ({ templateName, templateRevision }) => {
  const t = useT();
  return (
    <div className="callout callout--warn" style={layoutNoteStyle}>
      <p style={layoutNoteHeadingStyle}>
        <span style={{ display: 'inline-flex', flex: '0 0 auto' }}>
          <Icon name="triangle-alert" size={18} />
        </span>
        <span>
          {t('export_panel.unconfirmed_sentence', {
            template_name: templateName,
            template_revision: String(templateRevision),
          })}
        </span>
      </p>
    </div>
  );
};

/**
 * The one next step of the panel, and the reason it is off in a line directly under it that the button points at, so a
 * reader who lands on the button hears why it cannot be pressed yet.
 */
export const DownloadAction: FC<{ canExport: boolean; busy: boolean; onExport(): void; fileName?: string;
  /** True when the next line already carries the one filled button of the screen: the panel's Download is then plain. */
  linePrimary?: boolean;
  /** What still stands open on the paper, in the verdict's own words: the button then asks once before downloading. */
  points?: readonly string[] }> = ({
  canExport, busy, onExport, fileName, linePrimary, points = [],
}) => {
  const t = useT();
  const reasonId = useId();
  const askId = useId();
  const [asked, setAsked] = useState(false);
  // The stops this screen draws are marked by ExportChecks itself; the first one that is shown (never one inside
  // [hidden]) is what the second button finds. A caller whose stop list lives in another file gets no button.
  const [stopThere, setStopThere] = useState(false);
  // What the live region says, with a count so that a second press on the same stop is a new text node and is read again.
  const [said, setSaid] = useState<{ text: string; n: number }>({ text: '', n: 0 });
  // The button is off while the file is made, and a browser then drops the keyboard focus to the page. It comes back
  // when the file is done only when it was lost because the button went off: the button itself had the keyboard, the
  // Check stage stayed in front the whole time and the advocate did not focus anything else in between.
  const button = useRef<HTMLButtonElement>(null);
  const restore = useRef(false);
  const firstShownStop = (): HTMLElement | null => {
    const scope: ParentNode = button.current?.closest('[role="tabpanel"]') ?? document;
    for (const el of scope.querySelectorAll<HTMLElement>('[data-export-stop]')) {
      if (el.closest('[hidden]') === null) return el;
    }
    return null;
  };
  useLayoutEffect(() => {
    // Whenever the second button is not drawn, what it said last is dropped, so it never comes back for another stop.
    if (canExport || busy) { setStopThere(false); setSaid((was) => (was.text === '' ? was : { text: '', n: was.n })); return; }
    const check = (): void => {
      const has = firstShownStop() !== null;
      setStopThere((was) => (was === has ? was : has));
    };
    check();
    if (typeof MutationObserver === 'undefined') return;
    const watcher = new MutationObserver(check);
    watcher.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    return () => { watcher.disconnect(); };
  }, [canExport, busy]);
  const showFirstStop = (): void => {
    const el = firstShownStop();
    if (el === null) { setSaid((was) => ({ text: '', n: was.n + 1 })); return; }
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center' });
    el.focus({ preventScroll: true });
    const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
    setSaid((was) => ({ text: t('export_panel.download_stops_first', { text }), n: was.n + 1 }));
  };
  useEffect(() => {
    if (busy) {
      if (!restore.current) return;
      const el = button.current;
      if (el === null || el.closest('[hidden]') !== null) { restore.current = false; return; }
      const cancel = (): void => { restore.current = false; };
      // Focusing any other control, even one left again before the file is done, gives up the keyboard for good.
      const onFocusIn = (event: FocusEvent): void => {
        if (event.target !== button.current) cancel();
      };
      document.addEventListener('focusin', onFocusIn, true);
      // The stage must stay in front: leaving it hidden, even for a moment, cancels the return.
      const watcher = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => {
        const now = button.current;
        if (now === null || now.closest('[hidden]') !== null) cancel();
      });
      watcher?.observe(document.documentElement, { attributes: true, attributeFilter: ['hidden'], subtree: true });
      return () => {
        document.removeEventListener('focusin', onFocusIn, true);
        watcher?.disconnect();
      };
    }
    if (!restore.current) return;
    restore.current = false;
    const el = button.current;
    if (el === null || el.disabled || el.closest('[hidden]') !== null) return;
    const active = document.activeElement;
    if (active === null || active === document.body) el.focus({ preventScroll: true });
  }, [busy]);
  const reason = busy
    ? t('export_panel.download_off_busy')
    : canExport ? null : t('export_panel.download_off_blocked');
  // A hard block stays a hard block: the button is off, and nothing here offers a way past it.
  const deliberate = canExport && points.length > 0;
  return (
    <>
      {deliberate ? (
        <button
          ref={button}
          type="button"
          className={linePrimary === true ? undefined : 'btn-primary'}
          style={{ ...buttonStyle, display: 'inline-flex', alignItems: 'center', gap: 6 }}
          disabled={busy}
          aria-busy={busy ? true : undefined}
          aria-expanded={asked}
          aria-controls={askId}
          onClick={(event) => { restore.current = document.activeElement === event.currentTarget; setAsked(true); }}
        >
          <Icon name="file-down" size={18} />
          {t('export_panel.download_anyway')}
        </button>
      ) : (
        <button
          ref={button}
          type="button"
          className={linePrimary === true ? undefined : 'btn-primary'}
          style={{ ...buttonStyle, display: 'inline-flex', alignItems: 'center', gap: 6 }}
          disabled={!canExport || busy}
          aria-busy={busy ? true : undefined}
          aria-describedby={reason === null ? undefined : reasonId}
          // One press, one file. The file is made before the second click of a double press arrives, so `busy` cannot
          // stop it: that click carries a count of 2 or more. A held Enter is dropped the same way; a new press works.
          onClick={(event) => {
            if (event.detail > 1) return;
            restore.current = document.activeElement === event.currentTarget;
            onExport();
          }}
          onKeyDown={(event) => { if (event.repeat && event.key === 'Enter') event.preventDefault(); }}
        >
          <Icon name="file-down" size={18} />
          {t('stagesix_check.download_button')}
        </button>
      )}
      {reason === null ? null : <p id={reasonId} style={{ ...lineStyle, marginTop: 6 }}>{reason}</p>}
      {canExport || busy || !stopThere ? null : (
        <>
          <button type="button" className="btn-quiet check-foot__stops" style={buttonStyle} onClick={showFirstStop}>
            {t('export_panel.download_stops_button')}
          </button>
          <div aria-live="polite" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)' }}>
            <span key={said.n}>{said.text}</span>
          </div>
        </>
      )}
      {deliberate && asked ? (
        <div id={askId} role="region" aria-label={t('export_panel.download_anyway_ask')}
          className="callout callout--warn" style={{ ...pageStyle, marginTop: 8, padding: 12 }}>
          <p style={{ ...lineStyle, fontWeight: 600 }}>{t('export_panel.download_anyway_points')}</p>
          <ul style={{ ...listStyle, marginBottom: 8 }}>
            {points.map((point) => <li key={point} style={lineStyle}>{point}</li>)}
          </ul>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" className="btn-primary" style={buttonStyle} disabled={busy}
              // One press, one file here too: the second click of a double press carries detail 2 and is dropped.
              onClick={(event) => { if (event.detail <= 1) { restore.current = true; setAsked(false); onExport(); } }}>
              {t('export_panel.download_anyway_yes')}
            </button>
            <button type="button" className="btn-quiet" style={buttonStyle} disabled={busy}
              onClick={() => { setAsked(false); }}>
              {t('export_panel.download_anyway_no')}
            </button>
          </div>
        </div>
      ) : null}
      {/* The file name goes with the button: 13 px, grey, quiet (Fable 2). */}
      {fileName === undefined || fileName === ''
        ? null
        : <p className="download-file-name" style={{ ...lineStyle, marginTop: 4, fontSize: 'var(--small-text, 13px)', color: 'var(--ink-soft)' }}>{fileName}</p>}
    </>
  );
};
