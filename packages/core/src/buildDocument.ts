// Stage 4: put one CaseDocument together in filing order, from the matter, the court-format template and the injected
// refs, part and index functions. Pure: no I/O, no clock, no DOM; `now` and `newId` arrive as parameters.
// Every layout value is read from CourtTemplateV1; paragraph labels come from the stage-2 numbering map as given and
// are never computed here; paragraph text stays unnumbered and unresolved until the refs function resolves it.
// The revision a section prints is the one revisionInForce names, the same one the screen and the export gate read.
import type { BuildCaseDocumentFn } from './signatures45';
import type { DocBlock, DocCell, DocParagraph, DocRun, DocSection, DocTable, ExportWarning } from './document';
import type { CourtTemplateV1, EmphasisUse, IndexColumnKey, TableColumnSpec } from './courtFormat';
import type { ChronologyEntry, DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId, SectionRevision } from './matter';
import type { CitationConfirmation } from './citations';
import type { CitationRender, IndexPlan, IndexRow, StandardPartId } from './export';
import type { DocSectionDef, DocTypeDefinition, ResolvedSlot, SectionKey } from './doctype';
import { affidavitVerificationClauseOf, petitionGroundsRoman, revisionInForce } from './sections';
import type { VerificationClausePart } from './sections';
import { answersTableDateText, CHRONOLOGY_COLUMN_FIELD, chronologyDateText, printedChronology, unconfirmedChronology } from './printedTexts';
import { earlierPetitionAnswerPrinted, earlierPetitionRefsPrinted, earlierPetitionStatement } from './filingChoices';
import { ALL_DEFINITIONS, requiredDateKind } from './doctypes';
import { isIsoDate } from './drafts';
import { appealDateRows, appealParticularsView } from './doctypes/appeals';
import { sectionPrintsOnlyWithText } from './doctypes/pleadings';
import { buildRegistry, definitionById, requiredSectionsOf, resolveSlots } from './doctypeRegistry';
import { listsAnnexures } from './indexPlan';
import { applyNumeralScript } from './devanagari';
import { draftNumerals } from './draftLanguage';
import { BLANK_DETAIL, printedDeponentFor } from './parts';
import { causeTitleContextFor } from './causeTitleContext';
import { catalogueHindi, hindiDateLabel, hindiDocumentTitle, hindiHeading, printLanguageOf } from './hindiPrint';
import { hindiFixedLine } from './hindiFixedLines';
import { basisOf } from './oneBasis';
import { asksFiledUnder, filedUnderAnswer, filedUnderHasBlank, filedUnderRequired } from './filedUnder';
import { hasDraftText, hasVisibleText } from './visibleText';
import { applyNoticeOpening } from './noticeParties';
import { NEW_PAPER_LAYOUT, isNewPaperLayout } from './paperLayout';
import { paragraphPrints } from './paragraphPrints';
import { showsText } from './printedText';
import { realParties } from './hiddenWords';
import { documentTitleFor, docAnswerOf, matchingTitleVariant, questionShown, titleHeadingPrintsFor, variantHeadingFor,
  questionRequired } from './docAnswers';
import { suitCourtAnswerText } from './civilCourts';
import { applyPaperOrder, formatPaperDate, paperChoicesOf, paperOrder, paperTemplate, splitLeadIn, wantsBreakBeforeFacts,
  wantsLeadInSplit } from './paperChoices';
import type { PaperChoices } from './paperChoices';

// The shipped definitions, checked once at load. Every layout this file prints comes from the definition of the
// document being built, so the filing order, the required sections and the sections a slot carries are data.
const REGISTRY = buildRegistry(ALL_DEFINITIONS);

/** The definition of one document type, or null when this build has none (a type a later build added). */
export const definitionFor = (document: DocumentId): DocTypeDefinition | null => definitionById(REGISTRY, document);
// The template's own section keys name the grounds of an appeal 'grounds'; the appeal definition keeps its longer key.
export const templateSectionKey = (definition: DocTypeDefinition, sectionId: string): string =>
  definition.family === 'appeal' && sectionId === 'grounds_of_appeal' ? 'grounds' : sectionId;

// True when a section of a document type needs a confirmed fact before it can be drafted. One rule for every
// reader: the runner, the drafting hook and the section card all ask this one function of the document type, so a
// section the definition does not hold needs no fact anywhere.
export const sectionRequiresFacts = (document: DocumentId, sectionId: string): boolean =>
  definitionFor(document)?.sections.find((section) => section.key === sectionId)?.requiresFacts === true;

// The legal grounds and the prayer are argument, not fact. They ask for no basis and never stop a download until the
// lawyer decides otherwise. Every other section a printed sworn text reads, and every sworn section itself, asks.
// An application keeps its prayer under a key of its own; it is a prayer all the same.
export const BASIS_EXEMPT_SECTIONS: readonly string[] = ['grounds', 'prayer', 'interim_prayer', 'application_prayer'];

// True when the advocate is asked for the basis of each paragraph of a section: the section is sworn, or a sworn model
// section of the document type (its verification or any affidavit) names it in contextFrom and so swears to it. Read
// from the document type, the way the download gate reads it, so no section can stop a download without a place to
// state its basis. The grounds and the prayer are the one written exception (BASIS_EXEMPT_SECTIONS).
export const sectionAsksBasis = (document: DocumentId, sectionId: string): boolean => {
  if (BASIS_EXEMPT_SECTIONS.includes(sectionId)) return false;
  const definition = definitionFor(document);
  const section = definition?.sections.find((one) => one.key === sectionId);
  if (definition === undefined || definition === null || section === undefined) return false;
  if (section.sworn) return true;
  return definition.sections.some((one) => one.source === 'model' && one.sworn && one.contextFrom.includes(sectionId));
};

// C1: the petition's verification written by rule states no fact of its own (it only names the paragraphs it swears
// to and their bases), so it asks no basis: its revision in force carries the rule's prompt version and no paragraph
// the advocate changed by hand. A clause changed by hand asks its basis as any sworn paragraph does; an undo of that
// change makes it the rule's clause again.
export const verificationWrittenByRule = (sections: { readonly [key: string]: SectionDraft | undefined },
  document: DocumentId, sectionId: string): boolean => {
  if (document !== 'petition' || sectionId !== 'verification') return false;
  const current = revisionInForce(sections.verification);
  return current !== null && (current.promptVersion ?? '').startsWith('rule-verification:')
    && !current.paragraphs.some((paragraph) => paragraph.editedBy === 'advocate');
};

// Whether this section of this draft asks a basis: the document type's answer (sectionAsksBasis), less the
// petition's verification written by rule.
export const sectionAsksBasisIn = (sections: { readonly [key: string]: SectionDraft | undefined },
  document: DocumentId, sectionId: string): boolean =>
  sectionAsksBasis(document, sectionId) && !verificationWrittenByRule(sections, document, sectionId);

// The sworn texts of this document type that read a section on oath, by title: the section itself when it is sworn,
// else the sworn model sections that name it in contextFrom. The card names them in its hint.
export const swornTextsReading = (document: DocumentId, sectionId: string): string[] => {
  const definition = definitionFor(document);
  const section = definition?.sections.find((one) => one.key === sectionId);
  if (definition === undefined || definition === null || section === undefined) return [];
  if (section.sworn) return [section.title];
  return definition.sections
    .filter((one) => one.source === 'model' && one.sworn && one.contextFrom.includes(sectionId))
    .map((one) => one.title);
};

// The sworn texts this file prints: every sworn model section placed in the layout (an affidavit as a model section,
// a verification through its part) whose revision in force has a paragraph with text. Only a printed sworn text
// swears to anything: one with no text prints nothing and asks no basis.
export const printedSwornTexts = (m: MatterBodyV1, document: DocumentId): DocSectionDef[] => {
  const definition = definitionFor(document);
  if (definition === null) return [];
  const slots = resolveSlots(definition);
  const prints = (key: SectionKey): boolean => slots.some((slot) =>
    (slot.kind === 'model' && slot.section === key)
    || (slot.kind === 'part' && slot.part === 'verification_block' && slot.sectionId === key));
  return definition.sections.filter((section) => section.source === 'model' && section.sworn
    && prints(section.key) && sectionHasText(m, section.key));
};

// True when this file prints the index page: the filing order of the document type holds the index part, and the
// template prints it. One answer for the two readers that must never disagree, the file (indexSection) and the
// download gate (printedTexts), so the index is printed exactly where the gate reads it and nowhere else.
export const printsIndex = (definition: DocTypeDefinition | null, template: CourtTemplateV1 | null): boolean =>
  definition !== null
  && resolveSlots(definition).some((slot) => slot.kind === 'part' && slot.part === 'index')
  && template?.components?.index !== false;

// True when this file prints the list of dates: the filing order of the document type holds it, and the template prints
// it. The writer and the download gate ask this one question, so the rows the gate reports as left out are the rows of
// a list this file really carries.
export const printsListOfDates = (definition: DocTypeDefinition | null, template: CourtTemplateV1 | null): boolean =>
  definition !== null
  && resolveSlots(definition).some((slot) => slot.kind === 'list_of_dates')
  && template?.components?.listOfDates !== false;

// The sections a document of this kind cannot be filed without: every required model slot of its own layout and
// nothing else, read from the definition. The export gate names the empty ones before a download, so the advocate
// hears about them before the file is written. A type this build does not know has no sections to name.
export const requiredSectionsFor = (document: DocumentId): SectionId[] => {
  const definition = definitionFor(document);
  return definition === null ? [] : requiredSectionsOf(definition);
};

// The section of the verification that will print, or null when this file prints no verification. One rule for the
// gate and the builder: the same slot, the same section and the same non-empty revision in force.
export const printedVerification = (m: MatterBodyV1, document: DocumentId): SectionId | null => {
  const definition = definitionFor(document);
  if (definition === null) return null;
  for (const slot of resolveSlots(definition)) {
    if (slot.kind !== 'part' || slot.part !== 'verification_block' || slot.sectionId === null) continue;
    if (definition.sections.find((section) => section.key === slot.sectionId)?.source !== 'model') continue;
    if (sectionHasText(m, slot.sectionId)) return slot.sectionId;
  }
  return null;
};

