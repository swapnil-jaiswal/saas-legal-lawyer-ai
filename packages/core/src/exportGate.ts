// One place decides whether Download may fire. Blocking faults stop the export; advisories only warn.
import type { ExportGateFn } from './signatures45';
import type { AnnexureReport, ExportGate, ExportGateInput, ExportGateItem, ExportGateItemId } from './export';
import type { DocumentId, MatterBodyV1, SectionId } from './matter';
import { stripUnlisted } from './citations';
import { SECTION_CATALOGUE, revisionInForce } from './sections';
import { requiredSectionsFor, sectionHasText } from './buildDocument';

// The order the panel shows and the order blockedBy is reported in.
const ITEM_ORDER: readonly ExportGateItemId[] = ['citations', 'sworn_basis', 'revision_missing', 'annexures',
  'details_missing', 'sections_missing', 'format_unconfirmed', 'import_pending', 'registry_defects', 'template_invalid'];
// A sworn statement must say where each paragraph's knowledge comes from.
const SWORN_SECTIONS: readonly SectionId[] = ['affidavit', 'verification', 'stay_affidavit'];
// The roles the cause title prints. Every other role is left out of it, and the gate says how many there are.
const PRINTED_ROLES: readonly MatterBodyV1['parties'][number]['role'][] =
  ['petitioner', 'respondent', 'proforma_respondent'];

// The sections of one document kind, in catalogue order: what this file may print and what its pointers must resolve.
const sectionsOf = (document: DocumentId): SectionId[] =>
  SECTION_CATALOGUE.filter((spec) => spec.document === document).map((spec) => spec.id);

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

// Paragraphs in force that carry a citation nobody on the list backs: a plain-text citation counts too, because
// nobody can confirm it from a marker that is not there. The file must not depend on the citation screen being open.
function unlistedCitations(m: MatterBodyV1, document: DocumentId): string[] {
  const list = m.authorities.map((entry) => entry.authority);
  const ids: string[] = [];
  for (const sectionId of sectionsOf(document)) {
    const revision = revisionInForce(m.sections[sectionId]);
    if (revision === null) continue;
    for (const paragraph of revision.paragraphs) {
      if (stripUnlisted(paragraph.text, list, m.earlierProceedingRefs).blocking > 0) ids.push(paragraph.id);
    }
  }
  return ids;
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
  // The matter's own text is checked here as well as on the citation screen, so the block never depends on a screen.
  const unlisted = unlistedCitations(input.matter, document);
  const citations = [...input.citationGate.blocking.map((item) => item.key), ...unlisted];
  const annexures = annexureGaps(input.annexures);
  const details = detailGaps(input.matter);
  const state: Record<ExportGateItemId, { status: ExportGateItem['status']; detail: readonly string[] }> = {
    citations: { status: input.citationGate.allowed && unlisted.length === 0 ? 'pass' : 'block', detail: citations },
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
  };
  const items: ExportGateItem[] = ITEM_ORDER.map((id) => ({ id, status: state[id].status, detail: state[id].detail }));
  const blockedBy = items.filter((item) => item.status === 'block').map((item) => item.id);
  return { canExport: blockedBy.length === 0, items, blockedBy };
};
