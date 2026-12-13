// One place decides whether Download may fire. Blocking faults stop the export; advisories only warn.
import type { ExportGateFn } from './signatures45';
import type { AnnexureReport, ExportGate, ExportGateInput, ExportGateItem, ExportGateItemId } from './export';
import type { DocumentId, MatterBodyV1, SectionId } from './matter';
import type { CourtTemplateV1 } from './courtFormat';
import { stripUnlisted, CITE_MARKER_SOURCE } from './citations';
import { SWORN_SECTIONS, revisionInForce } from './sections';
import { paragraphLabels } from './paragraphLabels';
import { findPrintedTokens } from './masking';
import { leftoverPlaceholders } from './exportRefs';
import type { PlaceholderKind } from './exportRefs';
import { definitionFor, printsListOfDates, requiredSectionsFor, sectionHasText } from './buildDocument';
import { DETAIL_LABELS, PRINTED_ROLES, asRead, holdsPlaceholder, holdsWrittenDate, printedTexts, readings,
  unconfirmedChronology } from './printedTexts';
import { isIsoDate } from './drafts';
import { realParties } from './hiddenWords';

// The order the panel shows and the order blockedBy is reported in.
const ITEM_ORDER: readonly ExportGateItemId[] = ['citations', 'sworn_basis', 'revision_missing', 'annexures',
  'details_missing', 'sections_missing', 'dates_unconfirmed', 'dates_not_printed', 'format_unconfirmed', 'import_pending',
  'registry_defects', 'doctype_unknown', 'template_invalid', 'refs_missing', 'token_unknown', 'placeholder_left'];