// The one verification rule the builder and the download gate both read. A verification slot prints when its own
// section is a model section holding text (petition-style), or, for a closing slot, when the sworn affidavit it closes
// holds text and its clause can be written: the revision in force has a paragraph with a basis, and every paragraph
// printed has its label (labelOf). Nothing sworn is printed that the advocate did not draft.
// The sworn model sections a closing verification swears to: every sworn section the definition lays out as a model
// section, in the definition's own order (the order the paragraph labels are numbered in). The evidence affidavit
// has four, all numbered in one continuous run, so its clause covers the whole sworn statement and "paragraphs 1 to
// N" names every paragraph once. For the stay, an application and the rejoinder this is the one sworn affidavit
// section the slot closes. The closing key is always in scope, even for a definition that lays it out elsewhere.
export const swornVerificationScope = (definition: DocTypeDefinition, closesKey: SectionKey): SectionKey[] => {
  const laidOut = new Set(resolveSlots(definition).flatMap((slot) => (slot.kind === 'model' ? [slot.section] : [])));
  const scope = definition.sections
    .filter((section) => laidOut.has(section.key) && section.source === 'model' && section.sworn)
    .map((section) => section.key);
  return scope.includes(closesKey) ? scope : [closesKey];
};

// Whether every printed paragraph in the scope has a label and no two share one. A clause naming "paragraph 1" for
// two different paragraphs, or a paragraph it cannot name, is a wrong verification reference: it must not print or
// pass the gate.
export const verificationScopeLabelsOk = (m: MatterBodyV1, definition: DocTypeDefinition, closesKey: SectionKey,
  labelOf: (paragraph: Paragraph, position: number) => string | null): boolean => {
  const seen = new Set<string>();
  for (const key of swornVerificationScope(definition, closesKey)) {
    const revision = revisionInForce(m.sections[key]);
    if (revision === null) continue;
    for (let at = 0; at < revision.paragraphs.length; at += 1) {
      const paragraph = revision.paragraphs[at]!;
      if (!paragraphPrints(paragraph)) continue;
      const label = labelOf(paragraph, at);
      if (label === null || seen.has(label)) return false;
      seen.add(label);
    }
  }
  return true;
};

// The clause of a closing verification, over the whole scope. Null when nothing in the scope can be sworn or a label
// is missing, as the single-section clause was.
export const closingVerificationClause = (m: MatterBodyV1, definition: DocTypeDefinition, closesKey: SectionKey,
  labelOf: (paragraph: Paragraph, position: number) => string | null,
  options: { language?: 'en' | 'hi'; hindiLines?: boolean } = {}): string | null => {
  const parts = swornVerificationScope(definition, closesKey).flatMap((key) => {
    const revision = revisionInForce(m.sections[key]);
    return revision === null ? [] : [{ paragraphs: revision.paragraphs, labelOf, oneBasis: m.oneBasis }];
  });
  return parts.length === 0 ? null : affidavitVerificationClauseOf(parts, options);
};

// C1: the petition's verification built by rule, not by a model call. The sections it swears to are the ones the
// verification's own definition names in contextFrom and whose card asks for a basis (the facts and the affidavit
// of a petition), in definition order; both start their numbering at 1, so every paragraph number is qualified by
// its section and a run of one basis never crosses from one section into another. Every printed paragraph keeps its
// confirmed basis, so the clause names each one exactly once; a paragraph with no basis stops the build and is
// named by its section title and the paragraph number the advocate sees. The labels must be present and distinct,
// as for any closing clause.
export interface VerificationRuleResult { clause: string | null; missing: string[] }

export const verificationRuleScope = (definition: DocTypeDefinition): SectionKey[] => {
  // Only the petition's verification is written by rule; every other paper keeps its own verification.
  if (definition.id !== 'petition') return [];
  const verification = definition.sections.find((section) => section.key === 'verification');
  if (verification === undefined) return [];
  return verification.contextFrom.filter((key) => !BASIS_EXEMPT_SECTIONS.includes(key)
    && definition.sections.some((section) => section.key === key && section.source === 'model'));
};

const RULE_VERIFICATION_TAG = 'rule-verification:v1:';

// What the rule clause was written from: the printed paragraphs of its scope and the basis each one carried. Stored
// with the rule revision (on promptVersion) so a later change of a source paragraph or basis can be noticed without
// ever rewriting the advocate's text.
export const verificationRuleStamp = (m: MatterBodyV1, definition: DocTypeDefinition): string =>
  verificationRuleScope(definition).map((key) => {
    const revision = revisionInForce(m.sections[key]);
    const printed = revision === null ? [] : revision.paragraphs.filter(paragraphPrints)
      .map((p) => `${p.id}=${basisOf(m, p) ?? '-'}`);
    return `${key}:${printed.join(',')}`;
  }).join('|');

export const verificationRulePromptVersion = (m: MatterBodyV1, definition: DocTypeDefinition): string =>
  `${RULE_VERIFICATION_TAG}${verificationRuleStamp(m, definition)}`;

// True when the verification in force was written by the rule from a source state that no longer stands: one of
// its source paragraphs was added, removed or edited, or its basis changed since. The stored words are left alone;
// the section is flagged for the advocate to check and draft again.
export const VERIFICATION_SOURCE_CHANGED_REASON =
  'the facts, the affidavit or their basis changed after this verification was written';
export const verificationRuleNeedsReview = (m: MatterBodyV1, definition: DocTypeDefinition): boolean => {
  const revision = revisionInForce(m.sections.verification);
  if (revision === null || revision.promptVersion === null
    || !revision.promptVersion.startsWith(RULE_VERIFICATION_TAG)) return false;
  return revision.promptVersion !== verificationRulePromptVersion(m, definition);
};

export const verificationClauseByRule = (m: MatterBodyV1, definition: DocTypeDefinition,
  labelOf: (key: SectionKey, paragraph: Paragraph, position: number) => string | null,
  options: { language?: 'en' | 'hi'; hindiLines?: boolean } = {}): VerificationRuleResult => {
  const hindi = options.language === 'hi' && options.hindiLines === true;
  const scope = verificationRuleScope(definition);
  const missing: string[] = [];
  const parts: VerificationClausePart[] = [];
  const seen = new Set<string>();
  let labelsOk = true;
  scope.forEach((key, group) => {
    const revision = revisionInForce(m.sections[key]);
    if (revision === null) return;
    const title = definition.sections.find((section) => section.key === key)?.title ?? key;
    revision.paragraphs.forEach((paragraph, position) => {
      if (!paragraphPrints(paragraph)) return;
      const label = labelOf(key, paragraph, position);
      if (basisOf(m, paragraph) === null) {
        missing.push(`${title} paragraph ${label ?? String(position + 1)}`);
        return;
      }
      if (label === null || seen.has(`${title}|${label}`)) {
        labelsOk = false;
        return;
      }
      seen.add(`${title}|${label}`);
    });
    // A Hindi clause names the section before the paragraph ("तथ्यों के प्रस्तर 1 के कथन"); English after it.
    const qualifier = hindi
      ? `${hindiFixedLine(`verification.of_the_${key}`, { language: 'hi', hindiLines: true })} `
      : ` of the ${title.toLowerCase()}`;
    parts.push({ paragraphs: revision.paragraphs, oneBasis: m.oneBasis, group, qualifier,
      labelOf: (paragraph, position) => labelOf(key, paragraph, position) });
  });
  if (missing.length > 0) return { clause: null, missing };
  if (!labelsOk || parts.length === 0) return { clause: null, missing: [] };
  return { clause: affidavitVerificationClauseOf(parts, options), missing: [] };
};

export const verificationPrints = (m: MatterBodyV1, definition: DocTypeDefinition,
  slot: { sectionId: SectionId | null; closes: SectionKey | undefined },
  labelOf: (paragraph: Paragraph, position: number) => string | null): boolean => {
  if (slot.sectionId !== null) {
    const section = definition.sections.find((one) => one.key === slot.sectionId);
    return section?.source === 'model' && sectionHasText(m, slot.sectionId);
  }
  const key = slot.closes;
  if (key === undefined) return false;
  const section = definition.sections.find((one) => one.key === key);
  if (section === undefined || section.source !== 'model' || !section.sworn) return false;
  if (!resolveSlots(definition).some((slot) => slot.kind === 'model' && slot.section === key)) return false;
  if (!sectionHasText(m, key)) return false;
  if (!verificationScopeLabelsOk(m, definition, key, labelOf)) return false;
  return closingVerificationClause(m, definition, key, labelOf) !== null;
};

// The unnumbered paragraphs of the verification this document's layout prints. Empty when this document prints no
// verification clause (an appeal, a notice, a miscellaneous application).
export const verificationRefIdsFor = (m: MatterBodyV1, document: DocumentId,
  labels: ReadonlyMap<string, string>): Set<string> => {
  const ids = new Set<string>();
  const definition = definitionFor(document);
  if (definition === null) return ids;
  const labelOf = (paragraph: Paragraph): string | null => labels.get(paragraph.id) ?? null;
  const prints = resolveSlots(definition).some((slot) => slot.kind === 'part' && slot.part === 'verification_block'
    && verificationPrints(m, definition, { sectionId: slot.sectionId, closes: slot.closes }, labelOf));
  if (!prints) return ids;
  const revision = revisionInForce(m.sections.verification);
  if (revision === null) return ids;
  for (const paragraph of revision.paragraphs) {
    if (paragraphPrints(paragraph) && !labels.has(paragraph.id)) ids.add(paragraph.id);
  }
  return ids;
};

// A section has text when the revision in force prints at least one paragraph. The rule for which revision that is
// lives in sections.ts, so this answer and the exported file always agree.
export const sectionHasText = (m: MatterBodyV1, sectionId: SectionId): boolean => {
  const revision = revisionInForce(m.sections[sectionId]);
  return revision !== null && revision.paragraphs.some(paragraphPrints);
};

// Word-safe bookmark name: a letter first, then letters, digits and underscores, at most forty characters. Uniqueness
// is settled against the names already taken in this document.
function bookmarkName(seed: string, taken: ReadonlySet<string>): string {
  const cleaned = seed.replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  const stem = (/^[A-Za-z]/.test(cleaned) ? cleaned : `b_${cleaned}`).slice(0, 36);
  let name = stem;
  let n = 1;
  while (taken.has(name)) {
    const tail = `_${String(n)}`;
    name = `${stem.slice(0, 36 - tail.length)}${tail}`;
    n += 1;
  }
  return name;
}

