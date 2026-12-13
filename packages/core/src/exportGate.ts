// One place decides whether Download may fire. Blocking faults stop the export; advisories only warn.
import type { ExportGateFn } from './signatures45';
import type { AnnexureReport, ExportGate, ExportGateInput, ExportGateItem, ExportGateItemId } from './export';
import type { CaseDetails, DocumentId, InterviewKey, MatterBodyV1, Party, SectionId } from './matter';
import type { CourtTemplateV1 } from './courtFormat';
import type { CourtTemplate } from './template';
import { stripUnlisted } from './citations';
import { SECTION_CATALOGUE, numberingInput, revisionInForce } from './sections';
import { numberGroups } from './numbering';
import { buildMaskMapFromParties, findUnknownTokens } from './masking';
import { requiredSectionsFor, sectionHasText } from './buildDocument';

// The order the panel shows and the order blockedBy is reported in.
const ITEM_ORDER: readonly ExportGateItemId[] = ['citations', 'sworn_basis', 'revision_missing', 'annexures',
  'details_missing', 'sections_missing', 'format_unconfirmed', 'import_pending', 'registry_defects', 'template_invalid',
  'refs_missing', 'token_unknown'];
// A sworn statement must say where each paragraph's knowledge comes from.
const SWORN_SECTIONS: readonly SectionId[] = ['affidavit', 'verification', 'stay_affidavit'];
// The roles the cause title prints. Every other role is left out of it, and the gate says how many there are.
const PRINTED_ROLES: readonly MatterBodyV1['parties'][number]['role'][] =
  ['petitioner', 'respondent', 'proforma_respondent'];

// The sections of one document kind, in catalogue order: what this file may print and what its pointers must resolve.
const sectionsOf = (document: DocumentId): SectionId[] =>
  SECTION_CATALOGUE.filter((spec) => spec.document === document).map((spec) => spec.id);

// The section's own name, from the catalogue: a fixed phrase, never a value from the matter.
const titleOf = (sectionId: SectionId): string =>
  SECTION_CATALOGUE.find((spec) => spec.id === sectionId)?.title ?? 'Section';

// The register order every reader uses: the mask map numbers the parties in it and the parts print them in it.
const byRegisterOrder = (a: Party, b: Party): number =>
  a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// Ids of the current-revision paragraphs that swear to something without a stated basis. Older revisions are kept
// for history only and never reach the file, so they do not count. The revision is the one revisionInForce names.
function swornWithoutBasis(m: MatterBodyV1): string[] {
  const ids: string[] = [];
  for (const sectionId of SWORN_SECTIONS) {
    const current = revisionInForce(m.sections[sectionId]);
    if (current === null) continue;
    for (const paragraph of current.paragraphs) if (paragraph.basis === null) ids.push(paragraph.id);
  }
  return ids;
}

// Every draft whose pointer names no stored revision, whichever document it belongs to: the screen, the checks and
// the export read one rule, so a pointer that resolves to nothing is reported and never papered over with an older
// text. Detail holds section ids only.
function brokenRevisions(m: MatterBodyV1): string[] {
  const ids: string[] = [];
  for (const [key, draft] of Object.entries(m.sections)) {
    if (draft === undefined || draft.revisions.length === 0) continue;
    if (revisionInForce(draft) === null) ids.push(key);
  }
  return ids;
}

// The required sections of this document that hold no text yet. A pointer that names no revision is the other item's
// business, so it is not counted as missing text here.
function sectionsWithoutText(m: MatterBodyV1, document: DocumentId): SectionId[] {
  return requiredSectionsFor(document).filter((sectionId) => {
    const draft = m.sections[sectionId];
    if (draft !== undefined && draft.revisions.length > 0 && revisionInForce(draft) === null) return false;
    return !sectionHasText(m, sectionId);
  });
}

// ---- what this document really prints -----------------------------------------------------------
// One piece of the matter's own text that this file prints, with the place the advocate can find it at. The place is
// a short fixed phrase and a row or paragraph number: never a value from the matter and never a name.
interface PrintedText { readonly place: string; readonly section: string; readonly text: string }

