// The texts of the matter that one document really prints, with the place each can be found at. One list for every
// reader: the download gate (citations, names, references) and the annexure numbering both read it.
import type { CaseDetails, DocumentId, InterviewKey, MatterBodyV1, Party, SectionId } from './matter';
import type { BlockSpec, CourtTemplateV1, IndexColumnKey } from './courtFormat';
import { revisionInForce } from './sections';
import type { ResolvedSlot } from './doctype';
import { resolveSlots } from './doctypeRegistry';
import { definitionFor, printsIndex } from './buildDocument';
import { deponentEntry, deponentOnRegister, earlierPetitionStatement } from './filingChoices';
import { listsAnnexures } from './indexPlan';

// The roles the cause title prints. Every other role is left out of it, and the gate says how many there are.
export const PRINTED_ROLES: readonly MatterBodyV1['parties'][number]['role'][] =
  ['petitioner', 'respondent', 'proforma_respondent'];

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
export interface PrintedText { readonly place: string; readonly section: string; readonly text: string;
  readonly sectionId: string; readonly itemId: string; readonly checked: boolean }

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
  typeof typed.deponent !== 'string' || typed.deponent.trim() === '';

// True when one of the template's own block lines holds a placeholder. The block is read as data, never as wording.
export const holdsPlaceholder = (block: BlockSpec | undefined, name: string): boolean =>
  (block?.lines ?? []).some((line) => new RegExp(`\\{\\{\\s*${name}\\s*\\}\\}`).test(line));

// The 1-based line of the block that holds a placeholder, or null when the block holds none: the place a reader names
// is a fixed phrase and a number, never a value from the matter.
const lineOfPlaceholder = (block: BlockSpec | undefined, name: string): number | null => {
  const at = (block?.lines ?? []).findIndex((line) => new RegExp(`\\{\\{\\s*${name}\\s*\\}\\}`).test(line));
  return at < 0 ? null : at + 1;
};

// True when the template's own stay title asks for the names of the parties, one side at a time or both at once.
const stayTitleNamesParties = (template: CourtTemplateV1 | null): boolean =>
  ['petitioners', 'respondents', 'parties'].some((name) => holdsPlaceholder(template?.parts?.stayTitle, name));

// The deponent's particulars, each with the template placeholder that prints it and the words the place names it by.
const DEPONENT_PARTICULARS: readonly { placeholder: string; field: 'age' | 'parentage' | 'address'; label: string }[] = [
  { placeholder: 'deponent_age', field: 'age', label: 'deponent age' },
  { placeholder: 'deponent_parentage', field: 'parentage', label: 'deponent parentage' },
  { placeholder: 'deponent_address', field: 'address', label: 'deponent address' },
];

