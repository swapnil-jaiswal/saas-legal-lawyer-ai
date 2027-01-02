// Drafting and extraction for one open draft: the model calls of the Sections and
// Questions tabs. Every call goes through the injected core functions; the workspace
// only supplies the inputs, holds the busy flag and the error, and writes only what the
// answer adds through the same autosave path as a typed change, so text typed while the
// call runs is never replaced. /v1/me is refreshed after every call, because the relay
// counts drafts and spend.
//
// Nothing is sent before the advocate has seen the body: generate() and revise() build the
// guarded body and hold it as a preview, and only confirmSend() sends that exact body. A
// change of the matter after the preview makes the preview out of date, and it has to be
// made again before anything is sent. The body is also built once more at Confirm, from the
// matter and the passages as they are then: a passage whose terms or text changed since the
// preview stops the send, in case the preview has gone out of date without the matter moving.
//
// An answer belongs to the version it was asked for. The version on screen is named by
// autosave.currentLine(), read when the request goes out; every answer is then handed to
// autosave.editLine() with that name, so a reply asked for on one version is never written into
// the other one the editor had gone over to. editLine says where the answer landed: on screen
// ('here'), in a conflict 'copy', or nowhere ('gone'), and the status says the same in the
// advocate's words.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { IsoDateTime } from '@arzi/core/types';
import type { Party, LeftOutReason, MatterBodyV1, ModelSectionId, DocumentId } from '@arzi/core/matter';
import type { ModelRequest, PromptAuthority } from '@arzi/core/api';
import type { CourtTemplate } from '@arzi/core/template';
import type { DocDraftRequest, DocReviseRequest } from '@arzi/core/apiNext';
import { V1_DOC_TYPES } from '@arzi/core/apiNext';
import type { DocTypeDefinition, DocTypeId, SectionKey } from '@arzi/core/doctype';
import type { CasePerson } from '@arzi/core/caseTypes';
import { definitionFor, sectionRequiresFacts, verificationClauseByRule, verificationRuleNeedsReview,
  verificationRulePromptVersion } from '@arzi/core/buildDocument';
import { isNewPaperLayout } from '@arzi/core/paperLayout';
import { readVerificationRuleSetting } from '../features/sections/verificationRuleSetting';
import { readHindiLinesSetting } from './hindiLinesSetting';
import { buildDocRequest as buildDocRequestCore } from '@arzi/core/docRequest';
import { outgoingNamesNotInRegister, requestFreeTexts, withOutgoingHidden, withRequestHidden } from '../drafting/docAnswerNames';
import { findPossibleNamesIn } from '@arzi/core/possibleNames';
import { guardLinkedRequest, withLeaveSkip } from '../drafting/caseGuardRequest';
import { NAMES_FIRST } from '../drafting/runExtract';
import { DRAFTED_MEANWHILE_REASON } from '../features/sections/staleReason';
import type { NameGate } from './useNameQuestions';
import { withDateFacts } from '@arzi/core/dateFacts';
import { appendRevision, revisionInForce } from '@arzi/core/sections';
import { paragraphsEditedByAdvocate } from '@arzi/core/paragraphEdit';
import { applySectionChangeVersion } from './sectionChangesSwitch';
import { draftAllOrder } from './draftAllOrder';
import { IDLE_DRAFT_ALL, registerDraftAll, setDraftAll } from './draftAllStore';
import type { DraftAllItem, DraftAllPhase, DraftAllView } from './draftAllStore';
import { paragraphLabels } from '@arzi/core/paragraphLabels';
import { paragraphPrints } from '@arzi/core/paragraphPrints';
import { indiaDay } from '@arzi/core/indiaTime';
import { useT, useUiLang } from '../i18n/language';
import { previewMask, visibleNameParts } from '@arzi/core/masking';
import { textOfBody } from '../drafting/bodyText';
import { blockLine } from '@arzi/core/referencePapers/coverageText';
import type { DraftBlock } from '@arzi/core/referencePapers/contract';
import { UI_CATALOGUE, translate } from '@arzi/core/i18n';
import type { T } from '../contractNext';
import type { UnsavedEdits } from './unsavedEdits';
import type { KeptInstructionStore } from '../storage/keptInstructions';
import type {
  DraftingCore,
  DraftingDeps,
  ModelClient,
  Omission,
  OmissionKind,
  OutgoingBody,
  RunExtract,
  RunSection,
} from '../contract';
// N5: a failed call is told in the advocate's words, from its code, never in the relay's own English.
import { relayFault } from '@arzi/core/relayFaults';
import type { RelayFault } from '@arzi/core/relayFaults';
import { parseLimitStop } from '@arzi/core/limits';
import type { LimitStop } from '@arzi/core/limits';
import { extractDelta, withExtractAnswer, withSectionAnswer } from '../drafting/answerDelta';
import { publishPetitionJudgments, setReviseGroundsHandler, getPetitionJudgmentsSnapshot, answerJudgmentsOffer, askReplaceGrounds, askSectionRevise } from '../features/authorities/petitionJudgmentsStore';
import { withKeepInstruction } from '../features/sections/DetailGaps';

const SECTION_FAILED = 'workspace.msg.section_failed';
// runSection reports an answer cut at the output limit as invalid_output with its own sentence: the screen tells it
// apart from an answer it could not read, and shows the cut-off words with the Try again button.
const CUT_OFF_MESSAGE = /stopped before its end|was cut off/i;
const sectionFaultCode = (code: string, message: string): string =>
  code === 'invalid_output' && CUT_OFF_MESSAGE.test(message) ? 'truncated' : code;
// M4: a facts reading cut at the output limit has no section to shorten, so it has its own cut-off words.
const factsFaultCode = (code: string, message: string): string =>
  code === 'invalid_output' && CUT_OFF_MESSAGE.test(message) ? 'extract_cut_off' : code;
// The request builder refuses a sworn section while a paragraph it swears to has no basis. The press says so.
const BASIS_MISSING_AT = 'workspace.msg.basis_missing_at';
const BASIS_MISSING_PLACE = 'workspace.msg.basis_missing_place';
const BASIS_MISSING = 'workspace.msg.basis_missing';
const EXTRACT_FAILED = 'workspace.msg.facts_not_read';
const NO_REGISTER = 'workspace.msg.no_register';
const PREVIEW_OUT_OF_DATE = 'workspace.msg.preview_out_of_date';
// One call at a time: a press that cannot run says why instead of doing nothing.
const WAIT_FOR_EXTRACTION = 'workspace.msg.wait_for_extraction';
const WAIT_FOR_SECTION = 'workspace.msg.wait_for_section';
const WAIT_TO_SEND = 'workspace.msg.wait_to_send';
// What came of a finished call, said in plain words: a reader who cannot see the panel that changed is told.
const SECTION_DRAFTED = 'workspace.msg.section_drafted';
// "Draft again" on a rule clause the advocate changed by hand keeps their words and says so, never "was drafted".
const VERIFICATION_HAND_KEPT = 'workspace.msg.verification_hand_kept';
const SECTION_DRAFTED_STALE = 'workspace.msg.section_drafted_stale';
const SECTION_DRAFTED_CITATION_ONE = 'workspace.msg.section_drafted_citation_one';
const SECTION_DRAFTED_CITATION_MANY = 'workspace.msg.section_drafted_citation_many';
const SECTION_DRAFTED_STALE_CITATION_ONE = 'workspace.msg.section_drafted_stale_citation_one';
const SECTION_DRAFTED_STALE_CITATION_MANY = 'workspace.msg.section_drafted_stale_citation_many';
const SECTION_NOTHING_NEW = 'workspace.msg.section_nothing_new';
const CONFIRM_FACT_FIRST = 'workspace.msg.confirm_fact_first';
// Why every paragraph of an answer was left out, read off the questions the answer brought so the Sections screen
// can say the same reason the Questions tab holds.
const LEFT_OUT_PHRASES: readonly { code: LeftOutReason; phrase: string; word: string }[] = [
  { code: 'no_fact', phrase: 'It gave no fact to stand on.', word: 'workspace.msg.left_out.no_fact' },
  { code: 'unknown_fact', phrase: 'It relied on a fact that is not confirmed in this matter.', word: 'workspace.msg.left_out.unknown_fact' },
  { code: 'unsupported_date', phrase: 'It gave a date that its facts do not carry.', word: 'workspace.msg.left_out.unsupported_date' },
  { code: 'unsupported_amount', phrase: 'It gave an amount that its facts do not carry.', word: 'workspace.msg.left_out.unsupported_amount' },
  { code: 'unknown_token', phrase: 'It used a placeholder that this matter does not define.', word: 'workspace.msg.left_out.unknown_token' },
  { code: 'citation_not_listed', phrase: 'A citation was removed because it is not on the authorities list:', word: 'workspace.msg.left_out.citation_not_listed' },
  { code: 'citation_marker', phrase: 'A citation marker was removed because it could not be checked:', word: 'workspace.msg.left_out.citation_marker' },
];

const BASIS_MISSING_PREFIX = 'a sworn section needs a basis for every paragraph:';