// A line break inside one paragraph is one space for this check only: a citation broken over two lines is still the
// same citation to a reader. Neither the stored text nor the printed text changes here, and stripUnlisted keeps its
// own rule that text across a line break is never removed.
const joinedLines = (text: string): string => text.replace(/[ \t\u00A0]*(?:\r\n|\r|\n)[ \t\u00A0]*/g, ' ');

// A cross-reference marker, exactly the form the export resolves.
const PARA_REF = /\{\{para:([A-Za-z0-9_-]+)\}\}/g;
const refIdsIn = (text: string): string[] => [...text.matchAll(PARA_REF)].flatMap((match) => (match[1] === undefined ? [] : [match[1]]));

// The answers a part prints in the advocate's own words.
const PRINTED_ANSWERS: readonly { key: InterviewKey; place: string; section: string }[] = [
  { key: 'earlier_proceedings', place: 'Earlier proceedings, written answer', section: 'Earlier proceedings' },
  { key: 'maintainability_alternative_remedy', place: 'Alternative remedy, written answer', section: 'Alternative remedy' },
];

// True when the matter holds no deponent detail, so the verification prints the deponent party's name instead.
const deponentFromRegister = (typed: CaseDetails): boolean =>
  typed.deponent === undefined || typed.deponent === null;

// The texts of the matter this file really prints, in the order the file prints them. Facts, the bare facts, the
// impugned order, the relief, the questions and the sections of the other document are never printed here, so a
// citation in one of them is no reason to stop a download.
function printedTexts(m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null): PrintedText[] {
  const out: PrintedText[] = [];
  // A component the template leaves out is not printed; a template that does not carry the flags prints it.
  const prints = (component: boolean | undefined): boolean => component !== false;
  const typed: CaseDetails = m.caseDetails ?? {};

  // The index lists one row per annexure: its label and its description.
  if (document === 'petition' && prints(template?.components?.index)) {
    m.annexures.forEach((annexure, at) => {
      const place = `Annexure list, row ${String(at + 1)}`;
      for (const text of [annexure.label, annexure.description]) {
        if (typeof text === 'string' && text.trim() !== '') out.push({ place, section: 'Annexure list', text });
      }
    });
  }

  // The cause title, the stay title, the advocate block and the verification block print the case details.
  for (const { field, label } of DETAIL_LABELS) {
    const value = typed[field];
    if (typeof value === 'string' && value.trim() !== '') {
      out.push({ place: `Case details, ${label}`, section: 'Case details', text: value });
    }
  }

  // A party's name prints in the cause title and the memo of parties; the deponent's name prints in the verification
  // when no deponent detail was typed. An alias and a description are never printed.
  const register = [...m.parties].sort(byRegisterOrder);
  register.forEach((party, at) => {
    const here = (document === 'petition' && PRINTED_ROLES.includes(party.role))
      || (party.role === 'deponent' && deponentFromRegister(typed));
    if (here && party.name.trim() !== '') {
      out.push({ place: `Party register, row ${String(at + 1)}, name`, section: 'Party register', text: party.name });
    }
  });

  // The list of dates prints one row per chronology entry: its date, its event and the annexure it names.
  if (document === 'petition' && prints(template?.components?.listOfDates)) {
    m.chronology.forEach((entry, at) => {
      const place = `List of dates, row ${String(at + 1)}`;
      const label = m.annexures.find((annexure) => annexure.id === entry.annexureId)?.label ?? '';
      for (const text of [entry.dateText, entry.event, label]) {
        if (typeof text === 'string' && text.trim() !== '') out.push({ place, section: 'List of dates', text });
      }
    });
  }

  // The paragraphs in force of this document's own sections.
  for (const sectionId of sectionsOf(document)) {
    const revision = revisionInForce(m.sections[sectionId]);
    if (revision === null) continue;
    revision.paragraphs.forEach((paragraph, at) => {
      if (paragraph.text.trim() === '') return;
      out.push({ place: `${titleOf(sectionId)}, paragraph ${String(at + 1)}`, section: titleOf(sectionId), text: paragraph.text });
    });
  }

  // The declaration on earlier proceedings prints the references the advocate listed, one to a line.
  if (document === 'petition' && m.earlierProceedingRefs.length > 0) {
    m.earlierProceedingRefs.forEach((ref, at) => {
      if (ref.trim() !== '') out.push({ place: `Earlier proceedings, row ${String(at + 1)}`, section: 'Earlier proceedings', text: ref });
    });
  }

  // The two written answers a part prints, when the part prints at all.
  if (document === 'petition') {
    for (const answer of PRINTED_ANSWERS) {
      if (answer.key === 'earlier_proceedings' && m.earlierProceedingRefs.length === 0) continue;
      for (const given of m.interview) {
        if (given.key === answer.key && !given.notApplicable && given.answer.trim() !== '') {
          out.push({ place: answer.place, section: answer.section, text: given.answer });
        }
      }
    }
  }

  return out;
}

