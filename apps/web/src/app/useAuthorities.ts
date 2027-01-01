// The Authorities tab: search, the viewer, the passage marks, the citation check and
// the download gate. Judgment text is held in the memory-only cache and never in the
// matter; an entry stores only metadata, offsets and a SHA-256 per passage.
//
// A passage read in this session is in one of three states: available (the slice matches the
// stored digest), changed (the slice is there but its digest does not match any more) or
// unreadable (the judgment could not be read this session). Changed is never mixed with
// unreadable: a changed passage lapses the confirmation and blocks the download, an unreadable
// one blocks it too and is never shown as found. The gate is the core's own downloadGate, and
// unlisted citations are found by the core's stripUnlisted over the CURRENT text.
//
// A paid support check runs only when the advocate asks for it: checkSupport(key) for one
// occurrence, checkAll() for all of them. The tab's own run (runChecksNow) is local only, and
// supportPreview(key) is the exact masked body a support check would send.
//
// One snapshot decides everything the tab shows. A single computation over the body, the passages
// this session read and one generation number produces the rows, the confirmation states and the
// download gate together, so they cannot disagree; a result of an older generation is thrown away.
// While a passage is still being read no row is decided: it says Checking, never Lapsed or Current,
// and the gate stays shut. Nothing is fetched from the paid service until the tab is open, and a
// judgment this session already holds is never fetched twice.
//
// What the service allows travels with the document it was read from. A passage is handed to a draft
// only when its text still matches the stored digest AND the service allows sending it to a model: the
// cache permission is a different permission and is never read as a transfer. A judgment the terms
// forbid keeping is held only until the checks that open the tab have used it, so one visit asks for
// each judgment once and nothing of that text outlives the visit.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IsoDate, IsoDateTime } from '@arzi/core/types';
import type { DocumentId, MatterBodyV1 } from '@arzi/core/matter';
import { sectionsOf } from '@arzi/core/printedTexts';
import { revisionInForce } from '@arzi/core/sections';
import { sharedWordKeepsOwnMark } from '@arzi/core/paperLayout';
import type {
  Authority,
  AuthorityEntry,
  AuthorityPassage,
  CitationCheck,
  CitationConfirmation,
  CitationStatus,
  CiteOccurrence,
  ConfirmationFingerprint,
  ConfirmationState,
  DownloadGate,
  QuotationCheck,
} from '@arzi/core/citations';
import { citationKey, findCitations, parseIndianKanoonUrl, resolveAuthorities, stripUnlisted } from '@arzi/core/citations';
import { manualAuthorityIds, manualCitationCover } from '@arzi/core/exportGate';
import { scanAddedQuotations } from '@arzi/core/addedQuotations';
import type { AddedQuotationScan } from '@arzi/core/addedQuotations';
import {
  canonicalQuotationText, contextText, definiteFinding, differingDetailValues, downloadGate,
  evaluateAddedQuotations, evaluateQuotations, indexDraftQuotations, looseQuotations, quotationCandidates, quotationDoubtKey,
  quotationDoubtOf, readQuotationFindings, sameQuotationFindings, sameSentenceMarkers, sha256Hex,
  withQuotationFindings, withRowContext,
} from '@arzi/core/checks';
import type { DraftQuotationIndex, QuotationFindingRecord } from '@arzi/core/checks';
import {
  citationOutcome, gateWithSelfChecks, ikSideOf, plainCitationOccurrences, recordSelfCheck as makeSelfCheckRecord,
  sanitizeSelfChecks, selfCheckFingerprint, selfCheckPlace, selfCheckState, citationGapKinds,
} from '@arzi/core/selfCheck';
import type {
  CitationOutcome, IkSide, PlainCiteOccurrence, SelfCheckEntry, SelfCheckRecord,
} from '@arzi/core/selfCheck';
import { manualConfirmationRecord, sanitizeManualConfirmations, validateManualConfirmation } from '@arzi/core/manualCitation';
import type { ManualConfirmationEntry } from '@arzi/core/manualCitation';
import { legacyDifferenceIndex, normalizeForQuoteLegacy } from '@arzi/core/quotation';
import { legacyPropositionFor } from '@arzi/core/legacyProposition';
import { readSelfCheckSetting } from './selfCheckSetting';
import type { IkAttribution, IkDocMeta, IkSearchHit, IkSearchResponse, SupportCheckRequest } from '@arzi/core/api';
import type {
  BuildOutgoing,
  CallResult,
  ChecksCore,
  ClientErrorCode,
  IkClient,
  ManualConfirmResult,
  JudgmentCache,
  ModelClient,
  RunChecks,
} from '../contract';
import { NO_PERMISSIONS, envelope, permissionsOf, readEnvelope } from '../authorities/docPermissions';
import type { DocPermissions } from '../authorities/docPermissions';
import { heldTextReader, heldTicket, mergeHeld } from '../features/authorities/heldText';
import type { HeldText } from '../features/authorities/heldText';
import { HELD_SUPPORT_REASON, NAMES_FIRST_REASON } from '../authorities/runChecks';
import { IK_QUERY_TOO_LONG } from '../drafting/outgoing';
import { withRequestHidden } from '../drafting/docAnswerNames';
import { guardLinkedRequest, withLeaveSkip } from '../drafting/caseGuardRequest';
import type { NameGate } from './useNameQuestions';
import type { MaskMap } from '@arzi/core/masking';
import { useT } from '../i18n/language';
import type { CasePerson } from '@arzi/core/caseTypes';
import { allParagraphs } from './matterBody';

export type ViewerStatus = 'loading' | 'ready' | 'lookup_failed' | 'not_found' | 'not_permitted';
/** What this session made of one marked passage. */
export type PassageRead = 'available' | 'changed' | 'unreadable';
/** A passage nothing has been read for yet: the Authorities tab was never opened, so its text is not in memory. */
export type PassageState = PassageRead | 'unread';
export type SupportPreview = { ok: true; text: string } | { ok: false; message: string };

/** The exact texts and warnings a tick was given on: any change to either takes the tick away. */
export { heldTicket };

export interface AuthoritiesOptions {
  matterId: string;
  matter: MatterBodyV1;
  ik: IkClient;
  model: ModelClient;
  build: BuildOutgoing;
  core: ChecksCore;
  runChecksFn: RunChecks;
  cache: JudgmentCache;
  now(): IsoDateTime;
  newId(): string;
  editWith(change: (current: MatterBodyV1) => MatterBodyV1): void;
  refreshMe?(): void;
  /**
   * What /v1/me said about Indian Kanoon: true when the owner has it set up, false when not, absent when the relay is
   * older than the field. Absent is read as "not known", so no screen decides anything from it: the app then learns the
   * answer from a lookup the relay refuses, as it always did. True or false, nothing of the answer is shown.
   */
  ikConnected?: boolean;
  /** The workspace's own signal: aborting it aborts every request this hook starts. */
  signal?: AbortSignal;
  /** True while the Authorities tab is open; the local checks run once when it opens. */
  active?: boolean;
  /** People of the open case register. Null or absent: requests are byte for byte as before. */
  people?: readonly CasePerson[] | null;
  /** Plain message shown instead of sending while the linked case record cannot be read or is loading. */
  caseBlockedMessage?: string | null;
  /** Guards the texts of a support request with the case register names: the map to mask and check with, or null
   *  when nothing may be sent. Absent: the register map is built from the parties as before. */
  guardTexts?: (texts: readonly string[]) => MaskMap | null;
  /** Saves a guarded matter's added hidden parties through the paper's autosave. False: nothing could be added. */
  applyGuardedMatter?(guarded: MatterBodyV1, base: MatterBodyV1): boolean;
  /** The paper's name questions: saved choices, leaves, and the card that holds a request while a word is open. */
  nameGate?: NameGate;
}

export interface Authorities {
  entries: AuthorityEntry[];
  attribution: IkAttribution | null;
  checks: CitationCheck[];
  checksBusy: boolean;
  supportBusy: boolean;
  checksError: string | null;
  occurrences: CiteOccurrence[];
  /** True once every stored passage this session can read has been fetched. */
  passagesLoaded: boolean;
  states: ReadonlyMap<string, ConfirmationState>;
  gate: DownloadGate;
  /** What the citation check says about the texts ONE document prints: the result that file's export gate may use. */
  gateFor(document: DocumentId): DownloadGate;
  /** True once the relay has answered that Indian Kanoon is not set up: the tab says so instead of offering search. */
  ikNotConnected: boolean;
  /** The places whose own fingerprint a self-check makes current: what the export gate may lift. */
  selfCheckedCitations: readonly string[];
  /** The keys of citations that pass only because the advocate confirmed the judgment by hand. */
  manualCoveredKeys: readonly string[];
  /** What the self-check rules say about one occurrence: the badge's status and whether it may be recorded. */
  outcomeOf(key: string): CitationOutcome;
  recordOf(key: string): SelfCheckRecord | null;
  /** The citation as it stands in the text, and the paragraph it stands in, for the form's two plain lines. */
  selfCheckCitation(key: string): string;
  selfCheckParagraph(key: string): string;
  /** Records ONE check for this occurrence, replacing any record with the same key. Nothing is added or sent. */
  recordSelfCheck(key: string, entry: SelfCheckEntry): void;
  /** Q5: confirms a judgment not on Indian Kanoon by hand, keeping only a digest of the pasted passage. */
  confirmManually(citation: string, entry: ManualConfirmationEntry): Promise<ManualConfirmResult>;
  /** What this session made of each marked passage, by `authorityId#passageId`. */
  passageReads: ReadonlyMap<string, PassageRead>;
  viewer: { authorityId: string | null; status: ViewerStatus; text: string | null };
  /** Parts of a name or numbers still visible in a search: the search waits for the tick of this exact text. */
  searchHold(query: string): HeldText | null;
  /** Parts of a name or numbers still visible in either text sent for the support check of this occurrence. */
  supportHold(key: string): HeldText | null;
  /** Occurrence keys "Check all" skipped because they are held for the tick. */
  supportSkipped: readonly string[];
  search(query: string, page: number, confirmed?: string, retry?: () => void): Promise<CallResult<IkSearchResponse>>;
  addHit(hit: IkSearchHit): Promise<void>;
  // N5: the code of a refused lookup goes back with the words, so the panel can say it in the advocate's own language
  // instead of showing the relay's English message. A judgment already listed comes back as alreadyListed.
  addLink(url: string): Promise<{ ok: boolean; message: string; code?: ClientErrorCode; alreadyListed?: boolean }>;
  removeAuthority(authorityId: string): void;
  open(authorityId: string): void;
  closeViewer(): void;
  mark(authorityId: string, start: number, end: number): void;
  removePassage(authorityId: string, passageId: string): void;
  passageText(key: string): string | null;
  hasLocatableText(key: string): boolean;
  /** The text of a marked passage, by its own ids: what a first draft sends as its authority passages. */
  passageFor(authorityId: string, passageId: string): string | null;
  /** What this session made of a marked passage, by its own ids: what a draft leaves out, and why. */
  passageStateOf(authorityId: string, passageId: string): PassageState;
  /** The terms of a judgment as this app has learned them, from every way it can learn them. Unknown means no. */
  termsOf(authorityId: string): DocPermissions;
  onConfirm(key: string): void;
  onRecheck(key: string, confirmed?: string): void;
  runChecksNow(): Promise<void>;
  checkSupport(key: string, confirmed?: string): Promise<void>;
  checkAll(): Promise<void>;
  supportPreview(key: string): SupportPreview;
  /** Moves on each answered name question so a preview that was waiting asks again. */
  supportPreviewReload: number;
}

const LINK_FAILED = 'That link is not an Indian Kanoon judgment';
const DOC_FAILED = 'Lookup failed';
const LOOKUP_FAILED = 'Lookup failed';
const NOT_FOUND = 'That judgment was not found';
const CHECKS_FAILED = 'The citation check could not be run. Try again.';
const ALREADY_RUNNING = 'A check is already running. Wait for it to finish before starting another.';
const PREVIEW_FAILED = 'The app could not prepare this claim to send.';
const PREVIEW_NOT_PERMITTED = 'The service permissions do not allow sending this passage to the model, so nothing would be sent.';

/** True when a judgment with this Indian Kanoon id already stands on the list. An empty id never matches. */
const alreadyListed = (list: readonly AuthorityEntry[], docId: string): boolean => {
  const wanted = docId.trim();
  return wanted !== '' && list.some((entry) => entry.authority.ikDocId.trim() === wanted);
};

/** A judgment's metadata as a lookup returns it, or null when the value is not one. Metadata only, never text. */
const docMetaOf = (value: unknown): IkDocMeta | null => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const meta = value as Record<string, unknown>;
  if (typeof meta.docId !== 'string' || typeof meta.title !== 'string' || typeof meta.court !== 'string') return null;
  if (!(meta.date === null || typeof meta.date === 'string')) return null;
  if (!Array.isArray(meta.citations) || meta.citations.some((citation) => typeof citation !== 'string')) return null;
  return value as IkDocMeta;
};

/** One document this session holds. `text` is null when the service does not allow it to be kept. */
interface HeldDoc {
  text: string | null;
  permissions: DocPermissions;
}

/** A read of one marked passage. */
type PassageReadResult = { status: PassageRead; text: string | null };

/** Two answers about one judgment's terms, kept as the stricter of the two: a refusal is never undone by an older
 *  permission, and a judgment nothing is known about allows nothing. */