// Where each printed section starts. The key of a printed section is its sectionId, else its standard part. A template
// with a layout puts the first printed member of each group on a new page, and every other section runs on; the first
// section of the file is never marked, so no file opens on a blank page. A template written before layouts kept its
// old rule: the file's first section is marked and nothing else.
function placePageStarts(sections: readonly DocSection[], t: CourtTemplateV1): readonly DocSection[] {
  if (t.layout === undefined) return sections.map((section, at) => ({ ...section, startOnNewPage: at === 0 }));
  const groupOf = new Map<string, number>();
  t.layout.pageGroups.forEach((group, at) => {
    for (const key of group) if (!groupOf.has(key)) groupOf.set(key, at);
  });
  const started = new Set<number>();
  return sections.map((section, at) => {
    const group = groupOf.get(section.sectionId ?? section.part ?? section.id);
    const first = at > 0 && group !== undefined && !started.has(group);
    if (group !== undefined) started.add(group);
    return { ...section, startOnNewPage: first };
  });
}

// A page break before one named part: the part starts on a new page, only when it is not the first of the file, so a
// file never opens on a blank page. The draft asks for it; today's paper runs the facts on after the cause title.
function breakBefore(sections: readonly DocSection[], key: string): readonly DocSection[] {
  return sections.map((s, at) => at === 0 || (s.part ?? s.sectionId ?? s.id) !== key
    ? s : { ...s, startOnNewPage: true });
}

// The lines of template wording a drafted section is set inside: the deponent's opening under the affidavit heading,
// his signature after its paragraphs, and the prayer's unnumbered opening line under the prayer heading. Which
// sections those are is structure and lives here; the wording itself is the template's.
const SECTION_LINES: Partial<Record<SectionId, { lead?: StandardPartId; close?: StandardPartId }>> = {
  prayer: { lead: 'prayer_lead' },
  affidavit: { lead: 'affidavit_opening', close: 'deponent_signature' },
  stay_affidavit: { lead: 'affidavit_opening', close: 'deponent_signature' },
  application_affidavit: { lead: 'affidavit_opening', close: 'deponent_signature' },
  rejoinder_affidavit: { lead: 'affidavit_opening', close: 'deponent_signature' },
  deponent_particulars: { lead: 'affidavit_opening' },
  verification: { close: 'deponent_signature' },
};

// The oath two narrative sections share: it prints as its own section before the first of them that has text, so
// each model section still starts with its own heading.
const SHARED_OPENING: Partial<Record<SectionId, StandardPartId>> = {
  rejoinder_preliminary: 'affidavit_opening',
  rejoinder_para_wise: 'affidavit_opening',
  preliminary_submissions: 'affidavit_opening',
  para_wise_reply: 'affidavit_opening',
};

// What the file of a document type has a line for, so the download gate names no blank the file does not have. The
// deponent's name is printed by the opening line of an affidavit and above the DEPONENT line of a sworn verification;
// the court, the case number and the parties by a cause title, a stay title or a memo of parties, none of which a
// notice holds.
export const printsDeponentNameInOldDrafts = (definition: DocTypeDefinition): boolean =>
  resolveSlots(definition).some(
    (slot) => slot.kind === 'model'
      && (SECTION_LINES[slot.section]?.lead ?? SHARED_OPENING[slot.section]) === 'affidavit_opening');

export const printsDeponentName = (definition: DocTypeDefinition): boolean =>
  printsDeponentSignature(definition) || printsDeponentNameInOldDrafts(definition);

// The template line that closes a drafted model section when it prints: the line SECTION_LINES names, shared by the
// builder and printsDeponentSignature so the gate and the file read one rule.
const modelClosingLine = (sectionId: SectionId): StandardPartId | undefined => SECTION_LINES[sectionId]?.close;

// The template line that closes a part carrying a section: none when the part carries no section, and none for an
// unsworn verification, which is the party's own and nobody signs it as a deponent. Shared with printsDeponentSignature.
const partClosingLine = (definition: DocTypeDefinition, sectionId: SectionId | null): StandardPartId | undefined => {
  if (sectionId === null) return undefined;
  if (sectionId === 'verification' && definition.sections.find((s) => s.key === sectionId)?.sworn !== true) {
    return undefined;
  }
  return SECTION_LINES[sectionId]?.close;
};

// The line a verification block prints under the clause of the sworn affidavit it closes (`closes`, no section of its
// own): the deponent's signature. Shared with printsDeponentSignature.
const verificationBlockClosingLine = (closes: SectionKey | undefined): StandardPartId | undefined =>
  closes === undefined ? undefined : 'deponent_signature';

// True when the layout of a document type prints a deponent's signature line, read from the same closing lines the
// builder prints: a model section or a part carrying a section that closes with the deponent's signature (an
// affidavit, or a sworn verification), or a verification block closing a sworn affidavit of its own. A paper with no
// such place, an appeal or a notice, never reads the capacity a deponent signs in.
export const printsDeponentSignature = (definition: DocTypeDefinition): boolean => resolveSlots(definition).some((slot) => {
  if (slot.kind === 'model') return modelClosingLine(slot.section) === 'deponent_signature';
  if (slot.kind !== 'part') return false;
  if (slot.part === 'verification_block' && slot.sectionId === null) {
    return verificationBlockClosingLine(slot.closes) === 'deponent_signature';
  }
  return partClosingLine(definition, slot.sectionId) === 'deponent_signature';
});

export const printsCauseTitle = (definition: DocTypeDefinition): boolean => resolveSlots(definition).some(
  (slot) => slot.kind === 'part'
    && (slot.part === 'cause_title' || slot.part === 'stay_title' || slot.part === 'memo_of_parties'));

// Decided: a bench line prints in every paper only when the bench is filled in and the court is a High Court or a
// tribunal with benches. This reader says which types may print a bench line at all; the bench's own value is read
// where the template line is printed (parts.ts).
export const printsBenchLine = (definition: DocTypeDefinition | null): boolean =>
  definition?.forum === 'high_court' || definition?.forum === 'tribunal';

// The last drafted paragraph and every template line that follows it up to the signature stand on one page: each
// carries keepWithNext except the final line, the deponent's own. Word takes no property for a table or a break.
function keepSignatureTogether(blocks: DocBlock[], lastDrafted: DocParagraph | undefined): void {
  if (lastDrafted === undefined) return;
  const start = blocks.indexOf(lastDrafted);
  if (start < 0) return;
  for (let at = start; at < blocks.length - 1; at += 1) {
    const block = blocks[at];
    if (block !== undefined && (block.kind === 'paragraph' || block.kind === 'heading') && !block.keepWithNext) {
      blocks[at] = { ...block, keepWithNext: true };
    }
  }
}

// The maintainability declaration is printed only when the advocate answered the question about another remedy.
function wantsAlternativeRemedy(m: MatterBodyV1): boolean {
  const answer = m.interview.find((a) => a.key === 'maintainability_alternative_remedy');
  return answer !== undefined && !answer.notApplicable && hasVisibleText(answer.answer);
}

// The index table without one column, its remaining widths widened in proportion so the table still fills the text
// width. Nothing else is dropped, and a template that does not carry the column comes back as it stands.
function dropIndexColumn(columns: readonly TableColumnSpec[], drop: IndexColumnKey): readonly TableColumnSpec[] {
  const kept = columns.filter((c) => c.key !== drop);
  if (kept.length === columns.length) return columns;
  const total = kept.reduce((sum, c) => sum + c.widthPct, 0);
  if (total <= 0) return kept;
  let used = 0;
  return kept.map((c, at) => {
    const width = at === kept.length - 1 ? 100 - used : Math.round((c.widthPct * 100) / total);
    used += width;
    return { ...c, widthPct: width };
  });
}

function indexCell(key: IndexColumnKey, row: IndexRow, pageSource: IndexPlan['pageSource'], bold: boolean,
  dateStyle: PaperChoices['dateStyle'], lang: 'en' | 'hi', numerals: 'latin' | 'devanagari',
  fixed: (text: string) => string): DocCell {
  switch (key) {
    case 'serial': return { value: { text: String(row.serial) }, bold };
    case 'description': return { value: { text: row.description }, bold };
    case 'date': return { value: { text: formatPaperDate(row.dateText, dateStyle, lang, numerals) }, bold };
    case 'annexure': return { value: { text: fixed(row.annexureLabel ?? '') }, bold };
    // A field only where the file really places a bookmark: Word prints an error over a name it cannot find.
    case 'page': return { value: pageSource === 'field' && row.targetBookmark !== null
      ? { pageRef: row.targetBookmark } : { text: '' }, bold };
  }
}

/** The title heading a type that prints its own title carries: the variant when an answer selects one, else the
 * Hindi catalogue title for a Hindi draft and the definition title otherwise. Shared by the builder and printedTexts. */
export const documentTitleHeadingFor = (definition: DocTypeDefinition, m: MatterBodyV1,
  hindiLines = false): string => {
  const titleVariant = matchingTitleVariant(definition, m.docAnswers);
  const title = titleVariant !== null ? documentTitleFor(definition, m.docAnswers, m.draftLanguage)
    : printLanguageOf(m) === 'hi' ? (hindiDocumentTitle(definition.id, isNewPaperLayout(m)) ?? definition.title) : definition.title;
  // A title the table marks (a row a later piece adds) prints its proposed Hindi through the one function; an old
  // draft keeps its English title as on 50aecd18.
  return isNewPaperLayout(m) || hindiLines ? hindiFixedLine(title, { matter: m, hindiLines }) : title;
};

// The title a counter affidavit prints above the oath: the respondent it is filed for, numbered as the cause title
// numbers the named respondents (from 1 within the side). The number is left as the app's blank when the register
// does not settle which respondent it is: nobody named, more than one named and none matching the deponent.
export const counterAffidavitHeadingFor = (m: MatterBodyV1): string => {
  const make = (num: string): string => printLanguageOf(m) === 'hi'
    // translator: check
    ? `प्रतिवादी संख्या ${num} की ओर से प्रति शपथपत्र`
    : `COUNTER AFFIDAVIT ON BEHALF OF RESPONDENT NO. ${num}`;
  // The same register rules as the cause title: a party whose role is not chosen yet is no party, and the named
  // respondents are numbered first, then the named proforma respondents continuing their numbers.
  const register = realParties(Array.isArray(m.parties) ? m.parties : []).filter((p) => p.roleChosen !== false);
  const named = (role: 'respondent' | 'proforma_respondent') => register
    .filter((p) => p.role === role && typeof p.name === 'string' && hasDraftText(m, p.name))
    .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const otherSide = [...named('respondent'), ...named('proforma_respondent')];
  if (otherSide.length === 0) return make(BLANK_DETAIL);
  const deponent = typeof m.caseDetails?.deponent === 'string' ? m.caseDetails.deponent.trim().toLowerCase() : '';
  if (deponent !== '') {
    const at = otherSide.findIndex((p) => p.name.trim().toLowerCase() === deponent);
    if (at >= 0) return make(String(at + 1));
  }
  if (otherSide.length === 1) return make('1');
  return make(BLANK_DETAIL);
};