// Where a citation the list does not back stands, in the words of the panel: a plain citation or a listed one left as
// plain text both count, because nobody can confirm a citation from a marker that is not there. The file must not
// depend on the citation screen being open. Places only, each once, in document order.
function unlistedPlaces(m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null): string[] {
  const list = m.authorities.map((entry) => entry.authority);
  const places: string[] = [];
  for (const printed of printedTexts(m, document, template)) {
    const gate = stripUnlisted(joinedLines(printed.text), list, m.earlierProceedingRefs);
    if (gate.blocking > 0 && !places.includes(printed.place)) places.push(printed.place);
  }
  return places;
}

// The paragraph labels the file prints for a cross-reference, computed by the same numbering the screen uses. A
// template with no numbering rules numbers nothing, so every reference is reported, which is what it prints.
function labelsFor(m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null): ReadonlyMap<string, string> | null {
  if (template === null) return null;
  const rules = template.numbering;
  const numbering = (rules === undefined || rules === null) ? {} : rules;
  const groups = numberingInput(m, document, { numbering } as CourtTemplate);
  return new Map(numberGroups(groups).map((entry) => [entry.id, entry.label]));
}

// A reference that will print as a blank line: one to a paragraph of the other document, to a paragraph whose section
// the template does not number, or to a paragraph that is gone. Said before the download, one line per section, and
// never blocking: which paragraph is meant is the lawyer's question, not the app's.
function missingReferences(m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null): string[] {
  const labels = labelsFor(m, document, template);
  if (labels === null) return [];
  const counts = new Map<string, number>();
  for (const printed of printedTexts(m, document, template)) {
    for (const id of refIdsIn(printed.text)) {
      if (labels.has(id)) continue;
      counts.set(printed.section, (counts.get(printed.section) ?? 0) + 1);
    }
  }
  return [...counts].map(([section, count]) =>
    `${section}: ${String(count)} ${count === 1 ? 'reference' : 'references'}`);
}

// Places where a party token stands that no party of the register explains: the register builds the same tokens the
// masker does, so a token it does not hold is a name missing from the cause title where that token will print.
function unknownTokenPlaces(m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null): string[] {
  const map = buildMaskMapFromParties(m.parties);
  const places: string[] = [];
  for (const printed of printedTexts(m, document, template)) {
    if (findUnknownTokens(printed.text, map).length > 0 && !places.includes(printed.place)) places.push(printed.place);
  }
  return places;
}

// An annexure is settled when it is attached and the report found no other gap. Detail names annexure ids only.
function annexureGaps(report: AnnexureReport): { gap: boolean; detail: string[] } {
  const detail: string[] = [];
  for (const item of report.items) {
    if (item.status !== 'attached' && item.annexureId !== null) detail.push(item.annexureId);
  }
  const gap = !report.complete || report.items.some((item) => item.status !== 'attached');
  return { gap, detail };
}