const stricter = (a: DocPermissions, b: DocPermissions): DocPermissions =>
  ({ allowModelTransfer: a.allowModelTransfer && b.allowModelTransfer,
    allowSessionCache: a.allowSessionCache && b.allowSessionCache });

/** What this visit's one request for one judgment ended as. A failure is never remembered as an answer. */
type FetchOutcome = { status: 'ok'; text: string } | { status: 'not_found' } | { status: 'failed' };

/** What this session read of every stored passage, and whether the read is over. */
interface PassagesState {
  texts: Record<string, string>;
  reads: Record<string, PassageRead>;
  loaded: boolean;
}
const NO_PASSAGES: PassagesState = { texts: {}, reads: {}, loaded: false };
const NO_STATES: ReadonlyMap<string, ConfirmationState> = new Map();
/** The self-check state is the confirmation state: missing, lapsed or current, by the same rule. */
type SelfState = ConfirmationState;
/** One list for every render without a self-check, so nothing downstream reads it as a change. */
const NO_SELF_CHECKED: readonly string[] = [];
const NO_SELF_STATES: ReadonlyMap<string, SelfState> = new Map();
const NO_SIDES: ReadonlyMap<string, IkSide> = new Map();
const NO_READS: ReadonlyMap<string, PassageRead> = new Map();

// How bad each side is, for a plain citation that takes the side of every marker of its listed judgment: a finding is
// the worst thing there is, then a service error that may be covered, then a lapsed confirmation, then one found but
// not confirmed, then a current confirmation. 'none' says nothing and is the mildest.
const SIDE_SEVERITY: Readonly<Record<IkSide, number>> = {
  none: 0, confirmed_current: 1, found_unconfirmed: 2, confirmed_lapsed: 3, lookup_failed: 4,
  not_found: 5, details_differ: 5, quote_differs: 5, passage_not_found: 5, passage_changed: 5,
};

// A row that found a definite problem about the citation: the judgment was not found, the details or the quotation
// differ, or a confirmed passage can no longer be found or has changed. Such a row is a stop, and a self-check never
// opens it (selfCheck.ts, decision 5).
const foundProblem = (row: CitationCheck): boolean => row.identity === 'not_found' || row.identity === 'details_differ'
  || row.quotation === 'differs' || row.passageStatus === 'not_found' || row.passageStatus === 'changed'
// A row whose lookup could not be made at all: a service error, which is never a finding.
const serviceError = (row: CitationCheck): boolean => row.identity === 'lookup_failed'
  || row.passageStatus === 'lookup_failed' || row.supportOutcome === 'lookup_failed'

/** The rows one run of the checks returned, each with the print it was computed against. */
interface RunRows {
  rows: readonly CitationCheck[];
  prints: ReadonlyMap<string, string>;
}

/** One computation over one body and one read of the passages: the only source of what the tab shows. */
interface Snapshot {
  body: MatterBodyV1;
  passages: PassagesState;
  states: ReadonlyMap<string, ConfirmationState>;
  checks: CitationCheck[];
  gate: DownloadGate;
  reads: ReadonlyMap<string, PassageRead>;
  /** The advocate's own checks, on the same body: one state and one Indian Kanoon side per occurrence key. */
  selfStates: ReadonlyMap<string, SelfState>;
  sides: ReadonlyMap<string, IkSide>;
  /** Every plain citation standing in the paragraphs in force: each one blocks until it is removed or self-checked. */
  plain: PlainCiteOccurrence[];
  /** The places (section, paragraph, plain citation) whose own fingerprint a self-check makes current. */
  selfCheckedCitations: string[];
}

/** Said of a row whose passage has not been read in this session yet: nothing is decided. */
// One row per plain citation of a body: no Indian Kanoon checks, the proposition is the sentence it stands in.
const plainChecksOf = (plain: readonly PlainCiteOccurrence[], matter: MatterBodyV1, core: ChecksCore): CitationCheck[] => {
  const paragraphs = new Map(allParagraphs(matter).map((paragraph) => [paragraph.id, paragraph]));
  return plain.flatMap((occurrence): CitationCheck[] => {
    const paragraph = paragraphs.get(occurrence.paragraphId);
    if (paragraph === undefined) return [];
    return [{
      occurrence: { key: occurrence.key, paragraphId: occurrence.paragraphId, authorityId: '', passageId: '',
        start: occurrence.start, end: occurrence.end },
      proposition: core.propositionFor(paragraph.text, occurrence.start),
      identity: 'not_checked', quotation: 'not_checked', support: 'not_checked', laterTreatment: 'not_checked',
      differingFields: [], firstDifferenceAt: null, supportReason: null, supportOutcome: 'not_run',
      passageStatus: 'available',
    }];
  });
};

const CHECKING = 'Checking the stored passages. This citation is decided once they are read.';

/** Said of a marker whose passage is no longer in the register: nothing can be read for it and the gate stays shut. */
const PASSAGE_GONE = 'The passage this marker points at is no longer in the list of marked passages. Mark it again in the judgment to check this citation.';

/** Everything a result belongs to: one paragraph, one revision, one judgment, one passage. */
const printLine = (o: { paragraphId: string; revisionKey: string; ikDocId: string; paragraphHash: string;
  propositionHash: string; passageHash: string }): string =>
  [o.paragraphId, o.revisionKey, o.ikDocId, o.paragraphHash, o.propositionHash, o.passageHash].join('|');

const printOf = async (o: { paragraphId: string; revisionKey: string; ikDocId: string; paragraphText: string;
  proposition: string; passageText: string | null; storedPassageHash: string }): Promise<string> =>
  printLine({
    paragraphId: o.paragraphId,
    revisionKey: o.revisionKey,
    ikDocId: o.ikDocId,
    paragraphHash: await sha256Hex(contextText(o.paragraphText)),
    propositionHash: await sha256Hex(contextText(o.proposition)),
    passageHash: o.passageText === null ? o.storedPassageHash : await sha256Hex(contextText(o.passageText)),
  });

const revisionKeyOf = (matter: MatterBodyV1, paragraphId: string): string => {
  for (const [sectionId, draft] of Object.entries(matter.sections)) {
    if (!draft) continue;
    for (const revision of draft.revisions) {
      if (revision.paragraphs.some((paragraph) => paragraph.id === paragraphId)) return `${sectionId}@${revision.rev}`;
    }
  }
  return '';
};