// Ids of the current-revision paragraphs that swear to something without a stated basis. Older revisions are kept
// for history only and never reach the file, so they do not count. The revision is the one revisionInForce names.
// A sworn section is one the definition marks sworn: every version 1 sworn section, whichever document is being
// exported, and the sworn sections of the document in hand.
function swornWithoutBasis(m: MatterBodyV1, document: DocumentId): string[] {
  const sworn = new Set<SectionId>(SWORN_SECTIONS);
  for (const section of definitionFor(document)?.sections ?? []) if (section.sworn) sworn.add(section.key);
  const ids: string[] = [];
  for (const sectionId of sworn) {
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

// A cross-reference marker, exactly the form the export resolves.
const PARA_REF = /\{\{para:([A-Za-z0-9_-]+)\}\}/g;
const refIdsIn = (text: string): string[] => [...text.matchAll(PARA_REF)].flatMap((match) => (match[1] === undefined ? [] : [match[1]]));

// A citation marker, exactly the form the export resolves into a citation.
const CITE_MARKER = new RegExp(CITE_MARKER_SOURCE);

// Where the citations item stops the download, in the words of the panel: a plain citation the list does not back, a
// listed one left as plain text, or a citation marker standing in a field the citation check does not read. The check
// reads the paragraphs of the sections; a marker in a cell or a detail is printed through with nothing examining it,
// so it may not be exported. Places only, each once, in document order. A paragraph reference is not a citation and is
// never stopped here: it prints a number, and a missing one is the refs item's business.
function citationPlaces(m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null): string[] {
  const list = m.authorities.map((entry) => entry.authority);
  const places: string[] = [];
  for (const printed of printedTexts(m, document, template)) {
    const texts = readings(printed.text);
    const unlisted = texts.some((text) => stripUnlisted(text, list, m.earlierProceedingRefs).blocking > 0);
    const unchecked = !printed.checked && texts.some((text) => CITE_MARKER.test(text));
    if ((unlisted || unchecked) && !places.includes(printed.place)) places.push(printed.place);
  }
  return places;
}

// A reference that will print as a blank line: one to a paragraph of the other document, to a paragraph whose section
// the template does not number, or to a paragraph that is gone. Said before the download, one line per section, and
// never blocking: which paragraph is meant is the lawyer's question, not the app's.
function missingReferences(m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null): string[] {
  if (template === null) return [];
  // The same labels the screen shows and the file prints.
  const labels = paragraphLabels(m, document, template.numbering);
  const counts = new Map<string, number>();
  for (const printed of printedTexts(m, document, template)) {
    for (const id of refIdsIn(asRead(printed.text))) {
      if (labels.has(id)) continue;
      counts.set(printed.section, (counts.get(printed.section) ?? 0) + 1);
    }
  }
  return [...counts].map(([section, count]) =>
    `${section}: ${String(count)} ${count === 1 ? 'reference' : 'references'}`);
}

// Places where a party token would print as it stands. The register makes no difference: nothing in the export puts a
// name back into a token, so a token the register does know would print as "PARTY_1" just as one it does not know
// would. Either way a name is missing from the page, so this blocks and the detail says where.
function tokenPlaces(m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null): string[] {
  const places: string[] = [];
  for (const printed of printedTexts(m, document, template)) {
    // Read twice: as the page has it, and as stored. A token split by a character that prints nothing is one token to
    // the reader, and a token written with a space inside its name is one token to the register.
    const found = [...readings(printed.text), printed.text].flatMap((text) => findPrintedTokens(text));
    if (found.length > 0 && !places.includes(printed.place)) places.push(printed.place);
  }
  return places;
}

// What each placeholder prints as, and what the advocate can do about it. The words are fixed phrases: never a value
// from the matter and never a name.
const PLACEHOLDER_TEXT: Readonly<Record<PlaceholderKind, string>> = {
  citation_removed: 'a citation was taken out here. Write the sentence without it, or add the judgment.',
  marker: 'a placeholder is still in the text here. Write the words out, or remove it.',
};

// Places where the page would carry a placeholder the advocate did not write: a citation the app took out, or a marker
// the export cannot settle, which prints as a blank line. One line per place and kind, in document order.
function placeholderPlaces(m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null): string[] {
  const lines: string[] = [];
  for (const printed of printedTexts(m, document, template)) {
    for (const kind of readings(printed.text).flatMap((text) => leftoverPlaceholders(text))) {
      const line = `${printed.place}: ${PLACEHOLDER_TEXT[kind]}`;
      if (!lines.includes(line)) lines.push(line);
    }
  }
  return lines;
}

// The rows of the list of dates the model proposed and the advocate has not confirmed: the file leaves them out, so the
// same fact is on the export screen before the download. The detail names how many, never the words of a row, and the
// item never stops the file: which rows the advocate wants is the advocate's question.
function unconfirmedDates(m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null): string[] {
  if (!printsListOfDates(definitionFor(document), template)) return [];
  const left = unconfirmedChronology(m).length;
  return left === 0 ? [] : [`${String(left)} ${left === 1 ? 'date' : 'dates'} not confirmed`];
}

// The dates this document kind asks the advocate for that the printed text does not hold in any written form. The
// detail names the type's own labels for those fields, never a date and never matter text: nothing is computed from a
// date here, and the app prints none of its own.
function datesNotPrinted(m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null): string[] {
  const definition = definitionFor(document);
  if (definition === null || template === null || definition.dateFields.length === 0) return [];
  const entered: { label: string; date: string }[] = [];
  for (const field of definition.dateFields) {
    const value = (m.dateValues?.[field.key] ?? '').trim();
    // A value that is no date is the dates screen's check, not this one's: only a date entered as one is looked for.
    if (value !== '' && isIsoDate(value)) entered.push({ label: field.label, date: value });
  }
  if (entered.length === 0) return [];
  const printed = printedTexts(m, document, template).map((one) => one.text).join('\n');
  return entered.filter((field) => !holdsWrittenDate(printed, field.date)).map((field) => field.label);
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

// What the file will print as a blank: a detail left empty, a side the cause title has no party for, and how many
// parties have a role the cause title does not print. The count is a number; no name is ever listed. A hidden word is
// no party and is never counted (hiddenWords.ts).
function detailGaps(m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null): string[] {
  const typed = m.caseDetails ?? {};
  const real = realParties(m.parties);
  const detail: string[] = [];
  for (const { field, label } of DETAIL_LABELS) {
    const value = typed[field];
    // Read as the file prints it: a detail holding nothing but a mark that prints nothing is still a blank line.
    if (typeof value !== 'string' || asRead(value).trim() === '') detail.push(label);
  }
  // The stay application's own number is a blank of the stay file alone, and only where the template prints it.
  if (document === 'stay' && holdsPlaceholder(template?.parts?.stayTitle, 'application_number')
    && asRead(typed.applicationNumber ?? '').trim() === '') detail.push('stay application number');
  const named = (role: MatterBodyV1['parties'][number]['role']): boolean =>
    real.some((party) => party.role === role && party.name.trim() !== '');
  if (!named('petitioner')) detail.push('petitioner');
  if (!named('respondent')) detail.push('respondent');
  const unprinted = real.filter((party) => !PRINTED_ROLES.includes(party.role)).length;
  if (unprinted > 0) detail.push(`${String(unprinted)} ${unprinted === 1 ? 'party' : 'parties'} whose role is not printed`);
  return detail;
}

export const exportGate: ExportGateFn = (input: ExportGateInput): ExportGate => {
  const document = input.documentId ?? 'petition';
  // A document type this build has no definition for cannot be laid out at all: no filing order, no sections, no
  // file. The download is refused before it is built, with an item of its own whose message says what to do, and its
  // detail names the type. No template is at fault, so the template item is left out of it.
  const unknownType = definitionFor(document) === null;
  const sworn = swornWithoutBasis(input.matter, document);
  const broken = brokenRevisions(input.matter);
  const unstored = sectionsWithoutText(input.matter, document);
  // The matter's own printed text is checked here as well as on the citation screen, so the block never depends on a
  // screen. The detail says where each citation stands, in the words the panel shows.
  const citations = citationPlaces(input.matter, document, input.template);
  const annexures = annexureGaps(input.annexures);
  const details = detailGaps(input.matter, document, input.template);
  const refs = missingReferences(input.matter, document, input.template);
  const tokens = tokenPlaces(input.matter, document, input.template);
  const placeholders = placeholderPlaces(input.matter, document, input.template);
  const leftOut = unconfirmedDates(input.matter, document, input.template);
  const unprintedDates = datesNotPrinted(input.matter, document, input.template);
  const state: Record<ExportGateItemId, { status: ExportGateItem['status']; detail: readonly string[] }> = {
    citations: { status: input.citationGate.allowed && citations.length === 0 ? 'pass' : 'block', detail: citations },
    sworn_basis: { status: sworn.length > 0 ? 'block' : 'pass', detail: sworn },
    revision_missing: { status: broken.length > 0 ? 'block' : 'pass', detail: broken },
    annexures: { status: annexures.gap ? 'warn' : 'pass', detail: annexures.detail },
    // Advisories only: a blank detail is printed as a line to fill in by hand, so nothing here blocks the file.
    details_missing: { status: details.length > 0 ? 'warn' : 'pass', detail: details },
    // What is missing is said before the download: the file can still be written, it just says so.
    sections_missing: { status: unstored.length > 0 ? 'warn' : 'pass', detail: unstored },
    // Rows of the list of dates the advocate has not confirmed are left out of the file, so they are named here, with
    // the count, before the download. The file is written either way.
    dates_unconfirmed: { status: leftOut.length > 0 ? 'warn' : 'pass', detail: leftOut },
    // A date the advocate entered for this document kind that the printed text does not hold in any written form: the
    // file would go out without it. Advisories only, and nothing is computed from a date.
    dates_not_printed: { status: unprintedDates.length > 0 ? 'warn' : 'pass', detail: unprintedDates },
    format_unconfirmed: { status: input.unconfirmed.length > 0 ? 'warn' : 'pass', detail: [...input.unconfirmed] },
    import_pending: { status: input.importPending ? 'block' : 'pass', detail: [] },
    registry_defects: { status: input.defects.length > 0 ? 'warn' : 'pass',
      detail: input.defects.map((check) => check.id) },
    // A type this build does not know is its own item: the message tells the advocate to update the app, and the
    // detail names the type. The template item stays about the template, which is not at fault here.
    doctype_unknown: { status: unknownType ? 'block' : 'pass', detail: unknownType ? [document] : [] },
    template_invalid: { status: input.template === null ? 'block' : 'pass', detail: [] },
    // A reference that will print as a blank line: the advocate hears about it before the file is written, and it
    // never stops the file.
    refs_missing: { status: refs.length > 0 ? 'warn' : 'pass', detail: refs },
    // A party token that would print means a name is missing where it prints, so this blocks.
    token_unknown: { status: tokens.length > 0 ? 'block' : 'pass', detail: tokens },
    // A placeholder the advocate did not write would print as their own words or as a blank line, so this blocks too.
    placeholder_left: { status: placeholders.length > 0 ? 'block' : 'pass', detail: placeholders },
  };
  const items: ExportGateItem[] = ITEM_ORDER.map((id) => ({ id, status: state[id].status, detail: state[id].detail }));
  const blockedBy = items.filter((item) => item.status === 'block').map((item) => item.id);
  return { canExport: blockedBy.length === 0, items, blockedBy };
};
