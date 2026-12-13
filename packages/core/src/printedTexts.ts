// The texts of the matter that one document really prints, with the place each can be found at. One list for every
// reader: the download gate (citations, names, references) and the annexure numbering both read it.
import type { CaseDetails, DocumentId, InterviewKey, MatterBodyV1, Party, SectionId } from './matter';
import type { CourtTemplateV1 } from './courtFormat';
import { SECTION_CATALOGUE, revisionInForce } from './sections';

// The roles the cause title prints. Every other role is left out of it, and the gate says how many there are.
export const PRINTED_ROLES: readonly MatterBodyV1['parties'][number]['role'][] =
  ['petitioner', 'respondent', 'proforma_respondent'];

// The sections of one document kind, in catalogue order: what this file may print and what its pointers must resolve.
export const sectionsOf = (document: DocumentId): SectionId[] =>
  SECTION_CATALOGUE.filter((spec) => spec.document === document).map((spec) => spec.id);

// The section's own name, from the catalogue: a fixed phrase, never a value from the matter.
export const titleOf = (sectionId: SectionId): string =>
  SECTION_CATALOGUE.find((spec) => spec.id === sectionId)?.title ?? 'Section';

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
export interface PrintedText { readonly place: string; readonly section: string; readonly text: string;
  readonly sectionId: string; readonly itemId: string }

// The answers a part prints in the advocate's own words.
const PRINTED_ANSWERS: readonly { key: InterviewKey; place: string; section: string }[] = [
  { key: 'earlier_proceedings', place: 'Earlier proceedings, written answer', section: 'Earlier proceedings' },
  { key: 'maintainability_alternative_remedy', place: 'Alternative remedy, written answer', section: 'Alternative remedy' },
];

// True when the matter holds no deponent detail, so the verification prints the deponent party's name instead. An empty
// detail counts as none, exactly as the part that prints it reads it.
const deponentFromRegister = (typed: CaseDetails): boolean =>
  typeof typed.deponent !== 'string' || typed.deponent.trim() === '';

// True when the template's own stay title asks for the names of the parties.
const stayTitleNamesParties = (template: CourtTemplateV1 | null): boolean =>
  /\{\{\s*(?:petitioners|respondents)\s*\}\}/.test(JSON.stringify(template?.parts?.stayTitle ?? null));

// The texts of the matter this file really prints, in the order the file prints them. Facts, the bare facts, the
// impugned order, the relief, the questions and the sections of the other document are never printed here, so a
// citation in one of them is no reason to stop a download.
export function printedTexts(m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null): PrintedText[] {
  const out: PrintedText[] = [];
  // A component the template leaves out is not printed; a template that does not carry the flags prints it.
  const prints = (component: boolean | undefined): boolean => component !== false;
  const typed: CaseDetails = m.caseDetails ?? {};

  // The index lists one row per annexure: its label, its description and, where the template has the column, its date.
  if (document === 'petition' && prints(template?.components?.index)) {
    m.annexures.forEach((annexure, at) => {
      const place = `Annexure list, row ${String(at + 1)}`;
      for (const text of [annexure.label, annexure.description, annexure.date]) {
        if (typeof text === 'string' && text.trim() !== '') out.push({ place, section: 'Annexure list', text, sectionId: 'index', itemId: annexure.id });
      }
    });
  }

  // The cause title, the stay title, the advocate block and the verification block print the case details.
  for (const { field, label } of DETAIL_LABELS) {
    const value = typed[field];
    if (typeof value === 'string' && value.trim() !== '') {
      out.push({ place: `Case details, ${label}`, section: 'Case details', text: value, sectionId: 'cause_title', itemId: field });
    }
  }

  // A party's name prints in the cause title and the memo of parties; the deponent's name prints in the verification
  // when no deponent detail was typed. An alias and a description are never printed.
  const register = [...m.parties].sort(byRegisterOrder);
  register.forEach((party, at) => {
    const here = ((document === 'petition' || stayTitleNamesParties(template)) && PRINTED_ROLES.includes(party.role))
      || (party.role === 'deponent' && deponentFromRegister(typed));
    if (here && party.name.trim() !== '') {
      out.push({ place: `Party register, row ${String(at + 1)}, name`, section: 'Party register', text: party.name, sectionId: 'cause_title', itemId: party.id });
    }
  });

  // The list of dates prints one row per chronology entry: its date, its event and the annexure it names.
  if (document === 'petition' && prints(template?.components?.listOfDates)) {
    m.chronology.forEach((entry, at) => {
      const place = `List of dates, row ${String(at + 1)}`;
      const label = m.annexures.find((annexure) => annexure.id === entry.annexureId)?.label ?? '';
      for (const text of [entry.dateText, entry.event, label]) {
        if (typeof text === 'string' && text.trim() !== '') out.push({ place, section: 'List of dates', text, sectionId: 'list_of_dates', itemId: entry.id });
      }
    });
  }

  // The paragraphs in force of this document's own sections.
  for (const sectionId of sectionsOf(document)) {
    const revision = revisionInForce(m.sections[sectionId]);
    if (revision === null) continue;
    revision.paragraphs.forEach((paragraph, at) => {
      if (paragraph.text.trim() === '') return;
      out.push({ place: `${titleOf(sectionId)}, paragraph ${String(at + 1)}`, section: titleOf(sectionId), text: paragraph.text,
        sectionId, itemId: paragraph.id });
    });
  }

  // The declaration on earlier proceedings prints the references the advocate listed, one to a line.
  if (document === 'petition' && m.earlierProceedingRefs.length > 0) {
    m.earlierProceedingRefs.forEach((ref, at) => {
      if (ref.trim() !== '') out.push({ place: `Earlier proceedings, row ${String(at + 1)}`, section: 'Earlier proceedings', text: ref,
        sectionId: 'earlier_proceedings', itemId: `ref-${String(at + 1)}` });
    });
  }

  // The two written answers a part prints, when the part prints at all.
  if (document === 'petition') {
    for (const answer of PRINTED_ANSWERS) {
      if (answer.key === 'earlier_proceedings' && m.earlierProceedingRefs.length === 0) continue;
      for (const given of m.interview) {
        if (given.key === answer.key && !given.notApplicable && given.answer.trim() !== '') {
          out.push({ place: answer.place, section: answer.section, text: given.answer,
            sectionId: answer.key === 'earlier_proceedings' ? 'earlier_proceedings' : 'alternative_remedy', itemId: given.key });
        }
      }
    }
  }

  return out;
}
