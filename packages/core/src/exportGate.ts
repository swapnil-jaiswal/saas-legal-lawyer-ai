// One place decides whether Download may fire. Blocking faults stop the export; advisories only warn.
import type { ExportGateFn } from './signatures45';
import type { AnnexureReport, ExportGate, ExportGateInput, ExportGateItem, ExportGateItemId } from './export';
import type { DocumentId, MatterBodyV1, Paragraph, SectionId } from './matter';
import type { BlockSpec, CourtTemplateV1 } from './courtFormat';
import { stripUnlisted, CITE_MARKER_SOURCE, findCitations, resolveAuthorities } from './citations';
import type { Authority, AuthorityEntry, ManualConfirmationRecord } from './citations';
import { sanitizeManualConfirmations } from './manualCitation';
// The one place format the workspace writes and this gate reads, so the two sides of the rule cannot drift.
import { PLACE_SEPARATOR as PLACE_SEPARATOR_FROM_RULE } from './selfCheck';
import { revisionInForce } from './sections';
import { basisOf } from './oneBasis';
import { paragraphLabels } from './paragraphLabels';
import { MARK_SPAN, markDigits, normaliseMarks } from './markText';
import { leftoverPlaceholders, resolveExportRefs } from './exportRefs';
import type { PlaceholderKind } from './exportRefs';
import { definitionFor, noticeSubjectTextFor, printedSwornTexts, printsCauseTitle, printsListOfDates, requiredSectionsFor,
  sectionAsksBasisIn, sectionHasText, swornVerificationScope, verificationPrints, verificationRefIdsFor, verificationRuleNeedsReview } from './buildDocument';
import { resolveSlots } from './doctypeRegistry';
import type { DocTypeDefinition } from './doctype';
import { causeSideLabelsFor } from './causeLabels';
import { AFFIDAVIT_OPENING_SECTIONS, printedRolesFor, asRead, holdsPlaceholder, holdsWrittenDate, printedTexts, readings,
  sectionsOf, templatePrintsBlankBenchLine, templatePrintsCaseDetail, unconfirmedChronology } from './printedTexts';
import type { PrintedText } from './printedTexts';
import { neededCaseDetailsFor } from './neededCaseDetails';
import { caseNumberFor } from './caseNumber';
import type { DocSectionDef } from './doctype';
import { isIsoDate } from './drafts';
import { realParties } from './hiddenWords';
import { questionRequired, docAnswerOf, questionShown } from './docAnswers';
import { filedUnderAnswer, filedUnderHasBlank, filedUnderRequired, FILED_UNDER_DETAIL, FILED_UNDER_KEY } from './filedUnder';
import { appealParticularsView } from './doctypes/appeals';
import { impugnedAnnexuresOf, requiresImpugnedAnnexure } from './indexPlan';
import { hasDraftText, hasVisibleText } from './visibleText';
import { paragraphPrints, printsAfterCleanup } from './paragraphPrints';
import { deponentEntry, deponentOnRegister, deponentOnRegisterFor, earlierPetitionAnswerPrinted, earlierPetitionNoneConflictDetail, earlierPetitionNothingStated, earlierPetitionQuestion, earlierPetitionRefsPrinted, earlierPetitionStatement } from './filingChoices';
import { counterAffidavitVerificationWarnings } from './counterAffidavitCheck';
import { requiredDateKind } from './doctypes';
import { demandNeedsReading, chequeSumMismatch, chequeSumConfirmed } from './chequeSum';
import { amountText, demandAmountBlank, demandFigures, demandState, DEMAND_AMOUNT_BLANK, isBlankAppDemand, markedFigures, toAsciiDigits } from './noticeDemand';
import { chequeDemand as typedChequeDemand, readAmount, readAmountLegacy } from './amountWords';
import { UI_CATALOGUE } from './i18n';
import { partySideReport } from './partySides';
import { unansweredCounterParas } from './rejoinderCoverage';
import { isNewPaperLayout } from './paperLayout';
import { NOTICE_FILL, noticeBodyTypedOpening, noticeDateLine, noticeOpening, noticeOpeningWanted } from './noticeParties';
import { printLanguageOf } from './hindiPrint';
import { findNoticeCourtWords, findNoticeSideWords, noticeSideWordsFor } from './noticeSideWords';

// The sections that stopped a download on 50aecd18 (their definitions marked blocksWhenEmpty then). A section that
// only the later text rule (withRequiredSectionsHoldingText) marked blocks in a new draft; in an old draft it warns.
const OLD_BLOCKING_SECTION_KEYS: ReadonlySet<string> = new Set([
  'application', 'application_affidavit', 'application_prayer', 'balance_of_convenience', 'injunction_prayer',
  'irreparable_injury', 'prima_facie_case', 'rejoinder_para_wise',
]);
// A condonation application with no text in its own section or in its supporting affidavit only warns and never
// stops the download (agreed default, gf449): the base never marked these two sections blocksWhenEmpty, and the
// new-draft stop on an empty required section leaves exactly these two out.
const CONDONATION_WARN_ONLY_SECTION_KEYS: ReadonlySet<string> = new Set(['application', 'application_affidavit']);

// The items that could stop a download on 50aecd18 (read from its exportGate.ts). An item of any check added later
// only warns in an old draft (without paperLayout 2), so the draft written in the earlier build is not held back by a
// check it never had. An item in this list that blocks in more cases now keeps its narrower old-draft condition beside
// the check itself (sections_missing, OLD_BLOCKING_SECTION_KEYS).
const OLD_BLOCKING_ITEM_IDS: ReadonlySet<ExportGateItemId> = new Set([
  'citations', 'sworn_basis', 'revision_missing', 'impugned_order_missing', 'appeal_particulars',
  'filed_under_missing', 'required_answer_missing', 'party_role_missing', 'sections_missing',
  'verification_missing', 'import_pending', 'doctype_unknown', 'template_invalid', 'refs_missing',
  'token_unknown', 'placeholder_left', 'register_undecided', 'register_redraft', 'register_unread',
]);

// The order the panel shows and the order blockedBy is reported in.
const ITEM_ORDER: readonly ExportGateItemId[] = ['citations', 'sworn_basis', 'revision_missing', 'annexures',
  'impugned_order_missing', 'appeal_particulars', 'details_missing', 'filed_under_missing', 'required_answer_missing', 'required_date_missing', 'earlier_petition', 'party_role_missing', 'party_side_missing', 'sections_missing', 'verification_missing', 'verification_numbers', 'counter_paragraphs_unanswered', 'dates_unconfirmed', 'dates_not_printed',
  'format_unconfirmed', 'import_pending', 'cheque_demand_missing', 'cheque_demand_unclear', 'cheque_demand_amount',
  'notice_side_words', 'notice_court_words',
  'registry_defects', 'doctype_unknown', 'template_invalid', 'refs_missing', 'token_unknown', 'placeholder_left',
  // C6b: the case register items come last and are reported only while the caller hands over registerBlocks.
  'register_undecided', 'register_redraft', 'register_unread'];
// The two register items, absent from the list whenever the switch is off (no registerBlocks was handed over).
const REGISTER_ITEMS: readonly ExportGateItemId[] = ['register_undecided', 'register_redraft', 'register_unread'];
// A blank paragraph is not printed, so it needs no basis and could not be found on the screen either. A paragraph that
// shows no visible character is blank, read through the one shared test (visibleText.ts).
const lacksBasis = (m: MatterBodyV1, paragraph: Paragraph): boolean => basisOf(m, paragraph) === null && paragraphPrints(paragraph);
// The section 138 notice demand: missing, unclear and amount checks only warn. The one block is the app's own demand
// paragraph, word for word, with underscores still in the sum's place. The amount is compared only when the demand
// section holds exactly one figure with Rs., ₹, रु. or रुपये before or after it; a difference warns with both figures.
// In every other case one soft note asks the advocate to check the amount in the demand. With nothing entered at all
// there is nothing to compare yet, so the check says Nothing entered, never Pass.
const AMOUNT_DEMAND_NOTE = (): string => UI_CATALOGUE['export_panel.detail.amount_check_demand']?.en
  ?? 'Check the amount in the demand yourself';