export const useAuthorities = (o: AuthoritiesOptions): Authorities => {
  const { matterId, matter, ik, model, build, core, runChecksFn, cache, now, newId, editWith, refreshMe } = o;
  const people = o.people ?? null;
  const caseBlockedMessage = o.caseBlockedMessage ?? null;
  const guardTextsOption = o.guardTexts;
  const guardTextsRef = useRef(guardTextsOption);
  guardTextsRef.current = guardTextsOption;
  const applyGuardedMatter = o.applyGuardedMatter;
  const nameGate = o.nameGate;
  const nameGateRef = useRef(nameGate);
  nameGateRef.current = nameGate;
  const runRef = useRef<(only: readonly string[] | undefined, support: boolean,
    tickets?: Readonly<Record<string, string>>) => Promise<void>>(async () => undefined);
  const searchRef = useRef<(query: string, page: number, confirmed?: string, retry?: () => void)
    => Promise<CallResult<IkSearchResponse>>>(
    async () => ({ ok: false, status: 0, code: 'network', message: '', retryable: false }));
  const t = useT();

  const [attribution, setAttribution] = useState<IkAttribution | null>(null);
  const [runRows, setRunRows] = useState<RunRows>({ rows: [], prints: new Map() });
  const [checksBusy, setChecksBusy] = useState(false);
  const [supportBusy, setSupportBusy] = useState(false);
  const [checksError, setChecksError] = useState<string | null>(null);
  const [supportSkipped, setSupportSkipped] = useState<readonly string[]>([]);
  const [supportPreviewReload, setSupportPreviewReload] = useState(0);
  const supportPreviewRef = useRef<(key: string) => SupportPreview>(() => ({ ok: false, message: '' }));
  const [viewer, setViewer] = useState<Authorities['viewer']>({ authorityId: null, status: 'loading', text: null });
  // The open the viewer is waiting for: a lookup that answers after a later open is not shown.
  const viewerSeq = useRef(0);
  const [passages, setPassages] = useState<PassagesState>(NO_PASSAGES);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  // True once a lookup the advocate really made has been refused as not set up. The field of /v1/me says the same thing
  // without spending a search, and that is the answer used whenever the relay sends the field at all.
  const [refusedAsUnconfigured, setRefusedAsUnconfigured] = useState(false);
  // Documents fetched this session. A document the service does not allow to be kept is never
  // stored here: only the marked slices and the open view hold its text.
  const docs = useRef<Map<string, HeldDoc>>(new Map());
  // A judgment the terms forbid keeping, held only from the read until the checks that follow have used it: one
  // visit asks for each judgment once, and afterwards nothing of that text is kept.
  const transient = useRef<Map<string, { meta: unknown; text: string }>>(new Map());
  // The one record of what this app has learned about each judgment's terms, whoever learned it: a read, an open, a
  // check, a support check or a stored record. Every one of them writes here, so the drafting side asks one question and
  // gets one answer whichever way the terms arrived. A refusal is never undone by an older permission, and a judgment
  // nothing was learned about allows nothing, which is what NO_PERMISSIONS says.
  const terms = useRef<Map<string, DocPermissions>>(new Map());
  // One fetch per judgment at a time, held as the promise itself: a read, a second press of Open and the checks that
  // follow all wait for the request already in flight instead of paying for another.
  const fetching = useRef<Map<string, Promise<FetchOutcome>>>(new Map());
  /** The judgment the open view is showing: what is on screen is read from there, never fetched a second time. */
  const inView = useRef<{ docId: string; text: string } | null>(null);
  const passageRef = useRef<Record<string, string>>({});
  const readsRef = useRef<Record<string, PassageRead>>({});
  const inFlight = useRef<Set<string>>(new Set());
  // Judgments this session has seen or queued on the list, before the matter prop catches up: two adds of one
  // judgment at the same moment store it once, and each answer says whether it stored the judgment or found it there.
  const listedIds = useRef<Set<string>>(new Set());
  /** The last snapshot that was live: its rows stay on screen while a new one is being hashed, never its gate. */
  const lastLive = useRef<Snapshot | null>(null);
  /** The metadata each lookup returned in this session, by document id: metadata only, never judgment text. */
  const metas = useRef<Map<string, IkDocMeta>>(new Map());
  /** Documents whose empty citation this session already filled, so two replies of one lookup fill it once. */
  const citationFilled = useRef<Set<string>>(new Set());

  // One controller for everything this hook starts: its own, aborted on unmount and on the
  // workspace's signal, so no result lands after the workspace is gone.
  const controller = useRef<AbortController>(new AbortController());
  useEffect(() => {
    const own = controller.current;
    // Nothing of a judgment's text outlives the workspace: the view's copy and the texts the terms let the checks use
    // are let go with it.
    const heldDocs = docs.current;
    const heldTransient = transient.current;
    const heldTerms = terms.current;
    const heldMetas = metas.current;
    return () => {
      own.abort();
      inView.current = null;
      heldTransient.clear();
      heldDocs.clear();
      heldTerms.clear();
      heldMetas.clear();
    };
  }, []);
  useEffect(() => {
    const outside = o.signal;
    if (!outside) return;
    const abort = (): void => controller.current.abort();
    if (outside.aborted) abort();
    else outside.addEventListener('abort', abort);
    return () => { outside.removeEventListener('abort', abort); };
  }, [o.signal]);
  const signal = controller.current.signal;
  const stopped = useCallback((): boolean => signal.aborted, [signal]);

  const entries = matter.authorities;
  /** The authorities list as it stands now, for an answer that lands after the render that started it. */
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  /** The body as it stands now, for the last look a pending check takes just before it sends. */
  const matterRef = useRef(matter);
  matterRef.current = matter;
  // The owner setting is read once: it is a build-time value, and every screen must read the same answer.
  const selfCheckSetting = useMemo(() => readSelfCheckSetting(), []);
  const occurrences = useMemo(() => core.citeOccurrences(allParagraphs(matter)), [core, matter]);

  useEffect(() => {
    const ids = new Set<string>();
    for (const entry of matter.authorities) {
      const docId = entry.authority.ikDocId.trim();
      if (docId !== '') ids.add(docId);
    }
    listedIds.current = ids;
  }, [matter.authorities]);

  const map = useMemo(() => core.buildMaskMapFromParties(matter.parties,
    { sharedWordOwnToken: sharedWordKeepsOwnMark({ paperLayout: matter.paperLayout }) }), [core, matter.parties, matter.paperLayout]);
  const holdOfText = useMemo(() => heldTextReader(map, matter.parties), [map, matter.parties]);

  const byId = useCallback((authorityId: string): AuthorityEntry | undefined =>
    entries.find((entry) => entry.authority.id === authorityId), [entries]);

  /** The stored passage the key points at, if any. */
  const passageOf = useCallback((key: string): { entry: AuthorityEntry; passage: AuthorityPassage } | null => {
    const occurrence = occurrences.find((entry) => entry.key === key);
    if (occurrence === undefined) return null;
    const entry = byId(occurrence.authorityId);
    if (entry === undefined) return null;
    const passage = entry.passages.find((mark) => mark.id === occurrence.passageId);
    return passage === undefined ? null : { entry, passage };
  }, [occurrences, byId]);

  /**
   * Records what one reply said about a judgment's terms. Every answer goes into the one record, so a refusal learned
   * through a check is the same fact as a refusal learned through opening the judgment, and a later permission never
   * undoes an earlier refusal.
   */
  const noteTerms = useCallback((docId: string, permissions: DocPermissions): void => {
    if (docId === '') return;
    const held = terms.current.get(docId);
    terms.current.set(docId, held === undefined ? permissions : stricter(held, permissions));
  }, []);

  /**
   * One lookup found a judgment by its id. Its metadata is kept for this session (never its text), and an authority
   * on the list whose citation is still empty takes the citation the lookup found, as adding by link does. A citation
   * the advocate already has is never overwritten, and an empty citation is never a difference in the check itself.
   */
  const noteLookupMeta = useCallback((raw: unknown): void => {
    const meta = docMetaOf(raw);
    if (meta === null) return;
    const docId = meta.docId.trim();
    if (docId === '') return;
    metas.current.set(docId, meta);
    const citation = meta.citations.map((value) => value.trim()).find((value) => value !== '') ?? '';
    if (citation === '') return;
    if (citationFilled.current.has(docId)) return;
    const hasEmpty = entriesRef.current.some((entry) =>
      entry.authority.ikDocId.trim() === docId && entry.authority.citation.trim() === '');
    if (!hasEmpty) return;
    citationFilled.current.add(docId);
    if (stopped()) return;
    editWith((current) => {
      let changed = false;
      const authorities = current.authorities.map((entry) => {
        if (entry.authority.ikDocId.trim() !== docId || entry.authority.citation.trim() !== '') return entry;
        changed = true;
        return { ...entry, authority: { ...entry.authority, citation } };
      });
      if (changed) return { ...current, authorities };
      citationFilled.current.delete(docId);
      return current;
    });
  }, [editWith, stopped]);

  /** Once a lookup has answered for a pending entry, its badge says what the answer found, never Checking. A badge
   *  that says the lookup failed is rewritten too when a later lookup answers: Try again is how the advocate gets one. */
  const recordIdentity = useCallback((docId: string,
    answer: { kind: 'found'; meta: IkDocMeta } | { kind: 'not_found' } | { kind: 'failed' }): void => {
    const waits = (entry: AuthorityEntry): boolean => entry.authority.ikDocId.trim() === docId
      && ((entry.identity as string) === 'pending' || (answer.kind !== 'failed' && entry.identity === 'lookup_failed'));
    if (!entriesRef.current.some(waits)) return;
    editWith((current) => {
      let changed = false;
      const authorities = current.authorities.map((entry) => {
        if (!waits(entry)) return entry;
        const identity = core.identityFromMeta({ title: entry.authority.title, citation: entry.authority.citation,
          court: entry.authority.court, date: entry.authority.date }, answer, now()).identity;
        changed = true;
        return { ...entry, identity };
      });
      return changed ? { ...current, authorities } : current;
    });
  }, [core, editWith, now]);

  /**
   * One fetch of one judgment. Its text is held for the session only when the terms allow it; a text the terms do
   * not allow to be kept is returned to the caller and held only until the checks that follow have used it.
   */
  const fetchDoc = useCallback(async (docId: string): Promise<FetchOutcome> => {
    try {
      const built = build('doc', { docId }, map);
      if (!built.ok) return { status: 'failed' };
      const result = await ik.doc(built.body);
      if (stopped()) return { status: 'failed' };
      refreshMe?.();
      if (!result.ok) {
        recordIdentity(docId, { kind: 'failed' });
        return { status: 'failed' };
      }
      if (!result.data.found) {
        recordIdentity(docId, { kind: 'not_found' });
        return { status: 'not_found' };
      }
      setAttribution(result.data.attribution);
      const permissions = permissionsOf(result.data.permissions);
      // Opening the judgment or reading a passage from it is one way the app learns its terms; it goes into the one
      // record, so the drafting side reads the same answer this tab does.
      noteTerms(docId, permissions);
      noteLookupMeta(result.data.meta);
      recordIdentity(docId, { kind: 'found', meta: result.data.meta });
      const kept = { meta: envelope(result.data.meta, permissions), text: result.data.text };
      if (permissions.allowSessionCache) {
        cache.set(docId, kept);
        docs.current.set(docId, { text: result.data.text, permissions });
      } else {
        // No permission to keep it: nothing goes into the cache and nothing stays here after the checks that follow.
        // The text is held for those checks alone, which is the one read this visit is allowed.
        docs.current.set(docId, { text: null, permissions });
        transient.current.set(docId, kept);
      }
      return { status: 'ok', text: result.data.text };
    } catch {
      return { status: 'failed' };
    }
  }, [build, ik, cache, map, refreshMe, noteTerms, noteLookupMeta, recordIdentity, stopped]);

  /**
   * This visit's request for one judgment, made once. A read that starts while the request is in flight, a second
   * press of Open and the checks that follow all wait for the same answer instead of paying for another. Whatever the
   * request ended as is forgotten here at once: a failed fetch is retried rather than remembered, and a text the terms
   * forbid keeping does not stay alive in this map.
   */
  const fetchOnce = useCallback((docId: string): Promise<FetchOutcome> => {
    const pending = fetching.current.get(docId);
    if (pending !== undefined) return pending;
    const started = fetchDoc(docId);
    fetching.current.set(docId, started);
    const forget = (): void => { if (fetching.current.get(docId) === started) fetching.current.delete(docId); };
    void started.then(forget, forget);
    return started;
  }, [fetchDoc]);

  /** The text of one judgment this visit already holds, wherever it is held. */
  const heldText = useCallback((docId: string): string | null =>
    docs.current.get(docId)?.text ?? cache.get(docId)?.text ?? transient.current.get(docId)?.text
      ?? (inView.current?.docId === docId ? inView.current.text : null), [cache]);

  /**
   * The text of a stored passage, read against its digest. Three states, never two: a slice
   * that is there with another digest is 'changed'; a judgment that cannot be read is
   * 'unreadable'. Every mark of one judgment is read from one text, fetched once for the visit.
   */
  const readPassage = useCallback(async (entry: AuthorityEntry, passage: AuthorityPassage): Promise<PassageReadResult> => {
    const docId = entry.authority.ikDocId;
    // This visit's memory first, wherever it is held: the completed fetch, the cache, the text the terms let the
    // checks use, the judgment on screen. A judgment this visit once asked for is never asked for again.
    let text: string | null = heldText(docId);
    if (text === null) {
      if (stopped()) return { status: 'unreadable', text: null };
      // A read that starts while this judgment is being fetched waits for that same fetch: it is the same judgment,
      // so a second request would buy nothing, and 'unreadable' would be untrue while it is still running.
      const fetched = await fetchOnce(docId);
      if (stopped() || fetched.status !== 'ok') return { status: 'unreadable', text: null };
      text = fetched.text;
    }
    if (passage.start < 0 || passage.end > text.length || passage.start >= passage.end) {
      return { status: 'changed', text: null };
    }
    const slice = text.slice(passage.start, passage.end);
    if ((await sha256Hex(contextText(slice))) !== passage.sha256) return { status: 'changed', text: slice };
    return { status: 'available', text: slice };
  }, [fetchOnce, heldText, stopped]);

  /**
   * Fill the memory of passage texts for every stored mark it can read. Nothing is fetched until the
   * Authorities tab is open, and a passage this session already read is reused instead of fetched again.
   * The whole read is one generation: what it found is applied once, at the end.
   */
  useEffect(() => {
    if (o.active !== true) return;
    let cancelled = false;
    void (async () => {
      const found: Record<string, string> = {};
      const reads: Record<string, PassageRead> = {};
      for (const entry of entries) {
        for (const passage of entry.passages) {
          const key = `${entry.authority.id}#${passage.id}`;
          if (stopped()) return;
          if (passageRef.current[key] !== undefined) {
            found[key] = passageRef.current[key];
            reads[key] = readsRef.current[key] ?? 'available';
            continue;
          }
          const read = await readPassage(entry, passage);
          reads[key] = read.status;
          if (read.text !== null) found[key] = read.text;
        }
      }
      if (cancelled || stopped()) return;
      passageRef.current = { ...passageRef.current, ...found };
      readsRef.current = { ...readsRef.current, ...reads };
      setPassages((current) => ({
        texts: { ...current.texts, ...found },
        reads: { ...current.reads, ...reads },
        loaded: true,
      }));
    })();
    return () => {
      cancelled = true;
    };
  }, [o.active, entries, readPassage, stopped]);

  const currentPassageText = useCallback((authorityId: string, passageId: string): string | null =>
    passageRef.current[`${authorityId}#${passageId}`] ?? passages.texts[`${authorityId}#${passageId}`] ?? null, [passages]);

  /**
   * What the service allowed for this judgment: the one record, then a stored record of it, and nothing known means
   * none. It is read by the drafting side as well as this tab, so the answer may not depend on which screen asked.
   */
  const permissionsFor = useCallback((docId: string): DocPermissions => {
    const known = terms.current.get(docId);
    if (known !== undefined) return known;
    const cached = cache.get(docId);
    return cached === undefined ? NO_PERMISSIONS : readEnvelope(cached.meta).permissions;
  }, [cache]);

  const unlistedRemaining = useMemo(() => {
    const known = new Set(entries.map((entry) => entry.authority.id));
    const markers = occurrences.filter((occurrence) => !known.has(occurrence.authorityId)).length;
    // A listed citation without a marker counts too: nobody can confirm it, so it may not pass unseen.
    const listed = entries.map((entry) => entry.authority);
    const plain = allParagraphs(matter).reduce(
      (sum, paragraph) => sum + stripUnlisted(paragraph.text, listed, matter.earlierProceedingRefs).blocking, 0);
    return markers + plain;
  }, [occurrences, entries, matter]);

  // The sections each paragraph in force stands in, read the way allParagraphs reads them: every section that holds
  // the id, not only the first. A citation is placed in one document's text by the section it stands in, so the
  // export gate of one file never reads the paragraphs of the other file; when the same paragraph id stands in two
  // files (the petition and the stay application), the citation is printed by both, so it counts for both.
  const sectionsOfParagraph = useMemo((): ReadonlyMap<string, ReadonlySet<string>> => {
    const where = new Map<string, Set<string>>();
    for (const [sectionId, draft] of Object.entries(matter.sections)) {
      for (const paragraph of revisionInForce(draft)?.paragraphs ?? []) {
        const held = where.get(paragraph.id);
        if (held === undefined) where.set(paragraph.id, new Set([sectionId]));
        else held.add(sectionId);
      }
    }
    return where;
  }, [matter]);

  // Every plain citation standing in the paragraphs in force, from the rule the gate itself uses (stripUnlisted with
  // no list but the earlier proceeding references): a check recorded for one of them frees it in the gate.
  const plainOccurrences = useMemo(
    (): PlainCiteOccurrence[] => plainCitationOccurrences(allParagraphs(matter), matter.earlierProceedingRefs),
    [matter],
  );

  // One row per plain citation the advocate has in the text, beside the markers: a plain row carries no Indian Kanoon
  // checks, because nothing about it was looked up or sent; its proposition is the sentence it stands in.
  const plainChecks = useMemo((): CitationCheck[] => plainChecksOf(plainOccurrences, matter, core),
    [plainOccurrences, matter, core]);

  // A digest is never computed twice for the same text in one session: the checks, the fingerprints and the
  // prints all ask for the same few strings, and a hash is the slowest thing here.
  const digests = useRef<Map<string, Promise<string>>>(new Map());
  const digest = useCallback((text: string): Promise<string> => {
    const key = contextText(text);
    const held = digests.current.get(key);
    if (held !== undefined) return held;
    const next = sha256Hex(key);
    digests.current.set(key, next);
    return next;
  }, []);

  /**
   * THE computation. One pass over the occurrences of one body against one read of the passages, under its own
   * generation number: the rows, the confirmation states and the gate come out of it together, so a row and the
   * gate can never tell different stories, and the result of an older generation is thrown away instead of
   * landing on top of a newer one.
   *
   * The hashed proposition is the shared rule and nothing else. A marker after the full stop has a display
   * fallback, the sentence before it, but that fallback is never hashed: hashing it would lapse a good
   * confirmation the moment a check row carrying it arrived, which is what the rows used to do.
   */
  const generation = useRef(0);
  useEffect(() => {
    const mine = ++generation.current;
    let cancelled = false;
    void (async () => {
      const paragraphs = new Map(allParagraphs(matter).map((paragraph) => [paragraph.id, paragraph]));
      const held = new Map(runRows.rows.map((row) => [row.occurrence.key, row]));
      const states = new Map<string, ConfirmationState>();
      const prints = new Map<string, string>();
      const reads = new Map<string, PassageRead>();
      const rows: CitationCheck[] = [];
      const markersByParagraph = new Map<string, CiteOccurrence[]>();
      for (const occurrence of occurrences) {
        if (byId(occurrence.authorityId) === undefined) continue;
        const heldMarkers = markersByParagraph.get(occurrence.paragraphId);
        if (heldMarkers === undefined) markersByParagraph.set(occurrence.paragraphId, [occurrence]);
        else heldMarkers.push(occurrence);
      }
      const quoteIndexes = new Map<string, DraftQuotationIndex>();
      const quoteIndexFor = (paragraphId: string, text: string): DraftQuotationIndex => {
        const known = quoteIndexes.get(paragraphId);
        if (known !== undefined) return known;
        const built = indexDraftQuotations(text);
        quoteIndexes.set(paragraphId, built);
        return built;
      };
      const addedScans = new Map<string, AddedQuotationScan>();
      const addedScanFor = (paragraphId: string, text: string): AddedQuotationScan => {
        const known = addedScans.get(paragraphId);
        if (known !== undefined) return known;
        const built = scanAddedQuotations(text);
        addedScans.set(paragraphId, built);
        return built;
      };
      const storedFindings = readQuotationFindings(matter);
      // Every occurrence is hashed at once: one round of work, and the round is the generation.
      const worked = await Promise.all(occurrences.map(async (occurrence) => {
        const paragraph = paragraphs.get(occurrence.paragraphId);
        const entry = byId(occurrence.authorityId);
        if (paragraph === undefined || entry === undefined) return null;
        const inside = `${occurrence.authorityId}#${occurrence.passageId}`;
        const passage = passages.texts[inside] ?? null;
        const read = passages.reads[inside];
        const stored = matter.confirmations.find((candidate) => candidate.key === occurrence.key);
        const proposition = core.propositionFor(paragraph.text, occurrence.start);
        const [paragraphHash, propositionHash, passageHash] = await Promise.all([
          digest(paragraph.text),
          digest(proposition),
          // A passage that could not be read at all keeps its stored digest: a service error is not a change.
          passage === null ? Promise.resolve(stored?.passageHash ?? '') : digest(passage),
        ]);
        // A confirmation saved before the sentence rule changed holds the hash of the sentence as it was cut then.
        const legacyPropositionHash = stored === undefined || stored.propositionHash === propositionHash
          ? undefined : await digest(legacyPropositionFor(paragraph.text, occurrence.start));
        // The comparison of words with the stored passage is free and local: it runs here, on the same body and
        // read the gate is computed from, so a paragraph edit, a passage change or an opened draft never waits for a
        // press and a definite finding is never lost to a changed hash.
        const quoteIndex = quoteIndexFor(paragraph.id, paragraph.text);
        const candidates = quotationCandidates(quoteIndex, occurrence.start);
        const loose = looseQuotations(quoteIndex, markersByParagraph.get(paragraph.id) ?? [occurrence], occurrence);
        // Every marked passage of this sentence: a quotation matches the sentence when it matches any of them, and
        // a difference is definite only when all could be read. A passage this session could not read is null.
        const sources: (string | null)[] = [];
        const sourceIds: string[] = [];
        const seenSources = new Set<string>();
        for (const other of sameSentenceMarkers(quoteIndex, markersByParagraph.get(paragraph.id) ?? [occurrence], occurrence)) {
          if (byId(other.authorityId) === undefined) continue;
          const otherInside = `${other.authorityId}#${other.passageId}`;
          if (seenSources.has(otherInside)) continue;
          seenSources.add(otherInside);
          sourceIds.push(otherInside);
          const otherText = passages.texts[otherInside];
          sources.push(passages.reads[otherInside] === 'available' && otherText !== undefined ? otherText : null);
        }
        const passageAtHand = read === 'available' && passage !== null;
        let quotation: QuotationCheck = candidates.length === 0 ? 'not_applicable' : 'not_checked';
        let firstDifferenceAt: number | null = null;
        let doubt = false;
        const fresh: QuotationFindingRecord[] = [];
        const candidateHashes: string[] = [];
        if (passageAtHand && candidates.length + loose.length > 0) {
          const verdict = evaluateQuotations(candidates, sources, false, core.compareQuotation, loose, sourceIds);
          quotation = verdict.quotation;
          firstDifferenceAt = verdict.firstDifferenceAt;
          doubt = verdict.doubt;
          if (verdict.quotation === 'differs') {
            for (const failed of verdict.failed) {
              fresh.push({ authorityId: occurrence.authorityId, passageId: occurrence.passageId,
                quotationHash: await digest(canonicalQuotationText(failed.inner)),
                firstDifferenceAt: verdict.firstDifferenceAt });
            }
          }
        } else if (passageAtHand && candidates.length === 0 && loose.length === 0) {
          // The old check found no quotation for this citation: only then are added marks read, and an added
          // quotation can be exact or a doubt, never a difference and never a stop.
          const verdict = evaluateAddedQuotations(paragraph.text, occurrence.start, passage, core.compareQuotation,
            addedScanFor(paragraph.id, paragraph.text));
          quotation = verdict.quotation;
          firstDifferenceAt = verdict.firstDifferenceAt;
          doubt = verdict.doubt;
        } else if (!passageAtHand && candidates.length > 0) {
          for (const candidate of candidates) candidateHashes.push(await digest(canonicalQuotationText(candidate.inner)));
          let matched = storedFindings.find((finding) => finding.passageId === occurrence.passageId
            && candidateHashes.includes(finding.quotationHash));
          let fallbackIndex: number | null | undefined;
          if (matched === undefined) {
            // A finding stored before the Devanagari normalisation was hashed over the older normalised text. Its
            // hash is tried when the current one has no entry, so a Hindi quotation does not fall back to "not
            // checked" while its passage is not at hand. That finding's difference index was measured in the older
            // normalised words, so it is moved to the current normalisation of the same quotation before it is
            // shown; the stored record keeps its own index beside its own hash.
            for (const candidate of candidates) {
              candidateHashes.push(await digest(normalizeForQuoteLegacy(candidate.inner)));
            }
            for (const candidate of candidates) {
              const legacyHash = await digest(normalizeForQuoteLegacy(candidate.inner));
              const hit = storedFindings.find((finding) => finding.passageId === occurrence.passageId
                && finding.quotationHash === legacyHash);
              if (hit === undefined) continue;
              matched = hit;
              fallbackIndex = hit.firstDifferenceAt === null
                ? null : legacyDifferenceIndex(candidate.inner, hit.firstDifferenceAt);
              break;
            }
          }
          if (matched !== undefined) {
            quotation = 'differs';
            firstDifferenceAt = fallbackIndex === undefined ? matched.firstDifferenceAt : fallbackIndex;
          }
        }
        return { occurrence, paragraph, entry, inside, read, stored, paragraphHash, propositionHash, legacyPropositionHash, passageHash,
          quotation, firstDifferenceAt, doubt, passageAtHand, hasCandidates: candidates.length + loose.length > 0, fresh, candidateHashes };
      }));
      /** Put the citation of a quotation mismatch and the typed and found values of a differing detail on a row. */
      const rowContext = (row: CitationCheck, entry: AuthorityEntry): CitationCheck => {
        const meta = metas.current.get(entry.authority.ikDocId.trim()) ?? null;
        const citation = row.quotation === 'differs'
          ? entry.authority.citation.trim() !== '' ? entry.authority.citation.trim()
            : meta === null ? '' : meta.citations.map((value) => value.trim()).find((value) => value !== '') ?? ''
          : '';
        const details = row.identity === 'details_differ' && row.differingFields.length > 0
          ? differingDetailValues(entry.authority, meta ?? { docId: '', title: '', court: '', date: null, citations: [] },
            row.differingFields)
          : [];
        return withRowContext(row, { citation, details });
      };
      for (const work of worked) {
        if (work === null) continue;
        const { occurrence, paragraph, entry, inside, read, stored,
          paragraphHash, propositionHash, legacyPropositionHash, passageHash, quotation, firstDifferenceAt, doubt, passageAtHand,
          hasCandidates } = work;
        const print = printLine({ paragraphId: paragraph.id, revisionKey: revisionKeyOf(matter, paragraph.id),
          ikDocId: entry.authority.ikDocId, paragraphHash, propositionHash, passageHash });
        prints.set(occurrence.key, print);
        // A row is decided only once this session has read its passage: until then it says Checking, never
        // Lapsed and never Current, and the gate stays shut. A marker whose passage is no longer in the register
        // is decided the same way once the passages are loaded: there is nothing left to read for it.
        const inRegister = entry.passages.some((mark) => mark.id === occurrence.passageId);
        const gone = passages.loaded && !inRegister;
        const decided = passages.loaded && (read !== undefined || gone);
        if (passages.loaded && read !== undefined) {
          reads.set(inside, read);
          states.set(occurrence.key, confirmationStateOf(stored, {
            key: occurrence.key,
            passageId: occurrence.passageId,
            paragraphId: paragraph.id,
            authorityId: occurrence.authorityId,
            ikDocId: entry.authority.ikDocId,
            paragraphHash,
            propositionHash,
            ...(legacyPropositionHash === undefined ? {} : { legacyPropositionHash }),
            passageHash,
          }));
        }
        const found = held.get(occurrence.key);
        // A row is shown only beside the print it was computed against; the print and the state come from this
        // one pass, so a row can never sit next to a gate that read another text.
        // A FINDING is shown whatever this session could read: the judgment was not found, the details or the
        // quotation differ, or the passage is gone or has changed. Those need no passage in hand to be true, and a
        // self-check must never open one of them, so the row that found them is kept even when no read could be made.
        const printMatches = found !== undefined && runRows.prints.get(occurrence.key) === print;
        const finding = found !== undefined && foundProblem(found) && printMatches;
        if (finding || (decided && !gone && found !== undefined && printMatches)) {
          const row = found as CitationCheck;
          // The local comparison has the last word on the quotation: a corrected quotation passes at once and a
          // differing one is never hidden behind a stale run row. A finding from a run that has no quotation in the
          // draft (a row computed by another reader) is left as it is. A stored finding stands in while its passage
          // is not at hand, so it is a local answer too.
          const localDecides = hasCandidates && (passageAtHand || quotation === 'differs');
          const doubtChanged = doubt !== quotationDoubtOf(row);
          if (localDecides && (row.quotation !== quotation || doubtChanged)) {
            const next: CitationCheck = { ...row, quotation, firstDifferenceAt };
            if (doubt) (next as CitationCheck & Record<string, unknown>)[quotationDoubtKey] = true;
            else delete (next as CitationCheck & Record<string, unknown>)[quotationDoubtKey];
            rows.push(rowContext(next, entry));
          } else {
            rows.push(rowContext(row, entry));
          }
          continue;
        }
        const nextRow: CitationCheck = {
          occurrence,
          proposition: core.propositionFor(paragraph.text, occurrence.start),
          identity: 'not_checked',
          quotation,
          support: 'not_checked',
          laterTreatment: 'not_checked',
          differingFields: [],
          firstDifferenceAt,
          supportReason: gone ? PASSAGE_GONE : decided ? null : CHECKING,
          supportOutcome: 'not_run',
          // The row says what this session read of the passage, not what a run has yet to say: a read that found the
          // slice at another digest is changed, and calling it available would show the advocate a passage that
          // matches while the citation this row stands for is already blocked.
          passageStatus: gone ? 'not_found' : read === 'unreadable' ? 'lookup_failed'
            : read === 'changed' ? 'changed' : 'available',
        };
        if (doubt) (nextRow as CitationCheck & Record<string, unknown>)[quotationDoubtKey] = true;
        rows.push(rowContext(nextRow, entry));
      }
      if (cancelled || mine !== generation.current) return;
      // What was found to differ is kept in the draft body, so closing the draft or restoring a backup still knows it
      // where the passage text is not at hand any more. Fresh comparisons decide; a stored finding is kept only for an
      // occurrence whose passage text is not available here and whose quotation words are still the same.
      const desiredFindings: QuotationFindingRecord[] = [];
      for (const work of worked) {
        if (work === null) continue;
        if (work.passageAtHand) { desiredFindings.push(...work.fresh); continue; }
        for (const hash of work.candidateHashes) {
          const matched = storedFindings.find((finding) => finding.passageId === work.occurrence.passageId
            && finding.quotationHash === hash);
          if (matched !== undefined) desiredFindings.push(matched);
        }
      }
      if (!sameQuotationFindings(storedFindings, desiredFindings)) {
        editWith((current) => {
          // The findings belong to the body this snapshot was computed from. If the store has moved on to another
          // body, this answer is late and writes nothing: the snapshot of the current body decides its findings.
          if (current !== matter) return current;
          const heldNow = readQuotationFindings(current);
          if (sameQuotationFindings(heldNow, desiredFindings)) return current;
          return withQuotationFindings(current, desiredFindings);
        });
      }
      // The advocate's own checks stand on the same body and the same read as the rows: the plain citations of the
      // paragraphs in force, one fingerprint per occurrence (marker and plain), the record kept for each key, and
      // what Indian Kanoon said. Nothing of a record is fetched, sent or hashed twice.
      const plain = plainOccurrences;
      const kept = new Map(sanitizeSelfChecks(matter.selfChecks).map((record) => [record.key, record]));
      const selfStates = new Map<string, SelfState>();
      const sides = new Map<string, IkSide>();
      const byKey = new Map(rows.map((row) => [row.occurrence.key, row]));
      // A plain citation of a listed authority takes that entry's identity, so the two sides of one citation can
      // never read differently. The match is by the one key the gate compares citations with: the dotted spelling of
      // a reporter and its plain spelling are one citation here as they are everywhere else, so a self-check can
      // never cover a citation Indian Kanoon did not find under the other spelling.
      const listedByCitation = new Map<string, AuthorityEntry>();
      for (const entry of entries) {
        const written = citationKey(entry.authority.citation);
        if (written !== '' && !listedByCitation.has(written)) listedByCitation.set(written, entry);
      }
      const sideOfListed = (authorityId: string): IkSide => {
        // Every marker of that authority, not the first one found: one occurrence of a judgment that differs, or whose
        // passage is gone, is a finding about the judgment, and a plain citation of the same judgment may not read as
        // cleaner than the worst marker of it. Nothing found at all is 'none', which covers nothing.
        let worst: IkSide = 'none'
        let found = false
        for (const candidate of rows) {
          if (candidate.occurrence.authorityId !== authorityId) continue
          found = true
          const side = ikSideOf(candidate, states.get(candidate.occurrence.key))
          if (SIDE_SEVERITY[side] > SIDE_SEVERITY[worst]) worst = side
        }
        return found ? worst : 'none'
      };
      const selfWorked = await Promise.all([
        ...occurrences.map(async (occurrence) => {
          const paragraph = paragraphs.get(occurrence.paragraphId);
          const entry = byId(occurrence.authorityId);
          if (paragraph === undefined || entry === undefined) return null;
          const fingerprint = await selfCheckFingerprint({ key: occurrence.key, paragraphId: paragraph.id,
            citation: entry.authority.citation, start: occurrence.start, end: occurrence.end }, paragraph.text);
          return { key: occurrence.key, fingerprint, side: ikSideOf(byKey.get(occurrence.key), states.get(occurrence.key)) };
        }),
        ...plain.map(async (occurrence) => {
          const paragraph = paragraphs.get(occurrence.paragraphId);
          if (paragraph === undefined) return null;
          const fingerprint = await selfCheckFingerprint({ key: occurrence.key, paragraphId: paragraph.id,
            citation: occurrence.text, start: occurrence.start, end: occurrence.end }, paragraph.text);
          const listed = listedByCitation.get(citationKey(occurrence.text));
          return { key: occurrence.key, fingerprint, side: listed === undefined ? 'none' as IkSide : sideOfListed(listed.authority.id) };
        }),
      ]);
      for (const one of selfWorked) {
        if (one === null) continue;
        selfStates.set(one.key, selfCheckState(kept.get(one.key), one.fingerprint));
        sides.set(one.key, one.side);
      }
      // A self-check frees ONE place: the section a paragraph prints in, the paragraph, the number of the plain
      // citation in that paragraph's own text, and which copy of that id. A record is current against one text, so
      // every copy of every paragraph in force is compared with its own fingerprint. The same id may stand twice in
      // one section, or in the petition and in the stay application, with different sentences: only the copy the
      // record hashed is handed over, and every other copy keeps its block in the export gate. A citation text is
      // never handed over, because a text would free every paragraph that spells the citation the same way. A copy is
      // numbered by what prints, as printedTexts numbers it: a paragraph holding no text prints nothing and takes no
      // place.
      const selfCheckedCitations: string[] = [];
      for (const [sectionId, draft] of Object.entries(matter.sections)) {
        const copies = new Map<string, number>();
        for (const paragraph of revisionInForce(draft)?.paragraphs ?? []) {
          if (typeof paragraph.text !== 'string' || paragraph.text.trim() === '') continue;
          const copy = copies.get(paragraph.id) ?? 0;
          copies.set(paragraph.id, copy + 1);
          const here = plainCitationOccurrences([paragraph], matter.earlierProceedingRefs);
          for (const occurrence of here) {
            const fingerprint = await selfCheckFingerprint({ key: occurrence.key, paragraphId: paragraph.id,
              citation: occurrence.text, start: occurrence.start, end: occurrence.end }, paragraph.text);
            if (selfCheckState(kept.get(occurrence.key), fingerprint) !== 'current') continue;
            selfCheckedCitations.push(selfCheckPlace(sectionId, paragraph.id, here.indexOf(occurrence), copy));
          }
        }
      }
      // One rule with the export gate: a confirmed judgment covers each of its parallel citations.
      const manualIds = manualAuthorityIds(entries);
      const coveredByManual = manualCitationCover(entries);
      const manualPlain = plain.filter((occurrence) => coveredByManual(occurrence.text));
      const plainForGate = plain.filter((occurrence) => !coveredByManual(occurrence.text));
      const gateOccurrences = occurrences.filter((occurrence) => !manualIds.has(occurrence.authorityId));
      const base = downloadGate(rows.filter((row) => !manualIds.has(row.occurrence.authorityId)), states,
        Math.max(0, unlistedRemaining - manualPlain.length), gateOccurrences);
      const gated = gateWithSelfChecks({ base, sides, plain: plainForGate, selfStates, enabled: selfCheckSetting.enabled });
      const selfCheckedKeys = new Set(gated.selfChecked);
      const manualPlainKeys = new Set(manualPlain.map((occurrence) => occurrence.key));
      const plainRows = plainChecksOf(plain, matter, core);
      const next: Snapshot = {
        body: matter,
        passages,
        states,
        checks: rows,
        // Every citation of the body, marker, plain and confirmed by hand, through the one core rule: a citation
        // standing on the advocate's word whose support check did not pass is named by its kind and its count.
        gate: { ...gated, supportGaps: citationGapKinds([...rows, ...plainRows], (check) => {
          const key = check.occurrence.key;
          return check.occurrence.authorityId === ''
            ? selfStates.get(key) === 'current' || manualPlainKeys.has(key)
            : states.get(key) === 'current' || selfCheckedKeys.has(key)
              || manualIds.has(check.occurrence.authorityId);
        }) },
        reads,
        selfStates,
        sides,
        plain,
        selfCheckedCitations,
      };
      // The self-check fingerprints above were awaited after the first generation check: a run that was cancelled or
      // overtaken meanwhile must not land, or it overwrites the newer snapshot with one for an older body and the
      // gate stays shut with nothing left to recompute it.
      if (cancelled || mine !== generation.current) return;
      // Remembered so the rows of the body on screen do not blank out while the next snapshot is hashed.
      lastLive.current = next;
      setSnapshot(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [matter, occurrences, byId, passages, runRows, unlistedRemaining, digest, core, entries, plainOccurrences,
    selfCheckSetting, editWith]);

  // A snapshot belongs to the body and the read it was computed from. Until the one for the current pair lands,
  // every row says Checking and the gate is shut: nothing is shown from a computation that no longer holds.
  const live = snapshot !== null && snapshot.body === matter && snapshot.passages === passages ? snapshot : null;

  const pendingChecks = useMemo(() => {
    const paragraphs = new Map(allParagraphs(matter).map((paragraph) => [paragraph.id, paragraph]));
    return occurrences.map((occurrence): CitationCheck => {
      const paragraph = paragraphs.get(occurrence.paragraphId);
      return {
        occurrence,
        proposition: paragraph === undefined ? ''
          : core.propositionFor(paragraph.text, occurrence.start),
        identity: 'not_checked',
        quotation: 'not_checked',
        support: 'not_checked',
        laterTreatment: 'not_checked',
        differingFields: [],
        firstDifferenceAt: null,
        supportReason: CHECKING,
        supportOutcome: 'not_run',
        passageStatus: 'available',
      };
    });
  }, [matter, occurrences, core]);

  const states = live === null ? NO_STATES : live.states;

  // The rows of the last live snapshot stay on screen while the one for the body or the read now on screen is still
  // being hashed, but only where nothing they were computed from has moved: the same paragraph object in the same
  // revision and the same marker offsets, the same register entry (so the same judgment, the same marks and the same
  // stored digest) and the same read of this passage. Every other row says Checking, every confirmation state is
  // hidden, and the gate is shut until the new snapshot lands: no approval is shown for text or a passage the row
  // did not read.
  const carried = useMemo((): (CitationCheck | null)[] | null => {
    if (live !== null) return null;
    const previous = lastLive.current;
    if (previous === null) return null;
    if (previous.passages.loaded !== passages.loaded) return null;
    const byKey = new Map(previous.checks.map((row) => [row.occurrence.key, row]));
    const before = new Map(allParagraphs(previous.body).map((paragraph) => [paragraph.id, paragraph]));
    const after = new Map(allParagraphs(matter).map((paragraph) => [paragraph.id, paragraph]));
    const entriesWas = new Map(previous.body.authorities.map((entry) => [entry.authority.id, entry]));
    const entriesNow = new Map(entries.map((entry) => [entry.authority.id, entry]));
    return occurrences.map((occurrence): CitationCheck | null => {
      const row = byKey.get(occurrence.key);
      if (row === undefined) return null;
      if (row.occurrence.start !== occurrence.start || row.occurrence.end !== occurrence.end) return null;
      const was = before.get(occurrence.paragraphId);
      if (was === undefined || was !== after.get(occurrence.paragraphId)) return null;
      if (revisionKeyOf(previous.body, occurrence.paragraphId) !== revisionKeyOf(matter, occurrence.paragraphId)) return null;
      const entry = entriesNow.get(occurrence.authorityId);
      if (entry === undefined || entry !== entriesWas.get(occurrence.authorityId)) return null;
      const inside = `${occurrence.authorityId}#${occurrence.passageId}`;
      // The same text read for this passage, in the same state, or no read on either side.
      if (previous.passages.reads[inside] !== passages.reads[inside]) return null;
      if (previous.passages.texts[inside] !== passages.texts[inside]) return null;
      return row;
    });
  }, [live, matter, passages, occurrences, entries]);

  const displayChecks = live !== null ? live.checks
    : carried === null ? pendingChecks
    : pendingChecks.map((row, index) => carried[index] ?? row);

  const gate = useMemo(() => (live === null
    ? downloadGate(displayChecks, NO_STATES, unlistedRemaining, occurrences)
    : live.gate), [live, displayChecks, unlistedRemaining, occurrences]);

  /**
   * The citation result one document's export gate may use: the same rules as the tab's own gate, read over the texts
   * this file prints and the check reads. That is exactly the paragraphs of the sections the document's own filing
   * order holds (printedTexts.sectionsOf); every other section belongs to another file of the same matter, and a
   * citation standing only there is no reason to stop this download. A citation in a text both files print (parties,
   * case details, annexures, dates) is left to the export gate, which reads printedTexts per document, so nothing the
   * file really prints escapes the check. The Authorities tab keeps the matter-wide `gate`.
   */
  const gateFor = useCallback((document: DocumentId): DownloadGate => {
    const printedHere = new Set<string>(sectionsOf(document));
    // The paragraph counts for this file when ANY section that holds its id is printed here: the same id may stand
    // in the petition and in the stay application, and both files print their own copy of it.
    const holds = (paragraphId: string): boolean => {
      const inSections = sectionsOfParagraph.get(paragraphId);
      if (inSections === undefined) return false;
      for (const sectionId of inSections) if (printedHere.has(sectionId)) return true;
      return false;
    };
    const manualIds = manualAuthorityIds(entries);
    const coveredByManual = manualCitationCover(entries);
    const mine = occurrences.filter((occurrence) => holds(occurrence.paragraphId)
      && !manualIds.has(occurrence.authorityId));
    // A marker the list does not back counts for this file, exactly as it does for the whole matter.
    const known = new Set(entries.map((entry) => entry.authority.id));
    const markers = mine.filter((occurrence) => !known.has(occurrence.authorityId)).length;
    // A listed citation left standing as plain text counts too, in the same texts.
    const listed = entries.map((entry) => entry.authority);
    const plain = allParagraphs(matter).reduce((sum, paragraph) => (holds(paragraph.id)
      ? sum + stripUnlisted(paragraph.text, listed, matter.earlierProceedingRefs).blocking : sum), 0);
    const keys = new Set(mine.map((occurrence) => occurrence.key));
    const rows = displayChecks.filter((row) => keys.has(row.occurrence.key));
    // The self-checks of this file only: a plain citation standing in another file's text is no reason to stop this
    // download, exactly as it is for a marker. A citation of a judgment the advocate confirmed by hand is accepted
    // like a checked one and is not counted here.
    const plainHere = plainOccurrences.filter((occurrence) => holds(occurrence.paragraphId)
      && !coveredByManual(occurrence.text));
    const manualPlainHere = plainOccurrences.filter((occurrence) => holds(occurrence.paragraphId)
      && coveredByManual(occurrence.text));
    const base = downloadGate(rows, states, Math.max(0, markers + plain - manualPlainHere.length), mine);
    const gated = gateWithSelfChecks({
      base,
      sides: live === null ? NO_SIDES : live.sides,
      plain: plainHere,
      selfStates: live === null ? NO_SELF_STATES : live.selfStates,
      enabled: selfCheckSetting.enabled,
    });
    const selfCheckedKeys = new Set(gated.selfChecked);
    const manualPlainKeys = new Set(manualPlainHere.map((occurrence) => occurrence.key));
    const selfStatesHere = live === null ? NO_SELF_STATES : live.selfStates;
    const here = [...displayChecks, ...plainChecks].filter((check) => holds(check.occurrence.paragraphId));
    return { ...gated, supportGaps: citationGapKinds(here, (check) => {
      const key = check.occurrence.key;
      return check.occurrence.authorityId === ''
        ? selfStatesHere.get(key) === 'current' || manualPlainKeys.has(key)
        : states.get(key) === 'current' || selfCheckedKeys.has(key)
          || manualIds.has(check.occurrence.authorityId);
    }) };
  }, [entries, matter, occurrences, sectionsOfParagraph, displayChecks, states, plainOccurrences, live,
    selfCheckSetting, plainChecks]);

  /** The read state of the passage a key points at, from this session. */
  const readStateOf = useCallback((key: string): PassageRead => {
    const found = passageOf(key);
    if (found === null) return 'unreadable';
    return readsRef.current[`${found.entry.authority.id}#${found.passage.id}`] ?? 'unreadable';
  }, [passageOf]);

  const search = useCallback(async (query: string, page: number, confirmed?: string,
    retry?: () => void): Promise<CallResult<IkSearchResponse>> => {
    if (caseBlockedMessage !== null) {
      setChecksError(caseBlockedMessage);
      return { ok: false, status: 0, code: 'unmasked_name', message: caseBlockedMessage, retryable: false };
    }
    // A query that still shows part of a name or a number goes only after the tick for exactly that text and warning set.
    const held = holdOfText(query);
    if (held !== null && confirmed !== heldTicket(held, [query])) {
      return { ok: false, status: 0, code: 'unmasked_name', message: '', retryable: false };
    }
    // Linked paper: a hidden person of the case record standing in the query is refused the same way and in the same
    // words as a party's name, by the same builder, so nothing of the name reaches the service.
    let searchMap = map;
    if (people !== null) {
      const guarded = guardLinkedRequest({ matter, people, build: () => ({ query }), newId,
        names: nameGateRef.current?.names() ?? { choices: null, leaves: {} } });
      if (guarded.open.length > 0) {
        // Nothing goes while a word is open. The card explains itself; without a card the message says what to do.
        const asked = nameGateRef.current?.ask(guarded.open,
          retry ?? (() => { void searchRef.current(query, page, confirmed); })) === true;
        return { ok: false, status: 0, code: 'unmasked_name', message: asked ? '' : t('case_names.answer_first'), retryable: true };
      }
      searchMap = withLeaveSkip(guarded.added.length > 0
        ? core.buildMaskMapFromParties(guarded.matter.parties,
          { sharedWordOwnToken: sharedWordKeepsOwnMark(guarded.matter) }) : map, guarded.leave);
    }
    const built = build('search', { query, page }, searchMap);
    if (!built.ok) {
      const code = built.message === IK_QUERY_TOO_LONG ? 'payload_too_large' : built.code;
      return { ok: false, status: 0, code, message: built.message, retryable: false };
    }
    if (stopped()) {
      return { ok: false, status: 0, code: 'unauthenticated', message: 'The search could not be made. Try again.', retryable: false };
    }
    try {
      const result = await ik.search(built.body);
      refreshMe?.();
      if (stopped()) {
        return { ok: false, status: 0, code: 'network', message: 'The search could not be made. Try again.', retryable: true };
      }
      if (result.ok) setAttribution(result.data.attribution);
      // A relay that has no token and no approved terms says so; the tab then explains instead of offering search.
      if (!result.ok && result.code === 'not_configured') setRefusedAsUnconfigured(true);
      // A service error reads as a failed lookup, never as "not found".
      if (!result.ok && (result.status === 502 || result.code === 'upstream_error' || result.code === 'upstream_unavailable')) {
        return { ...result, message: LOOKUP_FAILED };
      }
      return result;
    } catch {
      return { ok: false, status: 0, code: 'network', message: 'The search could not be made. Try again.', retryable: true };
    }
  }, [build, ik, map, refreshMe, stopped, holdOfText, caseBlockedMessage, people, matter, newId, core, t]);
  searchRef.current = search;

  const searchHold = useCallback((query: string): HeldText | null => holdOfText(query), [holdOfText]);

  const addHit = useCallback(async (hit: IkSearchHit): Promise<void> => {
    const wanted = hit.docId.trim();
    if (wanted === '' || alreadyListed(matter.authorities, wanted) || listedIds.current.has(wanted)) return;
    listedIds.current.add(wanted);
    const at = now();
    const authority: Authority = {
      id: newId(),
      ikDocId: hit.docId,
      title: hit.title,
      citation: hit.citation ?? '',
      court: hit.court,
      date: hit.date,
      fetchedAt: at,
    };
    const entry: AuthorityEntry = { authority, source: 'search', addedAt: at,
      // No lookup has answered for a hit yet: the badge says Not checked yet, like a manual entry, and the button
      // that opens the judgment runs the check that decides it. Never Found without a lookup.
      identity: 'not_checked', passages: [] };
    editWith((current) => (alreadyListed(current.authorities, authority.ikDocId) ? current
      : { ...current, authorities: [...current.authorities, entry] }));
  }, [now, newId, editWith, matter]);

  const addLink = useCallback(async (url: string): Promise<{ ok: boolean; message: string; code?: ClientErrorCode; alreadyListed?: boolean }> => {
    const parsed = parseIndianKanoonUrl(url);
    if (parsed === null) return { ok: false, message: LINK_FAILED };
    // The judgment is already on the list: nothing is fetched and nothing changes.
    if (alreadyListed(matter.authorities, parsed.docId) || listedIds.current.has(parsed.docId.trim())) {
      return { ok: true, message: '', alreadyListed: true };
    }
    const built = build('meta', { docId: parsed.docId }, map);
    if (!built.ok) return { ok: false, message: built.message, code: built.code };
    if (stopped()) return { ok: false, message: DOC_FAILED };
    let result;
    try {
      result = await ik.meta(built.body);
    } catch {
      return { ok: false, message: DOC_FAILED, code: 'network' };
    }
    if (stopped()) return { ok: false, message: DOC_FAILED };
    refreshMe?.();
    // N5: the relay's code travels back, so the panel says the refusal in the advocate's words.
    if (!result.ok) return { ok: false, message: result.status === 502 ? DOC_FAILED : result.message, code: result.code };
    if (!result.data.found) return { ok: false, message: NOT_FOUND };
    const meta = result.data.meta;
    if (alreadyListed(matter.authorities, meta.docId) || listedIds.current.has(meta.docId.trim())) {
      return { ok: true, message: meta.title, alreadyListed: true };
    }
    const at = now();
    const authority: Authority = {
      id: newId(),
      ikDocId: meta.docId,
      title: meta.title,
      citation: meta.citations.map((value) => value.trim()).find((value) => value !== '') ?? '',
      court: meta.court,
      date: meta.date,
      fetchedAt: at,
    };
    const entry: AuthorityEntry = {
      authority,
      source: 'link',
      addedAt: at,
      identity: core.identityFromMeta(authority, { kind: 'found', meta }, at).identity,
      passages: [],
    };
    const wanted = meta.docId.trim();
    listedIds.current.add(wanted);
    let stored = true;
    editWith((current) => {
      if (alreadyListed(current.authorities, authority.ikDocId)) {
        stored = false;
        return current;
      }
      return { ...current, authorities: [...current.authorities, entry] };
    });
    // The judgment was stored by a search hit or another link that landed while this one waited for its lookup.
    if (!stored) return { ok: true, message: meta.title, alreadyListed: true };
    return { ok: true, message: meta.title };
  }, [build, ik, map, now, newId, core, editWith, refreshMe, stopped, matter]);

  const removeAuthority = useCallback((authorityId: string): void => {
    const removed = matter.authorities.find((entry) => entry.authority.id === authorityId);
    if (removed !== undefined) {
      listedIds.current.delete(removed.authority.ikDocId.trim());
      citationFilled.current.delete(removed.authority.ikDocId.trim());
    }
    editWith((current) => ({
      ...current,
      authorities: current.authorities.filter((entry) => entry.authority.id !== authorityId),
      confirmations: current.confirmations.filter((entry) => entry.authorityId !== authorityId),
    }));
  }, [editWith, matter]);

  /** A passage that could not be read is read again from the judgment just opened: no lookup is made for it, and
   *  the mark is not left unreadable beside its own text. */
  const readAgain = useCallback(async (entry: AuthorityEntry): Promise<void> => {
    for (const passage of entry.passages) {
      const key = `${entry.authority.id}#${passage.id}`;
      if (readsRef.current[key] !== 'unreadable') continue;
      const read = await readPassage(entry, passage);
      if (stopped()) return;
      const text = read.text;
      if (text !== null) passageRef.current = { ...passageRef.current, [key]: text };
      readsRef.current = { ...readsRef.current, [key]: read.status };
      setPassages((current) => ({ ...current,
        texts: text === null ? current.texts : { ...current.texts, [key]: text },
        reads: { ...current.reads, [key]: read.status } }));
    }
  }, [readPassage, stopped]);

  const open = useCallback((authorityId: string): void => {
    const entry = byId(authorityId);
    if (entry === undefined) return;
    // Every open takes a ticket: a lookup that answers after a later open (or after the viewer is closed) is an
    // older one and never replaces what is on screen now.
    viewerSeq.current += 1;
    const seq = viewerSeq.current;
    const docId = entry.authority.ikDocId;
    // Q5: a manually confirmed judgment has no Indian Kanoon text to open; the list shows its source link instead.
    if (docId.trim() === '') {
      setViewer({ authorityId, status: 'not_found', text: null });
      return;
    }
    const held = heldText(docId);
    if (held !== null) {
      // The text is already in memory from an earlier read; a pending badge still learns what the stored lookup
      // found, so opening the judgment never leaves it at Checking.
      const stored = cache.get(docId);
      const meta = metas.current.get(docId.trim())
        ?? (stored === undefined ? null : docMetaOf(readEnvelope(stored.meta).meta));
      if (meta !== null) recordIdentity(docId, { kind: 'found', meta });
      inView.current = { docId, text: held };
      setViewer({ authorityId, status: 'ready', text: held });
      void readAgain(entry);
      return;
    }
    setViewer({ authorityId, status: 'loading', text: null });
    void (async () => {
      // A judgment already being fetched for this visit is the same request, not a second one.
      const outcome = await fetchOnce(docId);
      if (stopped()) return;
      if (seq !== viewerSeq.current) {
        // Another judgment is on screen by now. What arrived still reads this one's marks, if it may be held.
        if (heldText(docId) !== null) await readAgain(entry);
        return;
      }
      if (outcome.status !== 'ok') {
        setViewer({ authorityId, status: outcome.status === 'not_found' ? 'not_found' : 'lookup_failed', text: null });
        return;
      }
      inView.current = { docId, text: outcome.text };
      setViewer({ authorityId, status: 'ready', text: outcome.text });
      await readAgain(entry);
    })();
  }, [byId, heldText, fetchOnce, stopped, cache, recordIdentity, metas, readAgain]);

  const closeViewer = useCallback((): void => {
    // A lookup still in flight belongs to the closed view: its answer is dropped when it lands.
    viewerSeq.current += 1;
    inView.current = null;
    setViewer({ authorityId: null, status: 'loading', text: null });
  }, []);

  const mark = useCallback((authorityId: string, start: number, end: number): void => {
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start) return;
    const docId = byId(authorityId)?.authority.ikDocId;
    if (docId === undefined) return;
    const text = docs.current.get(docId)?.text ?? (viewer.authorityId === authorityId ? viewer.text : null);
    if (text === undefined || text === null || end > text.length) return;
    const slice = text.slice(start, end);
    const id = newId();
    void sha256Hex(contextText(slice)).then((sha256) => {
      if (stopped()) return;
      editWith((current) => ({
        ...current,
        // The same words marked already are one passage, so a second press of Mark adds nothing.
        authorities: current.authorities.map((entry) => entry.authority.id !== authorityId
          || entry.passages.some((p) => p.start === start && p.end === end && p.sha256 === sha256) ? entry : {
          ...entry,
          passages: [...entry.passages, { id, start, end, sha256 }],
        }),
      }));
    });
  }, [byId, newId, editWith, viewer, stopped]);

  const removePassage = useCallback((authorityId: string, passageId: string): void => {
    editWith((current) => ({
      ...current,
      authorities: current.authorities.map((entry) => entry.authority.id !== authorityId ? entry : {
        ...entry,
        passages: entry.passages.filter((passage) => passage.id !== passageId),
      }),
      confirmations: current.confirmations.filter((entry) => !(entry.authorityId === authorityId && entry.passageId === passageId)),
    }));
  }, [editWith]);

  const occurrenceParagraph = useCallback((key: string): string =>
    occurrences.find((entry) => entry.key === key)?.paragraphId ?? '', [occurrences]);

  const occurrenceStart = useCallback((key: string): number =>
    occurrences.find((entry) => entry.key === key)?.start ?? 0, [occurrences]);

  /** The proposition a key would send for its support check, read from the paragraphs as they are now. */
  const propositionOfKey = useCallback((key: string): string | null => {
    const occurrence = occurrences.find((entry) => entry.key === key)
      ?? plainOccurrences.find((entry) => entry.key === key);
    if (occurrence === undefined) return null;
    const paragraph = allParagraphs(matter).find((entry) => entry.id === occurrence.paragraphId);
    return paragraph === undefined ? null : core.propositionFor(paragraph.text, occurrence.start);
  }, [occurrences, plainOccurrences, matter, core]);

  /**
   * What this session made of a stored passage, by its own ids: 'unread' until the passage has been
   * read at all. A draft asks this so it can say, in words, which marked passages it left out.
   */
  /** What the app has learned about this judgment's terms, by authority id: unknown means no. */
  const termsOf = useCallback((authorityId: string): DocPermissions => {
    const docId = byId(authorityId)?.authority.ikDocId;
    return docId === undefined ? NO_PERMISSIONS : permissionsFor(docId);
  }, [byId, permissionsFor]);

  const passageStateOf = useCallback((authorityId: string, passageId: string): PassageState => {
    const key = `${authorityId}#${passageId}`;
    return readsRef.current[key] ?? passages.reads[key] ?? 'unread';
  }, [passages]);

  const passageText = useCallback((key: string): string | null => {
    const found = passageOf(key);
    if (found === null) return null;
    return currentPassageText(found.entry.authority.id, found.passage.id);
  }, [passageOf, currentPassageText]);

  /** What a support check of this occurrence would still show in the claim or the passage, or null when nothing asks for the tick. */
  const supportHold = useCallback((key: string): HeldText | null => {
    const proposition = propositionOfKey(key);
    if (proposition === null) return null;
    const passage = passageText(key);
    return mergeHeld(holdOfText(proposition), passage === null ? null : holdOfText(passage));
  }, [propositionOfKey, passageText, holdOfText]);

  const hasLocatableText = useCallback((key: string): boolean =>
    passageText(key) !== null && readStateOf(key) !== 'unreadable', [passageText, readStateOf]);

  const passageFor = useCallback((authorityId: string, passageId: string): string | null => {
    // Only a passage whose text this session read against its stored digest, and that the service allows to be handed
    // to a model, may travel: a changed, unread or not-permitted passage is left out of the request instead of being
    // sent as it is. A cache permission is not a transfer permission; both are read from the fetched document.
    if (passageStateOf(authorityId, passageId) !== 'available') return null;
    const docId = byId(authorityId)?.authority.ikDocId;
    if (docId === undefined || !permissionsFor(docId).allowModelTransfer) return null;
    return currentPassageText(authorityId, passageId);
  }, [byId, currentPassageText, passageStateOf, permissionsFor]);

  // A confirmation stores confirmedAt, the ids and the three hashes, taken from the text as it is
  // now: the paragraph, the sentence that states the proposition, and the passage it points at.
  // A changed passage is confirmed as it is now, so the new hashes stand.
  const onConfirm = useCallback((key: string): void => {
    // A definite finding is never confirmable, whatever a stored confirmation from earlier says.
    const row = displayChecks.find((candidate) => candidate.occurrence.key === key);
    if (row !== undefined && definiteFinding(row)) return;
    void (async () => {
      const found = passageOf(key);
      if (found === null) return;
      const paragraph = allParagraphs(matter).find((entry) => entry.id === occurrenceParagraph(key));
      if (paragraph === undefined) return;
      const read = await readPassage(found.entry, found.passage);
      if (read.text === null || stopped()) return;
      const proposition = core.propositionFor(paragraph.text, occurrenceStart(key));
      const confirmation: CitationConfirmation = {
        key,
        passageId: found.passage.id,
        paragraphId: paragraph.id,
        authorityId: found.entry.authority.id,
        ikDocId: found.entry.authority.ikDocId,
        confirmedAt: now(),
        paragraphHash: await sha256Hex(contextText(paragraph.text)),
        propositionHash: await sha256Hex(contextText(proposition)),
        passageHash: await sha256Hex(contextText(read.text)),
      };
      if (stopped()) return;
      editWith((current) => ({
        ...current,
        confirmations: [...current.confirmations.filter((entry) => entry.key !== key), confirmation],
      }));
    })();
  }, [passageOf, matter, core, now, editWith, readPassage, occurrenceParagraph, occurrenceStart, stopped, displayChecks]);

  /**
   * One run of the checks. The rows it returns belong to the body they were computed from, so
   * the fingerprints are taken from that body: a later change to the paragraph, the revision,
   * the judgment or the passage stops the result from being shown.
   */
  const run = useCallback(async (only: readonly string[] | undefined, support: boolean,
    tickets?: Readonly<Record<string, string>>): Promise<void> => {
    // Every key this run covers counts as in progress, so a press that would repeat work already paid
    // for is refused instead of starting a second model call. Nothing is dropped without a word.
    const slots = only === undefined || only.length === 0 ? ['*'] : [...new Set(only)];
    if (slots.some((slot) => inFlight.current.has(slot)) || inFlight.current.has('*') || stopped()) {
      if (!stopped()) setChecksError(ALREADY_RUNNING);
      return;
    }
    if (support && caseBlockedMessage !== null) {
      setChecksError(caseBlockedMessage);
      return;
    }
    // A word of the case that is still open holds the paid check until the advocate answers the card.
    if (support && people !== null && nameGateRef.current !== undefined) {
      const keys = only === undefined || only.length === 0 ? occurrences.map((one) => one.key) : only;
      const texts: string[] = [];
      const passages: string[] = [];
      for (const key of keys) {
        const proposition = propositionOfKey(key);
        if (proposition !== null && proposition.trim() !== '') texts.push(proposition);
        const passage = passageText(key);
        if (passage !== null && passage.trim() !== '') passages.push(passage);
      }
      if (texts.length > 0 || passages.length > 0) {
        const pre = guardLinkedRequest({ matter, people, build: () => ({ texts, passages }), newId,
          names: nameGateRef.current.names() });
        if (pre.open.length > 0) {
          nameGateRef.current.ask(pre.open, () => { void runRef.current(only, support, tickets); });
          setChecksError(t('case_names.answer_first'));
          return;
        }
      }
    }
    for (const slot of slots) inFlight.current.add(slot);
    // A word that opens the card in the middle of the run holds that check and the ones after it. Once the card is
    // answered only those go, and never before this run has let go of its keys.
    let held: string[] = [];
    const waiting: { keys: string[] | null; answered: boolean } = { keys: null, answered: false };
    const sendWaiting = (): void => {
      if (waiting.keys === null || !waiting.answered || waiting.keys.length === 0 || stopped()) return;
      const keys = waiting.keys;
      waiting.keys = [];
      void runRef.current(keys, support, tickets);
    };
    // The run that took the slots owns the busy flags: it sets them here and clears them in its own finally, so a
    // press refused above leaves the flags of the run that is still going alone.
    setChecksError(null);
    setChecksBusy(true);
    if (support) setSupportBusy(true);
    try {
      const snapshot = matter;
      // One read of each judgment for the whole visit: the checks are given the texts this session already fetched
      // (also a text the terms forbid keeping) before the cache, and the cache's own answers otherwise.
      const heldForRun: JudgmentCache = {
        get: (docId) => {
          const held = cache.get(docId) ?? transient.current.get(docId);
          // A stored record is a way the app learns the terms too, so it is noted before the checks use it.
          if (held !== undefined) {
            const stored = readEnvelope(held.meta);
            noteTerms(docId, stored.permissions);
            noteLookupMeta(stored.meta);
          }
          return held;
        },
        set: (docId, value) => {
          const stored = readEnvelope(value.meta);
          noteTerms(docId, stored.permissions);
          noteLookupMeta(stored.meta);
          cache.set(docId, value);
        },
        clear: () => cache.clear(),
      };
      // The checks fetch judgments of their own when nothing is held. Their replies say what the terms allow just as a
      // reply to Open does, so each one is recorded in the same place: a refusal found while checking citations stops
      // the drafting side exactly as a refusal found while opening the judgment does. The reply names the judgment it
      // is about, so nothing has to be read out of the request.
      const checkingIk: IkClient = {
        search: (body) => ik.search(body),
        meta: async (body) => {
          const reply = await ik.meta(body);
          if (reply.ok && reply.data.found) noteLookupMeta(reply.data.meta);
          return reply;
        },
        fragment: (body) => ik.fragment(body),
        doc: async (body) => {
          const reply = await ik.doc(body);
          if (reply.ok && reply.data.found) {
            noteTerms(reply.data.meta.docId, permissionsOf(reply.data.permissions));
            noteLookupMeta(reply.data.meta);
          }
          return reply;
        },
      };
      const rows = await runChecksFn({ matterId, matter: snapshot, only, support, tickets, people,
        applyGuardedMatter,
        ...(nameGateRef.current === undefined ? {} : { names: nameGateRef.current.names(), nameGate: nameGateRef.current }),
        retry: () => { waiting.answered = true; sendWaiting(); },
        onGuardedNames: (names) => { setChecksError(t('case_register.name_added', { names: names.join(', ') })); },
        onGuardFailed: () => { setChecksError(t('case_register.name_not_saved')); },
      } as Parameters<RunChecks>[0],
        { ik: checkingIk, cache: heldForRun, model, build, core, now, signal, newId,
          liveMatter: () => matterRef.current,
          // Open, and the read of the stored passages, may be asking for a judgment these checks need.
          pendingDocument: (docId: string) => fetching.current.get(docId),
          ...(guardTextsOption === undefined ? {} : {
            guardTexts: (texts: readonly string[]) => guardTextsRef.current?.(texts) ?? null }),
          ...(caseBlockedMessage === null ? {} : { caseBlockedMessage }) } as Parameters<RunChecks>[1]);
      if (stopped()) return;
      held = rows.filter((row) => row.supportReason === NAMES_FIRST_REASON).map((row) => row.occurrence.key);
      if (held.length > 0) setChecksError(t('case_names.answer_first'));
      // A check held only when its passage arrived during this run is named with the others Check all skipped.
      const heldLate = rows.filter((row) => row.supportOutcome === 'not_run' && row.supportReason === HELD_SUPPORT_REASON)
        .map((row) => row.occurrence.key);
      if (heldLate.length > 0) {
        setSupportSkipped((current) => {
          const merged = [...current];
          for (const key of heldLate) if (!merged.includes(key)) merged.push(key);
          return merged;
        });
      }
      refreshMe?.();
      const next = new Map<string, string>();
      const paragraphs = new Map(allParagraphs(snapshot).map((paragraph) => [paragraph.id, paragraph]));
      for (const row of rows) {
        const paragraph = paragraphs.get(row.occurrence.paragraphId);
        const entry = entries.find((candidate) => candidate.authority.id === row.occurrence.authorityId);
        if (paragraph === undefined || entry === undefined) continue;
        next.set(row.occurrence.key, await printOf({
          paragraphId: paragraph.id,
          revisionKey: revisionKeyOf(snapshot, paragraph.id),
          ikDocId: entry.authority.ikDocId,
          paragraphText: paragraph.text,
          proposition: core.propositionFor(paragraph.text, row.occurrence.start),
          passageText: currentPassageText(row.occurrence.authorityId, row.occurrence.passageId),
          storedPassageHash: snapshot.confirmations.find((c) => c.key === row.occurrence.key)?.passageHash ?? '',
        }));
      }
      if (stopped()) return;
      // The rows and the print each of them was computed against land together, in one state: a row is never
      // shown beside a print that belongs to another run.
      setRunRows((current) => {
        const prints = new Map(current.prints);
        for (const [key, print] of next) prints.set(key, print);
        const before = new Map(current.rows.map((row) => [row.occurrence.key, row]));
        const fresh = new Set(rows.map((row) => row.occurrence.key));
        const merged = rows.map((row) => {
          const key = row.occurrence.key;
          const prior = before.get(key);
          // A finding is never undone by a failure: the relay going off says nothing about the citation, so a run that
          // could not answer keeps the problem the last answer found, for the same print. Without this, a service error
          // would turn a missing judgment into one a self-check may cover.
          if (prior !== undefined && serviceError(row) && foundProblem(prior)
            && current.prints.get(key) !== undefined && next.get(key) === current.prints.get(key)) return prior;
          // A free run reports no support. A paid answer already held for the same print (paragraph,
          // proposition, passage) is kept, so nothing the advocate paid for is thrown away by a local run.
          if (support || prior === undefined || prior.supportOutcome === 'not_run') return row;
          const was = current.prints.get(key);
          if (was === undefined || next.get(key) !== was) return row;
          return { ...row, support: prior.support, supportReason: prior.supportReason, supportOutcome: prior.supportOutcome };
        });
        return { rows: [...current.rows.filter((row) => !fresh.has(row.occurrence.key)), ...merged], prints };
      });
    } catch {
      if (!stopped()) setChecksError(CHECKS_FAILED);
    } finally {
      for (const slot of slots) inFlight.current.delete(slot);
      // The checks that follow the read have had their use of a text the terms forbid keeping: it is let go once none
      // of them is still running.
      if (inFlight.current.size === 0) {
        transient.current.clear();
        if (!stopped()) {
          // A press refused while another run went is no longer true only once no run is left, so its line goes then.
          // A real failure stays.
          setChecksError((current) => (current === ALREADY_RUNNING ? null : current));
        }
      }
      if (!stopped()) {
        setChecksBusy(false);
        if (support) setSupportBusy(false);
      }
      waiting.keys = held;
      sendWaiting();
    }
  }, [runChecksFn, matterId, matter, ik, cache, model, build, core, now, signal, refreshMe, entries, currentPassageText,
    noteTerms, noteLookupMeta, stopped, people, caseBlockedMessage, guardTextsOption, newId, applyGuardedMatter, t,
    occurrences, propositionOfKey, passageText]);
  runRef.current = run;

  /** The tab's own checks: local only, no paid call. */
  const runChecksNow = useCallback(async (): Promise<void> => {
    await run(undefined, false);
  }, [run]);

  const checkSupport = useCallback(async (key: string, confirmed?: string): Promise<void> => {
    const proposition = propositionOfKey(key);
    const held = supportHold(key);
    if (held !== null) {
      const passage = passageText(key) ?? '';
      if (proposition === null || confirmed !== heldTicket(held, [proposition, passage])) return;
    }
    const ticket = confirmed === undefined ? undefined : { [key]: confirmed };
    await run([key], true, ticket);
  }, [run, propositionOfKey, supportHold, passageText]);

  const checkAll = useCallback(async (): Promise<void> => {
    const allowed: string[] = [];
    const skipped: string[] = [];
    for (const occurrence of occurrences) {
      if (supportHold(occurrence.key) !== null) skipped.push(occurrence.key);
      else allowed.push(occurrence.key);
    }
    setSupportSkipped(skipped);
    if (allowed.length === 0) return;
    await run(allowed, true, {});
  }, [run, occurrences, supportHold]);

  // Opening the tab runs the local checks once; nothing paid is started here.
  const autoRan = useRef(false);
  useEffect(() => {
    // After the passage texts are in memory, so the checks reuse them instead of fetching again.
    if (o.active !== true || !passages.loaded || autoRan.current) return;
    autoRan.current = true;
    void runChecksNow();
  }, [o.active, passages.loaded, runChecksNow]);

  /**
   * Whether Indian Kanoon can answer at all, and how the screen learned it. When the relay's /v1/me carries the field,
   * that answer is the one used and NO lookup is made to ask the question: a search costs money the moment the owner
   * sets the service up, and a draft without a party cannot make one at all. A relay older than the field sends none,
   * and then only a real lookup the relay refused as not_configured says so: exactly the behaviour before the field.
   * A refusal is never undone by an older field either, so a field that said true cannot keep a search box on a screen
   * whose own lookup was just refused.
   */
  const ikNotConnected = o.ikConnected === false || refusedAsUnconfigured;

  /** The exact masked body a support check would send for this occurrence. */
  const supportPreview = useCallback((key: string): SupportPreview => {
    if (caseBlockedMessage !== null) return { ok: false, message: caseBlockedMessage };
    const found = passageOf(key);
    if (found === null) return { ok: false, message: PREVIEW_FAILED };
    // A body the terms forbid sending is never offered as the one that would go: the same rule as the check itself.
    if (!permissionsFor(found.entry.authority.ikDocId).allowModelTransfer) return { ok: false, message: PREVIEW_NOT_PERMITTED };
    const paragraph = allParagraphs(matter).find((entry) => entry.id === occurrenceParagraph(key));
    const passage = passageText(key);
    if (paragraph === undefined || passage === null) return { ok: false, message: PREVIEW_FAILED };
    const request: SupportCheckRequest = { task: 'support_check', matterId,
      requestId: `preview-${occurrenceStart(key)}`, proposition: core.propositionFor(paragraph.text, occurrenceStart(key)),
      passage };
    const guarded = guardLinkedRequest({ matter, people, build: () => request, newId,
      names: nameGateRef.current?.names() ?? { choices: null, leaves: {} } });
    if (guarded.open.length > 0) {
      // A word still open means nothing would go out as shown: the card asks first, and once answered the
      // preview asks again.
      nameGateRef.current?.ask(guarded.open, () => {
        setSupportPreviewReload((count) => count + 1);
        void supportPreviewRef.current(key);
      });
      return { ok: false, message: t('case_names.answer_first') };
    }
    if (guarded.added.length > 0) {
      if (applyGuardedMatter === undefined || !applyGuardedMatter(guarded.matter, matter)) {
        return { ok: false, message: t('case_register.name_not_saved') };
      }
      setChecksError(t('case_register.name_added', { names: guarded.added.join(', ') }));
    }
    // The same walk as the check itself, so the preview is the exact masked body that would go.
    const guardedMap = withLeaveSkip(core.buildMaskMapFromParties(guarded.matter.parties,
      { sharedWordOwnToken: sharedWordKeepsOwnMark(guarded.matter) }), guarded.leave);
    const requestMap = withLeaveSkip(withRequestHidden(guardedMap, null, guarded.matter, guarded.request), guarded.leave);
    const body = build('model', guarded.request, requestMap);
    return body.ok ? { ok: true, text: body.body.json } : { ok: false, message: body.message };
  }, [passageOf, matter, matterId, occurrenceParagraph, occurrenceStart, passageText, core, build, permissionsFor,
    people, newId, caseBlockedMessage, applyGuardedMatter, t]);
  supportPreviewRef.current = supportPreview;

  const onRecheck = useCallback((key: string, confirmed?: string): void => {
    void checkSupport(key, confirmed);
  }, [checkSupport]);

  const reads = live === null ? NO_READS : live.reads;

  // ---- the advocate's own checks -------------------------------------------------------------------------------

  const selfStates = live === null ? NO_SELF_STATES : live.selfStates;
  const sides = live === null ? NO_SIDES : live.sides;

  /** The records the draft holds, read through the core rule: a damaged record is dropped, never shown or used. */
  const selfRecords = useMemo(
    (): ReadonlyMap<string, SelfCheckRecord> =>
      new Map(sanitizeSelfChecks(matter.selfChecks).map((record): [string, SelfCheckRecord] => [record.key, record])),
    [matter.selfChecks],
  );

  const outcomeOf = useCallback((key: string): CitationOutcome =>
    citationOutcome(sides.get(key) ?? 'none', selfStates.get(key) ?? 'missing', selfCheckSetting.enabled),
    [sides, selfStates, selfCheckSetting]);

  const recordOf = useCallback((key: string): SelfCheckRecord | null => selfRecords.get(key) ?? null, [selfRecords]);

  // The outcome the latest render gives a key. A run can land while a fingerprint is still being hashed, so the
  // promise that writes a record reads this instead of the closure it started with.
  const outcomeNow = useRef(outcomeOf);
  useEffect(() => { outcomeNow.current = outcomeOf; }, [outcomeOf]);

  /** The citation the key names, as it stands in the text: the marker's authority or the plain citation's own words. */
  const selfCheckCitation = useCallback((key: string): string => {
    const marker = occurrences.find((occurrence) => occurrence.key === key);
    if (marker !== undefined) {
      const entry = byId(marker.authorityId);
      // A judgment with no law report citation is named by its title, as the paper prints it.
      return entry?.authority.citation.trim() || entry?.authority.title.trim() || '';
    }
    return plainOccurrences.find((occurrence) => occurrence.key === key)?.text ?? '';
  }, [occurrences, byId, plainOccurrences]);

  const selfCheckParagraph = useCallback((key: string): string =>
    (occurrences.find((occurrence) => occurrence.key === key)
      ?? plainOccurrences.find((occurrence) => occurrence.key === key))?.paragraphId ?? '',
  [occurrences, plainOccurrences]);

  /**
   * Records ONE check for ONE occurrence. The fingerprint is taken from the text as it is now, so the record lapses
   * the moment the paragraph, the proposition or the citation changes. A record already kept for the same key is
   * replaced, never doubled. Nothing here touches the authorities list, the confirmations or anything that is sent.
   *
   * The rule table decides whether anything may be recorded at all. A definite problem (a judgment not found, details
   * or a quotation that differ, a passage gone or changed) is a stop that a self-check never opens, an Indian Kanoon
   * confirmation keeps its own status, and the owner setting being off allows no record anywhere: in every one of
   * those rows this writes nothing. The table is read again after the hashes are awaited, so a run that lands while
   * the form was still open cannot leave a record behind.
   */
  const recordSelfCheck = useCallback((key: string, entry: SelfCheckEntry): void => {
    void (async () => {
      if (!outcomeNow.current(key).mayRecord) return;
      const marker = occurrences.find((occurrence) => occurrence.key === key);
      const plain = plainOccurrences.find((occurrence) => occurrence.key === key);
      const one = marker ?? plain;
      if (one === undefined) return;
      const paragraph = allParagraphs(matter).find((candidate) => candidate.id === one.paragraphId);
      if (paragraph === undefined) return;
      const fingerprint = await selfCheckFingerprint({
        key,
        paragraphId: paragraph.id,
        // The same words the current fingerprint hashes: the list's citation, empty when it has none. The title the
        // form shows is not a citation, so it is never hashed.
        citation: marker === undefined ? plain?.text ?? '' : byId(marker.authorityId)?.authority.citation ?? '',
        start: one.start,
        end: one.end,
      }, paragraph.text);
      if (stopped()) return;
      if (!outcomeNow.current(key).mayRecord) return;
      // The record is read back through the core rule before it is stored: a value this build cannot read is dropped
      // rather than written into the draft.
      const [record] = sanitizeSelfChecks([makeSelfCheckRecord(entry, fingerprint, now())]);
      if (record === undefined) return;
      editWith((current) => ({
        ...current,
        selfChecks: [...(current.selfChecks ?? []).filter((kept) => kept.key !== key), record],
      }));
    })();
  }, [occurrences, plainOccurrences, matter, byId, now, editWith, stopped]);

  const confirmManually = useCallback(async (citation: string, entry: ManualConfirmationEntry): Promise<ManualConfirmResult> => {
    const verdict = validateManualConfirmation(entry);
    const written = citation.trim();
    if (!verdict.ok || written === '') return { ok: false, code: 'failed' };
    const at = now();
    const wantedKey = citationKey(written);
    const existing = matter.authorities.find((candidate) => citationKey(candidate.authority.citation) === wantedKey);
    // A citation already held by an Indian Kanoon judgment keeps that entry's own findings. A manual record may
    // only stand on a manual entry with no IK judgment id.
    if (existing !== undefined && (existing.authority.ikDocId.trim() !== '' || existing.source !== 'manual')) {
      return { ok: false, code: 'ik_listed' };
    }
    // The same holds when an Indian Kanoon judgment lists the citation as one of its parallel citations: a manual
    // record may not cover what a checked authority already holds.
    const listedAuthorities = matter.authorities.map((candidate) => candidate.authority);
    const heldElsewhere = resolveAuthorities(findCitations(written), listedAuthorities).some((hit) => {
      const holder = matter.authorities.find((candidate) => candidate.authority.id === hit.authorityId);
      return holder !== undefined && (holder.authority.ikDocId.trim() !== '' || holder.source !== 'manual');
    });
    if (heldElsewhere) return { ok: false, code: 'ik_listed' };
    const authorityId = existing?.authority.id ?? newId();
    let record;
    try {
      record = await manualConfirmationRecord(authorityId, verdict.entry, at);
    } catch {
      return { ok: false, code: 'failed' };
    }
    if (stopped()) return { ok: false, code: 'failed' };
    const [clean] = sanitizeManualConfirmations([record]);
    if (clean === undefined) return { ok: false, code: 'failed' };
    editWith((current) => {
      const held = current.authorities.find((candidate) => candidate.authority.id === authorityId
        || citationKey(candidate.authority.citation) === wantedKey);
      if (held !== undefined) {
        if (held.authority.ikDocId.trim() !== '' || held.source !== 'manual') return current;
        return { ...current, authorities: current.authorities.map((candidate) => candidate.authority.id !== held.authority.id
          ? candidate : { ...candidate, manualConfirmation: { ...clean, authorityId: candidate.authority.id } }) };
      }
      const authority: Authority = { id: authorityId, ikDocId: '', title: written, citation: written, court: '',
        date: null, fetchedAt: at };
      const created: AuthorityEntry = { authority, source: 'manual', addedAt: at, identity: 'not_checked',
        passages: [], manualConfirmation: clean };
      return { ...current, authorities: [...current.authorities, created] };
    });
    return { ok: true };
  }, [matter.authorities, newId, now, editWith, stopped]);

  // The keys of citations the advocate confirmed by hand (a marker of one of those authorities, or the same citation
  // typed as plain text): the panel counts them with the ones confirmed or self-checked through the core rule.
  const manualCoveredKeys = useMemo((): string[] => {
    const covered = manualCitationCover(entries);
    const ids = manualAuthorityIds(entries);
    return [
      ...occurrences.filter((occurrence) => ids.has(occurrence.authorityId)).map((occurrence) => occurrence.key),
      ...plainOccurrences.filter((occurrence) => covered(occurrence.text)).map((occurrence) => occurrence.key),
    ];
  }, [entries, occurrences, plainOccurrences]);

  return {
    entries,
    attribution,
    checks: [...displayChecks, ...plainChecks],
    manualCoveredKeys,
    checksBusy,
    supportBusy,
    checksError,
    occurrences,
    passagesLoaded: passages.loaded,
    states,
    gate,
    gateFor,
    ikNotConnected,
    // With the owner setting off nothing of a self-check is handed to the export gate at all: a blocked citations row
    // then names the places that really stop the file, instead of naming a place a setting no longer frees.
    selfCheckedCitations: live === null || !selfCheckSetting.enabled ? NO_SELF_CHECKED : live.selfCheckedCitations,
    outcomeOf,
    recordOf,
    selfCheckCitation,
    selfCheckParagraph,
    recordSelfCheck,
    confirmManually,
    passageReads: reads,
    viewer,
    searchHold,
    supportHold,
    supportSkipped,
    search,
    addHit,
    addLink,
    removeAuthority,
    open,
    closeViewer,
    mark,
    removePassage,
    passageText,
    hasLocatableText,
    passageFor,
    passageStateOf,
    termsOf,
    onConfirm,
    onRecheck,
    runChecksNow,
    checkSupport,
    checkAll,
    supportPreview,
    supportPreviewReload,
  };
};

const FINGERPRINT_FIELDS = ['key', 'passageId', 'paragraphId', 'authorityId', 'ikDocId', 'paragraphHash',
  'propositionHash', 'passageHash'] as const;

/** Local copy of the contract rule, so the hook reads it without another module's state. */
const confirmationStateOf = (stored: CitationConfirmation | undefined, current: ConfirmationFingerprint): ConfirmationState => {
  if (stored === undefined) return 'missing';
  for (const field of FINGERPRINT_FIELDS) {
    if (stored[field] !== current[field]
      && !(field === 'propositionHash' && stored[field] === current.legacyPropositionHash)) return 'lapsed';
  }
  return 'current';
};

export type { CitationStatus, IsoDate };