/** The word before a notice's subject line: Hindi on a Hindi draft, English otherwise. */
export const noticeSubjectLabelFor = (m: MatterBodyV1): string =>
  // translator: check
  printLanguageOf(m) === 'hi' ? 'विषय:' : 'Subject:';

// A filed-under answer that already says under, in either language: "under Section 5", "U/s 5", "Under the
// provisions of ...", "अनुसूची II", "... के अंतर्गत", "... के अधीन", "... के अन्तर्गत". Such an answer prints as the
// advocate wrote it; every other answer prints after one UNDER. "Under Trial Prisoners Act" is the name of an Act,
// not a word saying under, so it still takes the UNDER line.
const UNDER_WORDS = String.raw`(?:the|provisions?|sub[-‑\s]?(?:sections?|rules?|clauses?|paras?|paragraphs?)|proviso|schedules?|sections?|sec|ss?|articles?|arts?|orders?|o|rules?|rr?|clauses?|regulations?|chapter|धारा|अनुच्छेद|आदेश|नियम|अनुसूच(?:ी|ियाँ|ियों))`
const ALREADY_UNDER = new RegExp(String.raw`^u\s*\/\s*(?:s|ss|sec|sections?|o|orders?|r|rr|rules?|a|arts?|articles?|schedules?|अनुसूच(?:ी|ियाँ|ियों))` + `(?![\\p{L}\\p{M}])`
  + String.raw`|\bunder(?:\s*:\s*|\s{1,5})(?=` + UNDER_WORDS + `(?![\\p{L}\\p{M}]))`
  + String.raw`|के\s{1,5}(?:अंतर्गत|अन्तर्गत|अधीन)` + `(?![\\p{L}\\p{M}])`, 'iu')
export const alreadyUnder = (text: string): boolean => ALREADY_UNDER.test(text);

// The 50aecd18 filed-under rule for an old draft: only U/s or a leading "under" before the listed words stayed as
// typed, and a leading "under ..." elsewhere was dropped before the line was put under one UNDER.
const OLD_ALREADY_UNDER = /^u\s*\/\s*(?:s|ss|sec|sections?|o|orders?|r|rr|rules?|a|arts?|articles?|schedules?|अनुसूच(?:ी|ियाँ|ियों))(?![\p{L}\p{M}])/iu;
const OLD_LEADING_UNDER = /^under(?:\s*:\s*|\s+)(?=(?:the|provisions?|sub[-‑\s]?(?:sections?|rules?|clauses?|paras?|paragraphs?)|proviso|schedules?|sections?|sec|ss?|articles?|arts?|orders?|o|rules?|rr?|clauses?|regulations?|chapter|धारा|अनुच्छेद|आदेश|नियम|अनुसूच(?:ी|ियाँ|ियों))(?![\p{L}\p{M}]))/iu;

/** The subject words with a typed leading Subject: or विषय: dropped, so the printed label is the only one. */
const TYPED_NOTICE_SUBJECT_LABEL = /^\s*(?:subject\s*:|विषय\s*:)\s*/iu;
// A new notice also reads the Hindi visarga form विषयः as the same typed label.
const TYPED_NOTICE_SUBJECT_LABEL_NEW = /^\s*(?:subject\s*:|विषय\s*(?::|\u0903))\s*/iu;
// Only a dash that stands after a typed Subject: / विषय: label and is followed by a space is dropped: "-₹5,000" and
// every other line stay as typed. A dash before an amount or a number is a minus sign and is kept.
const LEADING_SUBJECT_DASH = /^[-–—]\s+/u;
const LEADING_SUBJECT_AMOUNT = /^(?:[₹$]|[\p{N}]|(?:rs|inr|rupees?)\.?(?![\p{L}\p{M}])|रु\.?|रुपये?)/iu;
export const noticeSubjectTextFor = (text: string, newLayout = false): string => {
  const labelPattern = newLayout ? TYPED_NOTICE_SUBJECT_LABEL_NEW : TYPED_NOTICE_SUBJECT_LABEL;
  const labelled = labelPattern.test(text);
  const stripped = text.replace(labelPattern, '');
  if (!newLayout || !labelled || !hasVisibleText(stripped)) return stripped;
  if (!LEADING_SUBJECT_DASH.test(stripped)) return stripped;
  const withoutDash = stripped.replace(LEADING_SUBJECT_DASH, '');
  if (LEADING_SUBJECT_AMOUNT.test(withoutDash)) return stripped;
  return hasVisibleText(withoutDash) ? withoutDash : stripped;
};

/**
 * The required date a paper is made on, with the text its date line prints when the advocate typed a real date.
 * A paper with no such date field returns null; a field left empty or holding no date has text null.
 */
export const requiredPaperDate = (m: MatterBodyV1, definition: DocTypeDefinition):
  { key: string; text: string | null } | null => {
  const field = definition.dateFields.find((one) => one.required && requiredDateKind(definition.id, one.key) === 'paper');
  if (field === undefined) return null;
  const value = (m.dateValues?.[field.key] ?? '').trim();
  if (value === '' || !isIsoDate(value)) return { key: field.key, text: null };
  return {
    key: field.key,
    text: formatPaperDate(value, paperChoicesOf(m).dateStyle ?? 'dmy_words', m.draftLanguage ?? 'en', draftNumerals(m)),
  };
};