// The check of a new draft's notice body: a demand whose sum is still a blank blocks, the sum is compared only when
// the one marked figure stands in the demand itself, and with nothing entered at all the check says Nothing entered,
// never Pass. Both the demanded amount typed in its box and the figure in the demand must be the cheque amount.
const newBodyChequeDemand = (m: MatterBodyV1, paragraphs: readonly string[]): { status: 'pass' | 'warn' | 'block' | 'empty'; detail: readonly string[] } => {
  const raw = (key: string): string => {
    const value = docAnswerOf(m.docAnswers, key)
    return typeof value === 'string' ? value.trim() : ''
  }
  const chequeRaw = raw('cheque_amount')
  const demandRaw = raw('demand_amount')
  // An empty cheque amount is stopped once by the required answer, naming the amount of the cheque; the amount
  // check then says nothing was entered, never Pass. An old draft never reaches this check.
  if (chequeRaw === '') return { status: 'empty', detail: [] };
  // Another sum in the demand than the cheque amount holds the download, unless the advocate confirmed for these
  // very sums what explains them (a part payment endorsed on the cheque, or interest and costs): then it is a warning.
  const mismatch = chequeSumMismatch(m, paragraphs)
  if (mismatch !== null) {
    return { status: chequeSumConfirmed(m, mismatch) ? 'warn' : 'block', detail: [mismatch.cheque, mismatch.demanded] };
  }
  const figures = demandFigures(paragraphs)
  const figure = figures.length === 1 ? figures[0] : undefined
  if (figure !== undefined && figure.value !== null) {
    const cheque = readAmount(toAsciiDigits(chequeRaw))
    const demanded = demandRaw === '' ? cheque : readAmount(toAsciiDigits(demandRaw))
    if (cheque.complete && cheque.value !== null && demanded.complete && demanded.value !== null) {
      const sum = Math.round(cheque.value * 100)
      // Only the exact cheque amount passes: another figure beside a sum in words is for the advocate to check.
      if (figure.value !== sum || demandNeedsReading(paragraphs)) return { status: 'warn', detail: [AMOUNT_DEMAND_NOTE()] };
      if (Math.round(demanded.value * 100) !== sum) {
        return { status: 'warn', detail: [amountText(chequeRaw), amountText(demandRaw)] };
      }
      return { status: 'pass', detail: [] };
    }
  }
  return { status: 'warn', detail: [AMOUNT_DEMAND_NOTE()] };
};
// The check of the notice body: an old draft keeps the check it shipped with (one marked figure anywhere in the body
// compared with the typed cheque amount, a notice with no marked figure read from its typed answers, and with
// nothing entered at all the check says Nothing entered, never Pass).
const bodyChequeDemand = (m: MatterBodyV1, document: DocumentId, paragraphs: readonly string[]): { status: 'pass' | 'warn' | 'block' | 'empty'; detail: readonly string[] } => {
  if (paragraphs.some((text) => isBlankAppDemand(text))) return { status: 'block', detail: [DEMAND_AMOUNT_BLANK] };
  // A new notice whose recognized demand still leaves its sum blank blocks the download, whatever its wording.
  if (isNewPaperLayout(m) && demandAmountBlank(paragraphs)) return { status: 'block', detail: [DEMAND_AMOUNT_BLANK] };
  if (isNewPaperLayout(m)) return newBodyChequeDemand(m, paragraphs);
  const figures = markedFigures(paragraphs);
  // A notice whose body holds no marked figure is compared by its typed answers, as before the demand section was
  // read, when both answers are typed or the body carries no demand at all (an untouched demand then follows the
  // cheque amount through its question's fallback). Otherwise the demand section gives the soft note.
  if (figures.length === 0) {
    const raw = (key: string): string => {
      const value = docAnswerOf(m.docAnswers, key)
      return typeof value === 'string' ? value.trim() : ''
    }
    const chequeRaw = raw('cheque_amount')
    const demandRaw = raw('demand_amount')
    if (paragraphs.some((text) => hasVisibleText(text)) && demandState(paragraphs) === 'none') {
      return typedChequeDemand(m, document);
    }
    if (chequeRaw !== '' && demandRaw !== '') {
      const left = readAmount(chequeRaw)
      const right = readAmount(demandRaw)
      if (left.complete && left.value !== null && right.complete && right.value !== null) {
        return left.value === right.value ? { status: 'pass', detail: [] }
          : { status: 'warn', detail: [AMOUNT_DEMAND_NOTE()] };
      }
      return typedChequeDemand(m, document);
    }
  }
  const enter = readAmountLegacy(docAnswerOf(m.docAnswers, 'cheque_amount'));
  if (figures.length === 1 && figures[0] !== undefined && figures[0].value !== null
      && enter.complete && enter.value !== null) {
    if (Math.round(enter.value * 100) === figures[0].value) return { status: 'pass', detail: [] };
    return { status: 'warn', detail: [amountText(docAnswerOf(m.docAnswers, 'cheque_amount')), amountText(figures[0].text)] };
  }
  if (figures.length === 0 && !enter.complete) return { status: 'empty', detail: [] };
  return { status: 'warn', detail: [AMOUNT_DEMAND_NOTE()] };
};
const chequeDemand = (m: MatterBodyV1, document: DocumentId): { status: 'pass' | 'warn' | 'block' | 'empty'; detail: readonly string[] } => {
  if (document !== 'notice_ni_138') return { status: 'pass', detail: [] };
  const paragraphs = revisionInForce(m.sections.notice_body)?.paragraphs.map((p) => p.text) ?? [];
  return bodyChequeDemand(m, document, paragraphs);
};
// Titles of the sections of this document whose non-blank paragraphs are sworn to without a stated basis, in
// definition order. A printed sworn text (a verification or any affidavit, source model, with text in force) swears
// its own paragraphs and every paragraph of each section its definition names in contextFrom. Only a section whose
// card asks for a basis counts (sectionAsksBasis), so nothing can stop a download the advocate has no place to put
// right; the grounds and the prayer are the one named exception. The sworn sections of another document of the same
// matter do not print in this file and do not count. A blank paragraph prints nothing, so it needs no basis. Only
// section titles reach the panel: never a paragraph id and never matter text.
function swornWithoutBasis(m: MatterBodyV1, document: DocumentId): string[] {
  const definition = definitionFor(document);
  if (definition === null) return [];
  const printed = printedSwornTexts(m, document);
  if (printed.length === 0) return [];
  const own = new Set<SectionId>(printed.map((section) => section.key));
  const context = new Set<SectionId>(printed.flatMap((section) => [...section.contextFrom]));
  const missing = (id: DocumentId, sections: readonly DocSectionDef[]): string[] => sections
    .filter((section) => (own.has(section.key) || context.has(section.key))
      && sectionAsksBasisIn(m.sections, id, section.key)
      && (revisionInForce(m.sections[section.key])?.paragraphs.some((paragraph) => lacksBasis(m, paragraph)) ?? false))
    .map((section) => section.title);
  // The stay affidavit swears to the Facts of its petition. That section belongs to the parent document, whose card
  // asks for the basis, so it is read from there.
  const held = new Set<SectionId>(definition.sections.map((section) => section.key));
  const parent = definition.parent === null ? null : definitionFor(definition.parent);
  return [
    ...(parent === null ? [] : missing(parent.id, parent.sections.filter((section) => context.has(section.key) && !held.has(section.key)))),
    ...missing(document, definition.sections),
  ];
}