// The name the file prints for the deponent: the detail the advocate typed, else the first party with the role
// 'deponent' in register order, exactly as the export fills it.
const printedDeponentName = (typed: CaseDetails, register: readonly Party[]): string | null =>
  deponentFromRegister(typed) ? deponentOnRegister({ parties: [...register] })?.name ?? null : typed.deponent ?? null;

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

  // The index lists one row per annexure: its label, its description and, where the template has the column, its date.
  // The file prints that page only where the type's own filing order holds an index part (printsIndex, buildDocument.ts),
  // so the rows are read here under the same answer: what the gate reads and what the file prints are one list.
  if (printsIndex(definition, template) && listsAnnexures(document)) {
    // The columns are the writer's own, so a field the index does not print is not read.
    const fields = fieldsOfColumns(template?.index?.columns, INDEX_COLUMN_FIELD, ['label', 'description', 'date'] as const);
    m.annexures.forEach((annexure, at) => {
      const place = `Annexure list, row ${String(at + 1)}`;
      for (const field of fields) {
        // A serial and a page are numbers the file makes, not text of the matter: they print nothing of it.
        const text = field === 'label' ? annexure.label : field === 'description' ? annexure.description
          : field === 'date' ? annexure.date : '';
        if (typeof text === 'string' && text.trim() !== '') out.push({ place, section: 'Annexure list', text, sectionId: 'index', itemId: annexure.id, checked: false });
      }
    });
  }

  // The cause title, the stay title, the advocate block and the verification block print the case details.
  for (const { field, label } of DETAIL_LABELS) {
    const value = typed[field];
    if (typeof value === 'string' && value.trim() !== '') {
      out.push({ place: `Case details, ${label}`, section: 'Case details', text: value, sectionId: 'cause_title', itemId: field, checked: false });
    }
  }

  // The stay application's own number prints in the stay title alone, and only when the template's title asks for it by
  // name. The petition never prints it, so a number there is no reason to stop either download.
  if (holdsPart('stay_title')) {
    const at = lineOfPlaceholder(template?.parts?.stayTitle, 'application_number');
    const number = typed.applicationNumber;
    if (at !== null && typeof number === 'string' && number.trim() !== '') {
      out.push({ place: `Stay title, line ${String(at)}, application number`, section: 'Stay title', text: number,
        sectionId: 'stay_title', itemId: 'application_number', checked: false });
    }
  }

  // A party's name prints in the cause title and the memo of parties; the deponent's name prints in the verification
  // when no deponent detail was typed. An alias and a description are never printed.
  const register = [...m.parties].sort(byRegisterOrder);
  register.forEach((party, at) => {
    const here = ((holdsPart('cause_title', 'memo_of_parties') || stayTitleNamesParties(template)) && PRINTED_ROLES.includes(party.role))
      || (party.role === 'deponent' && deponentFromRegister(typed));
    if (here && party.name.trim() !== '') {
      out.push({ place: `Party register, row ${String(at + 1)}, name`, section: 'Party register', text: party.name, sectionId: 'cause_title', itemId: party.id, checked: false });
    }
  });

  // The deponent's particulars print in the affidavit's opening line, in both files, and one at a time: only where the
  // template's own line holds that placeholder. The entry is the one the filing choice names for the deponent the file
  // prints, so a party who is not the deponent never prints them, and a particular the register does not hold prints
  // as the blank (parts.BLANK_DETAIL), never another's.
  const deponent = deponentEntry(m, printedDeponentName(typed, register));
  const swears = sectionsOf(document).some((id) => id === 'affidavit' || id === 'stay_affidavit');
  if (deponent !== null && swears) {
    for (const { placeholder, field, label } of DEPONENT_PARTICULARS) {
      const at = lineOfPlaceholder(template?.parts?.affidavitOpening, placeholder);
      const text = deponent[field];
      if (at === null || typeof text !== 'string' || text.trim() === '') continue;
      out.push({ place: `Affidavit opening, line ${String(at)}, ${label}`, section: 'Affidavit', text,
        sectionId: 'affidavit', itemId: placeholder, checked: false });
    }
  }

  // The list of dates prints one row per chronology entry: its date, its event and the annexure it names, each one only
  // where the template has the column for it. A citation in a field no column prints reaches no page and stops nothing.
  if (holds('list_of_dates') && prints(template?.components?.listOfDates)) {
    const fields = fieldsOfColumns(template?.listOfDates?.columns, CHRONOLOGY_COLUMN_FIELD, ['dateText', 'event', 'annexure'] as const);
    m.chronology.forEach((entry, at) => {
      const place = `List of dates, row ${String(at + 1)}`;
      const label = m.annexures.find((annexure) => annexure.id === entry.annexureId)?.label ?? '';
      for (const field of fields) {
        // A serial and a page are numbers the file makes, not text of the matter: they print nothing of it.
        const text = field === 'dateText' ? entry.dateText : field === 'event' ? entry.event
          : field === 'annexure' ? label : '';
        if (typeof text === 'string' && text.trim() !== '') out.push({ place, section: 'List of dates', text, sectionId: 'list_of_dates', itemId: entry.id, checked: false });
      }
    });
  }

  // The paragraphs in force of this document's own sections.
  for (const sectionId of sectionsOf(document)) {
    const revision = revisionInForce(m.sections[sectionId]);
    if (revision === null) continue;
    revision.paragraphs.forEach((paragraph, at) => {
      if (paragraph.text.trim() === '') return;
      out.push({ place: `${titleOf(document, sectionId)}, paragraph ${String(at + 1)}`, section: titleOf(document, sectionId), text: paragraph.text,
        sectionId, itemId: paragraph.id, checked: true });
    });
  }

  // The declaration on an earlier petition prints the references the advocate listed, one to a line, and the written
  // answer, and only where the writer prints it: one rule for both (filingChoices.earlierPetitionStatement).
  const declaresEarlier = holds('earlier_proceedings') && earlierPetitionStatement(m) === 'filed';
  if (declaresEarlier) {
    m.earlierProceedingRefs.forEach((ref, at) => {
      if (ref.trim() !== '') out.push({ place: `Earlier proceedings, row ${String(at + 1)}`, section: 'Earlier proceedings', text: ref,
        sectionId: 'earlier_proceedings', itemId: `ref-${String(at + 1)}`, checked: false });
    });
  }

  // The two written answers a part prints, when the part prints at all.
  for (const answer of PRINTED_ANSWERS) {
    if (holds(answer.slot)) {
      if (answer.key === 'earlier_proceedings' && !declaresEarlier) continue;
      for (const given of m.interview) {
        if (given.key === answer.key && !given.notApplicable && given.answer.trim() !== '') {
          out.push({ place: answer.place, section: answer.section, text: given.answer,
            sectionId: answer.key === 'earlier_proceedings' ? 'earlier_proceedings' : 'alternative_remedy', itemId: given.key, checked: false });
        }
      }
    }
  }

  return out;
}