export const buildCaseDocument: BuildCaseDocumentFn = (i, d) => {
  const m = i.matter;
  // The parts and the order this draft asks for: a draft saved before these choices prints exactly as before, because
  // every value they name is one the template already holds.
  const choices = paperChoicesOf(m);
  const t: CourtTemplateV1 = paperTemplate(i.template, choices);
  const warnings: ExportWarning[] = [];
  const taken = new Set<string>();
  const bookmarks: string[] = [];

  // The layout and the sections of this document come from its definition. A type this build does not know has no
  // filing order at all, so no file is written for it: the export gate refuses it first, and this is the last guard.
  const definition = definitionFor(i.document);
  if (definition === null) throw new Error(`unknown document type: ${i.document}`);
  const slots: readonly ResolvedSlot[] = resolveSlots(definition);
  const sectionDefs = new Map(definition.sections.map((section) => [section.key, section]));
  const titleVariant = matchingTitleVariant(definition, m.docAnswers);

  // Applications, appeals and notices print the provision they are filed under as a centred line UNDER <answer>.
  // The answer is the advocate's own: when it is empty the line prints the app's blank and warns, and no provision
  // is ever invented here. The gate reads the same answer and blocks until it is filled in.
  const filedUnderAsked = asksFiledUnder(definition);
  const filedUnderMust = filedUnderRequired(definition);
  const filedUnderBlank = asksFiledUnder(definition) && filedUnderHasBlank(m, definition);
  const filedUnder = filedUnderAnswer(m, definition);
  // A required answer left empty still prints the app's blank and warns (the gate blocks it); a stay application's
  // optional answer left empty prints no UNDER line at all (lawyer, 21 Dec). A provision holding a blank to fill in
  // blocks the download and prints the blank line with a warning, never vanishing from the paper.
  if (filedUnderAsked && filedUnder === '' && (filedUnderMust || filedUnderBlank)) {
    warnings.push({ code: 'placeholder_missing', detail: 'filed_under' });
  }
  const hindiDraft = printLanguageOf(m) === 'hi';
  const fixed = (english: string): string =>
    hindiFixedLine(english, { matter: m, hindiLines: i.hindiLines === true });
  const underWord = fixed('UNDER');
  const underLine = filedUnderAsked && (filedUnder !== '' || filedUnderMust || filedUnderBlank)
    // An answer that already says under — "Under Section 5 ...", "U/s 5 ..." — is printed as the advocate wrote it.
    // An old draft keeps the 50aecd18 rule: only U/s and a leading "under" before the listed words were left as typed.
    ? (isNewPaperLayout(m) ? alreadyUnder(filedUnder) : OLD_ALREADY_UNDER.test(filedUnder)) ? filedUnder
      : `${underWord} ${filedUnder === '' ? BLANK_DETAIL : (isNewPaperLayout(m) ? fixed(filedUnder) : fixed(filedUnder.replace(OLD_LEADING_UNDER, '')))}` : undefined;

  const causeTitleContext = causeTitleContextFor(definition, m);

  // The numerals of the labels this file prints come from the draft itself: a Hindi draft that asked for Devanagari
  // prints its paragraph numbers in Devanagari, an English draft and every version 1 matter keep the digits the labels
  // already hold. The language alone never decides, and a change of the settings never reaches a draft already made.
  const numerals = draftNumerals(m);
  const labels: ReadonlyMap<string, string> = numerals === 'latin'
    ? i.labels
    : new Map([...i.labels].map(([id, label]) => [id, applyNumeralScript(label, numerals)]));
  if (i.usedFallback) warnings.push({ code: 'template_fallback', detail: null });
  if (i.unconfirmed.length > 0) warnings.push({ code: 'template_unconfirmed', detail: null });

  const claimBookmark = (seed: string): string => {
    const name = bookmarkName(seed, taken);
    taken.add(name);
    bookmarks.push(name);
    return name;
  };

  // Emphasis is a template permission: a run is bold or italic only where the template allows that use, and never
  // italic in a section the template lists as neverItalic.
  const runFor = (text: string, use: EmphasisUse | null, sectionId: SectionId | null): DocRun => ({
    text,
    use,
    bold: use !== null && t.emphasis.bold.includes(use),
    italic: use !== null && t.emphasis.italic.includes(use)
      && !(sectionId !== null && t.emphasis.neverItalic.includes(sectionId)),
  });

  const heading = (text: string, sectionId: SectionId | null, seed: string): DocParagraph => ({
    kind: 'heading',
    id: i.newId(),
    label: null,
    runs: [runFor(text, 'heading', sectionId)],
    align: t.headings.align,
    keepWithNext: true,
    bookmark: claimBookmark(seed),
  });

  // What the file's own metadata may say about a citation: the citation exactly as the file prints it, and the stored
  // time the advocate confirmed it. A confirmation stands while it names the same paragraph, authority and passage,
  // and the same judgment as the entry on the list; anything else confirms nothing that printed, so it is left out
  // rather than carried as if it did. A marker that printed the blank has no citation to carry.
  const confirmations = Array.isArray(m.confirmations) ? m.confirmations : [];
  const confirmedCitations: { citation: string; confirmedAt: CitationConfirmation['confirmedAt'] }[] = [];

  const confirmedPrinting = (paragraphId: string,
    render: CitationRender): { citation: string; confirmedAt: CitationConfirmation['confirmedAt'] } | null => {
    if (render.unresolved) return null;
    const entry = m.authorities.find((candidate) => candidate.authority.id === render.authorityId);
    if (entry === undefined) return null;
    const citation = entry.authority.citation;
    if (typeof citation !== 'string' || citation.trim() === '') return null;
    const found = confirmations.find((candidate) => candidate.paragraphId === paragraphId
      && candidate.authorityId === render.authorityId && candidate.passageId === render.passageId
      && candidate.ikDocId === entry.authority.ikDocId);
    return found === undefined ? null : { citation, confirmedAt: found.confirmedAt };
  };

  // One text resolved by the injected refs function, with every reference it could not settle reported once. The
  // paragraph case adds the confirmation times it carries; a cell of a table or a line of a part carries none.
  const referencesOf = (text: string): ReturnType<typeof d.refs> => {
    const out = d.refs(text, labels, m.authorities);
    for (const ref of out.missingRefs) warnings.push({ code: 'ref_missing', detail: ref });
    for (const fragment of out.damaged) warnings.push({ code: 'ref_missing', detail: fragment });
    return out;
  };

  // A block a part built out of the template and the matter: a case detail or an answer the advocate wrote can hold a
  // reference just as a paragraph can, so every text of the part is resolved the same way and prints the same number.
  const blockReferenced = (block: DocBlock): DocBlock => {
    if (block.kind === 'pageBreak') return block;
    if (block.kind === 'table') {
      return { ...block, rows: block.rows.map((row) => ({ ...row, cells: row.cells.map((cell) =>
        ('text' in cell.value ? { ...cell, value: { text: referencesOf(cell.value.text).text } } : cell)) })) };
    }
    return { ...block, runs: block.runs.map((run) => ({ ...run, text: referencesOf(run.text).text })) };
  };

  const referenced = (text: string, paragraphId: string): string => {
    const out = referencesOf(text);
    // The refs function reports the citations it printed in the order they print, so the times the file carries are
    // collected in that same order.
    for (const render of out.citations) {
      const confirmed = confirmedPrinting(paragraphId, render);
      if (confirmed !== null) confirmedCitations.push(confirmed);
    }
    return out.text;
  };

  // A block a part prints, from whatever it builds out of the template and the matter: resolved like any other printed
  // text, with every warning the part raised kept. One route for every part, so the lines set inside a drafted section
  // cannot be printed by a looser rule than the parts that stand alone.
  // True when the file lays the memo of parties before the cause title (definition layout and the draft's paper
  // order agreeing): the memo prints the party block with its particulars, and the cause title omits the repeat.
  const placeOfPart = (part: string): number =>
    definition.layout.findIndex((slot) => slot.kind === 'part' && slot.part === part);
  const paperOrderNow = paperOrder(choices);
  const memoOfPartiesFirst = isNewPaperLayout(m) && placeOfPart('memo_of_parties') >= 0
    && placeOfPart('memo_of_parties') < placeOfPart('cause_title')
    && paperOrderNow.indexOf('memo_of_parties') < paperOrderNow.indexOf('cause_title');

  const partBlocks = (part: StandardPartId): DocBlock[] => {
    const out = d.part(part, { matter: m, template: t, labels: i.labels, values: i.values, underLine, document: i.document,
      hindiLines: i.hindiLines === true, memoOfPartiesFirst, ...causeTitleContext }, i.newId);
    warnings.push(...out.warnings);
    return out.blocks.map(blockReferenced);
  };

  // A paper whose verification is the only place the deponent is named (no affidavit opening line names them, as in a
  // replication): there the verification prints the deponent's name above DEPONENT and a blank line sets the
  // advocate's block apart.
  const verificationNamesDeponent = isNewPaperLayout(m) && !resolveSlots(definition).some((slot) => slot.kind === 'model'
    && (SECTION_LINES[slot.section]?.lead ?? SHARED_OPENING[slot.section]) === 'affidavit_opening');

  // The deponent's name printed above the template's DEPONENT line: the same name the parts print (typed detail,
  // then the deponent-role party, then a replication's plaintiff), aligned with the signature line it stands over.
  const namedSignature = (): DocBlock[] => {
    const blocks = partBlocks('deponent_signature');
    const first = blocks[0];
    const name = printedDeponentFor(m, i.values, i.document);
    if (first === undefined || first.kind !== 'paragraph' || name === BLANK_DETAIL || !hasVisibleText(name)) return blocks;
    const nameLine: DocParagraph = {
      kind: 'paragraph', id: i.newId(), label: null,
      runs: [runFor(name, null, null)],
      align: first.align, keepWithNext: true, bookmark: null,
    };
    return [nameLine, ...blocks];
  };

  // What the advocate wrote in answer to a question, trimmed, or the empty string when the question was left alone or
  // marked not applicable. Nothing is stated here that the matter does not hold.
  const table = (columns: readonly TableColumnSpec[], rows: readonly { cells: readonly DocCell[]; header: boolean }[]): DocTable => ({
    kind: 'table',
    id: i.newId(),
    columns: columns.map((c) => ({ label: c.label, widthPct: c.widthPct, align: c.align })),
    rows,
    bookmark: null,
  });

  const textCell = (text: string, bold: boolean): DocCell => ({ value: { text }, bold });

  // One rule for every section, whether a slot prints it or not: the pointer either names a stored revision, or the
  // file prints none of that section and the fault is reported once. The export gate reads the same rule, so the
  // screen, the checks and the file never disagree.
  const broken = new Set<SectionId>();
  for (const [key, draft] of Object.entries(m.sections)) {
    if (draft === undefined || draft.revisions.length === 0) continue;
    if (revisionInForce(draft) !== null) continue;
    broken.add(key as SectionId);
    warnings.push({ code: 'revision_missing', detail: key });
  }

  // The revision one section prints. A pointer that names no stored revision is never papered over with an older
  // text: revisionInForce returns nothing and the section prints nothing at all.
  const revisionOf = (sectionId: SectionId): { revision: SectionRevision | null; broken: boolean } =>
    ({ revision: revisionInForce(m.sections[sectionId]), broken: broken.has(sectionId) });

  // The map holds the bare number, which a cross-reference prints; before its own paragraph the number also gets the
  // marks the template asks for, such as "1." or "(a)".
  const printedLabel = (sectionId: SectionId, label: string | undefined): string | null => {
    if (label === undefined) return null;
    // A new writ petition's grounds print in parentheses; a draft begun before that rule keeps the template marks.
    if (petitionGroundsRoman(m, i.document, sectionId)) return `(${label})`;
    // An old draft keeps the rule of 1.57.0: the template's rule for the section's own key, and the bare number
    // where the template has none (a definition's own marks belong to a new draft only).
    const oldDraft = !isNewPaperLayout(m);
    const rule = t.numbering[oldDraft ? sectionId : templateSectionKey(definition, sectionId)];
    if (rule !== undefined) return `${rule.prefix}${label}${rule.suffix}`;
    if (oldDraft) return label;
    const own = definition.numbering[sectionId];
    if (own !== undefined && (own.prefix !== undefined || own.suffix !== undefined)) {
      return `${own.prefix ?? ''}${label}${own.suffix ?? ''}`;
    }
    return label;
  };

  const draftedParagraphs = (sectionId: SectionId, revision: SectionRevision): DocParagraph[] => {
    const out: DocParagraph[] = [];
    for (const p of revision.paragraphs) {
      let text = referenced(p.text, p.id);
      if (!showsText(text)) continue;
      // The opening words of a pleading are a lead-in line above paragraph 1, not part of it. An old draft whose first
      // paragraph begins with them prints right without the stored text being changed: the line is set above the
      // paragraph, unnumbered, and keeps with it.
      const split = out.length === 0 && wantsLeadInSplit(choices) ? splitLeadIn(text) : null;
      if (split !== null) {
        out.push({
          kind: 'paragraph',
          id: i.newId(),
          label: null,
          runs: [runFor(split.lead, null, sectionId)],
          align: t.body.alignment,
          keepWithNext: true,
          bookmark: claimBookmark(`${sectionId}_lead`),
        });
        text = split.rest;
      }
      out.push({
        kind: 'paragraph',
        id: i.newId(),
        label: printedLabel(sectionId, labels.get(p.id)),
        runs: [runFor(text, null, sectionId)],
        align: t.body.alignment,
        keepWithNext: false,
        bookmark: claimBookmark(`${sectionId}_${p.id}`),
      });
    }
    return out;
  };

  // The heading one model section prints. The template's own title for the section wins; a section a type after
  // version 1 added, which the template names no title for, prints the title of its own definition instead, so its
  // text never arrives with no heading above it. A section that is meant to have no heading says so in data: an empty
  // title in the template.
  const headingTitle = (sectionId: SectionId): string | null => {
    // A notice prints "LEGAL NOTICE" at the top, its subject as one line "Subject: ...", and no heading above its body.
    if (definition.family === 'notice' && (sectionId === 'notice_subject' || sectionId === 'notice_body')) return null;
    // A title variant prints as the title heading in the place of the first section's own heading: the generic
    // section heading is left out so the paper does not name the application twice (a type with an answers table
    // between the title and the section keeps its section heading).
    if (titleHeadingPrintsFor(definition, m) && (definition.answersTable === undefined
      || (!isNewPaperLayout(m) && definition.answersTable.rows.every((row) => row.newLayoutOnly === true)))
      && definition.sections[0]?.key === sectionId && matchingTitleVariant(definition, m.docAnswers) !== null) {
      return null;
    }
    // The application's own heading carries the variant an answer selects: the same resolver the title and the index read.
    const fromVariant = variantHeadingFor(definition, m.docAnswers, sectionId, m.draftLanguage);
    if (fromVariant !== null) return fromVariant;
    const fromTemplate = t.sectionTitles[isNewPaperLayout(m) ? templateSectionKey(definition, sectionId) : sectionId];
    const definitionTitle = sectionDefs.get(sectionId)?.title;
    const english = fromTemplate !== undefined
      ? (fromTemplate.trim() === '' ? null : fromTemplate)
      : (definitionTitle === undefined || definitionTitle.trim() === '' ? null : definitionTitle);
    if (english === null || !hindiDraft) return english;
    if (definition.family === 'appeal' && sectionId === 'grounds_of_appeal') {
      return catalogueHindi('sections.title.grounds_of_appeal') ?? fixed(english);
    }
    return hindiHeading(english, sectionId) ?? fixed(english);
  };

  const modelSection = (sectionId: SectionId, required: boolean): DocSection | null => {
    const { revision, broken } = revisionOf(sectionId);
    if (revision === null) {
      // An empty section and a pointer that names nothing are two different faults, and the messages say so.
      if (required && !broken) warnings.push({ code: 'section_missing', detail: sectionId });
      return null;
    }
    // An optional section, one marked to print only with text, and in a new draft any section, stays out of the file
    // (heading included) while empty; an old draft keeps the heading it prints today over a required section. The
    // emptiness check reads the stored paragraphs without allocating ids, so the heading keeps its id first.
    const keepEmptyHeading = !isNewPaperLayout(m) && required
      && !(sectionDefs.get(sectionId) !== undefined
        && sectionPrintsOnlyWithText(definition, sectionDefs.get(sectionId)!, m));
    if (!keepEmptyHeading && !revision.paragraphs.some(paragraphPrints)) return null;
    const blocks: DocBlock[] = [];
    const title = headingTitle(sectionId);
    if (title !== null) blocks.push(heading(title, sectionId, `${sectionId}_heading`));
    // The subject of a notice is one line, unnumbered and without a heading: "Subject: <the advocate's words>".
    if (definition.family === 'notice' && sectionId === 'notice_subject') {
      const texts = revision.paragraphs.map((p) => noticeSubjectTextFor(referenced(p.text, p.id), isNewPaperLayout(m))).filter(hasVisibleText);
      if (texts.length > 0) {
        blocks.push({
          kind: 'paragraph', id: i.newId(), label: null,
          runs: [runFor(`${noticeSubjectLabelFor(m)} ${texts.join(' ')}`, null, sectionId)],
          align: t.body.alignment, keepWithNext: false, bookmark: claimBookmark(`${sectionId}_line`),
        });
      }
      return { id: i.newId(), sectionId, part: null, startOnNewPage: false, blocks };
    }
    const drafted = draftedParagraphs(sectionId, revision);
    // The template's own lines are set around the advocate's text, and only where there is text: a section with no
    // paragraph prints nothing, so an opening line under an empty heading never appears.
    const lines = SECTION_LINES[sectionId];
    if (drafted.length > 0 && lines?.lead !== undefined) {
      const at = blocks.findIndex((block) => block.kind === 'heading');
      if (at >= 0) blocks.splice(at + 1, 0, ...partBlocks(lines.lead));
      else blocks.push(...partBlocks(lines.lead));
    }
    blocks.push(...drafted);
    const close = modelClosingLine(sectionId);
    if (drafted.length > 0 && close !== undefined) {
      blocks.push(...partBlocks(close));
      keepSignatureTogether(blocks, drafted[drafted.length - 1]);
    }
    return { id: i.newId(), sectionId, part: null, startOnNewPage: false, blocks };
  };

  // A standard part that carries a model section of this document (the verification): the drafted paragraphs go
  // under the part's heading, and the template's closing lines, the place, the date and the signature, follow them.
  // Without text from the matter the part prints exactly its template block. Whether the part carries drafted text is
  // a fact of this document's definition, not of the catalogue: a code section prints nothing from the matter.
  const carriesModelText = (sectionId: SectionId): boolean => sectionDefs.get(sectionId)?.source === 'model';

  const partSection = (part: StandardPartId, sectionId: SectionId | null): DocSection => {
    const blocks: DocBlock[] = partBlocks(part);
    let draftedCount = 0;
    let lastDrafted: DocParagraph | undefined;
    if (sectionId !== null && carriesModelText(sectionId)) {
      const { revision } = revisionOf(sectionId);
      const drafted = revision === null ? [] : draftedParagraphs(sectionId, revision);
      draftedCount = drafted.length;
      lastDrafted = drafted[drafted.length - 1];
      if (drafted.length > 0) {
        const at = blocks.findIndex((block) => block.kind === 'heading');
        if (at >= 0) blocks.splice(at + 1, 0, ...drafted);
        else {
          const title = headingTitle(sectionId);
          const head = title === null ? [] : [heading(title, sectionId, `${sectionId}_heading`)];
          blocks.splice(0, 0, ...head, ...drafted);
        }
      }
    }
    // The verification's own lines end the block: the signature follows the paragraphs, as it does in the affidavit.
    // A block that prints no paragraph keeps nothing but what the template holds.
    // The verification's closing signature names the deponent above the template's DEPONENT line.
    const close = partClosingLine(definition, sectionId);
    if (draftedCount > 0 && close !== undefined) {
      blocks.push(...(verificationNamesDeponent && part === 'verification_block'
        && close === 'deponent_signature' ? namedSignature() : partBlocks(close)));
      keepSignatureTogether(blocks, lastDrafted);
    }
    return { id: i.newId(), sectionId, part, startOnNewPage: false, blocks };
  };

  // A row of the list of dates is printed text like a paragraph: a reference in it prints the paragraph number,
  // and one that resolves to nothing is said before the file is written. The annexure column prints the label the
  // register holds, never the words of the row. Which field each column prints comes from the record the export gate
  // reads too, so a column a template leaves out is neither printed here nor checked there.
  const chronologyCell = (key: IndexColumnKey, entry: ChronologyEntry, serial: number): DocCell => {
    switch (CHRONOLOGY_COLUMN_FIELD[key]) {
      case 'serial': return textCell(String(serial), false);
      case 'dateText': {
        // The words the advocate wrote when they are filled, else the date chosen in the calendar written the way this
        // document writes its own dates. One rule with printedTexts, so the checks read the date the file prints.
        const written = referencesOf(entry.dateText).text;
        const text = hasVisibleText(written) ? written
          : chronologyDateText({ ...entry, dateText: '' }, choices.dateStyle, m.draftLanguage ?? 'en', numerals);
        return textCell(text, false);
      }
      case 'event': return textCell(referencesOf(entry.event).text, false);
      case 'annexure': return textCell(fixed(m.annexures.find((a) => a.id === entry.annexureId)?.label ?? ''), false);
      case 'page': return textCell('', false);
    }
  };

  const listOfDatesSection = (): DocSection | null => {
    if (!printsListOfDates(definition, t)) return null;
    // The rows the list leaves out are never silent: the count of rows the model proposed and the advocate has not
    // confirmed is reported, and a list with no row to print does not print at all.
    const left = unconfirmedChronology(m);
    if (left.length > 0) warnings.push({ code: 'dates_not_confirmed', detail: String(left.length) });
    const entries = printedChronology(m);
    if (entries.length === 0) return null;
    const rawTitle = t.sectionTitles.list_of_dates ?? t.listOfDates.title;
    const title = hindiDraft
      ? (hindiHeading(rawTitle, 'list_of_dates') ?? rawTitle)
      : rawTitle;
    const columns = t.listOfDates.columns.map((c) => ({ ...c, label: fixed(c.label) }));
    const rows = entries.map((entry, at) => ({
      header: false,
      cells: columns.map((c) => chronologyCell(c.key, entry, at + 1)),
    }));
    return {
      id: i.newId(),
      sectionId: 'list_of_dates',
      part: null,
      startOnNewPage: false,
      blocks: [heading(title, 'list_of_dates', 'list_of_dates_heading'), table(columns, rows)],
    };
  };

  // Planned last, printed first: the index points at the bookmarks the body sections claimed. It is printed only
  // where the type's own filing order holds an index part, the same answer printedTexts reads.
  const indexSection = (body: readonly DocSection[]): DocSection | null => {
    if (!printsIndex(definition, t)) return null;
    // The file being planned is named, so the index lists what only that file carries: the stay file's index has no
    // annexure rows of the petition.
    const plan = d.indexPlan(body, m, t, i.document);
    // The Annexure column is left out of a file whose index lists annexures when not one row has one: a column of
    // blanks tells the reader nothing and takes room from the particulars. The widths of the columns that stay are
    // widened in proportion, so the table still fills the text width and no column is silently squeezed. A file whose
    // index never lists an annexure (the stay) keeps the template's own columns, as its file does today.
    const rawColumns = listsAnnexures(i.document) && !plan.rows.some((row) => (row.annexureLabel ?? '').trim() !== '')
      ? dropIndexColumn(t.index.columns, 'annexure')
      : t.index.columns;
    // The index table is built here, not in the part, so its column labels read the fixed-line table here too.
    const columns = rawColumns.map((c) => ({ ...c, label: fixed(c.label) }));
    // The note names F9 only where the file really holds page fields. A template whose index carries no page column
    // prints no PAGEREF at all, and a note about a key that fills nothing sends the advocate after a blank.
    if (plan.pageSource === 'field' && columns.some((column) => column.key === 'page')) {
      warnings.push({ code: 'index_pages_by_field', detail: null })
    }
    const headerBold = t.emphasis.bold.includes('heading');
    const rowBold = t.emphasis.bold.includes('index');
    // A Hindi draft prints the fixed index labels in Hindi: the header row and the table's columns come through the
    // same fixed-line reader as the rest of the paper (its index labels are reused catalogue words, so they print
    // Hindi whenever the draft is Hindi).
    const columnsFixed = columns.map((c) => ({ ...c, label: fixed(c.label) }));
    const rows = [
      { header: true, cells: columnsFixed.map((c) => textCell(c.label, headerBold)) },
      ...plan.rows.map((row) => ({
        header: false,
        // A text cell of the index is printed text like a paragraph: a reference in the advocate's own description
        // prints the paragraph number, with the same resolver and the same label map as the body, and one that
        // resolves to nothing is reported before the file is written.
        cells: columnsFixed.map((c) => {
          const cell = indexCell(c.key, row, plan.pageSource, rowBold, choices.dateStyle, m.draftLanguage ?? 'en', numerals, fixed);
          return 'text' in cell.value ? { ...cell, value: { text: referencesOf(cell.value.text).text } } : cell;
        }),
      })),
    ];
    const out = d.part('index', { matter: m, template: t, labels, values: i.values, hindiLines: i.hindiLines === true },
      i.newId);
    warnings.push(...out.warnings);
    // The part carries the template's title; its table is an empty shell, so the plan's rows replace it. Printing both
    // would put the title and a header-only table in the file twice.
    const shell = out.blocks.filter((block) => block.kind !== 'table');
    return {
      id: i.newId(),
      sectionId: null,
      part: 'index',
      startOnNewPage: false,
      blocks: [...shell, ...(columnsFixed.length === 0 ? [] : [table(columnsFixed, rows)])],
    };
  };

  // The declaration on an earlier petition is the advocate's own statement. Nothing is declared for a choice not made,
  // and a statement the record contradicts is refused: the record either names an earlier case or holds written text
  // about one, and that is what the choice has to agree with. The cases the record names print without a choice as
  // well, as references and with no sentence around them: a draft written before the choice existed recorded them and
  // its file printed them, and it keeps every line it printed. The warning that the choice is still open stays.
  const earlierProceedingsSection = (): DocSection | null => {
    const statement = earlierPetitionStatement(m);
    if (statement === 'conflict') {
      warnings.push({ code: 'earlier_petition_conflict', detail: null });
      return null;
    }
    if (statement !== 'unset') return partSection('earlier_proceedings', null);
    warnings.push({ code: 'earlier_petition_unset', detail: null });
    const refs = earlierPetitionRefsPrinted(m);
    // An old draft prints the recorded references alone, as 1.57.0 did; a new draft also prints the answer written,
    // but never a bare no.
    const said = isNewPaperLayout(m) && earlierPetitionAnswerPrinted(m) ? m.interview.filter((given) => given.key === 'earlier_proceedings'
      && !given.notApplicable && hasVisibleText(given.answer)) : [];
    if (refs.length === 0 && said.length === 0) return null;
    const align = t.parts.earlierProceedings.align;
    const texts = [...refs.map((ref) => referencesOf(ref).text), ...said.map((given) => referencesOf(given.answer).text)];
    const blocks: DocBlock[] = texts.map((text) => ({
      kind: 'paragraph',
      id: i.newId(),
      label: null,
      runs: [runFor(text, null, 'earlier_proceedings')],
      align,
      keepWithNext: false,
      bookmark: null,
    }));
    return { id: i.newId(), sectionId: null, part: 'earlier_proceedings', startOnNewPage: false, blocks };
  };

  // The table of particulars: each label in the draft's language beside the advocate's answer, word for word. A yes or
  // no prints its catalogue word and an answer left empty prints the blank to fill in. No header row is printed.
  const answersTableSection = (): DocSection | null => {
    // One general new-drafts condition: a row marked newLayoutOnly stays out of an old draft (no paperLayout 2);
    // in a new draft such a row prints only when its question is required or answered.
    const newLayout = isNewPaperLayout(m)
    const rows = (definition.answersTable?.rows ?? []).filter((row) => {
      if (row.newLayoutOnly === true && !newLayout) return false
      if (row.kind === 'date') return answersTableDateText(row.field, m) !== ''
      if (row.kind === 'heading') return true
      const question = definition.questions.find((one) => one.key === row.question)
      if (question !== undefined && !questionShown(question, m.docAnswers)) return false
      if (row.newLayoutOnly !== true) return true
      if (question === undefined || questionRequired(question, m)) return true
      const value = docAnswerOf(m.docAnswers, row.question)
      return typeof value === 'boolean' || hasVisibleText(value)
    })
    if (rows.length === 0) return null;
    const yesNoWord = (value: boolean): string => {
      if (!hindiDraft) return value ? 'Yes' : 'No';
      return (value ? catalogueHindi('doctype.answer.yes') : catalogueHindi('doctype.answer.no')) ?? (value ? 'Yes' : 'No');
    };
    const answerText = (key: string): string => {
      const value = docAnswerOf(m.docAnswers, key);
      if (typeof value === 'boolean') return yesNoWord(value);
      return hasVisibleText(value) ? suitCourtAnswerText((value as string).trim()) : BLANK_DETAIL;
    };
    const labelText = (row: { label: string; labelHi: string }): string =>
      applyNumeralScript(hindiDraft ? row.labelHi : row.label, numerals);
    const block: DocTable = {
      kind: 'table',
      id: i.newId(),
      columns: [{ label: '', widthPct: 40, align: 'left' }, { label: '', widthPct: 60, align: 'left' }],
      rows: rows.map((row) => (row.kind === 'heading'
        ? { header: false, cells: [textCell(labelText(row), true), textCell('', false)] }
        : { header: false, cells: [textCell(labelText(row), false),
          textCell(referencesOf(row.kind === 'date' ? answersTableDateText(row.field, m) : answerText(row.question)).text, false)] })),
      bookmark: null,
    };
    return { id: i.newId(), sectionId: null, part: null, startOnNewPage: false, blocks: [block] };
  };

  // The closing verification of an affidavit that holds no drafted verification section of its own (stay, the
  // applications, the rejoinder): the sworn model affidavit section this document lays out. The clause is built from
  // that affidavit's own paragraphs and the basis the advocate chose for each, and printed through the same
  // verification block as the petition's: heading, clause, Place, Date, DEPONENT.
  // The slot names the section it verifies (`closes`), never a key suffix: the evidence affidavit's closing key
  // does not end in `_affidavit`. The named section must be a sworn model section of this definition that prints.
  const affidavitVerificationSection = (affidavitKey: SectionKey): DocSection | null => {
    const clause = closingVerificationClause(m, definition, affidavitKey, (paragraph) => labels.get(paragraph.id) ?? null,
      { language: hindiDraft ? 'hi' : 'en', hindiLines: i.hindiLines === true });
    if (clause === null) return null;
    const blocks: DocBlock[] = partBlocks('verification_block');
    const drafted: DocParagraph = {
      kind: 'paragraph', id: i.newId(), label: null,
      runs: [runFor(clause, null, 'verification')], align: t.body.alignment, keepWithNext: false,
      bookmark: claimBookmark('verification_clause'),
    };
    const at = blocks.findIndex((block) => block.kind === 'heading');
    if (at >= 0) blocks.splice(at + 1, 0, drafted);
    else {
      const title = headingTitle('verification');
      const head = title === null ? [] : [heading(title, 'verification', 'verification_heading')];
      blocks.splice(0, 0, ...head, drafted);
    }
    // The signature follows the clause and the template's own lines, as it does in the petition's verification.
    const close = verificationBlockClosingLine(affidavitKey);
    if (close !== undefined) blocks.push(...partBlocks(close));
    keepSignatureTogether(blocks, drafted);
    return { id: i.newId(), sectionId: null, part: 'verification_block', startOnNewPage: false, blocks };
  };

  // Nothing is sworn that the advocate did not draft: the verification prints only where the matter holds written text
  // for the verification of this document. A closing block with no section of its own swears to the section its slot
  // names in `closes` and prints only when that section states a basis for at least one of its paragraphs.
  // The same rule the download gate reads (verificationPrints), so a verification is printed exactly where the gate
  // does not stop the file for it.
  const verificationSection = (sectionId: SectionId | null, closes: SectionKey | undefined): DocSection | null => {
    if (!verificationPrints(m, definition, { sectionId, closes }, (paragraph) => labels.get(paragraph.id) ?? null)) {
      warnings.push({ code: 'verification_empty', detail: null });
      return null;
    }
    if (sectionId === null) return closes === undefined ? null : affidavitVerificationSection(closes);
    return partSection('verification_block', sectionId);
  };

  const slotSection = (slot: ResolvedSlot): DocSection | null => {
    switch (slot.kind) {
      case 'part':
        if (slot.component === 'index') return null;
        if (slot.component === 'memoOfParties' && !t.components.memoOfParties) return null;
        if (slot.part === 'verification_block') return verificationSection(slot.sectionId, slot.closes);
        return partSection(slot.part, slot.sectionId);
      case 'model':
        return modelSection(slot.section, slot.required);
      case 'list_of_dates':
        return listOfDatesSection();
      case 'earlier_proceedings':
        return earlierProceedingsSection();
      case 'alternative_remedy':
        return wantsAlternativeRemedy(m) ? partSection('alternative_remedy', null) : null;
      case 'answers_table':
        return answersTableSection();
    }
  };

  // Every section the index can list must carry a bookmark this file really places, and a part's own template lines
  // carry none. The first block of a section that has none takes the section's start mark.
  const withStartBookmark = (section: DocSection): DocSection => {
    const at = section.blocks.findIndex((block) => block.kind !== 'pageBreak');
    if (at < 0) return section;
    const block = section.blocks[at];
    if (block === undefined || block.kind === 'pageBreak' || block.bookmark !== null) return section;
    const blocks = [...section.blocks];
    blocks[at] = { ...block, bookmark: claimBookmark(`${section.sectionId ?? section.part ?? section.id}_start`) };
    return { ...section, blocks };
  };

  // Anything the matter holds for this document that no slot prints would be dropped without a word, so it is
  // reported. section_missing keeps its own meaning: a required section with nothing in it. A key that belongs to
  // another definition is that document's text and not this file's, so it is left alone in silence.
  const otherSectionKeys = new Set<string>();
  for (const other of REGISTRY.definitions) {
    if (other.id === definition.id) continue;
    for (const section of other.sections) otherSectionKeys.add(section.key);
  }
  const printed = new Set<SectionId>();
  for (const slot of slots) {
    if (slot.kind === 'model') printed.add(slot.section);
    else if (slot.kind === 'list_of_dates') printed.add('list_of_dates');
    else if (slot.kind === 'part' && slot.sectionId !== null) printed.add(slot.sectionId);
  }
  for (const [key, draft] of Object.entries(m.sections)) {
    if (draft === undefined || printed.has(key as SectionId)) continue;
    if (!sectionDefs.has(key) && otherSectionKeys.has(key)) continue;   // the other document's sections are not this file's
    const revision = revisionInForce(draft);
    if (revision === null) continue;                                    // a pointer that names nothing is revision_missing
    if (!revision.paragraphs.some(paragraphPrints)) continue;
    warnings.push({ code: 'section_not_printed', detail: key });
  }
  // A paper whose filing order holds no index lists no annexure anywhere, so annexures entered for it are named once.
  // The stay is filed with its writ, whose index lists them.
  if (m.annexures.length > 0 && definition.parent === null && !printsIndex(definition, t)) {
    warnings.push({ code: 'annexures_not_listed', detail: null });
  }

  // The typed particulars of an appeal print under the memo of parties, label and value as the advocate typed them.
  // A blank optional field prints nothing; a field type with no particulars has none.
  const appealParticularsSection = (): DocSection | null => {
    const view = appealParticularsView(definition.id, m.fieldValues)
    const dateRows = isNewPaperLayout(m) ? appealDateRows(definition.id, m.dateValues) : []
    if (view.lines.length === 0 && dateRows.length === 0) return null
    const labelOf = (key: string, fallback: string): string =>
      applyNumeralScript(hindiDraft ? (catalogueHindi(key) ?? fallback) : fallback, numerals)
    const blocks: DocBlock[] = view.rows.filter((row) => row.value !== '').map((row) => ({
      kind: 'paragraph',
      id: i.newId(),
      label: null,
      runs: [runFor(referencesOf(`${labelOf(`doctype.field.${row.key}`, row.label)}: ${row.value}`).text, null, null)],
      align: t.body.alignment,
      keepWithNext: false,
      bookmark: null,
    }))
    const dateStyle = paperChoicesOf(m).dateStyle ?? 'dmy_words'
    const lang = m.draftLanguage ?? 'en'
    for (const row of dateRows) {
      const written = formatPaperDate(row.date, dateStyle, lang, draftNumerals(m))
      const fallback = row.label
      const label = hindiDraft ? (hindiDateLabel(row.key) ?? fallback) : fallback
      blocks.push({
        kind: 'paragraph',
        id: i.newId(),
        label: null,
        runs: [runFor(referencesOf(`${applyNumeralScript(label, numerals)}: ${written}`).text, null, null)],
        align: t.body.alignment,
        keepWithNext: false,
        bookmark: null,
      })
    }
    return { id: i.newId(), sectionId: null, part: null, startOnNewPage: false, blocks }
  };

  const openingsShown = new Set<StandardPartId>();

  const body: DocSection[] = [];
  for (const slot of slots) {
    if (slot.kind === 'model') {
      const opening = SHARED_OPENING[slot.section];
      if (opening !== undefined && !openingsShown.has(opening) && sectionHasText(m, slot.section)) {
        openingsShown.add(opening);
        body.push({ id: i.newId(), sectionId: null, part: opening, startOnNewPage: false,
          blocks: partBlocks(opening) });
      }
    }
    const section = slotSection(slot);
    if (section !== null) {
      body.push(section);
    }
    if (slot.kind === 'part' && slot.part === 'memo_of_parties') {
      const particulars = appealParticularsSection();
      if (particulars !== null) body.push(particulars);
    }
  }
  // A counter affidavit names the respondent it is filed for above the oath, the opening line that names the deponent.
  if (definition.id === 'counter_affidavit') {
    const oathAt = body.findIndex((section) => section.part === 'affidavit_opening');
    if (oathAt >= 0) {
      const titleSection: DocSection = { id: i.newId(), sectionId: null, part: null, startOnNewPage: false,
        blocks: [heading(counterAffidavitHeadingFor(m), null, 'counter_affidavit_title')] };
      body.splice(oathAt, 0, titleSection);
    }
  }
  // A type that asks for its own title in the body prints it as a heading after the cause title, never before it.
  // An answer that renames the paper renames this heading too, so it never disagrees with the rest of the file.
  const printedTitle = documentTitleHeadingFor(definition, m, i.hindiLines === true);
  if (titleHeadingPrintsFor(definition, m) && printedTitle.trim() !== '') {
    const titleSection: DocSection = { id: i.newId(), sectionId: null, part: null, startOnNewPage: false,
      blocks: [heading(printedTitle, null, 'document_title_heading')] };
    const causeAt = body.findIndex((section) => section.part === 'cause_title');
    body.splice(causeAt >= 0 ? causeAt + 1 : 0, 0, titleSection);
  }

  // A new draft's notice prints its fixed opening block outside the model-written sections; an old draft prints no
  // opening, as it was built before (noticeParties.ts). The fixed Dated line of the notice prints its notice date
  // (or a fill-in line), so no paper-date line is added for a notice.
  if (definition.family === 'notice' && isNewPaperLayout(m)) {
    applyNoticeOpening(body, { matter: m, definition, hindi: hindiDraft, align: t.body.alignment,
      newId: i.newId, warnings });
  } else if (isNewPaperLayout(m)) {
    // An old draft prints as on 50aecd18: no paper-date line is added for it.
    // A date the paper itself is made on prints one date line at the foot of the advocate's block: the typed date when
    // there is one, in the draft's language and date style, else a hand-fill blank in the draft's language. It takes
    // the place of a blank signature date line, so a notice never carries two blank date lines.
    const paperDate = requiredPaperDate(m, definition)
    if (paperDate !== null) {
      const lineText = `${hindiDraft ? 'दिनांक' : 'Dated'}: ${paperDate.text ?? '________'}`
      const line: DocParagraph = {
        kind: 'paragraph', id: i.newId(), label: null,
        runs: [runFor(lineText, null, null)],
        align: t.body.alignment, keepWithNext: false, bookmark: null,
      }
      const textOf = (paragraph: DocParagraph): string => paragraph.runs.map((run) => run.text).join('').trim()
      const blankDate = /^(?:Date|दिनांक)\s*:\s*_{2,}$/
      const anyDate = /^(?:Date|दिनांक)\s*:/
      const canReplace = (paragraph: DocParagraph): boolean => paperDate.text !== null
        ? anyDate.test(textOf(paragraph)) : blankDate.test(textOf(paragraph))
      let replaced = false
      for (let at = body.length - 1; at >= 0 && !replaced; at -= 1) {
        const section = body[at]
        if (section === undefined || (section.part !== 'advocate_block' && section.part !== 'verification_block')) continue
        const found = section.blocks.findIndex((block) => block.kind === 'paragraph' && canReplace(block))
        if (found < 0) continue
        const target = section.blocks[found] as DocParagraph
        const blocks = section.blocks.map((block, index) => index === found
          ? { ...target, runs: [runFor(lineText, null, null)], align: target.align, keepWithNext: target.keepWithNext }
          : block)
        body[at] = { ...section, blocks }
        replaced = true
      }
      if (!replaced) {
        const last = body[body.length - 1]
        if (last === undefined) {
          body.push({ id: i.newId(), sectionId: null, part: null, startOnNewPage: false, blocks: [line] })
        } else {
          body[body.length - 1] = { ...last, blocks: [...last.blocks, line] }
        }
      }
    }
  }

  // A cause-title type prints its UNDER line inside the cause title (parts.ts, after the built court and case-number
  // lines). A type with no cause title (a notice) prints the line under its opening heading: the document's title.
  const filedUnderSection = (sections: readonly DocSection[]): DocSection[] => {
    if (!filedUnderAsked || underLine === undefined) return [...sections];
    // The cause title and the stay title print the line under their own case-number line (parts.ts).
    if (sections.some((section) => section.part === 'cause_title' || section.part === 'stay_title')) return [...sections];
    const first = sections[0];
    if (first === undefined) return [...sections];
    // The opening block stays together: the UNDER line under the title keeps with the subject line below it.
    const line: DocParagraph = {
      kind: 'paragraph', id: i.newId(), label: null,
      runs: [runFor(underLine, null, null)],
      align: 'center', keepWithNext: true, bookmark: null,
    };
    const blocks = [...first.blocks];
    const headingAt = blocks.findIndex((block) => block.kind === 'heading');
    blocks.splice(headingAt < 0 ? 0 : headingAt + 1, 0, line);
    return sections.map((section, index) => (index === 0 ? { ...first, blocks } : section));
  };

  const placedBody = filedUnderSection(body).map(withStartBookmark);
  // The order of the index, the memo of parties and the cause title is the draft's choice; the three keep the places
  // they hold in the file and only trade places among themselves, so no pleading text moves. The index rows read
  // the paper in that same final order, so the list the reader turns to names the parts as they are printed.
  let ordered: readonly DocSection[];
  if (!isNewPaperLayout(m) || !printsIndex(definition, t)) {
    const index = indexSection(placedBody);
    ordered = applyPaperOrder(index === null ? placedBody : [index, ...placedBody], choices);
  } else {
    const marker: DocSection = { id: '', sectionId: null, part: 'index', startOnNewPage: false, blocks: [] };
    const orderedWithMarker = applyPaperOrder([marker, ...placedBody], choices);
    const orderedBody = orderedWithMarker.filter((section) => section !== marker);
    const index = indexSection(orderedBody);
    ordered = index === null
      ? orderedBody
      : orderedWithMarker.map((section) => (section === marker ? index : section));
  }
  const placed = placePageStarts(ordered, t);
  const sections = wantsBreakBeforeFacts(choices) ? breakBefore(placed, 'facts') : placed;

  return {
    kind: 'case-document',
    version: 1,
    document: i.document,
    title: i.title,
    ...(titleVariant === null ? {} : { documentTitle: documentTitleFor(definition, m.docAnswers, m.draftLanguage) }),
    templateId: t.id,
    templateRevision: t.revision,
    paperSize: i.paperSize,
    sections,
    bookmarks,
    warnings,
    builtAt: i.now,
    // Absent when the advocate set no margin override, so the document has the same shape as before.
    ...(i.margins === undefined ? {} : { margins: i.margins }),
    // Present only for a new draft, so an old draft keeps the document shape it had.
    ...(isNewPaperLayout(m) ? { paperLayout: NEW_PAPER_LAYOUT } : {}),
    // Absent when nothing is confirmed, so a document that carries no confirmation is shaped exactly as before.
    ...(confirmedCitations.length === 0 ? {} : { confirmedCitations }),
  };
};