// Turns the request builder's internal "section/paragraph-id" list into the section and paragraph numbers the screen
// shows, so the Draft all stop message names the same places the single-section alert does.
const basisMissingPlaces = (said: string, matter: MatterBodyV1, document: DocumentId,
  definition: DocTypeDefinition | null | undefined, numbering: CourtTemplate['numbering'],
  t: T): string => {
  if (!said.startsWith(BASIS_MISSING_PREFIX)) return '';
  const printedNumbers = paragraphLabels(matter, document, numbering);
  return said.slice(BASIS_MISSING_PREFIX.length).trim().split(',').map((part) => part.trim())
    .filter((part) => part !== '')
    .map((token) => {
      const at = token.lastIndexOf('/');
      const key = at >= 0 ? token.slice(0, at) : token;
      const id = at >= 0 ? token.slice(at + 1) : '';
      const fallback = definition?.sections.find((section) => section.key === key)?.title ?? key;
      const wordKey = `sections.title.${fallback.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
      const named = t(wordKey);
      const title = named === wordKey ? fallback : named;
      const revision = revisionInForce(matter.sections[key as SectionKey]);
      const position = revision === null ? -1 : revision.paragraphs.findIndex((p) => p.id === id);
      const number = printedNumbers.get(id) ?? String(position + 1);
      return position >= 0 ? t(BASIS_MISSING_PLACE, { section: title, n: number }) : title;
    }).join('; ');
};

const leftOutKeys = (sent: MatterBodyV1, answer: MatterBodyV1, withoutCitations = false): string[] => {
  const known = new Set(sent.questions.map((question) => question.id));
  const keys: string[] = [];
  for (const question of answer.questions) {
    if (known.has(question.id)) continue;
    if (question.origin !== 'grounding' && question.origin !== 'citation') continue;
    if (withoutCitations && question.origin === 'citation') continue;
    // The code the leaving-out place wrote decides the reason; an old question without one is read by its words.
    const hit = (question.leftOutReason === undefined ? undefined
      : LEFT_OUT_PHRASES.find((entry) => entry.code === question.leftOutReason))
      ?? LEFT_OUT_PHRASES.find((entry) => question.text.includes(entry.phrase));
    if (hit !== undefined && !keys.includes(hit.word)) keys.push(hit.word);
  }
  return keys;
};

const citationsTakenOut = (sent: MatterBodyV1, answer: MatterBodyV1): number => {
  const known = new Set(sent.questions.map((question) => question.id));
  return answer.questions.filter((question) => !known.has(question.id) && question.origin === 'citation').length;
};
const TRY_AGAIN_SENTENCE = 'workspace.msg.try_again';
const TRY_GENERATE_SENTENCE = 'workspace.msg.try_generate';
const QUESTION_ADDED_ONE = 'workspace.msg.question_added_one';
const QUESTION_ADDED_MANY = 'workspace.msg.question_added_many';
// Where a late answer landed: written into the version on screen, into the copy this editor made, or nowhere at all.
const ANSWER_TO_COPY = 'workspace.msg.answer_to_copy';
const ANSWER_GONE = 'workspace.msg.answer_gone';
// The store refused the write outright. Nothing was written anywhere, so the advocate is told to press again.
const ANSWER_NOT_WRITTEN = 'workspace.msg.answer_not_written';
const EXTRACT_NOTHING_NEW = 'workspace.msg.extract_nothing_new';

/**
 * What a section answer with no new revision leaves behind, in plain words: the questions that came with it, counted
 * from the version that was really written. A press of Generate is asked to Generate again; a revision is asked to try
 * again, because it was not Generate that was pressed. Every part is a whole sentence of the catalogue, so a language
 * that puts the count somewhere else in the line can say it its own way.
 */
const nothingNew = (questions: number, revised: boolean, t: T): string => {
  const again = t(revised ? TRY_AGAIN_SENTENCE : TRY_GENERATE_SENTENCE);
  const base = t(SECTION_NOTHING_NEW);
  if (questions === 0) return `${base} ${again}`;
  const added = questions === 1 ? t(QUESTION_ADDED_ONE) : t(QUESTION_ADDED_MANY, { count: questions });
  return `${base} ${added} ${again}`;
};

/**
 * True when two built bodies say the same thing, apart from the id of the request: at Confirm only that may differ,
 * because the body is built again and the request id of the old one is never sent twice.
 */
const sameApartFromRequestId = (a: string, b: string): boolean => {
  const withoutId = (json: string): string | null => {
    try {
      const parsed: unknown = JSON.parse(json);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
      const rest: Record<string, unknown> = { ...(parsed as Record<string, unknown>) };
      delete rest.requestId;
      return JSON.stringify(rest);
    } catch {
      return null;
    }
  };
  const left = withoutId(a);
  return left !== null && left === withoutId(b);
};

/**
 * True when a batch preview built earlier and the body built again before its send say the same thing, apart from the
 * request id. The whole body counts, its context included, as on the single sheet: text added to the context since the
 * preview is something the advocate has not seen in that body.
 */
const sameBatchBody = (a: string, b: string): boolean => {
  const left = batchBodyKey(a);
  return left !== null && left === batchBodyKey(b);
};

/** The words of a body apart from the request id; null when unreadable. Context entries are part of the body. */
const batchBodyKey = (json: string): string | null => {
  try {
    const parsed: unknown = JSON.parse(json);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    const copy: Record<string, unknown> = { ...(parsed as Record<string, unknown>) };
    delete copy.requestId;
    return JSON.stringify(copy);
  } catch {
    return null;
  }
};

/** The body apart from the request id and its context entries: true when only the context differs. */
const sameBatchWordsOnly = (a: string, b: string): boolean => {
  const wordsOnly = (json: string): string | null => {
    try {
      const parsed: unknown = JSON.parse(json);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
      const copy: Record<string, unknown> = { ...(parsed as Record<string, unknown>) };
      delete copy.requestId;
      delete copy.context;
      return JSON.stringify(copy);
    } catch {
      return null;
    }
  };
  const left = wordsOnly(a);
  return left !== null && left === wordsOnly(b);
};

/**
 * The context entries of the body built now that the listed body did not hold; null when either body cannot be
 * read (no JSON object, or a context that is not a list). Their words are text the advocate was not shown there.
 */
const addedContextEntries = (builtJson: string, listedJson: string): unknown[] | null => {
  const contextOf = (json: string): unknown[] | null => {
    try {
      const parsed: unknown = JSON.parse(json);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
      const context = (parsed as Record<string, unknown>).context;
      if (context === undefined) return [];
      return Array.isArray(context) ? context : null;
    } catch {
      return null;
    }
  };
  const had = contextOf(listedJson);
  const now = contextOf(builtJson);
  if (had === null || now === null) return null;
  const before = new Set(had.map((entry) => JSON.stringify(entry)));
  return now.filter((entry) => !before.has(JSON.stringify(entry)));
};

const BATCH_WARNING_KEYS: Record<string, string> = {
  phone: 'masking.warning.phone',
  aadhaar_like: 'masking.warning.aadhaar_like',
};

/**
 * What an extraction added, in plain words, taken from the answer itself: the rows the answer brought that the
 * matter it was built from did not hold. A call that brought nothing says so just the same.
 */
const extractStatus = (sent: MatterBodyV1, answer: MatterBodyV1, t: T): string => {
  const delta = extractDelta(sent, answer);
  if (delta.kind !== 'extract') return t(EXTRACT_NOTHING_NEW);
  const facts = delta.facts.length;
  const dates = delta.chronology.length;
  if (facts === 0 && dates === 0) return t(EXTRACT_NOTHING_NEW);
  // Every part is a whole phrase of the catalogue: the count with its word, the addition, and the line that sends the
  // reader to the Entry tab, so a language can order and inflect them its own way.
  const factText = facts === 0 ? null : facts === 1 ? t('workspace.msg.fact_one') : t('workspace.msg.facts_many', { count: facts });
  const dateText = dates === 0 ? null : dates === 1 ? t('workspace.msg.date_one') : t('workspace.msg.dates_many', { count: dates });
  const what = factText !== null && dateText !== null
    ? t('workspace.msg.added_both', { facts: factText, dates: dateText })
    : factText !== null
      ? t(facts === 1 ? 'workspace.msg.added_one' : 'workspace.msg.added_many', { what: factText })
      : t(dates === 1 ? 'workspace.msg.added_one_dates' : 'workspace.msg.added_many_dates', { what: dateText ?? '' });
  return t(facts + dates === 1 ? 'workspace.msg.check_one' : 'workspace.msg.check_many', { what });
};


/**
 * What this session made of one marked passage, as the authorities side of the app reports it. 'not_permitted' is
 * a passage whose text was read but whose terms do not allow it to be sent; a resolver that withholds the text of a
 * passage it calls 'available' is saying the same thing.
 */
export type PassageState = 'available' | 'changed' | 'unreadable' | 'unread' | 'not_permitted';

type OmitKind = OmissionKind;

/** The kind of omission one marked passage answers to, from the state the resolver reported. */
const omitKind = (state: string): OmitKind => {
  if (state === 'changed' || state === 'unreadable' || state === 'unread' || state === 'not_permitted') return state;
  // 'available', or a state this app does not know: the session reads the passage and is still handed no text for
  // it, and only the terms of use withhold text that was read. Never call that 'not read' when it was.
  return 'not_permitted';
};

/** One guarded body that was made for the preview and is not sent until the advocate confirms it. */
export interface SendPreview {
  sectionId: ModelSectionId;
  instruction: string | null;
  /** The request the body was built from, before masking: the texts the possible-names list reads. */
  request?: unknown;
  /** The exact bytes that go to the relay, masked and guarded. */
  json: string;
  body: OutgoingBody<'model'>;
  /** The matter the body was built from. Any other body means the preview is out of date. */
  basedOn: MatterBodyV1;
  /** Marked passages this body leaves out, as a reason and a count for each; null when every one is in it. */
  omitted: Omission[] | null;
  /** The day in India fixed when this preview was made; that same day is sent on a Confirm made the same day, and a Confirm on a later day is out of date. */
  today?: string;
}

export interface DraftingOptions {
  matterId: string;
  matter: MatterBodyV1;
  /** The register as the draft was opened, with the names the party sheet stood at in earlier openings, held in
   *  memory: a new draft that says a name since changed is held. */
  openedParties?: readonly Party[];
  /** The document type of the open draft, as DraftMeta names it; absent falls back on the matter's own type. */
  docType?: DocTypeId;
  template: CourtTemplate;
  runSectionFn: RunSection;
  runExtractFn: RunExtract;
  core: DraftingCore;
  client: ModelClient;
  deps: Pick<DraftingDeps, 'build' | 'now' | 'newId'>;
  /** The text of a stored passage, resolved by authority id and passage id. */
  passageText(authorityId: string, passageId: string): string | null;
  /** What this session made of that passage; 'unread' when its text is not in memory. */
  passageState?(authorityId: string, passageId: string): PassageState;
  /**
   * The name of the version whose words are on screen now, read when a request is sent: the answer is written into
   * that version, never into another one the editor has gone over to since.
   */
  currentLine(): string;
  /**
   * Applies a late answer to the version it was asked for, and says where it landed: 'here' (still on screen),
   * 'copy' (the conflict copy by now, and the answer was stored there) or 'gone' (nothing was written). It may call the
   * change later and more than once, so the change is pure and the last call is what is reported.
   */
  editLine(line: string, change: (current: MatterBodyV1) => MatterBodyV1): Promise<'here' | 'copy' | 'gone'>;
  /** Runs after every call that reached the relay, so the usage meter is current. */
  refreshMe?(): void;
  /** The workspace's own signal: aborted on close and on an account change. */
  signal?: AbortSignal;
  /** Aborts the request this hook has on the way, when the advocate stops waiting for a section. */
  abortRequest?: () => void;
  /**
   * The workspace's unsaved-edits store (decision 6.6). A typed revision instruction that is not yet sent or kept is
   * reported to it, so a change of stage, Close, a switch of draft and closing the tab ask first. Absent: nothing is
   * reported.
   */
  unsaved?: UnsavedEdits | null;
  /**
   * Where Save changes keeps a typed instruction with this draft, in this browser only (never synced, backed up or
   * sent until the advocate asks for the revision). Absent: the words are kept in this page's memory alone.
   */
  keptStore?: KeptInstructionStore | null;
  /** People of the open case register. Null or absent: requests are byte for byte as before. */
  people?: readonly CasePerson[] | null;
  /** Plain message shown instead of a preview or a send while the case record cannot be read or is loading. */
  caseBlockedMessage?: string | null;
  /** Saves a guarded matter's added hidden parties through the paper's autosave. False: nothing could be added. */
  applyGuardedMatter?(guarded: MatterBodyV1, base: MatterBodyV1): boolean;
  /** The paper's name questions: saved choices, leaves, and the card that holds a request while a word is open. */
  nameGate?: NameGate;
  /** Why reference papers hold drafting now, from the workspace's gate; empty or absent lets drafting go on. */
  papersBlocks?: readonly DraftBlock[] | (() => readonly DraftBlock[]);
  /** Opens the Preview the facts are read from. Used once the name card is answered, so the paid call still waits for
   *  the advocate's own press on the text as it now stands. Absent: the reading runs again by itself. */
  openExtractPreview?(): void;
}

type Instructions = Readonly<Partial<Record<ModelSectionId, string>>>;

// Instructions the advocate chose to keep (Save changes in the unsaved choice), by draft id: they come back when the
// same draft is opened again in this page. With a keptStore the stored words come first and outlive a reload; this
// map is the page's own copy, and the only one when no store is handed over. Neither is ever sent.
const keptInstructions = new Map<string, Instructions>();

/** Forgets every kept instruction. For tests and for a fresh session of the same page. */
export const resetKeptInstructions = (): void => {
  keptInstructions.clear();
};

// A section refused by a drafting limit is reported here so the page shows its allowance banner instead of the
// generic refusal line. The stop carries only the limit kind and its end, never a note or any draft text.
type LimitStopListener = (stop: LimitStop) => void;
const limitStopListeners = new Set<LimitStopListener>();

/** Listens for the last LimitStop of a refused section; the returned function stops listening. */
export const subscribeLimitStops = (listener: LimitStopListener): (() => void) => {
  limitStopListeners.add(listener);
  return () => {
    limitStopListeners.delete(listener);
  };
};

/** Reports a LimitStop to the page, from a refused section or from a test of the page around it. */
export const publishLimitStop = (stop: LimitStop): void => {
  for (const listener of Array.from(limitStopListeners)) listener(stop);
};

// A section drafted or revised successfully is reported here so a stop shown for an earlier section of the same
// open draft can go away. It carries only the draft id, never a word of the draft.
type SectionSuccessListener = (matterId: string) => void;
const sectionSuccessListeners = new Set<SectionSuccessListener>();

/** Listens for a section drafted or revised successfully; the returned function stops listening. */
export const subscribeSectionSuccess = (listener: SectionSuccessListener): (() => void) => {
  sectionSuccessListeners.add(listener);
  return () => {
    sectionSuccessListeners.delete(listener);
  };
};

/** Reports a successful section to the page, from useDrafting or from a test of the page around it. */
export const publishSectionSuccess = (matterId: string): void => {
  for (const listener of Array.from(sectionSuccessListeners)) listener(matterId);
};

/** The stop carried by a limit_reached result, or null when the fields are absent or damaged. */
const stopOfRefusal = (result: unknown): LimitStop | null => {
  if (typeof result !== 'object' || result === null) return null;
  const body = result as Record<string, unknown>;
  const direct = parseLimitStop({ limit: body.limit, untilMs: body.untilMs });
  return direct ?? parseLimitStop(body.stop);
};

export interface Drafting {
  /** The section being drafted or revised, else null. */
  busy: ModelSectionId | null;
  extracting: boolean;
  /** Why "Confirm and send" cannot be pressed, in plain words, while another call runs; else null. */
  busyReason: string | null;
  error: string | null;
  /** The section a refused draft belongs to, so the line can stand at its card; null for any other error. */
  errorSection: ModelSectionId | null;
  // Counts the presses refused before the preview, so that the same words twice are still shown twice.
  refused: number;
  /**
   * A call the relay refused, in the advocate's words: what happened, that the text is safe, whether it counted and
   * what to do now. Null when the last failure was raised by the browser or nothing failed.
   */
  fault: RelayFault | null;
  /** Makes the last preview again, so the advocate can press Confirm and send once more. Sends nothing by itself.
   *  Returns 'preview' when the failed call was an extraction: the workspace then opens the Preview tab, which sends
   *  nothing until its own tick and press. */
  retryFault(): 'preview' | null;
  /**
   * What the last finished call brought, in plain words, from the answer itself; null until one finishes and
   * cleared by the next action, so a stale result is never read as the newest one.
   */
  status: string | null;
  /** The tab the last result points at, when one is offered beside the status line. */
  statusTab: 'entry' | 'questions' | null;
  /** The question the status line's "Open the questions" leads to, when the answer brought one. */
  statusQuestionId: string | null;
  /** 'sections': the line belongs to the Sections tab and is not shown on the Questions and Export tabs. */
  statusSurface: 'sections' | 'any';
  /** The body waiting for "Confirm and send", else null. */
  preview: SendPreview | null;
  /** True when the matter, or the instruction the preview was made from, changed after the preview was built. */
  previewOutOfDate: boolean;
  /** The pending revision instruction of each section, held here so a change of tab or document keeps it. */
  instructions: Readonly<Partial<Record<ModelSectionId, string>>>;
  /** Records what the advocate has typed towards a revision, and makes a preview built on other words out of date. */
  setInstruction(sectionId: ModelSectionId, text: string): void;
  generate(sectionId: ModelSectionId): void;
  revise(sectionId: ModelSectionId, instruction: string): void;
  /** Makes the preview again from the newest body. */
  refreshPreview(): void;
  /** Sends the previewed body, byte for byte. */
  confirmSend(): Promise<void>;
  /** Set once a section or a reading of facts has been waited for too long: frees it and drops its answer, whenever
   *  that comes. */
  stopWaiting: (() => void) | null;
  /** Sends nothing and drops the preview. */
  cancelPreview(): void;
  extract(): Promise<void>;
  clearStatus(): void;
  clearError(): void;
}

// "Stop waiting" is offered only this long after a section request or an extraction goes out. The relay gives up on the
// model after its timeoutMs. That is a setting of the deployment and may be just under five minutes, longer than the
// sample in wrangler.toml, so a slow good answer is still on its way until then; the rest is room for the upload, the
// relay's own steps and the download.
export const STOP_WAITING_AFTER_MS = 310_000;
// A judgment search or lookup has no "Stop waiting": it is given up by itself, and sooner, since the relay's own limit
// for one is about half a minute.
export const LOOKUP_WAIT_MS = 75_000;

/**
 * The marked passages a request leaves out of itself, as a reason and a count for each: nothing the model was not
 * given is passed over in silence, and the preview says it in whichever language the advocate is reading. Null when
 * every marked passage is in the request.
 */
const omittedReasons = (m: MatterBodyV1, text: DraftingOptions['passageText'],
  state: DraftingOptions['passageState']): Omission[] | null => {
  const counts: Record<OmitKind, number> = { changed: 0, unreadable: 0, unread: 0, not_permitted: 0 };
  for (const entry of m.authorities) {
    for (const passage of entry.passages) {
      if (text(entry.authority.id, passage.id) !== null) continue;
      const read = state?.(entry.authority.id, passage.id) ?? 'unread';
      counts[omitKind(read)] += 1;
    }
  }
  // One reason for each kind that has a passage, in a fixed order, so the line reads the same way every time.
  const out = (['changed', 'unreadable', 'not_permitted', 'unread'] as const)
    .filter((kind) => counts[kind] > 0)
    .map((kind) => ({ kind, count: counts[kind] }));
  return out.length === 0 ? null : out;
};

type PassageText = (authorityId: string, passageId: string) => string | null;

/** Fetched passage text is the only authority text that travels, exactly as the version 1 builder decides it. */
const authoritiesFor = (m: MatterBodyV1, passageText: PassageText): PromptAuthority[] =>
  m.authorities.flatMap((entry) => {
    const passages = entry.passages
      .map((p) => ({ id: p.id, text: passageText(entry.authority.id, p.id) }))
      .filter((p): p is { id: string; text: string } => typeof p.text === 'string');
    return passages.length === 0 ? []
      : [{ id: entry.authority.id, title: entry.authority.title, citation: entry.authority.citation, passages }];
  });

/**
 * The request of one section of a document type after version 1, built by the core builder in docRequest.ts (so a
 * script outside the browser builds the same request). This wrapper only reads the Hindi-lines setting.
 */
export const buildDocRequest = (i: { matter: MatterBodyV1; matterId: string; docType: DocTypeId;
  sectionId: SectionKey; instruction: string | null; requestId: string; passageText: PassageText; today?: string;
}): DocDraftRequest | DocReviseRequest =>
  buildDocRequestCore({ ...i, hindiLines: readHindiLinesSetting().enabled });

export const useDrafting = (o: DraftingOptions): Drafting => {
  // Every answer this hook gives is a catalogue line, read in the interface language the workspace is showing.
  const t = useT();
  const uiLang = useUiLang();
  const papersBlocksRef = useRef(o.papersBlocks);
  papersBlocksRef.current = o.papersBlocks;
  const { matterId, matter, template, runSectionFn, runExtractFn, core, client, deps, passageText, passageState,
    currentLine, editLine, refreshMe, signal, abortRequest, docType: chosenDocType, unsaved = null, keptStore = null,
    people = null, caseBlockedMessage = null, applyGuardedMatter, nameGate } = o;
  const nameGateRef = useRef(nameGate);
  nameGateRef.current = nameGate;
  const openExtractPreviewRef = useRef(o.openExtractPreview);
  openExtractPreviewRef.current = o.openExtractPreview;
  const showPreviewRef = useRef<(sectionId: ModelSectionId, instruction: string | null) => void>(() => undefined);
  const confirmSendRef = useRef<() => Promise<void>>(async () => undefined);
  const extractRef = useRef<() => Promise<void>>(async () => undefined);
  const nameOf = (): { names?: { choices: ReturnType<NameGate['names']>['choices']; leaves: ReturnType<NameGate['names']>['leaves'] }; nameGate?: NameGate } => {
    const gate = nameGateRef.current;
    if (gate === undefined) return { names: { choices: null, leaves: {} } };
    return { names: gate.names(), nameGate: gate };
  };
  // Read through a ref: a store made anew by a caller on every render never restarts an effect.
  const keptStoreRef = useRef(keptStore);
  keptStoreRef.current = keptStore;
  // What the Grounds hold and which marked passages are outside them is shared with the Authorities screens and the
  // Grounds card, so the whole workspace reads one answer.
  useEffect(() => {
    publishPetitionJudgments(matterId, matter);
  }, [matterId, matter]);

  const [busy, setBusy] = useState<ModelSectionId | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorSection, setErrorSection] = useState<ModelSectionId | null>(null);
  const [refused, setRefused] = useState(0);
  // A section error stands only while there is an error: once it is cleared the card is no longer named.
  useEffect(() => { if (error === null && errorSection !== null) setErrorSection(null); }, [error, errorSection]);
  // N5: the relay's refusal in the advocate's words. It is cleared by the next action that can replace it.
  const [fault, setFault] = useState<RelayFault | null>(null);
  // The call that caused the fault shown, so Try again repeats that action and no other. A Draft pressed while a call runs
  // does not replace it. It never sends: Confirm is still a press.
  const faultCause = useRef<null | { kind: 'preview'; sectionId: ModelSectionId; instruction: string | null }
    | { kind: 'extract' }>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [statusTab, setStatusTab] = useState<'entry' | 'questions' | null>(null);
  const [statusQuestionId, setStatusQuestionId] = useState<string | null>(null);
  const [statusSurface, setStatusSurface] = useState<'sections' | 'any'>('any');
  const clearStatus = useCallback((): void => {
    setStatus(null);
    setStatusTab(null);
    setStatusQuestionId(null);
    setStatusSurface('any');
  }, []);
  const [preview, setPreview] = useState<SendPreview | null>(null);
  // True when the body was built again at Confirm and said something else: a passage moved or was withheld, so this
  // preview is out of date even though the matter itself did not move. A new preview clears it.
  const [previewStale, setPreviewStale] = useState(false);
  // The instruction the advocate is writing towards each section, kept here and not in a card: a card is unmounted
  // by a change of document or tab, and the words would go with it.
  // Read once when the draft opens: the words kept with it in this browser, else this page's own copy.
  const [keptAtOpen] = useState<Instructions>(() => {
    const stored = keptStore?.load(matterId) ?? {};
    return Object.keys(stored).length > 0 ? stored as Instructions : keptInstructions.get(matterId) ?? {};
  });
  const [instructions, setInstructions] = useState<Instructions>(keptAtOpen);
  // The words of each section the advocate kept through the unsaved choice: the same words are not asked about again.
  const [kept, setKept] = useState<Instructions>(keptAtOpen);
  const instructionsRef = useRef(instructions);
  instructionsRef.current = instructions;
  const keptRef = useRef(kept);
  keptRef.current = kept;
  // An instruction is unfinished while its box holds words that are neither sent nor kept.
  const unfinished = (Object.keys(instructions) as ModelSectionId[])
    .filter((sectionId) => {
      const text = instructions[sectionId] ?? '';
      return text.trim() !== '' && kept[sectionId] !== text;
    })
    .sort()
    .join('\u0000');
  useEffect(() => {
    if (unsaved === null || unfinished === '') return undefined;
    const ids = unfinished.split('\u0000') as ModelSectionId[];
    for (const sectionId of ids) {
      unsaved.report(`instruction:${sectionId}`, {
        // Save changes keeps the words with this draft in the browser; they come back when it is opened again, after
        // a reload too. It answers saved only once the store holds them; a refusal keeps the edit open.
        save: () => {
          const text = instructionsRef.current[sectionId] ?? '';
          const next = { ...keptRef.current, [sectionId]: text };
          const store = keptStoreRef.current;
          if (store !== null && !store.save(matterId, next)) return false;
          keptRef.current = next;
          setKept(next);
          keptInstructions.set(matterId, { ...(keptInstructions.get(matterId) ?? {}), [sectionId]: text });
          return true;
        },
        // Discard changes puts back the words last kept, or empties the box.
        discard: () => {
          const back = keptRef.current[sectionId] ?? '';
          setInstructions((held) => ({ ...held, [sectionId]: back }));
        },
      });
    }
    return () => {
      for (const sectionId of ids) unsaved.report(`instruction:${sectionId}`, null);
    };
  }, [unsaved, unfinished, matterId]);
  // What is kept for this draft follows the boxes: an instruction sent (its box emptied) is kept no longer.
  useEffect(() => {
    const still: Partial<Record<ModelSectionId, string>> = {};
    for (const sectionId of Object.keys(kept) as ModelSectionId[]) {
      const words = kept[sectionId] ?? '';
      if (words.trim() !== '' && (instructions[sectionId] ?? '').trim() !== '') still[sectionId] = words;
    }
    if (Object.keys(still).length === 0) keptInstructions.delete(matterId);
    else keptInstructions.set(matterId, still);
    // The stored words follow too, written only when they differ, so typing in a box never rewrites the store.
    const store = keptStoreRef.current;
    if (store !== null && JSON.stringify(store.load(matterId)) !== JSON.stringify(still)) store.save(matterId, still);
  }, [kept, instructions, matterId]);
  const running = useRef(false);
  // Which call holds `running`: the extraction, or a section. Read by the press that has to wait.
  const extractingRef = useRef(false);

  // The matter the call reads is the newest one: a second call never drafts from a stale body.
  const latest = useRef(matter);
  latest.current = matter;

  const stopped = useCallback((): boolean => signal?.aborted === true, [signal]);
  // A line that says to wait for a call is no longer true once that call has ended.
  const dropWaitLine = useCallback((): void => {
    setError((held) => ([t(WAIT_FOR_SECTION), t(WAIT_FOR_EXTRACTION), t(WAIT_TO_SEND)].includes(held ?? '') ? null : held));
  }, [t]);

  // The `sent` flag is set when call() is entered: only a call that reached the client can have counted. A throw
  // before that point (masking, building, a missing id) leaves the old plain error and no counted notice.
  const depsOf = useCallback((sent: { sent: boolean }) => ({
    client: {
      call: (body: Parameters<ModelClient['call']>[0]) => {
        sent.sent = true;
        return client.call(body);
      },
    },
    core, build: deps.build, now: deps.now, newId: deps.newId, signal,
  }), [client, core, deps.build, deps.now, deps.newId, signal]);

  // The version on screen, read when a request goes out: the answer is written into that one and no other.
  const lineOf = useCallback((): string => currentLine(), [currentLine]);

  // One builder for the preview and for the look at Confirm. The type of the open draft is the one DraftMeta names, else
  // the one the matter was saved with. A version 1 draft (no type, or petition or stay) keeps the version 1 request
  // builder, so its body is exactly what it was before document types existed. The shared body builder is typed for the
  // version 1 request shape; the other shape travels through the same mask guard and the same last check, unchanged.
  const requestOf = useCallback((m: MatterBodyV1, sectionId: ModelSectionId, instruction: string | null,
    requestId: string = deps.newId(), today?: string): ModelRequest => {
    const docType = chosenDocType ?? m.docTypeId;
    const request = docType !== undefined && !V1_DOC_TYPES.includes(docType)
      ? buildDocRequest({ matter: m, matterId, docType, sectionId, instruction,
        requestId, passageText, today }) as unknown as ModelRequest
      : core.buildSectionRequest({ m, matterId, sectionId, instruction, requestId, passageText, today });
    // Piece C2: the version is applied after either builder, so a new petition or stay revision is version 2 too.
    return applySectionChangeVersion(request, m);
  }, [chosenDocType, core, deps, matterId, passageText]);

  const showPreview = useCallback((sectionId: ModelSectionId, instruction: string | null): void => {
    // A refusal of this press is shown at this section's card.
    setErrorSection(sectionId);
    // A new action: the result of the last one is no longer what the advocate is waiting for.
    clearStatus();
    setFault(null);
    // A fresh body, built from the matter and the passages as they are now.
    setPreviewStale(false);
    const basedOn = latest.current;
    if (caseBlockedMessage !== null) {
      setPreview(null);
      setError(caseBlockedMessage);
      return;
    }
    // A section its type marks as needing a fact cannot be drafted while the matter holds no confirmed fact: no
    // preview is built and no request can go out. A section that needs none stays possible.
    const typeOfDraft = chosenDocType ?? basedOn.docTypeId;
    const definition = definitionFor(typeOfDraft ?? 'petition');
    if (sectionRequiresFacts(typeOfDraft ?? 'petition', sectionId)
      && !withDateFacts(basedOn, definition).facts.some((fact) => fact.status === 'confirmed')) {
      setPreview(null);
      setError(t(CONFIRM_FACT_FIRST));
      return;
    }
    const requestId = deps.newId();
    // Today's date is fixed here, when the preview is made, and carried with the preview: a Confirm later the same
    // day sends the same day. A Confirm on a later Indian day finds the preview out of date (confirmSend).
    const fixedToday = indiaDay(Date.now());
    let guarded: ReturnType<typeof guardLinkedRequest<ReturnType<typeof requestOf>>>;
    try {
      guarded = guardLinkedRequest({ matter: basedOn, people,
        build: (m) => requestOf(m, sectionId, instruction, requestId, fixedToday), newId: deps.newId,
        names: nameGateRef.current?.names() ?? { choices: null, leaves: {} } });
    } catch (cause) {
      // A sworn section with no basis says what to do about it. A section this document type does not hold is named
      // as it is. Nothing is sent in either case.
      setPreview(null);
      const said = cause instanceof Error ? cause.message : '';
      setRefused((n) => n + 1);
      const basisPlaces = basisMissingPlaces(said, basedOn, (typeOfDraft ?? 'petition') as DocumentId,
        definition, template.numbering, t);
      setError(said.startsWith(BASIS_MISSING_PREFIX) ? t(BASIS_MISSING_AT, { places: basisPlaces })
        : said !== '' ? said : t(SECTION_FAILED));
      return;
    }
    if (guarded.open.length > 0) {
      nameGateRef.current?.ask(guarded.open, () => showPreviewRef.current(sectionId, instruction));
      setPreview(null);
      setError(t('case_names.answer_first'));
      return;
    }
    const guardedMatter = guarded.matter;
    if (guarded.added.length > 0) {
      if (applyGuardedMatter === undefined || !applyGuardedMatter(guardedMatter, basedOn)) {
        setPreview(null);
        setError(t('case_register.name_not_saved'));
        return;
      }
      setStatus(t('case_register.name_added', { names: guarded.added.join(', ') }));
    }
    const map = withLeaveSkip(core.buildMaskMapFromParties(guardedMatter.parties), guarded.leave);
    if (map.entries.every((entry) => entry.hidden === true)) {
      setError(t(NO_REGISTER));
      return;
    }
    const request = guarded.request;
    const personalMap = withLeaveSkip(withRequestHidden(map, definition, guardedMatter, request), guarded.leave);
    const built = deps.build('model', request, personalMap);
    if (!built.ok) {
      setError(built.message === '' ? t(SECTION_FAILED) : built.message);
      return;
    }
    setError(null);
    setPreview({ sectionId, instruction, request, json: built.body.json, body: built.body, basedOn: guardedMatter,
      omitted: omittedReasons(basedOn, passageText, passageState), today: fixedToday });
  }, [core, deps, requestOf, passageText, passageState, t, clearStatus, chosenDocType,
    caseBlockedMessage, people, applyGuardedMatter, template.numbering]);
  showPreviewRef.current = showPreview;

  // C1: behind a switch that is off, the petition's verification is built by rule from the printed paragraphs of
  // the facts and the affidavit and the basis the advocate chose for each, with no model call. A paragraph with no
  // basis stops it and is named by its section and visible paragraph number. The built clause is stored as an
  // ordinary editable revision, stamped with the source state it was built from, so a later change of a source
  // paragraph or basis flags it for review; a stored text is never replaced by itself.
  const generateByRule = useCallback(async (sectionId: ModelSectionId): Promise<void> => {
    clearStatus();
    setFault(null);
    setError(null);
    const definition = definitionFor('petition');
    if (definition === null) {
      setRefused((n) => n + 1);
      setError(t(SECTION_FAILED));
      return;
    }
    const buildFrom = (m: MatterBodyV1): ReturnType<typeof verificationClauseByRule> => {
      const labels = paragraphLabels(m, 'petition', template?.numbering);
      return verificationClauseByRule(m, definition, (_key, p) => labels.get(p.id) ?? null,
        { language: m.draftLanguage === 'hi' ? 'hi' : 'en', hindiLines: readHindiLinesSetting().enabled });
    };
    const built = buildFrom(latest.current);
    if (built.missing.length > 0) {
      setRefused((n) => n + 1);
      setError(t('workspace.msg.verification_basis_missing', { paragraph: built.missing.join(', ') }));
      return;
    }
    if (built.clause === null) {
      setRefused((n) => n + 1);
      setError(t(BASIS_MISSING));
      return;
    }
    const line = lineOf();
    // A clause the advocate edited by hand (marked as theirs, or a rule-stamped clause whose words are no longer
    // the rule's while its source stands as it was) is never overwritten quietly. A clause of the rule whose source
    // changed since is written anew: other words are then expected.
    const handEditedIn = (current: MatterBodyV1, clause: string): boolean => {
      const inForce = revisionInForce(current.sections[sectionId]);
      if (inForce === null) return false;
      const printed = inForce.paragraphs.filter(paragraphPrints);
      const unchanged = printed.length === 1 && printed[0]?.text === clause;
      const ruleTagged = inForce.promptVersion !== null && inForce.promptVersion !== undefined
        && inForce.promptVersion.startsWith('rule-verification:v1:');
      return paragraphsEditedByAdvocate(inForce.paragraphs)
        || (ruleTagged && !unchanged && !verificationRuleNeedsReview(current, definition));
    };
    let keptHand = built.clause !== null && handEditedIn(latest.current, built.clause);
    const change = (current: MatterBodyV1): MatterBodyV1 => {
      // Rebuilt against the matter actually being written, not the one read before the line was opened.
      const fresh = buildFrom(current);
      if (fresh.clause === null) return current;
      const clause = fresh.clause;
      const inForce = revisionInForce(current.sections[sectionId]);
      const printed = inForce === null ? [] : inForce.paragraphs.filter(paragraphPrints);
      const unchanged = printed.length === 1 && printed[0]?.text === clause;
      if (handEditedIn(current, clause)) {
        keptHand = true;
        return current;
      }
      keptHand = false;
      // Nothing to write while the words and the source state stand as the rule left them. A flagged or stale
      // revision is written again as a new revision, even when its words are the same, so the review can close.
      if (unchanged && !verificationRuleNeedsReview(current, definition)
        && current.sections[sectionId]?.status !== 'stale') return current;
      // A fresh revision of the same words keeps the basis the advocate chose for the clause.
      return appendRevision(current, sectionId, [{ id: deps.newId(), text: clause, factIds: [],
        basis: printed[0]?.basis ?? null }],
        { instruction: null, model: null, promptVersion: verificationRulePromptVersion(current, definition),
          at: deps.now() });
    };
    const where = await editLine(line, change).catch(() => null);
    if (where === null) {
      setError(t(ANSWER_NOT_WRITTEN));
      return;
    }
    if (where === 'gone') {
      setStatus(t(ANSWER_GONE));
    } else if (where === 'copy') {
      setStatus(t(ANSWER_TO_COPY));
    } else {
      publishSectionSuccess(matterId);
      setStatusSurface('sections');
      setStatus(t(keptHand ? VERIFICATION_HAND_KEPT : SECTION_DRAFTED));
    }
  }, [clearStatus, deps, editLine, lineOf, matterId, t, template]);

  const generate = useCallback((sectionId: ModelSectionId): void => {
    const typeOfDraft = chosenDocType ?? latest.current.docTypeId;
    const state = latest.current;
    // Only a new draft (paperLayout 2), in English wording and latin numerals, takes the rule; an old draft and a
    // Hindi or Devanagari draft keep the existing preview path exactly as before.
    const rulePath = sectionId === 'verification' && (typeOfDraft ?? 'petition') === 'petition'
      && isNewPaperLayout(state) && state.draftLanguage !== 'hi' && state.draftNumerals !== 'devanagari'
      && readVerificationRuleSetting().enabled;
    if (rulePath) {
      void generateByRule(sectionId);
      return;
    }
    showPreview(sectionId, null);
  }, [chosenDocType, generateByRule, showPreview]);

  const revise = useCallback((sectionId: ModelSectionId, instruction: string): void =>
    showPreview(sectionId, instruction), [showPreview]);

  const setInstruction = useCallback((sectionId: ModelSectionId, text: string): void => {
    setInstructions((held) => (held[sectionId] === text ? held : { ...held, [sectionId]: text }));
  }, []);

  // "Revise Grounds using this passage": the instruction is written into the box and the usual preview opens; nothing
  // goes out until the advocate confirms it.
  useEffect(() => {
    return setReviseGroundsHandler((title, passage) => {
      const sentence = passage === undefined
        ? t('next_step.revise_grounds_instruction', { title })
        : t('authorities.petition.revise_instruction_passage', { title, passage: passage.excerpt });
      const state = latest.current;
      const definition = definitionFor(chosenDocType ?? state.docTypeId ?? 'petition');
      const defined = definition?.sections.find(
        (section) => section.key === 'grounds' || section.key === 'grounds_of_appeal')?.key;
      const held = (['grounds', 'grounds_of_appeal'] as const).find((key) => state.sections[key] !== undefined);
      const groundsKey = (defined !== undefined && state.sections[defined] !== undefined
        ? defined : held ?? defined ?? 'grounds') as ModelSectionId;
      const standing = instructionsRef.current[groundsKey] ?? '';
      const instruction = withKeepInstruction(standing, sentence);
      setInstruction(groundsKey, instruction);
      const groundedPending = unsaved !== null
        && unsaved.pending().some((id) => id.startsWith(`paragraph:${groundsKey}:`));
      const given = papersBlocksRef.current;
      const blocks = typeof given === 'function' ? given() : given ?? [];
      if (blocks.length > 0 || groundedPending) {
        askSectionRevise(groundsKey, instruction);
        return;
      }
      const inForce = revisionInForce(state.sections[groundsKey]);
      if (inForce !== null && paragraphsEditedByAdvocate(inForce.paragraphs)) {
        askReplaceGrounds(groundsKey, instruction);
        return;
      }
      revise(groundsKey, instruction);
    });
  }, [chosenDocType, revise, setInstruction, t, unsaved]);

  // A revision preview is made from the words in the box; once they are changed, that preview asks for the old ones.
  const instructionMoved = useCallback((sectionId: ModelSectionId, instruction: string | null): boolean =>
    instruction !== null && (instructions[sectionId] ?? '').trim() !== instruction, [instructions]);

  const refreshPreview = useCallback((): void => {
    if (preview === null) return;
    // Remade from the words in the box as they are now, never from the older ones: an instruction that has been
    // changed or cleared is not asked for a second time. A clear box makes a fresh draft of the section.
    const words = preview.instruction === null ? null : (instructions[preview.sectionId] ?? '').trim();
    showPreview(preview.sectionId, words === '' ? null : words);
  }, [preview, showPreview, instructions]);

  const cancelPreview = useCallback((): void => {
    // A closed preview of a paused run leaves the run paused: Go on carries it on, and nothing goes on by itself.
    // Closing another section's preview leaves the paused section as it was.
    if (preview === null || preview.sectionId === pausedFor.current) {
      pausedFor.current = null;
      pausedRebuild.current = null;
    }
    setPreview(null);
    setPreviewStale(false);
    setError(null);
    clearStatus();
  }, [clearStatus, preview]);

  // The clock is read on each tick, not counted by one long timer: timers stand still while a laptop sleeps.
  const [waitedLong, setWaitedLong] = useState(false);
  // Which call is waited for: the clock starts afresh for each.
  const waitingFor = busy ?? (extracting ? 'extract' : null);
  useEffect(() => {
    setWaitedLong(false);
    if (waitingFor === null) return undefined;
    const from = Date.now();
    const tick = setInterval(() => { if (Date.now() - from >= STOP_WAITING_AFTER_MS) setWaitedLong(true); }, 1000);
    return () => clearInterval(tick);
  }, [waitingFor]);
  // Gives up the model request on the way; set while there is one.
  const giveUp = useRef<(() => void) | null>(null);
  const stopWaiting = useCallback((): void => { giveUp.current?.(); }, []);

  // The send path both one section and a Draft all run take: the body is already built and checked, and only the
  // call, the write of the answer and the words about it are here. 'ok' means the answer landed on screen, 'stopped'
  // is a stop, a limit or a closed tab, and 'failed' is a refusal or a broken call.
  const sendPreview = useCallback(async (sending: SendPreview,
    inBatch: boolean, onWritten?: (next: MatterBodyV1) => void): Promise<'ok' | 'stopped' | 'failed'> => {
    // The version the answer belongs to, read now that the request is about to go out.
    const line = lineOf();
    setPreview(null);
    running.current = true;
    setBusy(sending.sectionId);
    setError(null);
    // A preview left open across "Stop waiting" must not be sent beneath that call's notice.
    setFault(null);
    const sent = { sent: false };
    // Once given up, this call touches nothing more: not the matter, and not the state of a call made after it.
    let givenUp = false;
    giveUp.current = () => {
      givenUp = true;
      giveUp.current = null;
      abortRequest?.();
      running.current = false;
      setBusy(null);
      // A "wait for the section" line is no longer true.
      setError(null);
      // The request may have reached the model, so the notice says the app cannot tell whether it counted.
      faultCause.current = { kind: 'preview', sectionId: sending.sectionId, instruction: sending.instruction };
      setFault(relayFault('model', 'upstream_timeout'));
      refreshMe?.();
    };
    const request = sending.request as ModelRequest | undefined;
    let result;
    try {
      result = await runSectionFn({
        matterId,
        matter: sending.basedOn,
        sectionId: sending.sectionId,
        instruction: sending.instruction,
        template,
        passageText,
        // The dates the advocate entered stand behind a paragraph only for the type they were entered under.
        docType: chosenDocType ?? sending.basedOn.docTypeId,
        people,
        body: sending.body,
        request,
        ...nameOf(),
        retry: () => { void confirmSendRef.current(); },
      }, depsOf(sent));
    } catch {
      if (givenUp) return 'stopped';
      giveUp.current = null;
      if (!stopped()) {
        if (sent.sent) {
          faultCause.current = { kind: 'preview', sectionId: sending.sectionId, instruction: sending.instruction };
          setFault(relayFault('model', 'internal'));
          refreshMe?.();
        } else {
          setError(t(SECTION_FAILED));
        }
      }
      if (!inBatch) {
        setBusy(null);
        running.current = false;
        dropWaitLine();
      }
      return stopped() ? 'stopped' : 'failed';
    }
    if (givenUp) return 'stopped';
    giveUp.current = null;
    refreshMe?.();
    if (!inBatch) {
      running.current = false;
      setBusy(null);
      dropWaitLine();
    }
    // Closed or another account: the answer is dropped, never written under a body it does not belong to.
    if (stopped()) return 'stopped';
    if (result.ok) {
      const answer = result.matter;
      const calls: { added: boolean; questions: number; stale: boolean }[] = [];
      let written: MatterBodyV1 | null = null;
      const change = (current: MatterBodyV1): MatterBodyV1 => {
        const next = withSectionAnswer(current, sending.basedOn, answer, sending.sectionId, DRAFTED_MEANWHILE_REASON,
            chosenDocType ?? sending.basedOn.docTypeId, passageText, o.openedParties,
            (sending.request as { reviseVersion?: unknown } | undefined)?.reviseVersion === 2 ? 2 : undefined);
        if (next === null) {
          calls.push({ added: false, questions: 0, stale: false });
          return current;
        }
        written = next;
        const before = current.sections[sending.sectionId]?.currentRev ?? 0;
        const after = next.sections[sending.sectionId]?.currentRev ?? 0;
        calls.push({ added: after > before, questions: Math.max(0, next.questions.length - current.questions.length),
          stale: next.sections[sending.sectionId]?.status === 'stale' });
        return next;
      };
      const where = await editLine(line, change).catch(() => null);
      if (where === null) {
        if (!stopped()) setError(t(ANSWER_NOT_WRITTEN));
        return 'failed';
      }
      if (written !== null) onWritten?.(written);
      if (stopped()) return 'stopped';
      if (where !== 'gone') publishSectionSuccess(matterId);
      const last = calls.at(-1) ?? null;
      const added = last?.added === true;
      const removedCitations = citationsTakenOut(sending.basedOn, answer);
      const leftOut = leftOutKeys(sending.basedOn, answer);
      // The question the answer brought that the Questions line points at: the first new one, else none.
      const broughtQuestionId = answer.questions.find((question) =>
        !sending.basedOn.questions.some((held) => held.id === question.id))?.id ?? null;
      if (where === 'gone') {
        setStatus(t(ANSWER_GONE));
      } else if (where === 'copy') {
        setStatus(t(ANSWER_TO_COPY));
      } else {
        setStatusSurface('sections');
        if (added) {
          const count = removedCitations;
          const text = count === 0
            ? t(last?.stale === true ? SECTION_DRAFTED_STALE : SECTION_DRAFTED)
            : last?.stale === true
              ? t(count === 1 ? SECTION_DRAFTED_STALE_CITATION_ONE : SECTION_DRAFTED_STALE_CITATION_MANY,
                { count })
              : t(count === 1 ? SECTION_DRAFTED_CITATION_ONE : SECTION_DRAFTED_CITATION_MANY, { count });
          const parts = leftOutKeys(sending.basedOn, answer, count > 0);
          setStatus([text, ...parts.map((key) => t(key))].join(' '));
          setStatusTab(count > 0 || parts.length > 0 ? 'questions' : null);
          setStatusQuestionId(count > 0 || parts.length > 0 ? broughtQuestionId : null);
        } else if (leftOut.length > 0) {
          setStatus(leftOut.map((key) => t(key)).join(' '));
          setStatusTab('questions');
          setStatusQuestionId(broughtQuestionId);
        } else {
          setStatus(nothingNew(last?.questions ?? 0, sending.instruction !== null, t));
          setStatusTab(null);
          setStatusQuestionId(null);
        }
      }
      if (added && where !== 'gone' && sending.instruction !== null) {
        setInstructions((held) => ((held[sending.sectionId] ?? '').trim() === sending.instruction
          ? { ...held, [sending.sectionId]: '' } : held));
        setKept((held) => ((held[sending.sectionId] ?? '').trim() === sending.instruction
          ? { ...held, [sending.sectionId]: '' } : held));
      }
      if (where !== 'here') return 'stopped';
      return 'ok';
    }
    if (!stopped()) {
      if (result.code === 'invalid_output' && result.message === translate('en', CONFIRM_FACT_FIRST)) {
        setFault(null);
        setError(t(CONFIRM_FACT_FIRST));
        return 'failed';
      }
      const stop = result.code === 'limit_reached' ? stopOfRefusal(result) : null;
      if (stop !== null) {
        setError(null);
        setFault(null);
        publishLimitStop(stop);
        return 'stopped';
      }
      faultCause.current = { kind: 'preview', sectionId: sending.sectionId, instruction: sending.instruction };
      setFault(relayFault('model', sectionFaultCode(result.code, result.message)));
    }
    return 'failed';
  }, [runSectionFn, matterId, template, passageText, depsOf, editLine, lineOf, refreshMe, stopped, chosenDocType, t,
    people, abortRequest, dropWaitLine, o.openedParties]);

  const confirmSend = useCallback(async (): Promise<void> => {
    clearStatus();
    const sending = preview;
    if (sending === null) return;
    setErrorSection(sending.sectionId);
    // One call at a time, and never a silent press: the advocate is told which call is in the way.
    if (running.current) {
      setError(extractingRef.current ? t(WAIT_FOR_EXTRACTION) : t(WAIT_TO_SEND));
      return;
    }
    if (caseBlockedMessage !== null) {
      setError(caseBlockedMessage);
      return;
    }
    if (latest.current !== sending.basedOn || instructionMoved(sending.sectionId, sending.instruction) || previewStale) {
      // The matter moved on, the instruction was changed after the preview, or the body built again at the last
      // Confirm said something else: the previewed body no longer says what the advocate is asking for, so it is not
      // sent, and a new preview is made only when it is asked for.
      setError(t(PREVIEW_OUT_OF_DATE));
      return;
    }
    // A preview made on an earlier day in India than the day it is confirmed on is out of date: nothing goes out
    // with yesterday's day, a fresh preview is made for today and the advocate is told in the usual words.
    if (sending.today !== undefined && indiaDay(Date.now()) > sending.today) {
      showPreview(sending.sectionId, sending.instruction);
      setError(t(PREVIEW_OUT_OF_DATE));
      return;
    }
    // The body is built once more, from the matter and the passages as they are now: a passage whose terms or text
    // changed since the preview must not go out on the older body. Only the request id may differ, and the bytes that
    // are sent are still the bytes the advocate was shown.
    const currentMatter = latest.current;
    const sendType = chosenDocType ?? currentMatter.docTypeId;
    let guarded: ReturnType<typeof guardLinkedRequest<ModelRequest>>;
    try {
      guarded = guardLinkedRequest({ matter: currentMatter, people,
        build: (m) => requestOf(m, sending.sectionId, sending.instruction,
          (sending.request as { requestId?: string } | undefined)?.requestId ?? deps.newId(), sending.today), newId: deps.newId,
        names: nameGateRef.current?.names() ?? { choices: null, leaves: {} } });
    } catch {
      setPreviewStale(true);
      setError(t(PREVIEW_OUT_OF_DATE));
      return;
    }
    if (guarded.open.length > 0) {
      nameGateRef.current?.ask(guarded.open, () => { void confirmSendRef.current(); });
      setError(t('case_names.answer_first'));
      return;
    }
    const sendMatter = guarded.matter;
    const request = guarded.request;
    const addedNames = guarded.added;
    if (addedNames.length > 0) {
      if (applyGuardedMatter === undefined || !applyGuardedMatter(sendMatter, currentMatter)) {
        setPreviewStale(true);
        setError(t('case_register.name_not_saved'));
        return;
      }
      setStatus(t('case_register.name_added', { names: addedNames.join(', ') }));
    }
    const map = withLeaveSkip(core.buildMaskMapFromParties(sendMatter.parties), guarded.leave);
    if (map.entries.every((entry) => entry.hidden === true)) {
      setError(t(NO_REGISTER));
      return;
    }
    const personalMap = withLeaveSkip(withRequestHidden(map, definitionFor(sendType ?? 'petition'), sendMatter, request),
      guarded.leave);
    const rebuilt = deps.build('model', request, personalMap);
    if (!rebuilt.ok) {
      setError(rebuilt.message === '' ? t(SECTION_FAILED) : rebuilt.message);
      return;
    }
    if (!sameApartFromRequestId(rebuilt.body.json, sending.json)) {
      // A passage was withheld or changed, or the register moved, since the preview: this body would send something the
      // advocate has not seen.
      setPreviewStale(true);
      setError(t(PREVIEW_OUT_OF_DATE));
      return;
    }
    // The section a paused Draft all run opened: once the advocate's own send of it has landed, the run goes on.
    // Cancel while it is on its way detaches it from the run: its answer is still saved, and the run does not go on.
    const pausedRun = pausedFor.current === sending.sectionId && batchRef.current?.phase === 'paused'
      ? batchRef.current : null;
    const ownSend = pausedRun === null ? null : { batch: pausedRun, sectionId: sending.sectionId, cancelled: false };
    ownSendRef.current = ownSend;
    const outcome = await sendPreview(sending, false, ownSend !== null ? (next) => { latest.current = next; } : undefined);
    if (ownSendRef.current === ownSend) ownSendRef.current = null;
    if (ownSend !== null && outcome === 'ok' && !ownSend.cancelled && batchRef.current === pausedRun
      && pausedFor.current === sending.sectionId) {
      goOnAfterOwnSendRef.current(sending.sectionId, sending.request);
    }
  }, [preview, previewStale, sendPreview, deps, core, instructionMoved, requestOf, chosenDocType, t, clearStatus,
    people, caseBlockedMessage, applyGuardedMatter, showPreview]);
  confirmSendRef.current = confirmSend;

  // ---- Draft all: one plan, one request at a time, a Stop, and a Go on after a stop. ----
  type BatchBuilt = { ok: true; preview: SendPreview }
    | { ok: false; kind: 'open' | 'added' | 'refused' | 'error'; message: string };
  interface BatchState {
    phase: DraftAllPhase;
    order: ModelSectionId[];
    items: DraftAllItem[];
    previews: Map<ModelSectionId, SendPreview>;
    done: number;
    total: number;
    current: ModelSectionId | null;
    message: string | null;
    canGoOn: boolean;
    sent: Set<ModelSectionId>;
    /** Each ticked body, by its whole body apart from the request id (context included); any change of the body clears it. */
    ticks: Map<ModelSectionId, string>;
    judgmentsAsked?: boolean;
    askJudgments?: boolean;
    /** Possible names, lower case, the advocate already passed in a paused section's preview and sent as they stood:
     *  the same word in a later section is no new question. */
    passedNames?: ReadonlySet<string>;
  }
  const batchRef = useRef<BatchState | null>(null);
  const batchStop = useRef(false);
  // The paused section's own send while it is on its way, and whether Cancel detached it from the run.
  const ownSendRef = useRef<{ batch: BatchState; sectionId: ModelSectionId; cancelled: boolean } | null>(null);
  // True while this hook is mounted and its registration live: a closed draft's late answer never writes the panel.
  const live = useRef(true);
  // The revision and text of each context section as the run itself wrote it, so a later edit stops the next send.
  const runWrote = useRef<Map<ModelSectionId, { rev: number; text: string }> | null>(null);
  // The document on the tab Draft all was pressed on: the plan takes that document's sections (the stay tab, the
  // stay's own). Null plans from the draft's own type, as before.
  const batchDocument = useRef<DocumentId | null>(null);
  // The section whose preview a paused run opened: the advocate's own Confirm and send of it lets the run go on.
  const pausedFor = useRef<ModelSectionId | null>(null);
  // That preview was built from the matter the run last wrote, not yet the screen's own copy of it: made again once,
  // from the screen's copy, when that copy holds the run's words (the effect after Go on below).
  const pausedRebuild = useRef<{ sectionId: ModelSectionId; runCopy: MatterBodyV1 } | null>(null);
  const goOnAfterOwnSendRef = useRef<(sectionId: ModelSectionId, request: unknown) => void>(() => undefined);
  // A run paused by a question opens the section's own preview. Nothing is sent by it: only the advocate's Confirm.
  const openPausedPreview = useCallback((sectionId: ModelSectionId): void => {
    pausedFor.current = sectionId;
    pausedRebuild.current = { sectionId, runCopy: latest.current };
    showPreviewRef.current(sectionId, null);
  }, []);
  const wordsNowOf = (m: MatterBodyV1, sectionId: ModelSectionId): { rev: number; text: string } | null => {
    const revision = revisionInForce(m.sections[sectionId]);
    if (revision === null) return null;
    return { rev: revision.rev, text: revision.paragraphs.map((p) => p.text).join('\n') };
  };
  // The warnings the single section's own sheet shows, in full words: visible parts of a registered name, number
  // warnings, and names the register does not hold, read by the very function the sheet reads them with.
  const warningsOf = useCallback((m: MatterBodyV1, json: string): string[] => {
    const words = textOfBody(json);
    const out: string[] = [];
    for (const part of visibleNameParts(words, m.parties)) {
      const line = t('sections.draft_all.warning_visible_part', { word: part.word });
      if (!out.includes(line)) out.push(line);
    }
    for (const kind of previewMask(words, core.buildMaskMapFromParties(m.parties)).warnings) {
      const key = BATCH_WARNING_KEYS[kind];
      out.push(key === undefined ? kind : t(key));
    }
    const definition = definitionFor(chosenDocType ?? m.docTypeId ?? 'petition');
    const registerNames = m.parties.flatMap((party) => [party.name, ...party.aliases]);
    for (const name of outgoingNamesNotInRegister(definition, m, registerNames, null)) {
      out.push(t('sections.draft_all.warning_not_in_register', { names: name }));
    }
    return out;
  }, [chosenDocType, core, t]);
  const papersHold = useCallback((): string | null => {
    const given = papersBlocksRef.current;
    const blocks = typeof given === 'function' ? given() : given ?? [];
    return blocks.length === 0 ? null
      : [t('reference_papers.block_heading'), ...blocks.map((block) => blockLine(uiLang, block))].join(' ');
  }, [t, uiLang]);
  const publishBatch = useCallback((b: BatchState): void => {
    if (!live.current || stopped()) return;
    batchRef.current = b;
    const nextId = b.phase === 'stopped' && b.done > 0
      ? b.order.find((id) => !b.sent.has(id) && !hasWordsNow(latest.current, id)) ?? null
      : null;
    const nextItem = nextId === null ? null : b.items.find((item) => item.sectionId === nextId);
    const next = nextId === null ? null : { sectionId: nextId, title: nextItem?.title ?? nextId };
    const items = b.items.map((item) => ({ ...item,
      ticked: item.check && b.ticks.get(item.sectionId) === batchBodyKey(item.json) }));
    const view: DraftAllView = {
      phase: b.phase, items, current: b.current, done: b.done, total: b.total, message: b.message,
      canGoOn: b.canGoOn, canStop: b.phase === 'running', next, askJudgments: b.askJudgments === true,
      blocked: items.some((item) => item.check && !item.ticked),
    };
    setDraftAll(view);
  }, [stopped]);
  const hasWordsNow = (m: MatterBodyV1, sectionId: ModelSectionId): boolean => {
    const revision = revisionInForce(m.sections[sectionId]);
    return revision !== null && revision.paragraphs.some(paragraphPrints);
  };

  const buildBatchOne = useCallback((m: MatterBodyV1, sectionId: ModelSectionId, instruction: string | null,
    requestId: string): BatchBuilt => {
    if (caseBlockedMessage !== null) return { ok: false, kind: 'refused', message: caseBlockedMessage };
    const typeOfDraft = chosenDocType ?? m.docTypeId;
    const definition = definitionFor(typeOfDraft ?? 'petition');
    if (sectionRequiresFacts(typeOfDraft ?? 'petition', sectionId)
      && !withDateFacts(m, definition).facts.some((fact) => fact.status === 'confirmed')) {
      return { ok: false, kind: 'refused', message: t(CONFIRM_FACT_FIRST) };
    }
    let guarded: ReturnType<typeof guardLinkedRequest<ReturnType<typeof requestOf>>>;
    try {
      guarded = guardLinkedRequest({ matter: m, people,
        build: (one) => requestOf(one, sectionId, instruction, requestId), newId: deps.newId,
        names: nameGateRef.current?.names() ?? { choices: null, leaves: {} } });
    } catch (cause) {
      const said = cause instanceof Error ? cause.message : '';
      const basisPlaces = basisMissingPlaces(said, m, (typeOfDraft ?? 'petition') as DocumentId,
        definition, template.numbering, t);
      return { ok: false, kind: 'error',
        message: said.startsWith(BASIS_MISSING_PREFIX)
          ? t(BASIS_MISSING_AT, { places: basisPlaces })
          : said !== '' ? said : t(SECTION_FAILED) };
    }
    if (guarded.open.length > 0) return { ok: false, kind: 'open', message: t('case_names.answer_first') };
    if (guarded.added.length > 0) return { ok: false, kind: 'added', message: t('case_names.answer_first') };
    const guardedMatter = guarded.matter;
    const map = withLeaveSkip(core.buildMaskMapFromParties(guardedMatter.parties), guarded.leave);
    if (map.entries.every((entry) => entry.hidden === true)) {
      return { ok: false, kind: 'refused', message: t(NO_REGISTER) };
    }
    const request = guarded.request;
    const personalMap = withLeaveSkip(withRequestHidden(map, definition, guardedMatter, request), guarded.leave);
    const built = deps.build('model', request, personalMap);
    if (!built.ok) {
      return { ok: false, kind: 'error', message: built.message === '' ? t(SECTION_FAILED) : built.message };
    }
    return { ok: true, preview: { sectionId, instruction, request, json: built.body.json, body: built.body,
      basedOn: guardedMatter, omitted: omittedReasons(m, passageText, passageState) } };
  }, [caseBlockedMessage, chosenDocType, core, deps, passageText, passageState, people, requestOf, t, template.numbering]);

  // A section title is a word of the screen: shown in the interface language when the catalogue has it.
  const titleInLang = useCallback((title: string): string => {
    const key = `sections.title.${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
    return Object.hasOwn(UI_CATALOGUE, key) ? t(key) : title;
  }, [t]);

  const noteOf = useCallback((m: MatterBodyV1, definition: ReturnType<typeof definitionFor>,
    order: ModelSectionId[], sectionId: ModelSectionId): string | null => {
    const def = definition;
    const section = def?.sections.find((one) => one.key === sectionId);
    if (section === undefined) return null;
    const at = order.indexOf(sectionId);
    const missing = section.contextFrom.filter((key) =>
      order.indexOf(key as ModelSectionId) >= 0 && order.indexOf(key as ModelSectionId) < at
      && revisionInForce(m.sections[key as ModelSectionId]) === null);
    if (missing.length === 0) return null;
    const titles = missing.map((key) => def?.sections.find((one) => one.key === key)?.title ?? key);
    return t('sections.draft_all.note_context', { sections: titles.map(titleInLang).join(', ') });
  }, [t, titleInLang]);

  const openBatchPreview = useCallback((restrict?: readonly ModelSectionId[]): void => {
    // A cancelled paused send still on its way does not hold the plan of a new run.
    if (running.current && !(ownSendRef.current?.cancelled === true && batchRef.current === null)) {
      setError(extractingRef.current ? t(WAIT_FOR_EXTRACTION) : t(WAIT_TO_SEND));
      return;
    }
    const held = papersHold();
    if (held !== null) {
      setError(held);
      return;
    }
    clearStatus();
    setFault(null);
    setPreview(null);
    setError(null);
    const m = latest.current;
    const typeOfDraft = chosenDocType ?? m.docTypeId;
    // The plan follows the tab Draft all was pressed on; each request is still built as the single sheet builds it.
    const definition = definitionFor(batchDocument.current ?? typeOfDraft ?? 'petition');
    if (definition === null) return;
    // The record of each context section is taken here, from the matter the listed bodies are built from.
    const seeded = new Map<ModelSectionId, { rev: number; text: string }>();
    for (const id of Object.keys(m.sections) as ModelSectionId[]) {
      const w = wordsNowOf(m, id);
      if (w !== null) seeded.set(id, w);
    }
    runWrote.current = seeded;
    let order = draftAllOrder(definition, m);
    if (restrict !== undefined) order = order.filter((id) => restrict.includes(id));
    if (order.length === 0) {
      publishBatch({ phase: 'idle', order: [], items: [], previews: new Map(), done: 0, total: 0, current: null,
        message: t('sections.draft_all.none'), canGoOn: false, sent: batchRef.current?.sent ?? new Set(),
        ticks: batchRef.current?.ticks ?? new Map(), judgmentsAsked: batchRef.current?.judgmentsAsked });
      return;
    }
    const items: DraftAllItem[] = [];
    const previews = new Map<ModelSectionId, SendPreview>();
    for (const sectionId of order) {
      const built = buildBatchOne(m, sectionId, null, deps.newId());
      if (!built.ok) {
        if (built.kind === 'open' || built.kind === 'added') showPreviewRef.current(sectionId, null);
        else setError(built.message);
        const sent = batchRef.current?.sent ?? new Set<ModelSectionId>();
        publishBatch({ phase: 'stopped', order, items: [], previews: new Map(),
          done: restrict !== undefined ? 0 : batchRef.current?.done ?? 0, total: order.length,
          current: null, message: built.message, canGoOn: true, sent, ticks: new Map(), askJudgments: false,
          judgmentsAsked: batchRef.current?.judgmentsAsked });
        return;
      }
      const title = definition?.sections.find((one) => one.key === sectionId)?.title ?? sectionId;
      const warnings = warningsOf(m, built.preview.json);
      items.push({ sectionId, title: titleInLang(title), json: built.preview.json,
        note: noteOf(m, definition, order, sectionId), check: warnings.length > 0, warnings, ticked: false });
      previews.set(sectionId, built.preview);
    }
    const sent = batchRef.current?.sent ?? new Set<ModelSectionId>();
    const blocked = items.some((item) => item.check);
    publishBatch({ phase: 'preview', order, items, previews, done: 0, total: order.length, current: null,
      message: blocked ? t('sections.draft_all.check_message') : null, canGoOn: false, sent, ticks: new Map(),
      judgmentsAsked: batchRef.current?.judgmentsAsked });
  }, [buildBatchOne, chosenDocType, clearStatus, deps, noteOf, papersHold, publishBatch, t, titleInLang, warningsOf]);

  const startDraftAll = useCallback((document?: DocumentId): void => {
    batchStop.current = false;
    runWrote.current = null;
    batchDocument.current = document ?? null;
    pausedFor.current = null;
    pausedRebuild.current = null;
    if (batchRef.current !== null) batchRef.current = null;
    openBatchPreview();
  }, [openBatchPreview]);

  const possibleNamesOf = useCallback((m: MatterBodyV1, definition: ReturnType<typeof definitionFor>,
    instruction: string | null, request: unknown): string[] => {
    const texts = requestFreeTexts(request);
    if (texts.length === 0) return [];
    const registerNames = m.parties.flatMap((party) => [party.name, ...party.aliases]);
    const registerMap = core.buildMaskMapFromParties(m.parties);
    const requestMap = withOutgoingHidden(registerMap, definition, m, instruction, request);
    return findPossibleNamesIn(texts, {
      exclude: [...registerNames, ...requestMap.entries.map((entry) => entry.original)],
    }).names;
  }, [core]);

  const runBatch = useCallback(async (b: BatchState, sections: ModelSectionId[]): Promise<void> => {
    batchStop.current = false;
    running.current = true;
    let done = b.done;
    const sent = b.sent;
    if (runWrote.current === null) runWrote.current = new Map();
    const written = runWrote.current;
    publishBatch({ ...b, phase: 'running', current: sections[0] ?? null, done, message: null, canGoOn: false,
      askJudgments: false });
    const stopWith = (message: string, canGoOn: boolean, phase: DraftAllPhase): void => {
      running.current = false;
      setBusy(null);
      publishBatch({ ...b, phase, current: null, done, message, canGoOn, askJudgments: false });
    };
    for (const sectionId of sections) {
      if (batchStop.current || stopped()) {
        stopWith(t('sections.draft_all.stopped'), true, 'stopped');
        return;
      }
      if (sent.has(sectionId)) continue;
      if (hasWordsNow(latest.current, sectionId)) { done += 1; continue; }
      if (sectionId === 'grounds' || (sectionId as string) === 'grounds_of_appeal') {
        if (b.judgmentsAsked !== true && getPetitionJudgmentsSnapshot().offerAnswered !== true
          && authoritiesFor(latest.current, passageText).length === 0) {
          running.current = false;
          setBusy(null);
          publishBatch({ ...b, phase: 'paused', current: null, done, message: t('sections.draft_all.judgments_ask'),
            canGoOn: false, askJudgments: true, judgmentsAsked: true });
          return;
        }
      }
      const held = papersHold();
      if (held !== null) { setError(held); stopWith(held, true, 'stopped'); return; }
      setBusy(sectionId);
      publishBatch({ ...b, phase: 'running', current: sectionId, done, message: null, canGoOn: false,
        askJudgments: false });
      const listed = b.previews.get(sectionId);
      const built = buildBatchOne(latest.current, sectionId, null, deps.newId());
      if (!built.ok) {
        if (built.kind === 'open' || built.kind === 'added') {
          stopWith(t('sections.draft_all.names'), true, 'paused');
          openPausedPreview(sectionId);
        } else {
          setError(built.message);
          stopWith(built.message, true, 'stopped');
        }
        return;
      }
      if (listed !== undefined) {
        const typeOfRun = chosenDocType ?? latest.current.docTypeId;
        const runDefinition = definitionFor(typeOfRun ?? 'petition');
        const had = new Set(possibleNamesOf(latest.current, runDefinition, null, listed.request)
          .map((one) => one.toLowerCase()));
        const fresh = possibleNamesOf(latest.current, runDefinition, null, built.preview.request)
          .filter((one) => !had.has(one.toLowerCase()) && b.passedNames?.has(one.toLowerCase()) !== true);
        if (fresh.length > 0) {
          running.current = false;
          setBusy(null);
          publishBatch({ ...b, phase: 'paused', current: null, done,
            message: t('sections.draft_all.possible_name', { names: fresh.join(', ') }), canGoOn: true,
            askJudgments: false });
          openPausedPreview(sectionId);
          return;
        }
      }
      if (listed === undefined || !sameBatchBody(built.preview.json, listed.json)) {
        const typeNow = chosenDocType ?? latest.current.docTypeId;
        const defNow = definitionFor(batchDocument.current ?? typeNow ?? 'petition');
        const contextKeys = defNow?.sections.find((one) => one.key === sectionId)?.contextFrom ?? [];
        // A context section is edited when its words now differ from what the run last recorded for it; no record
        // means it was empty at the preview, so words there now were typed since.
        const contextEdited = contextKeys.some((key) => {
          const before = written.get(key as ModelSectionId);
          const now = wordsNowOf(latest.current, key as ModelSectionId);
          return before === undefined ? now !== null
            : now !== null && (now.rev !== before.rev || now.text !== before.text);
        });
        if (listed !== undefined && !contextEdited && sameBatchWordsOnly(built.preview.json, listed.json)) {
          // What the advocate saw in the list: the warnings stored on the item, never worked out again from the
          // present matter, which may hold another number or name under the same fixed sentence.
          const listedWarnings = b.items.find((item) => item.sectionId === sectionId)?.warnings ?? [];
          const newWarnings = warningsOf(latest.current, built.preview.json);
          const newWarning = newWarnings.some((one) => !listedWarnings.includes(one));
          const tickedListed = listedWarnings.length === 0 || b.ticks.get(sectionId) === batchBodyKey(listed.json);
          // A warning from the words of the context entries the listed request did not hold pauses the run before
          // anything is sent, whatever was ticked: those words are new to the advocate. A warning the warnings give
          // for an empty body does not come from these words and is left out.
          const added = addedContextEntries(built.preview.json, listed.json);
          const emptyWarnings = added === null ? [] : warningsOf(latest.current, JSON.stringify({ context: [] }));
          // A body that cannot be read pauses too: a marker no warning can carry.
          const addedWarnings = added === null ? ['<unreadable body>']
            : added.length === 0 ? []
            : warningsOf(latest.current, JSON.stringify({ context: added }));
          if (addedWarnings.some((one) => !emptyWarnings.includes(one))) {
            stopWith(t('sections.draft_all.check_note'), true, 'paused');
            openPausedPreview(sectionId);
            return;
          }
          if (!newWarning && tickedListed) {
            // Only the run's own text moved the context and nothing else changed: go on, and list the body really sent.
            b.items = b.items.map((item) => item.sectionId !== sectionId ? item : {
              ...item, json: built.preview.json, warnings: newWarnings, check: newWarnings.length > 0 });
            const nextTicks = new Map(b.ticks);
            const sentKey = batchBodyKey(built.preview.json);
            if (newWarnings.length > 0 && sentKey !== null) nextTicks.set(sectionId, sentKey);
            else nextTicks.delete(sectionId);
            b.ticks = nextTicks;
            publishBatch({ ...b, phase: 'running', current: sectionId, done, message: null, canGoOn: false,
              askJudgments: false });
          } else if (newWarning) {
            // A warning the listed request did not have: the check_note gate below pauses before sending.
          } else {
            stopWith(t('sections.draft_all.context_new'), true, 'paused');
            openPausedPreview(sectionId);
            return;
          }
        } else {
          b.ticks = new Map();
          stopWith(t('sections.draft_all.changed'), true, 'paused');
          openPausedPreview(sectionId);
          return;
        }
      }
      if (!hasWordsNow(latest.current, sectionId)
        && warningsOf(latest.current, built.preview.json).length > 0
        && b.ticks.get(sectionId) !== batchBodyKey(built.preview.json)) {
        stopWith(t('sections.draft_all.check_note'), true, 'paused');
        openPausedPreview(sectionId);
        return;
      }
      sent.add(sectionId);
      const outcome = await sendPreview(built.preview, true, (next) => { latest.current = next; });
      if (outcome === 'ok') {
        const wroteNow = wordsNowOf(latest.current, sectionId);
        if (wroteNow !== null) written.set(sectionId, wroteNow);
        if (hasWordsNow(latest.current, sectionId)) { done += 1; continue; }
        sent.delete(sectionId);
        stopWith(t('sections.draft_all.stopped'), true, 'stopped');
        return;
      }
      sent.delete(sectionId);
      if (outcome === 'stopped') stopWith(t('sections.draft_all.stopped'), true, 'stopped');
      else stopWith(t('sections.draft_all.failed'), true, 'stopped');
      return;
    }
    setBusy(null);
    running.current = false;
    publishBatch({ ...b, phase: 'done', current: null, done, message: t('sections.draft_all.done'), canGoOn: false,
      askJudgments: false });
  }, [buildBatchOne, chosenDocType, deps, openPausedPreview, papersHold, passageText, possibleNamesOf, publishBatch,
    sendPreview, stopped, t, warningsOf]);

  const addJudgmentsDraftAll = useCallback((): void => {
    const b = batchRef.current;
    if (b === null || running.current || b.askJudgments !== true) return;
    publishBatch({ ...b, phase: 'stopped', current: null, message: t('sections.draft_all.add_judgments_first'),
      canGoOn: true, askJudgments: false, judgmentsAsked: false });
  }, [publishBatch, t]);

  const withoutJudgmentsDraftAll = useCallback((): void => {
    const b = batchRef.current;
    if (b === null || running.current || b.askJudgments !== true) return;
    answerJudgmentsOffer();
    const remaining = b.order.filter((id) => !b.sent.has(id) && revisionInForce(latest.current.sections[id]) === null);
    void runBatch({ ...b, judgmentsAsked: true, askJudgments: false }, remaining);
  }, [runBatch]);

  const confirmDraftAll = useCallback((): void => {
    const b = batchRef.current;
    if (b === null || b.phase !== 'preview') return;
    if (running.current) {
      setError(extractingRef.current ? t(WAIT_FOR_EXTRACTION) : t(WAIT_TO_SEND));
      return;
    }
    if (b.items.some((item) => item.check && b.ticks.get(item.sectionId) !== batchBodyKey(item.json))) return;
    const held = papersHold();
    if (held !== null) { setError(held); return; }
    const sections = b.order.filter((id) => !b.sent.has(id) && !hasWordsNow(latest.current, id));
    if (sections.length === 0) {
      publishBatch({ ...b, phase: 'done', message: t('sections.draft_all.done') });
      return;
    }
    void runBatch(b, sections);
  }, [papersHold, publishBatch, runBatch, t]);

  const stopDraftAll = useCallback((): void => {
    batchStop.current = true;
  }, []);

  const setTickedDraftAll = useCallback((sectionId: ModelSectionId, ticked: boolean): void => {
    const b = batchRef.current;
    if (b === null || running.current || b.phase !== 'preview') return;
    const item = b.items.find((one) => one.sectionId === sectionId);
    if (item === undefined || !item.check) return;
    const next = new Map(b.ticks);
    const key = batchBodyKey(item.json);
    if (ticked && key !== null) next.set(sectionId, key);
    else next.delete(sectionId);
    publishBatch({ ...b, ticks: next });
  }, [publishBatch]);

  const goOnDraftAll = useCallback((): void => {
    const b = batchRef.current;
    if (b === null || running.current) return;
    pausedFor.current = null;
    pausedRebuild.current = null;
    const remaining = b.order.filter((id) => !b.sent.has(id) && !hasWordsNow(latest.current, id));
    if (remaining.length === 0) {
      publishBatch({ ...b, phase: 'done', message: t('sections.draft_all.done'), canGoOn: false });
      return;
    }
    openBatchPreview(remaining);
  }, [openBatchPreview, publishBatch, t]);

  // The advocate sent the paused section from its own preview: it counts as done in the run, its words are the run's
  // own from now on, and the run goes on with the sections left. A later question pauses it again.
  const goOnAfterOwnSend = useCallback((sectionId: ModelSectionId, request: unknown): void => {
    pausedFor.current = null;
    pausedRebuild.current = null;
    const b = batchRef.current;
    if (b === null || b.phase !== 'paused' || running.current || !live.current || stopped() || batchStop.current) return;
    if (!hasWordsNow(latest.current, sectionId)) return;
    b.sent.add(sectionId);
    const wrote = wordsNowOf(latest.current, sectionId);
    if (wrote !== null) {
      if (runWrote.current === null) runWrote.current = new Map();
      runWrote.current.set(sectionId, wrote);
    }
    const remaining = b.order.filter((id) => !b.sent.has(id) && !hasWordsNow(latest.current, id));
    // The possible names the advocate saw in that preview and sent as they stood are answered for the rest of the run.
    const runDefinition = definitionFor(chosenDocType ?? latest.current.docTypeId ?? 'petition');
    const passedNames = new Set([...(b.passedNames ?? []),
      ...possibleNamesOf(latest.current, runDefinition, null, request).map((one) => one.toLowerCase())]);
    void runBatch({ ...b, done: b.done + 1, passedNames }, remaining);
  }, [chosenDocType, possibleNamesOf, runBatch, stopped]);
  goOnAfterOwnSendRef.current = goOnAfterOwnSend;

  // The preview a paused run opened was built from the matter the run last wrote. When the screen hands back its own
  // copy holding the same words of the sections the run sent, the preview is made once more from that copy, as a fresh
  // preview would be, so it is not out of date. Only once: a later change (a fact, say) ends it as any preview ends.
  useEffect(() => {
    const paused = pausedRebuild.current;
    if (paused === null || running.current) return;
    // Nothing to make again: the run no longer waits, the preview shown is not the one the pause opened (closed,
    // or another preview), or it is already made from the screen's own matter.
    if (batchRef.current?.phase !== 'paused' || preview === null || preview.sectionId !== paused.sectionId
      || preview.basedOn !== paused.runCopy || matter === paused.runCopy) {
      pausedRebuild.current = null;
      return;
    }
    // Made again only from a screen copy that holds the run's matter word for word in every part the run's copy has:
    // any difference there (a fact, a party, a section typed meanwhile) leaves the preview out of date, as any preview
    // is. A part only the screen's copy has (the court the workspace fills in from the settings) is what a fresh
    // preview would carry too.
    const screen = matter as unknown as Readonly<Record<string, unknown>>;
    const run = paused.runCopy as unknown as Readonly<Record<string, unknown>>;
    const holdsRun = Object.keys(run).every((key) => JSON.stringify(screen[key]) === JSON.stringify(run[key]));
    if (!holdsRun) return;
    pausedRebuild.current = null;
    showPreview(paused.sectionId, null);
  }, [matter, preview, showPreview]);

  const cancelDraftAll = useCallback((): void => {
    batchStop.current = true;
    if (ownSendRef.current !== null) ownSendRef.current.cancelled = true;
    pausedFor.current = null;
    pausedRebuild.current = null;
    // Cancel during the pause closes the run and the panel, even while the paused section's own send is on its way.
    // A cancelled send still on its way is detached from the plan opened after it, so Cancel closes that plan too.
    const detachedSend = ownSendRef.current?.cancelled === true && ownSendRef.current.batch !== batchRef.current;
    if (!running.current || batchRef.current?.phase === 'paused' || detachedSend) {
      batchRef.current = null;
      setDraftAll(IDLE_DRAFT_ALL);
    }
  }, []);

  const previewSectionDraftAll = useCallback((sectionId: ModelSectionId): boolean => {
    if (running.current || stopped()) return false;
    const held = papersHold();
    if (held !== null) { setError(held); return false; }
    showPreviewRef.current(sectionId, null);
    return true;
  }, [papersHold, stopped]);

  const draftAllControlRef = useRef({ start: startDraftAll, stop: stopDraftAll, goOn: goOnDraftAll, cancel: cancelDraftAll,
    confirm: confirmDraftAll, addJudgments: addJudgmentsDraftAll, withoutJudgments: withoutJudgmentsDraftAll,
    previewSection: previewSectionDraftAll, setTicked: setTickedDraftAll });
  draftAllControlRef.current = { start: startDraftAll, stop: stopDraftAll, goOn: goOnDraftAll, cancel: cancelDraftAll,
    confirm: confirmDraftAll, addJudgments: addJudgmentsDraftAll, withoutJudgments: withoutJudgmentsDraftAll,
    previewSection: previewSectionDraftAll, setTicked: setTickedDraftAll };
  useEffect(() => {
    live.current = true;
    const off = registerDraftAll({
      start: (document) => draftAllControlRef.current.start(document),
      stop: () => draftAllControlRef.current.stop(),
      goOn: () => draftAllControlRef.current.goOn(),
      cancel: () => draftAllControlRef.current.cancel(),
      confirm: () => draftAllControlRef.current.confirm(),
      addJudgments: () => draftAllControlRef.current.addJudgments(),
      withoutJudgments: () => draftAllControlRef.current.withoutJudgments(),
      previewSection: (sectionId) => draftAllControlRef.current.previewSection(sectionId),
      setTicked: (sectionId, ticked) => draftAllControlRef.current.setTicked(sectionId, ticked),
    });
    return () => {
      live.current = false;
      const wasCurrent = off();
      batchStop.current = true;
      batchRef.current = null;
      if (wasCurrent) setDraftAll(IDLE_DRAFT_ALL);
    };
  }, []);

  const extract = useCallback(async (): Promise<void> => {
    clearStatus();
    // The other way round: while a section is being drafted, the facts are not read, and the press says why.
    if (running.current) {
      setError(extractingRef.current ? t(WAIT_FOR_EXTRACTION) : t(WAIT_FOR_SECTION));
      return;
    }
    if (caseBlockedMessage !== null) {
      setError(caseBlockedMessage);
      return;
    }
    setFault(null);
    running.current = true;
    extractingRef.current = true;
    setExtracting(true);
    setError(null);
    const sent = latest.current;
    // The version the answer belongs to, read now that the request is about to go out.
    const line = lineOf();
    const sentState = { sent: false };
    // As for a section: once given up, this call touches nothing more.
    let givenUp = false;
    giveUp.current = () => {
      givenUp = true;
      giveUp.current = null;
      abortRequest?.();
      running.current = false;
      extractingRef.current = false;
      setExtracting(false);
      setError(null);
      faultCause.current = { kind: 'extract' };
      setFault(relayFault('model', 'upstream_timeout'));
      refreshMe?.();
    };
    let result;
    try {
      result = await runExtractFn({ matterId, matter: sent, people, ...nameOf(),
        retry: () => {
          const openPreview = openExtractPreviewRef.current;
          if (openPreview === undefined) void extractRef.current();
          else openPreview();
        } }, depsOf(sentState));
    } catch {
      if (givenUp) return;
      giveUp.current = null;
      if (!stopped()) {
        if (sentState.sent) {
          // The request reached the client before something on the app side threw: the answer was lost, so the app
          // cannot tell whether the call counted against the allowance. Try again asks for this extraction's Preview.
          faultCause.current = { kind: 'extract' };
          setFault(relayFault('model', 'internal'));
          refreshMe?.();
        } else {
          setError(t(EXTRACT_FAILED));
        }
      }
      setExtracting(false);
      extractingRef.current = false;
      running.current = false;
      dropWaitLine();
      return;
    }
    if (givenUp) return;
    giveUp.current = null;
    refreshMe?.();
    setExtracting(false);
    extractingRef.current = false;
    running.current = false;
    dropWaitLine();
    if (stopped()) return;
    if (result.ok) {
      const answer = result.matter;
      const where = await editLine(line, (current: MatterBodyV1) => withExtractAnswer(current, sent, answer))
        .catch(() => null);
      if (where === null) {
        if (!stopped()) setError(t(ANSWER_NOT_WRITTEN));
        return;
      }
      if (stopped()) return;
      if (where === 'gone') setStatus(t(ANSWER_GONE));
      else if (where === 'copy') setStatus(t(ANSWER_TO_COPY));
      else {
        setStatus(extractStatus(sent, answer, t));
        setStatusTab('entry');
        setStatusQuestionId(null);
      }
    } else if (result.code === 'unmasked_name' && result.message === NAMES_FIRST) {
      // Held for the name card: nothing went and nothing failed, so no fault is shown.
      setError(t('case_names.answer_first'));
    } else {
      // N5: a refused extraction is told from its code, in the advocate's words. A cut-off answer is told in the
      // facts cut-off words, not as a general bad answer.
      // A drafting limit stops a reading of facts as it stops a section: the banner says which, and until when.
      const stop = result.code === 'limit_reached' ? stopOfRefusal(result) : null;
      if (stop !== null) {
        publishLimitStop(stop);
      } else if (!stopped()) {
        faultCause.current = { kind: 'extract' };
        setFault(relayFault('model', factsFaultCode(result.code, result.message)));
      }
    }
  }, [runExtractFn, matterId, depsOf, editLine, lineOf, refreshMe, stopped, t, clearStatus, people, caseBlockedMessage,
    abortRequest, dropWaitLine]);
  extractRef.current = extract;

  // Try again: the same preview is made once more, from the matter as it now stands. Nothing is sent here, so the
  // paid call waits for the advocate's own press of Confirm and send. An extraction is never sent from here either:
  // the workspace opens the Preview tab, where the text is ticked and confirmed again as it now stands.
  const retryFault = useCallback((): 'preview' | null => {
    const last = faultCause.current;
    setFault(null);
    setError(null);
    if (last === null) return null;
    if (last.kind === 'extract') return 'preview';
    showPreview(last.sectionId, last.instruction);
    return null;
  }, [showPreview]);

  const clearError = useCallback((): void => {
    setError(null);
    setFault(null);
  }, []);

  return {
    busy, extracting, busyReason: extracting ? t(WAIT_FOR_EXTRACTION) : busy !== null ? t(WAIT_TO_SEND) : null, error, errorSection, fault, retryFault, status, refused,
    statusTab, statusQuestionId, statusSurface, preview,
    previewOutOfDate: preview !== null
      && (previewStale || matter !== preview.basedOn || instructionMoved(preview.sectionId, preview.instruction)),
    instructions,
    stopWaiting: waitingFor !== null && waitedLong ? stopWaiting : null,
    generate, revise, setInstruction, refreshPreview, confirmSend, cancelPreview, extract, clearStatus, clearError,
  };
};

export type { IsoDateTime };