// The case details the court file prints, in the order the Entry form asks for them. The label is a short fixed
// phrase: never a value from the matter, and never a name.
const DETAIL_LABELS: readonly { field: keyof NonNullable<MatterBodyV1['caseDetails']>; label: string }[] = [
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

// What the file will print as a blank: a detail left empty, a side the cause title has no party for, and how many
// parties have a role the cause title does not print. The count is a number; no name is ever listed.
function detailGaps(m: MatterBodyV1): string[] {
  const typed = m.caseDetails ?? {};
  const detail: string[] = [];
  for (const { field, label } of DETAIL_LABELS) {
    const value = typed[field];
    if (typeof value !== 'string' || value.trim() === '') detail.push(label);
  }
  const named = (role: MatterBodyV1['parties'][number]['role']): boolean =>
    m.parties.some((party) => party.role === role && party.name.trim() !== '');
  if (!named('petitioner')) detail.push('petitioner');
  if (!named('respondent')) detail.push('respondent');
  const unprinted = m.parties.filter((party) => !PRINTED_ROLES.includes(party.role)).length;
  if (unprinted > 0) detail.push(`${String(unprinted)} ${unprinted === 1 ? 'party' : 'parties'} whose role is not printed`);
  return detail;
}

export const exportGate: ExportGateFn = (input: ExportGateInput): ExportGate => {
  const document = input.documentId ?? 'petition';
  const sworn = swornWithoutBasis(input.matter);
  const broken = brokenRevisions(input.matter);
  const unstored = sectionsWithoutText(input.matter, document);
  // The matter's own printed text is checked here as well as on the citation screen, so the block never depends on a
  // screen. The detail says where each citation stands, in the words the panel shows.
  const citations = unlistedPlaces(input.matter, document, input.template);
  const annexures = annexureGaps(input.annexures);
  const details = detailGaps(input.matter);
  const refs = missingReferences(input.matter, document, input.template);
  const tokens = unknownTokenPlaces(input.matter, document, input.template);
  const state: Record<ExportGateItemId, { status: ExportGateItem['status']; detail: readonly string[] }> = {
    citations: { status: input.citationGate.allowed && citations.length === 0 ? 'pass' : 'block', detail: citations },
    sworn_basis: { status: sworn.length > 0 ? 'block' : 'pass', detail: sworn },
    revision_missing: { status: broken.length > 0 ? 'block' : 'pass', detail: broken },
    annexures: { status: annexures.gap ? 'warn' : 'pass', detail: annexures.detail },
    // Advisories only: a blank detail is printed as a line to fill in by hand, so nothing here blocks the file.
    details_missing: { status: details.length > 0 ? 'warn' : 'pass', detail: details },
    // What is missing is said before the download: the file can still be written, it just says so.
    sections_missing: { status: unstored.length > 0 ? 'warn' : 'pass', detail: unstored },
    format_unconfirmed: { status: input.unconfirmed.length > 0 ? 'warn' : 'pass', detail: [...input.unconfirmed] },
    import_pending: { status: input.importPending ? 'block' : 'pass', detail: [] },
    registry_defects: { status: input.defects.length > 0 ? 'warn' : 'pass',
      detail: input.defects.map((check) => check.id) },
    template_invalid: { status: input.template === null ? 'block' : 'pass', detail: [] },
    // A reference that will print as a blank line: the advocate hears about it before the file is written, and it
    // never stops the file.
    refs_missing: { status: refs.length > 0 ? 'warn' : 'pass', detail: refs },
    // A party token no party of the register explains means a name is missing where it prints, so this blocks.
    token_unknown: { status: tokens.length > 0 ? 'block' : 'pass', detail: tokens },
  };
  const items: ExportGateItem[] = ITEM_ORDER.map((id) => ({ id, status: state[id].status, detail: state[id].detail }));
  const blockedBy = items.filter((item) => item.status === 'block').map((item) => item.id);
  return { canExport: blockedBy.length === 0, items, blockedBy };
};