// Sol #2: the sworn affidavits this layout lays out that hold text in force while the layout has no closing verification
// at all, so the file would swear to them unsigned. A verification that closes a section (`closes`) or a petition-style
// verification (`sectionId`) counts as a closing. The scope of a closing (which sworn sections its clause swears to) is
// read by verificationGaps below, whose rule is the builder's own (verificationPrints): an evidence affidavit's whole
// sworn statement is covered, and a scope whose paragraph labels are missing or repeated blocks the file. The title is
// the one the file prints.
export function unclosedAffidavitTitles(m: MatterBodyV1, definition: DocTypeDefinition): string[] {
  const slots = resolveSlots(definition);
  if (slots.some((slot) => slot.kind === 'part' && slot.part === 'verification_block')) return [];
  return slots.flatMap((slot) => {
    if (slot.kind !== 'model') return [];
    const section = definition.sections.find((one) => one.key === slot.section);
    if (section === undefined || section.source !== 'model' || !section.sworn) return [];
    return sectionHasVisibleText(m, section.key) ? [section.title] : [];
  });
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

// A cross-reference marker, exactly the form the export resolves.
const PARA_REF = /\{\{para:([A-Za-z0-9_-]+)\}\}/g;
const refIdsIn = (text: string): string[] => [...text.matchAll(PARA_REF)].flatMap((match) => (match[1] === undefined ? [] : [match[1]]));
// Whether a section holds at least one paragraph that prints something: its text is judged after the same resolving
// of references (a reference prints the label of its paragraph, or the blank the file prints when the paragraph is
// gone) and the same export clean-up the file applies. So a paragraph of zero-width marks or nothing but brackets is
// as empty here as it looks on the page, and a paragraph holding a paragraph reference is printed text. The labels
// and authorities cannot change whether anything is left: any resolved reference prints a visible word or blank.
const NO_LABELS: ReadonlyMap<string, string> = new Map();
const NO_AUTHORITIES: readonly AuthorityEntry[] = [];
const sectionHasVisibleText = (m: MatterBodyV1, sectionId: SectionId, document: DocumentId = m.docTypeId ?? 'petition'): boolean => {
  const revision = revisionInForce(m.sections[sectionId]);
  if (revision === null) return false;
  if (sectionId === 'notice_subject' && definitionFor(document)?.family === 'notice' && isNewPaperLayout(m)) {
    return revision.paragraphs.some((p) => {
      const text = resolveExportRefs(p.text, NO_LABELS, NO_AUTHORITIES).text;
      if (!printsAfterCleanup(text)) return false;
      const subject = noticeSubjectTextFor(text, true);
      return printsAfterCleanup(subject) && /[\p{L}\p{N}]/u.test(subject);
    });
  }
  return revision.paragraphs.some((p) =>
    printsAfterCleanup(resolveExportRefs(p.text, NO_LABELS, NO_AUTHORITIES).text));
};

// The required sections of this document that hold no text yet. A pointer that names no revision is the other item's
// business, so it is not counted as missing text here.
function sectionsWithoutText(m: MatterBodyV1, document: DocumentId): SectionId[] {
  return requiredSectionsFor(document).filter((sectionId) => {
    const draft = m.sections[sectionId];
    if (draft !== undefined && draft.revisions.length > 0 && revisionInForce(draft) === null) return false;
    return !sectionHasVisibleText(m, sectionId, document);
  });
}

// A citation marker, exactly the form the export resolves into a citation.
const CITE_MARKER = new RegExp(CITE_MARKER_SOURCE);

// Where the citations item stops the download, in the words of the panel: a plain citation the list does not back, a
// listed one left as plain text, or a citation marker standing in a field the citation check does not read. The check
// reads the paragraphs of the sections; a marker in a cell or a detail is printed through with nothing examining it,
// so it may not be exported. Places only, each once, in document order. A paragraph reference is not a citation and is
// never stopped here: it prints a number, and a missing one is the refs item's business.
//
// S2: a plain citation the advocate checked personally no longer stops the download at the place he checked, and the
// panel names that place. The list holds places (section, paragraph, number), never matter text, and is read only
// where the citation check reads the text (printed.checked): a marker or a citation in a cell, a detail or a row is
// printed with nothing examining it, so a self-check there covers nothing (selfCheck.ts, decision 3).
//
// A self-check frees ONE place. The workspace hands over a place only when the fingerprint of the paragraph as this
// file prints it is current, so a citation written in two paragraphs, or the same paragraph id standing in two
// sections or twice in one section with different sentences, keeps its block everywhere the advocate's own record was
// not taken. A citation text is no place: it would free every paragraph that spells the citation the same way, which
// is exactly how a check used to travel to a text it never hashed.

// A covered place: the section a paragraph prints in, the paragraph id, the number of the plain citation in that
// paragraph's own text, and which copy of that id the record hashed. A paragraph id may stand twice in one section, so
// the id alone names two texts: the copy is the position of the text among the texts that section prints with this id.
// The fields are joined by a character that never stands in an id, so an entry can be read back exactly.
const PLACE_SEPARATOR = PLACE_SEPARATOR_FROM_RULE
// An id as the draft stores it: letters, digits and the few marks an id is made of, and no separator.
const ID_TEXT = /^[\w.@#/-]{1,1024}$/
const COUNT_TEXT = /^\d{1,9}$/

// copy is null for a place written before the copy was part of it: the three fields name no copy, and the gate reads
// them as freeing at most one paragraph with that id.
interface CoveredPlace { sectionId: string; paragraphId: string; index: number; copy: number | null }

const parsePlace = (entry: string): CoveredPlace | null => {
  const parts = entry.split(PLACE_SEPARATOR)
  if (parts.length !== 3 && parts.length !== 4) return null
  const sectionId = parts[0] ?? ''
  const paragraphId = parts[1] ?? ''
  const raw = parts[2] ?? ''
  if (!ID_TEXT.test(sectionId) || !ID_TEXT.test(paragraphId) || !COUNT_TEXT.test(raw)) return null
  if (parts.length === 3) return { sectionId, paragraphId, index: Number(raw), copy: null }
  const copyText = parts[3] ?? ''
  // A copy that is not a number is no place at all: an entry this file cannot read frees nothing.
  if (!COUNT_TEXT.test(copyText)) return null
  return { sectionId, paragraphId, index: Number(raw), copy: Number(copyText) }
}

// The key of one section and one paragraph id, and of one copy of it.
const placeKey = (sectionId: string, paragraphId: string): string => `${sectionId}${PLACE_SEPARATOR}${paragraphId}`

// The self-checked places this gate may read. A field from an old draft, or one damaged by hand, holds anything: only
// a place this file can read names one. A plain citation text is no place and frees nothing: the gate never frees a
// citation everywhere it is written, only where the advocate's own record stands. A place that names its copy is kept
// apart from a place that names the id alone, so the two can never be read for each other.
interface CoveredPlaces { copies: Map<string, Set<number>>; legacy: Map<string, Set<number>> }

const coveredPlaces = (entries: readonly string[] | undefined): CoveredPlaces => {
  const places: CoveredPlaces = { copies: new Map(), legacy: new Map() }
  if (!Array.isArray(entries)) return places
  const add = (held: Map<string, Set<number>>, key: string, index: number): void => {
    const found = held.get(key)
    if (found === undefined) held.set(key, new Set([index]))
    else found.add(index)
  }
  for (const entry of entries) {
    if (typeof entry !== 'string') continue
    const place = parsePlace(entry)
    if (place === null) continue
    const key = placeKey(place.sectionId, place.paragraphId)
    if (place.copy === null) add(places.legacy, key, place.index)
    else add(places.copies, `${key}${PLACE_SEPARATOR}${String(place.copy)}`, place.index)
  }
  return places
}

// The self-checked citation numbers of ONE printed copy, or undefined when the advocate's record does not stand on it.
// A place that names its copy frees that copy and no other. A place from an old draft names no copy: it frees the id
// where the section prints one copy of it, and frees nothing where the id stands twice, because no reader can tell
// which copy the record hashed (selfCheck.ts, PLACE_SEPARATOR).
const coveredAt = (places: CoveredPlaces, printed: PrintedText, copy: number | undefined,
  printedCopies: ReadonlyMap<string, number>): ReadonlySet<number> | undefined => {
  if (copy === undefined) return undefined
  const key = placeKey(printed.sectionId, printed.itemId)
  const exact = places.copies.get(`${key}${PLACE_SEPARATOR}${String(copy)}`)
  if (exact !== undefined) return exact
  if ((printedCopies.get(key) ?? 0) !== 1) return undefined
  return places.legacy.get(key)
}

// The citations one reading of a text holds, in the order the workspace numbers them: the merged spans of the removals
// and the unmarked citations together, sorted by where they stand.
const citationSpans = (text: string, list: readonly Authority[], allow: readonly string[]): { start: number }[] => {
  const read = stripUnlisted(text, list as Authority[], allow as string[])
  return [...read.removed, ...read.unmarked].sort((a, b) => a.start - b.start)
}

// How many citations in this reading still block, once the places covered by the advocate's own check are lifted.
const blockingCount = (text: string, list: readonly Authority[], allow: readonly string[],
  covered: ReadonlySet<number> | undefined): number => {
  if (covered === undefined || covered.size === 0) return stripUnlisted(text, list as Authority[], allow as string[]).blocking
  const spans = citationSpans(text, list, allow)
  let blocking = 0
  spans.forEach((_span, at) => { if (!covered.has(at)) blocking += 1 })
  return blocking
}

// The manual confirmation the export gate accepts for one entry (manualCitation.ts), or null. Only an entry with no
// Indian Kanoon judgment and source 'manual' can be hand-confirmed: an IK authority keeps its own findings and never
// becomes confirmed by a manual record attached to it. The panel reads this same rule so its badge matches the gate.
export function acceptedManualConfirmation(
  entry: Pick<AuthorityEntry, 'source' | 'authority' | 'manualConfirmation'> | null | undefined,
): ManualConfirmationRecord | null {
  const authority = entry?.authority;
  if (typeof authority?.id !== 'string' || authority.id === '') return null;
  if (typeof authority.ikDocId !== 'string' || authority.ikDocId.trim() !== '') return null;
  if (entry?.source !== 'manual') return null;
  const [record] = sanitizeManualConfirmations([entry.manualConfirmation]);
  return record !== undefined && record.authorityId === authority.id ? record : null;
}

// The ids of the authorities whose manual confirmation the export gate accepts.
export function manualAuthorityIds(entries: readonly AuthorityEntry[]): Set<string> {
  const ids = new Set<string>();
  for (const entry of Array.isArray(entries) ? entries : []) {
    const record = acceptedManualConfirmation(entry);
    if (record !== null) ids.add(record.authorityId);
  }
  return ids;
}

// Whether one citation text stands for a judgment the advocate confirmed by hand. The same resolver the export gate
// reads (resolveAuthorities), so a confirmation of a judgment covers each of its parallel citations, in every gate.
export function manualCitationCover(entries: readonly AuthorityEntry[]): (citation: string) => boolean {
  const ids = manualAuthorityIds(entries);
  if (ids.size === 0) return () => false;
  const list = entries.map((entry) => entry.authority);
  return (citation) => {
    if (typeof citation !== 'string' || citation === '') return false;
    const [resolved] = resolveAuthorities([{ text: citation, start: 0, end: citation.length }], list);
    return resolved?.authorityId != null && ids.has(resolved.authorityId);
  };
}

// The authorities the advocate confirmed by hand: a citation of one of these judgments is accepted like a checked
// one, while every other citation keeps its block.
function manuallyConfirmed(m: MatterBodyV1): Set<string> {
  const ids = new Set<string>();
  for (const entry of m.authorities) {
    const record = acceptedManualConfirmation(entry);
    if (record !== null) ids.add(record.authorityId);
  }
  return ids;
}

// Where the citations of manually confirmed authorities stand in the text, so the gate can lift their places
// without losing the index numbering of the other citations in the same paragraph.
function manualCitationStarts(text: string, list: readonly Authority[], manual: ReadonlySet<string>): Set<number> {
  if (manual.size === 0) return new Set<number>();
  const resolved = resolveAuthorities(findCitations(text), list as Authority[]);
  return new Set(resolved.filter((entry) => entry.authorityId !== null && manual.has(entry.authorityId))
    .map((entry) => entry.match.start));
}

// The same text with citations of manually confirmed authorities blanked out, so stripUnlisted no longer counts
// them. One boolean records whether any was found, so the panel can say a check by the advocate freed this place.
function maskManualCitations(text: string, list: readonly Authority[], manual: ReadonlySet<string>): { text: string; present: boolean } {
  if (manual.size === 0) return { text, present: false };
  const matches = findCitations(text).map((match) => match);
  const resolved = resolveAuthorities(matches, list as Authority[]);
  const spans = resolved.filter((entry) => entry.authorityId !== null && manual.has(entry.authorityId))
    .map((entry) => entry.match).sort((a, b) => a.start - b.start);
  if (spans.length === 0) return { text, present: false };
  let out = '';
  let cursor = 0;
  for (const span of spans) {
    if (span.start < cursor) continue;
    out += text.slice(cursor, span.start) + ' '.repeat(span.end - span.start);
    cursor = span.end;
  }
  out += text.slice(cursor);
  return { text: out, present: true };
}

// The places the citations item reports: where the download still stops, and where a self-check is the only reason
// it no longer does. A place named as covered is one that would have stopped the file but for the self-check, so the
// panel says "checked by you, not by the app" only about a citation the advocate's own record carried.
function citationReport(m: MatterBodyV1, printed: readonly PrintedText[],
  selfChecked: readonly string[]): { blocking: string[]; covered: string[] } {
  const list = m.authorities.map((entry) => entry.authority);
  const allow = m.earlierProceedingRefs;
  const covered = coveredPlaces(selfChecked);
  const manual = manuallyConfirmed(m);
  const blocking: string[] = [];
  const coveredHere: string[] = [];
  const add = (places: string[], place: string): void => {
    if (!places.includes(place)) places.push(place);
  };
  // Which copy of its id each printed paragraph is, and how many copies that section prints of each id. A copy is
  // counted by what the file prints and in the order it prints: a paragraph with no text prints nothing and takes no
  // place, and the workspace numbers copies by the same rule, so the two sides of the place can never disagree.
  const printedCopies = new Map<string, number>();
  const copyAt = new Map<PrintedText, number>();
  for (const one of printed) {
    if (!one.checked) continue;
    const key = placeKey(one.sectionId, one.itemId);
    const at = printedCopies.get(key) ?? 0;
    copyAt.set(one, at);
    printedCopies.set(key, at + 1);
  }
  for (const one of printed) {
    const texts = readings(one.text);
    const manualRead = texts.map((text) => maskManualCitations(text, list, manual));
    const manualHere = manualRead.some((read) => read.present);
    const before = manualHere || texts.some((text) => stripUnlisted(text, list, allow).blocking > 0);
    // Only a place the citation check reads can carry a self-check, and only the copy whose own fingerprint is
    // current is in the list: a second paragraph with the same id but another sentence is another copy, so it keeps
    // its block.
    const mine = one.checked ? coveredAt(covered, one, copyAt.get(one), printedCopies) : undefined;
    const after = manualHere
      ? texts.some((text) => {
        // Manual citations are lifted by their own place in the citation order, alongside the places a self-check
        // covers, so a plain citation checked by the advocate in the same paragraph stays covered.
        const covered = new Set<number>(mine ?? []);
        const starts = manualCitationStarts(text, list, manual);
        citationSpans(text, list, allow).forEach((span, at) => { if (starts.has(span.start)) covered.add(at); });
        return blockingCount(text, list, allow, covered) > 0;
      })
      : mine === undefined ? before
        : texts.some((text) => blockingCount(text, list, allow, mine) > 0);
    const unchecked = !one.checked && texts.some((text) => CITE_MARKER.test(text));
    if (unchecked || after) add(blocking, one.place);
    else if (before) add(coveredHere, one.place);
  }
  return { blocking, covered: coveredHere };
}

// The text a verification slot swears to: its own section (or the affidavit it closes) and the sworn sections it reads. A
// verification that reads no sworn section (a pleading verified as a whole: the counter affidavit, the replication)
// reads the body it verifies. Unsworn context such as the facts of a petition is not an affidavit and is not read here.
function swornScope(definition: DocTypeDefinition, verified: string, closing: boolean): string[] {
  const context = definition.sections.find((section) => section.key === verified)?.contextFrom ?? [];
  const sworn = context.filter((key) => definition.sections.find((section) => section.key === key)?.sworn === true);
  return [verified, ...(closing || sworn.length > 0 ? sworn : context)];
}

// A closing verification is written only where at least one printed paragraph of its scope states a basis. When no
// printed paragraph states one, the sworn_basis item already stops the file and names the section; reporting the
// verification empty as well sends the advocate to a verification section the draft does not have. Only that cause is
// skipped: a missing paragraph label or a section with no printed paragraph still reports the gap.
function closingScopeHasNoBasis(m: MatterBodyV1, definition: DocTypeDefinition, closes: string): boolean {
  const printed = swornVerificationScope(definition, closes).flatMap((key) =>
    (revisionInForce(m.sections[key])?.paragraphs ?? []).filter(paragraphPrints));
  return printed.length > 0 && printed.every((paragraph) => basisOf(m, paragraph) === null);
}

// The verification slots of this layout that print nothing while the affidavit text they swear to is drafted. The
// printing rule is the builder's own (verificationPrints), so the gate and the file cannot disagree. The detail names
// the document only.
function verificationGaps(m: MatterBodyV1, document: DocumentId, definition: DocTypeDefinition | null,
  template: CourtTemplateV1 | null): string[] {
  if (definition === null) return [];
  const labels = paragraphLabels(m, document, template?.numbering);
  const labelOf = (paragraph: Paragraph): string | null => labels.get(paragraph.id) ?? null;
  const gaps: string[] = [];
  for (const slot of resolveSlots(definition)) {
    if (slot.kind !== 'part' || slot.part !== 'verification_block') continue;
    const verified = slot.sectionId ?? slot.closes;
    if (verified === undefined || verified === null) continue;
    if (!swornScope(definition, verified, slot.sectionId === null).some((key) => sectionHasVisibleText(m, key))) continue;
    if (verificationPrints(m, definition, { sectionId: slot.sectionId, closes: slot.closes }, labelOf)) continue;
    if (slot.sectionId === null && closingScopeHasNoBasis(m, definition, verified)) continue;
    // An old draft keeps the detail live main gave it, where the evidence affidavit's title was in sentence case.
    const title = document === 'evidence_affidavit' && !isNewPaperLayout(m) ? 'Evidence affidavit' : definition.title;
    const line = `${title}: Verification is empty`;
    if (!gaps.includes(line)) gaps.push(line);
  }
  if (verificationRuleNeedsReview(m, definition)) gaps.push(`${definition.title}: Verification was written by rule `
    + 'before a source paragraph or its basis changed; check it and draft it again');
  return gaps;
}

// A reference that will print as a blank line: one to a paragraph that is gone or holds nothing visible, one to a
// paragraph whose section the template does not number, or one to a paragraph of the verification (which prints
// without a number). One line per section names where it stands, and a verification link names the paragraph. A broken
// reference to a missing or non-printing paragraph blocks the download under this row; in a new draft a link to a
// verification paragraph blocks too and is named, so the advocate can reword the sentence. An old draft keeps
// 50aecd18's gate: a verification link only counts as a reference of its section and warns.
function missingReferences(m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null,
  printed: readonly PrintedText[]): { lines: string[]; blocking: boolean } {
  if (template === null) return { lines: [], blocking: false };
  // The same labels the screen shows and the file prints.
  const labels = paragraphLabels(m, document, template.numbering);
  // Every paragraph the matter holds in force, and which of them prints text. A reference is broken when its
  // paragraph does not exist in force or holds nothing visible, so the page would print a blank line there.
  const existing = new Set<string>();
  const printing = new Set<string>();
  for (const draft of Object.values(m.sections)) {
    const revision = revisionInForce(draft);
    if (revision === null) continue;
    for (const paragraph of revision.paragraphs) {
      existing.add(paragraph.id);
      if (paragraphPrints(paragraph)) printing.add(paragraph.id);
    }
  }
  const counts = new Map<string, number>();
  // A paragraph of the verification prints without a number, so a link to one prints the blank: it blocks the download
  // and names the paragraph.
  const verificationIds = verificationRefIdsFor(m, document, labels);
  const newDraft = isNewPaperLayout(m);
  const unnumbered: string[] = [];
  let blocking = false;
  for (const one of printed) {
    for (const id of refIdsIn(asRead(one.text))) {
      if (labels.has(id)) continue;
      if (verificationIds.has(id)) {
        if (newDraft) {
          blocking = true;
          if (!unnumbered.includes(one.place)) unnumbered.push(one.place);
          continue;
        }
      }
      counts.set(one.section, (counts.get(one.section) ?? 0) + 1);
      if (!existing.has(id) || !printing.has(id)) blocking = true;
    }
  }
  return {
    lines: [...unnumbered, ...[...counts].map(([section, count]) =>
      `${section}: ${String(count)} ${count === 1 ? 'reference' : 'references'}`)],
    blocking,
  };
}

// Places where a party token would print as it stands. The register makes no difference: nothing in the export puts a
// name back into a token, so a token the register does know would print as "PARTY_1" just as one it does not know
// would. Either way a name is missing from the page, so this blocks and the detail says where.
function tokenPlaces(printed: readonly PrintedText[], newLayout: boolean): string[] {
  const places: string[] = [];
  for (const one of printed) {
    // Read twice: as the page has it, and as stored. A token split by a character that prints nothing is one token to
    // the reader, and a token written with a space inside its name is one token to the register. An old draft counts
    // exactly what 50aecd18 counted; a new draft also counts whole double-bracketed marks ([[PARTY_1]],
    // [[RESPONDENT_2]]) with any Unicode digit, so a bare or single-bracketed RESPONDENT_1 stays ordinary field name.
    const found = [...readings(one.text), one.text]
      .flatMap((text) => [...oldPrintedTokens(text), ...(newLayout ? doubleBracketedMarks(text) : [])]);
    if (found.length > 0 && !places.includes(one.place)) places.push(one.place);
  }
  return places;
}

const oldPrintedTokens = (text: string): string[] => {
  if (typeof text !== 'string' || text === '') return [];
  const found: string[] = [];
  const add = (piece: string): void => {
    if (piece === '' || found.some((other) => other.includes(piece))) return;
    for (let at = found.length - 1; at >= 0; at -= 1) {
      const other = found[at];
      if (other !== undefined && piece.includes(other)) found.splice(at, 1);
    }
    found.push(piece);
  };
  const SPACED_TOKEN_NAME = /PARTY[ \t\u00A0]*_[ \t\u00A0]*(\d+)/gi;
  const BRACKET_WORDS = /\[\[([^\n[\]]{0,60})\]\]/g;
  const TOKEN_WORDS = /^[A-Za-z0-9_]+(?: [A-Za-z0-9_]+){0,2}$/;
  const tokenShaped = (words: string): boolean => {
    const trimmed = words.trim();
    return TOKEN_WORDS.test(trimmed) && (trimmed.includes('_') || /^[A-Z0-9][A-Z0-9 ]*$/.test(trimmed));
  };
  for (const match of text.matchAll(new RegExp(SPACED_TOKEN_NAME.source, 'gi'))) {
    const at = match.index ?? 0;
    let open = 0;
    while (open < 2 && text[at - open - 1] === '[') open += 1;
    let close = 0;
    while (close < 2 && text[at + match[0].length + close] === ']') close += 1;
    add(text.slice(at - open, at + match[0].length + close));
  }
  for (const match of text.matchAll(BRACKET_WORDS)) {
    if (tokenShaped(match[1] ?? '')) add(match[0]);
  }
  return found;
};

const doubleBracketedMarks = (text: string): string[] => {
  if (typeof text !== 'string' || text === '') return [];
  const found: string[] = [];
  for (const match of text.matchAll(MARK_SPAN)) {
    if (markDigits(match[0]) === null) continue;
    const normalised = normaliseMarks(match[0]);
    if (!(normalised.startsWith('[[') && normalised.endsWith(']]'))) continue;
    if (!found.includes(match[0])) found.push(match[0]);
  }
  return found;
};

// A text question the document type marks required that holds no answer yet. The detail names the question's own
// label, never matter text. A required text answer must be a string with a visible character: a boolean or a run of
// zero-width marks or NBSP is no answer and would leave a blank where the advocate must state it.
export function requiredQuestionGaps(m: MatterBodyV1, definition: DocTypeDefinition | null): string[] {
  if (definition === null) return [];
  return definition.questions
    .filter((question) => questionRequired(question, m))
    // Filed under has its own item (filed_under_missing), which also names a blank provision and reads the older
    // places an old draft keeps the answer in. Naming it here too would block the same box twice.
    .filter((question) => question.key !== FILED_UNDER_KEY)
    .filter((question) => questionShown(question, m.docAnswers))
    .filter((question) => {
      const value = docAnswerOf(m.docAnswers, question.key);
      if (question.kind === 'yes_no') return value !== true && value !== false;
      return typeof value !== 'string' || !hasVisibleText(value);
    })
    .map((question) => question.label);
}

// A required date the document type asks for that holds nothing or something that is no date: the same test the date
// screen uses (dateFields.ts). Its kind comes from the one table beside the definitions: a fact date stops the
// download, with the field's own label in the detail; a paper date only warns and never stops the file. A new draft's
// notice date also stops the download, and its printed head line is read; an old draft gates as on 50aecd18 (the
// gate lowers any new block to a warning there). When both are missing the item blocks and names every missing field.
export function requiredDateGaps(m: MatterBodyV1, definition: DocTypeDefinition | null):
  { status: 'pass' | 'warn' | 'block'; detail: string[] } {
  if (definition === null) return { status: 'pass', detail: [] }
  const newLayout = isNewPaperLayout(m)
  // A new draft's notice body that carries its own typed date line uses that date, but only while that typed line is
  // kept: where the advocate asks for Arzi's own date line too, that blank line needs the stored notice date.
  const bodyHasDate = definition.family === 'notice' && newLayout && noticeBodyTypedOpening(m).dateLine !== null
    && !noticeOpeningWanted(m, 'date')
  // A notice prints one date line at its head; when that line prints a blank the date is missing whatever the
  // stored value looks like, so the check reads the printed head line itself.
  const headLineBlank = (key: string): boolean => definition.family === 'notice' && newLayout && key === 'notice_date'
    && !bodyHasDate && noticeDateLine(m, definition, printLanguageOf(m) === 'hi').includes(NOTICE_FILL)
  const missing = definition.dateFields.filter((field) => {
    if (!field.required) return false
    if (headLineBlank(field.key)) return true
    // A body that carries its own typed date line supplies the notice date, so a stored notice date that is
    // empty or not a date is not counted as missing beside it.
    if (field.key === 'notice_date' && bodyHasDate) return false
    const value = (m.dateValues?.[field.key] ?? '').trim()
    if (value === '') return true
    return newLayout && !isIsoDate(value)
  })
  const noticeBlocks = definition.family === 'notice' && newLayout
  const blocking = missing
    .filter((field) => requiredDateKind(definition.id, field.key) === 'fact' || noticeBlocks)
    .map((field) => field.label)
  const advisory = missing
    .filter((field) => requiredDateKind(definition.id, field.key) === 'paper' && !noticeBlocks)
    .map((field) => field.label)
  if (blocking.length > 0) return { status: 'block', detail: [...blocking, ...advisory] }
  if (advisory.length > 0) return { status: 'warn', detail: advisory }
  return { status: 'pass', detail: [] }
}

// The reasons for seeking an ex parte order without notice (the proviso to Order XXXIX Rule 3): while the answer says
// an ex parte ad interim order is sought, the print-only-with-text section holding those reasons must have text. The
// detail names the section's heading, never its key.
function exParteReasonGaps(m: MatterBodyV1, definition: DocTypeDefinition | null): string[] {
  if (definition === null || docAnswerOf(m.docAnswers, 'ex_parte_ad_interim') !== true) return [];
  return definition.sections
    .filter((section) => section.printOnlyWithText === true && section.required !== true
      && !sectionHasVisibleText(m, section.key))
    .map((section) => section.title);
}

// What each placeholder prints as, and what the advocate can do about it. The words are fixed phrases: never a value
// from the matter and never a name.
export const PLACEHOLDER_TEXT: Readonly<Record<PlaceholderKind, string>> = {
  citation_removed: 'a citation was taken out here. Write the sentence without it, or add the judgment.',
  marker: 'a placeholder is still in the text here. Write the words out, or remove it.',
  unknown_placeholder: 'this placeholder is not one the page fills, so it prints as a blank line. Write the words out, or use a placeholder the page fills.',
};

// Places where the page would carry a placeholder the advocate did not write: a citation the app took out, or a marker
// the export cannot settle, which prints as a blank line. One line per place and kind, in document order.
function placeholderPlaces(printed: readonly PrintedText[]): string[] {
  const lines: string[] = [];
  for (const one of printed) {
    const options = one.refsResolved === false ? { refsSettled: false } : undefined;
    const kinds = readings(one.text).flatMap((text) => leftoverPlaceholders(text, options));
    if (one.unfilledPlaceholder === true && !kinds.includes('unknown_placeholder')) kinds.push('unknown_placeholder');
    for (const kind of kinds) {
      const line = `${one.place}: ${PLACEHOLDER_TEXT[kind]}`;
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
// detail names the type's own labels for those fields; for a notice body that prints its own date different from the
// date field, it names both dates instead.
function datesNotPrinted(m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null,
  printed: readonly PrintedText[]): string[] {
  const definition = definitionFor(document);
  if (definition === null || template === null || definition.dateFields.length === 0) return [];
  const text = printed.map((one) => one.text).join('\n');
  const oldDraft = !isNewPaperLayout(m);
  const unprinted: string[] = [];
  for (const field of definition.dateFields) {
    const value = (m.dateValues?.[field.key] ?? '').trim();
    if (value === '') continue;
    // A value that is no ISO date cannot be looked for in the text, so it is reported like an unprinted date.
    if (isIsoDate(value) && holdsWrittenDate(text, value)) continue;
    // An old draft keeps the return memo label live main gave it.
    const label = oldDraft && definition.id === 'notice_ni_138' && field.key === 'return_memo_date'
      ? 'Date of the return memo' : field.label;
    unprinted.push(label);
  }
  return unprinted;
}

// An annexure is settled when it is attached and the report found no other gap. Detail names annexure ids only. Every
// annexure is listed in the file (an appeal lists the ticked impugned order first), so none is reported as left out.
function annexureGaps(report: AnnexureReport): { gap: boolean; detail: string[] } {
  const detail: string[] = [];
  for (const item of report.items) {
    if (item.status !== 'attached' && item.annexureId !== null) detail.push(item.annexureId);
  }
  const gap = !report.complete || report.items.some((item) => item.status !== 'attached');
  return { gap, detail };
}

// An appeal needs its impugned order or decree ticked in the annexure list: the index and the PDF put it first. An old
// draft has no tick, and the description is never read to guess one. The detail is a fixed label, never matter text.
const IMPUGNED_DETAIL = 'Impugned order or decree';
function impugnedOrderGaps(m: MatterBodyV1, document: DocumentId, report: AnnexureReport): string[] {
  if (!requiresImpugnedAnnexure(document)) return [];
  const ticked = impugnedAnnexuresOf(document, m.annexures);
  // A tick that points at an annexure with no copy attached is no impugned order in the file: the report and the
  // draft's own flag are both read, so neither a stale tick nor a stale report can let the appeal through.
  const reportedMissing = new Set(report.items
    .filter((item) => item.status === 'not_attached' && item.annexureId !== null)
    .map((item) => item.annexureId));
  const attached = ticked.some((annexure) => annexure.attached === true && !reportedMissing.has(annexure.id));
  return attached ? [] : [IMPUGNED_DETAIL];
}

// A required particular of an appeal that the advocate has not stated: the court fee on the memo of appeal. The
// detail names the field's own label, never a value from the matter. Missing it stops the download.
function appealParticularGaps(m: MatterBodyV1, document: DocumentId): string[] {
  const view = appealParticularsView(document, m.fieldValues);
  if (view.missingRequired.length === 0) return [];
  return view.rows.filter((row) => row.required && row.value === '').map((row) => row.label);
}

// The deponent's particulars that print in the affidavit's opening line, and the place each is named by.
const OPENING_PARTICULARS: readonly { placeholder: string; field: 'age' | 'parentage' | 'address'; label: string }[] = [
  { placeholder: 'deponent_age', field: 'age', label: 'deponent age' },
  { placeholder: 'deponent_parentage', field: 'parentage', label: 'deponent parentage' },
  { placeholder: 'deponent_address', field: 'address', label: 'deponent address' },
]

// A blank particular in the affidavit's opening line of a document-type screen: that screen does not count the
// notes before the download in its verdict, so the application layer stops the file on these places. The petition
// and stay screens keep the notes count and are left as they are.
export function affidavitOpeningBlankPlaces(m: MatterBodyV1, document: DocumentId,
  template: CourtTemplateV1 | null): string[] {
  const definition = definitionFor(document);
  if (definition === null || template === null) return [];
  if (document === 'petition' || document === 'stay') return [];
  if (!definition.sections.some((section) => AFFIDAVIT_OPENING_SECTIONS.includes(section.key)
    && sectionHasVisibleText(m, section.key))) return [];
  const typed = m.caseDetails?.deponent;
  const printedName = typeof typed === 'string' && hasVisibleText(typed) ? typed
    : deponentOnRegisterFor(m, definition)?.name ?? null;
  const entry = deponentEntry(m, printedName);
  const lines = template.parts?.affidavitOpening?.lines ?? [];
  const out: string[] = [];
  for (const { placeholder, field, label } of OPENING_PARTICULARS) {
    const at = lines.findIndex((line) => new RegExp(`\\{\\{\\s*${placeholder}\\s*\\}\\}`).test(line));
    if (at < 0) continue;
    const value = entry?.[field];
    if (typeof value === 'string' && hasVisibleText(value)) continue;
    out.push(`Affidavit opening, line ${String(at + 1)}, ${label}`);
  }
  return out;
}

// The template's opening line prints a deponent placeholder only where one of its own lines holds it. A template
// without the part's data stays conservative, as it does for the cause-title details: a part the template does not
// describe is read as before.
function openingPrintsPlaceholder(template: CourtTemplateV1 | null, block: BlockSpec | undefined,
  placeholder: string): boolean {
  if (block !== undefined) return holdsPlaceholder(block, placeholder);
  return template?.parts === undefined;
}

// What the file will print as a blank: a detail left empty, a side the cause title has no party for, and how many
// parties have a role the cause title does not print. The count is a number; no name is ever listed. A hidden word is
// no party and is never counted (hiddenWords.ts). A party whose role the advocate has not chosen yet is not counted
// as a party of the placeholder role: it is reported by partyRoleRepairs below.
function detailGaps(m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null): string[] {
  const typed = m.caseDetails ?? {};
  const real = realParties(m.parties).filter((party) => party.roleChosen !== false);
  const detail: string[] = [];
  const definition = definitionFor(document);
  const titled = definition === null || printsCauseTitle(definition);
  for (const { field, label } of neededCaseDetailsFor(document, m)) {
    // The court, bench and case number are blanks only where this template's own parts place them: a Delhi stay
    // title has a fixed court heading and no bench line, so neither detail leaves a blank to fill by hand.
    if ((field === 'court' || field === 'bench' || field === 'caseNumber') && definition !== null
      && !templatePrintsCaseDetail(m, document, template, field)) continue;
    const value = field === 'caseNumber' ? caseNumberFor(m, document) : typed[field];
    // Read as the file prints it: a detail holding nothing but a mark that prints nothing is still a blank line.
    if (typeof value !== 'string' || !hasVisibleText(asRead(value))) {
      // The deponent's name comes from the register only through a named party with the deponent role: a paper
      // that fills the opening line from its sole applicant or named plaintiff still reports a blank deponent
      // detail, so emptying it is named here. An old draft keeps the live rule it had.
      const fromRegister = field === 'deponent' ? deponentOnRegister(m) : null;
      if (fromRegister !== null && hasVisibleText(fromRegister.name)) continue;
      detail.push(label);
    }
  }
  // A cause-title heading that prints a bench line names a stored blank bench even where the entry form does not
  // ask for one: the paper would print a ruled blank under the court. A bench left out of the answers is not named.
  const neededFields = new Set(neededCaseDetailsFor(document, m).map((one) => one.field));
  if (definition !== null && !neededFields.has('bench') && typed.bench !== undefined
    && template?.causeTitle !== undefined
    && templatePrintsCaseDetail(m, document, template, 'bench')
    && !hasVisibleText(asRead(typed.bench ?? ''))) detail.push('bench');
  // The affidavit's opening line prints the deponent's name and his age, parentage and address from the register
  // entry, each of the particulars only where the template's own opening line holds its placeholder: a line written
  // without it prints nothing there. A value the entry does not hold prints as the ruled blank, so each blank is named
  // here and holds the download. This is the new rule for a new draft alone; an old draft warns and reports as it did.
  const openingBlock = template?.parts?.affidavitOpening;
  const printsOpening = isNewPaperLayout(m) && sectionsOf(document).some((id) =>
    AFFIDAVIT_OPENING_SECTIONS.includes(id) && sectionHasText(m, id));
  if (printsOpening) {
    const typedDeponent = typeof typed.deponent === 'string' && hasVisibleText(typed.deponent) ? typed.deponent : ''
    const printedName = typedDeponent !== '' ? typedDeponent : deponentOnRegister(m)?.name ?? null
    const entry = deponentEntry(m, printedName)
    // With no deponent named at all the blank deponent detail is the one named above; its opening particulars
    // are not listed beside it.
    if (printedName !== null && hasVisibleText(printedName)) {
      for (const [field, label, placeholder] of [
        ['age', 'deponent age', 'deponent_age'],
        ['parentage', 'deponent parentage', 'deponent_parentage'],
        ['address', 'deponent address', 'deponent_address'],
      ] as const) {
        if (!openingPrintsPlaceholder(template, openingBlock, placeholder)) continue
        if (entry === null || !hasVisibleText(entry[field])) detail.push(label)
      }
    }
  }
  // The stay application's own number is a blank of the stay file alone, and only where the template prints it.
  if (document === 'stay' && holdsPlaceholder(template?.parts?.stayTitle, 'application_number')
    && !hasVisibleText(asRead(typed.applicationNumber ?? ''))) detail.push('stay application number');
  const named = (role: MatterBodyV1['parties'][number]['role']): boolean =>
    real.some((party) => party.role === role && hasDraftText(m, party.name));
  // The side a paper calls Petitioner may be Appellant or Applicant in this type: name the side as the paper
  // names it, or the check speaks of another paper's party.
  const sideWord = (role: 'petitioner' | 'respondent'): string => {
    if (definition?.family === 'notice') return role === 'petitioner' ? 'sender' : 'addressee';
    const sides = definitionFor(document) === null ? undefined : causeSideLabelsFor(definitionFor(document)!, m);
    if (sides === undefined) return role;
    const raw = role === 'petitioner' ? sides.petitioner : sides.respondent;
    return raw.replace(/^[\s.\u2026]+/, '').replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
  };
  const notice = definition?.family === 'notice';
  if ((titled || notice) && !named('petitioner')) detail.push(sideWord('petitioner'));
  if ((titled || notice) && !named('respondent')) detail.push(sideWord('respondent'));
  if (notice && definition !== null) {
    const opening = noticeOpening(m, definition, printLanguageOf(m) === 'hi');
    if (opening.warnings.includes('sender_address')) detail.push('sender address');
    if (opening.warnings.includes('notice_address')) detail.push('addressee address');
  }
  const printedRoles = printedRolesFor(document, m);
  const unprinted = real.filter((party) => !printedRoles.includes(party.role)).length;
  if (unprinted > 0) detail.push(`${String(unprinted)} ${unprinted === 1 ? 'party' : 'parties'} whose role is not printed`);
  return detail;
}

/** The one rule for a case-detail blank that stops the download, shared by the gate and the repair buttons. */
export type DetailBlocker = (detail: string) => boolean;

/**
 * The gate's rule for a case detail that blocks: a side or its address, a deponent's particulars, the deponent where
 * the affidavit's opening line prints its placeholder, the court on a court paper, and the bench only where this
 * template prints a blank bench line. Every other detail only warns and is filled in by hand.
 */
export const detailBlockerFor = (
  m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1 | null,
): DetailBlocker => {
  const definition = definitionFor(document);
  const courtPaper = definition !== null && definition.family !== 'notice';
  const blankBench = courtPaper && templatePrintsBlankBenchLine(m, document, template);
  const deponentOpening = definition !== null
    && openingPrintsPlaceholder(template, template?.parts?.affidavitOpening, 'deponent')
    && sectionsOf(document).some((id) => AFFIDAVIT_OPENING_SECTIONS.includes(id) && sectionHasText(m, id));
  return (detail) => detail === 'sender' || detail === 'addressee'
    || detail === 'sender address' || detail === 'addressee address'
    || detail.startsWith('deponent ')
    || (detail === 'deponent' && deponentOpening)
    || (detail === 'court' && courtPaper)
    || (detail === 'bench' && blankBench);
};

// Named parties added in the register whose role the advocate has not chosen yet. Each is named so the check screen
// can list the repair ("Choose a role for <party>") and link to the Party register; a blank new row is not named and
// is the register's own business. Hidden words are no party and never have the flag.
function partyRoleRepairs(m: MatterBodyV1): string[] {
  return realParties(m.parties)
    .filter((party) => party.roleChosen === false && hasDraftText(m, party.name))
    .slice()
    .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((party) => `Choose a role for ${party.name.trim()}`);
}

/** The gate, saying also that a paper which prints a cause title has no party at all, for the verdict line. */
export type ExportGateSaid = ExportGate & { noParty?: true };

export const exportGate: ExportGateFn = (input: ExportGateInput): ExportGateSaid => {
  const document = input.documentId ?? 'petition';
  const register = input.registerBlocks;
  // A document type this build has no definition for cannot be laid out at all: no filing order, no sections, no
  // file. The download is refused before it is built, with an item of its own whose message says what to do, and its
  // detail names the type. No template is at fault, so the template item is left out of it.
  const definition = definitionFor(document);
  const unknownType = definition === null;
  // An application, appeal or notice must say which provision it is filed under: the builder prints the same answer
  // as a centred UNDER line, and an empty one leaves a blank line in the filed document. Petitions do not ask it.
  const filedUnderMissing = definition !== null && definition.questions.some((question) => question.key === 'filed_under')
    && ((filedUnderRequired(definition) && filedUnderAnswer(input.matter, definition) === '')
      || filedUnderHasBlank(input.matter, definition));
  // A nonempty affidavit that prints no closing verification is held with the sworn texts: the file would swear to it unsigned.
  const sworn = [...new Set([...swornWithoutBasis(input.matter, document),
    ...(definition === null ? [] : unclosedAffidavitTitles(input.matter, definition))])];
  const bodyDemand = document === 'notice_ni_138' && isNewPaperLayout(input.matter)
    ? demandState((revisionInForce(input.matter.sections.notice_body)?.paragraphs ?? []).map((p) => p.text))
    : 'none';
  // The demand items come from noticeDemand.ts (the demand branch); an old draft reads only 'none', and the general
  // rule below lowers the app's own blank demand paragraph block to a warning there.
  const demandAmount = chequeDemand(input.matter, document);
  const broken = brokenRevisions(input.matter);
  const unstored = sectionsWithoutText(input.matter, document);
  const requiredAnswers = requiredQuestionGaps(input.matter, definition);
  const requiredDates = requiredDateGaps(input.matter, definition);
  const sectionDefs = definition === null ? [] : definition.sections;
  const sectionById = new Map(sectionDefs.map((section) => [section.key, section]));
  // A section marked blocksWhenEmpty stops the download while it holds no text; its heading is named in the detail,
  // never its key. A new draft also stops on any required section without text: the file would silently leave it out,
  // and its detail keeps the key it always reported. A condonation application is the one exception: its own text
  // and its affidavit only warn there, as they did at base and as agreed in gf449. An ex parte request whose urgency
  // reasons section is empty blocks the same way (the proviso to Order XXXIX Rule 3). An old draft keeps the blocks
  // it had on 50aecd18: a section marked blocksWhenEmpty only by the later text rule
  // (withRequiredSectionsHoldingText) warns there, as it did before that rule.
  const oldDraft = !isNewPaperLayout(input.matter)
  const blockingSections = sectionDefs.filter((section) =>
    (section.blocksWhenEmpty === true
      || (!oldDraft && section.required === true
        && !(document === 'condonation_application' && CONDONATION_WARN_ONLY_SECTION_KEYS.has(section.key))))
    && unstored.includes(section.key)
    && (!oldDraft || OLD_BLOCKING_SECTION_KEYS.has(section.key)));
  const exParte = exParteReasonGaps(input.matter, definition);
  const blockingTitles = [...new Set([...blockingSections.map((section) => section.title), ...exParte])];
  const sectionsDetail = unstored.map((key) => {
    const section = sectionById.get(key);
    return section?.blocksWhenEmpty === true ? section.title : key;
  });
  for (const title of exParte) {
    if (!sectionsDetail.includes(title)) sectionsDetail.push(title);
  }
  const verifications = verificationGaps(input.matter, document, definition, input.template);
  const verificationNumbers = counterAffidavitVerificationWarnings(input.matter, document, input.template);
  const unanswered = unansweredCounterParas(input.matter);
  // The printed text of every part is built once per gate, not once in each check below.
  let printedCache: PrintedText[] | null = null;
  const printed = (): readonly PrintedText[] =>
    (printedCache ??= printedTexts(input.matter, document, input.template));
  // The matter's own printed text is checked here as well as on the citation screen, so the block never depends on a
  // screen. The detail says where each citation stands, in the words the panel shows. A citation the advocate checked
  // personally lifts the block in a paragraph only, and the item then says where it stands.
  const citations = citationReport(input.matter, printed(), input.selfCheckedCitations ?? []);
  const annexures = annexureGaps(input.annexures);
  const impugned = impugnedOrderGaps(input.matter, document, input.annexures);
  const particulars = appealParticularGaps(input.matter, document);
  const details = detailGaps(input.matter, document, input.template);
  // The stay vacation's cause title opens with the court, the bench and the case number: with any of the three
  // empty the paper heads itself with ruled blanks, so the download stops and the detail names the blank.
  const blankCauseTitle = document === 'interim_order_application'
    && details.some((line) => line === 'court' || line === 'case number'
      || (line === 'bench' && templatePrintsBlankBenchLine(input.matter, document, input.template)));
  // A counter affidavit names the respondent it answers for in its cause title and heading; with no respondent
  // printed (for example an old draft whose only other party is stored as Deponent) the file cannot be downloaded.
  const noCounterRespondent = document === 'counter_affidavit'
    && !realParties(input.matter.parties).filter((party) => party.roleChosen !== false)
      .some((party) => party.role === 'respondent' && party.name.trim() !== '');
  // A blank in the sworn opening line (deponent name or particulars) blocks, as the notice sender and addressee do,
  // where a deponent is named or asked for.
  // A case-detail blank blocks by the one shared rule (detailBlockerFor): a side or its address, the deponent's
  // particulars, the deponent where the opening line prints its placeholder, and a blank court or bench line of a
  // court paper's cause-title heading (the bench only where this template prints a blank bench line). Every other
  // detail only warns, because a new case has no number and a blank line is filled in by hand.
  const detailsBlocking = details.some(detailBlockerFor(input.matter, document, input.template))
    || blankCauseTitle || noCounterRespondent;
  const partyRoles = partyRoleRepairs(input.matter);
  const partySides = partySideReport(input.matter, definition);
  const sideDetail = [...partySides.missing.map((gap) => gap.line), ...partySides.asks.map((ask) => ask.line)];
  const refs = missingReferences(input.matter, document, input.template, printed());
  const tokens = tokenPlaces(printed(), !oldDraft);
  const placeholders = placeholderPlaces(printed());
  const leftOut = unconfirmedDates(input.matter, document, input.template);
  const unprintedDates = datesNotPrinted(input.matter, document, input.template, printed());
  // A citation taken out while drafting leaves an open question on the Questions tab; nothing left in the text
  // blocks the file, so the citations row warns instead of passing while that question stands.
  const openCitationQuestions = input.matter.questions.filter((question) =>
    question.origin === 'citation' && question.status === 'open').length;
  const earlierStatement = earlierPetitionStatement(input.matter);
  // An interview answer on earlier proceedings is the advocate's own answer and already reaches the paper; only a
  // recorded earlier case asks for the choice that matches it, and a choice that contradicts the record warns.
  const earlierRefsRecorded = (input.matter.earlierProceedingRefs ?? []).some((ref) => hasVisibleText(ref));
  const earlierWarning = earlierStatement === 'conflict' || (earlierStatement === 'unset' && earlierRefsRecorded);
  // A new draft with a plain no typed and no stored choice: an open question for the advocate, a note and no stop.
  const earlierQuestion = earlierPetitionQuestion(input.matter);
  // The declaration was turned off and nothing else speaks of an earlier petition: a warning, never silence.
  const earlierSilent = earlierPetitionNothingStated(input.matter);
  // A new draft that stores none_filed against a recorded case or a written answer that is not in the longer plain
  // no list: the download stops, naming both places, until one side is changed.
  const earlierPaperHasSlot = definition !== null
    && definition.layout.some((slot) => slot.kind === 'earlier_proceedings');
  const earlierConflict = earlierPaperHasSlot ? earlierPetitionNoneConflictDetail(input.matter) : null;
  const earlierAnswerVisible = input.matter.interview.some((given) => given.key === 'earlier_proceedings'
    && !given.notApplicable && hasVisibleText(given.answer));
  const earlierBlockPrints = (spec: { readonly lines: readonly string[] } | undefined): boolean =>
    (spec?.lines ?? []).some((raw) => hasVisibleText(raw));
  // A new petition whose built paper holds no statement about earlier petitions at all stops the download too:
  // the file would go out silent on the question. A paper type without this slot or a template without parts is left out.
  const earlierBuiltEmpty = isNewPaperLayout(input.matter) && earlierPaperHasSlot
    && input.template !== null && input.template.parts !== undefined
    && ((): boolean => {
      if (earlierStatement === 'conflict') return true;
      if (earlierStatement === 'none_filed') {
        const body = earlierBlockPrints(input.template?.parts?.noEarlierPetition);
        const answer = earlierPetitionAnswerPrinted(input.matter) && earlierAnswerVisible;
        return !body && !answer;
      }
      if (earlierStatement === 'filed') {
        const body = earlierBlockPrints(input.template?.parts?.earlierProceedings);
        const refs = earlierPetitionRefsPrinted(input.matter).length > 0;
        const answer = earlierPetitionAnswerPrinted(input.matter) && earlierAnswerVisible;
        return !body && !refs && !answer;
      }
      const refs = (input.matter.earlierProceedingRefs ?? []).some((ref) => hasVisibleText(ref));
      return !refs && !(earlierPetitionAnswerPrinted(input.matter) && earlierAnswerVisible);
    })();
  const earlierStop = earlierConflict !== null || earlierBuiltEmpty || (earlierSilent && earlierPaperHasSlot);
  // L1's contradictions (none filed against a case or an answer, filed against a bare no) keep their own detail, which
  // the checks panel turns into their sentence; a paper that states nothing names both places.
  const earlierStopDetail = earlierConflict !== null ? [earlierConflict]
    : earlierStop ? ['Case details, earlier petition', 'Earlier proceedings, written answer'] : [];
  // A notice body that still calls its sides the petitioner and the respondent: the words can be changed to my client
  // or I and you, never inside a quotation or a case title. The warning only says so; it never changes the text.
  const noticeBody = definition?.family === 'notice'
    ? (revisionInForce(input.matter.sections.notice_body)?.paragraphs ?? []).map((p) => ({ id: p.id, text: p.text }))
    : [];
  const noticeWords = definition?.family === 'notice' ? noticeSideWordsFor(input.matter, document) : null;
  const noticeSideHits = noticeBody.filter((p) => findNoticeSideWords(p.text).length > 0);
  const noticeSidesFound = [...new Set(noticeSideHits.flatMap((p) => findNoticeSideWords(p.text)
    .map((hit) => (noticeWords?.hindi ? hit.text
      : (hit.side === 'sender' ? 'the petitioner' : 'the respondent')))))];
  const noticeSidesAt = noticeSideHits[0];
  // A notice body or subject that speaks to a court: a warning only, for a new notice, naming the words found. No
  // such check existed before this one, so an old draft is never told of it.
  const noticeCourtParts = definition?.family === 'notice'
    ? (['notice_body', 'notice_subject'] as const).flatMap((sectionId) =>
      (revisionInForce(input.matter.sections[sectionId])?.paragraphs ?? []).map((p) => ({ sectionId, id: p.id, text: p.text })))
    : [];
  const noticeCourtHits = noticeCourtParts.filter((p) => findNoticeCourtWords(p.text).length > 0);
  const noticeCourtFound = definition?.family === 'notice'
    ? [...new Set(noticeCourtHits.flatMap((p) => findNoticeCourtWords(p.text).map((hit) => hit.text)))]
    : [];
  const noticeCourtAt = noticeCourtHits[0];
  const state: Record<ExportGateItemId, { status: ExportGateItem['status']; detail: readonly string[];
    paragraph?: ExportGateItem['paragraph'] }> = {
    // A closed citation gate blocks whatever the self-check list says: the hook's own decision comes first. With
    // nothing left blocking, a place that only a self-check freed is a warning, not a pass, so the panel can say that
    // the citation was checked by the advocate and not by the app. An open question from a citation taken out warns
    // the same way, and never blocks the file.
    citations: { status: !input.citationGate.allowed || citations.blocking.length > 0 ? 'block'
        : citations.covered.length > 0 || openCitationQuestions > 0
          || (input.citationGate.supportGaps ?? []).length > 0 ? 'warn' : 'pass',
      detail: citations.blocking.length > 0 ? citations.blocking : citations.covered },
    sworn_basis: { status: sworn.length > 0 ? 'block' : 'pass', detail: sworn },
    revision_missing: { status: broken.length > 0 ? 'block' : 'pass', detail: broken },
    annexures: { status: annexures.gap ? 'warn' : 'pass', detail: annexures.detail },
    // The impugned order or decree of an appeal must be ticked in the annexure list: missing it stops the download.
    impugned_order_missing: { status: impugned.length > 0 ? 'block' : 'pass', detail: impugned },
    // The court fee on a memo of appeal is required: missing it stops the download.
    appeal_particulars: { status: particulars.length > 0 ? 'block' : 'pass', detail: particulars },
    // A blank detail is printed as a line to fill in by hand; a missing sender or addressee (or a missing address
    // of one the paper prints) stops a new draft only, and the old-draft rule above lowers that block to a warning
    // there. A blank court or bench line in a court paper's cause-title heading also stops the download; every
    // other detail is an advisory only.
    details_missing: { status: detailsBlocking ? 'block' : details.length > 0 ? 'warn' : 'pass', detail: details },
    // The provision a document is filed under is required on every application, appeal and notice: the file would
    // otherwise carry a blank UNDER line. The detail is the field's plain label, never matter text.
    filed_under_missing: { status: filedUnderMissing ? 'block' : 'pass',
      detail: filedUnderMissing ? [FILED_UNDER_DETAIL] : [] },
    // A required answer of this document type is empty: the file would carry a blank where the advocate must state
    // it. The detail names the questions by their own labels, never matter text.
    required_answer_missing: { status: requiredAnswers.length > 0 ? 'block' : 'pass', detail: requiredAnswers },
    // A required date of this document type is empty: a date the paper cannot be filed without stops the download,
    // and one that is only useful warns. The detail names the dates by their own labels, never a value.
    required_date_missing: { status: requiredDates.status, detail: requiredDates.detail },
    // The earlier-petition choice is missing while an answer or a recorded case speaks of earlier proceedings, or the
    // choice contradicts the recorded cases: a warning only, and the detail names the state, never matter text.
    earlier_petition: { status: earlierStop ? 'block' : earlierWarning || earlierQuestion || earlierSilent ? 'warn' : 'pass',
      detail: earlierStop ? earlierStopDetail
        : earlierWarning ? [earlierStatement === 'conflict' ? 'conflict' : 'unset']
          : earlierQuestion ? ['question'] : earlierSilent ? ['none_stated'] : [] },
    // A named party without a role is held back before the file is written: the cause title could not print it
    // under a role the advocate never picked. Each line names the party and the repair.
    party_role_missing: { status: partyRoles.length > 0 ? 'block' : 'pass', detail: partyRoles },
    // A paper with a first and a second party stops while either side has no named party, in plain words, and a
    // person already filed as Other person is asked about in the same item.
    party_side_missing: { status: sideDetail.length > 0 ? 'block' : 'pass', detail: sideDetail },
    // What is missing is said before the download: the file can still be written, it just says so. A section marked
    // blocksWhenEmpty stops the download instead, and its heading is named in the detail.
    sections_missing: { status: blockingTitles.length > 0 ? 'block' : unstored.length > 0 ? 'warn' : 'pass',
      detail: sectionsDetail },
    // An affidavit or a verified text with text in it and no verification printed: the file would be signed by no one.
    // Blocks, and the detail names the document only.
    verification_missing: { status: verifications.length > 0 ? 'block' : 'pass', detail: verifications },
    // A typed verification whose paragraph numbers no longer match the counter affidavit: a warning only, and the
    // detail names the numbers the parts now print. The typed text is never changed.
    verification_numbers: { status: verificationNumbers.length > 0 ? 'warn' : 'pass', detail: verificationNumbers },
    // A counter affidavit paragraph that a confirmed fact answers but the rejoinder draft does not: a warning before
    // the download, naming each paragraph left unanswered. Nothing is blocked and no text is changed.
    counter_paragraphs_unanswered: { status: unanswered.length > 0 ? 'warn' : 'pass',
      detail: unanswered.map((n) => `Counter paragraph ${String(n)} is not answered`) },
    // Rows of the list of dates the advocate has not confirmed are left out of the file, so they are named here, with
    // the count, before the download. The file is written either way.
    dates_unconfirmed: { status: leftOut.length > 0 ? 'warn' : 'pass', detail: leftOut },
    // A date the advocate entered for this document kind that the printed text does not hold in any written form: the
    // file would go out without it. Advisories only, and nothing is computed from a date. A condonation application
    // warns as every other type does and never blocks, as live did.
    dates_not_printed: { status: unprintedDates.length > 0 ? 'warn' : 'pass', detail: unprintedDates },
    format_unconfirmed: { status: input.unconfirmed.length > 0 ? 'warn' : 'pass', detail: [...input.unconfirmed] },
    import_pending: { status: input.importPending ? 'block' : 'pass', detail: [] },
    // The notice demand checks only warn; the app's own blank demand paragraph is the one block, in the amount item.
    cheque_demand_missing: { status: document === 'notice_ni_138' && bodyDemand === 'none' ? 'warn' : 'pass', detail: [] },
    cheque_demand_unclear: { status: document === 'notice_ni_138' && bodyDemand === 'unclear' ? 'warn' : 'pass', detail: [] },
    cheque_demand_amount: { status: demandAmount.status, detail: demandAmount.detail },
    // A found word still warns even when its case form is not sure and no change is suggested.
    notice_side_words: { status: noticeSidesFound.length > 0 ? 'warn' : 'pass',
      detail: noticeSidesFound,
      ...(noticeSidesAt === undefined ? {} : { paragraph: { sectionId: 'notice_body', paragraphId: noticeSidesAt.id } }) },
    notice_court_words: { status: noticeCourtFound.length > 0 ? 'warn' : 'pass',
      detail: noticeCourtFound,
      ...(noticeCourtAt === undefined ? {} : { paragraph: { sectionId: noticeCourtAt.sectionId, paragraphId: noticeCourtAt.id } }) },
    registry_defects: { status: input.defects.length > 0 ? 'warn' : 'pass',
      detail: input.defects.map((check) => check.id) },
    // A type this build does not know is its own item: the message tells the advocate to update the app, and the
    // detail names the type. The template item stays about the template, which is not at fault here.
    doctype_unknown: { status: unknownType ? 'block' : 'pass', detail: unknownType ? [document] : [] },
    template_invalid: { status: input.template === null ? 'block' : 'pass', detail: [] },
    // A broken reference stops the file and a harmless one only warns: the page would otherwise carry a blank where
    // a paragraph number belongs.
    refs_missing: { status: refs.blocking ? 'block' : refs.lines.length > 0 ? 'warn' : 'pass', detail: refs.lines },
    // A party token that would print means a name is missing where it prints, so this blocks.
    token_unknown: { status: tokens.length > 0 ? 'block' : 'pass', detail: tokens },
    // A placeholder the advocate did not write would print as their own words or as a blank line, so this blocks too.
    placeholder_left: { status: placeholders.length > 0 ? 'block' : 'pass', detail: placeholders },
    // C6b: an unfiled paper in a case cannot be written while a register flag has no choice, or while a section still
    // rests on words the advocate chose to replace. Absent registerBlocks (switch off, or no case): both stay pass and
    // are left out of the list below, so the gate reports exactly what it reported before.
    register_undecided: { status: (register?.undecided ?? 0) > 0 ? 'block' : 'pass', detail: [] },
    register_redraft: { status: (register?.redraft.length ?? 0) > 0 ? 'block' : 'pass',
      detail: register === undefined ? [] : [...register.redraft] },
    // The case record is not read yet, or missing on this device: nothing can be checked against it, so the file is
    // held back until it is read.
    register_unread: { status: register?.unread === true ? 'block' : 'pass', detail: [] },
  };
  const reported = ITEM_ORDER.filter((id) => !(document !== 'notice_ni_138'
    && (id === 'cheque_demand_amount' || id === 'cheque_demand_missing' || id === 'cheque_demand_unclear'))
    // Only a new notice is told of its court words: an old draft keeps the list of checks it had.
    && !(id === 'notice_side_words' && (definition?.family !== 'notice' || !isNewPaperLayout(input.matter)))
    // The earlier-petition warning belongs to a new draft: an old draft keeps the list of checks of 1.57.0.
    && !(id === 'earlier_petition' && !isNewPaperLayout(input.matter))
    && !(id === 'notice_court_words' && (definition?.family !== 'notice' || !isNewPaperLayout(input.matter)))
    && !(input.matter.docTypeId !== 'writ_rejoinder_affidavit' && id === 'counter_paragraphs_unanswered')
    && (register !== undefined || !REGISTER_ITEMS.includes(id)));
  // The one rule for an old draft: an item of a check that did not exist or could not block on 50aecd18 only warns.
  const items: ExportGateItem[] = reported.map((id) => ({
    id,
    // A blank court or bench heading and a blank sworn opening keep the old-draft warning. A notice sender and
    // addressee keep the old-draft warning; every other item of 50aecd18 keeps its own status.
    status: state[id].status === 'block' && oldDraft && !OLD_BLOCKING_ITEM_IDS.has(id)
      ? 'warn' : state[id].status,
    detail: state[id].detail,
    ...(state[id].paragraph === undefined ? {} : { paragraph: state[id].paragraph }),
  }));
  const blockedBy = items.filter((item) => item.status === 'block').map((item) => item.id);
  const noParty = definition !== null && printsCauseTitle(definition)
    && !realParties(input.matter.parties).some((party) => hasDraftText(input.matter, party.name));
  return { canExport: blockedBy.length === 0, items, blockedBy, ...(noParty ? { noParty } : {}) };
};
