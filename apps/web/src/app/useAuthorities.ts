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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IsoDate, IsoDateTime } from '@arzi/core/types';
import type { MatterBodyV1 } from '@arzi/core/matter';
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
} from '@arzi/core/citations';
import { parseIndianKanoonUrl, stripUnlisted } from '@arzi/core/citations';
import { contextText, downloadGate, sha256Hex } from '@arzi/core/checks';
import type { IkAttribution, IkSearchHit, IkSearchResponse, SupportCheckRequest } from '@arzi/core/api';
import type {
  BuildOutgoing,
  CallResult,
  ChecksCore,
  IkClient,
  JudgmentCache,
  ModelClient,
  RunChecks,
} from '../contract';
import { envelope, permissionsOf } from '../authorities/docPermissions';
import type { DocPermissions } from '../authorities/docPermissions';
import { propositionAt } from '../authorities/proposition';
import { allParagraphs } from './matterBody';

export type ViewerStatus = 'loading' | 'ready' | 'lookup_failed' | 'not_found' | 'not_permitted';
/** What this session made of one marked passage. */
export type PassageRead = 'available' | 'changed' | 'unreadable';
export type SupportPreview = { ok: true; text: string } | { ok: false; message: string };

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
  /** The workspace's own signal: aborting it aborts every request this hook starts. */
  signal?: AbortSignal;
  /** True while the Authorities tab is open; the local checks run once when it opens. */
  active?: boolean;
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
  /** What this session made of each marked passage, by `authorityId#passageId`. */
  passageReads: ReadonlyMap<string, PassageRead>;
  viewer: { authorityId: string | null; status: ViewerStatus; text: string | null };
  search(query: string, page: number): Promise<CallResult<IkSearchResponse>>;
  addHit(hit: IkSearchHit): Promise<void>;
  addLink(url: string): Promise<{ ok: boolean; message: string }>;
  removeAuthority(authorityId: string): void;
  open(authorityId: string): void;
  closeViewer(): void;
  mark(authorityId: string, start: number, end: number): void;
  removePassage(authorityId: string, passageId: string): void;
  passageText(key: string): string | null;
  hasLocatableText(key: string): boolean;
  /** The text of a marked passage, by its own ids: what a first draft sends as its authority passages. */
  passageFor(authorityId: string, passageId: string): string | null;
  onConfirm(key: string): void;
  onRecheck(key: string): void;
  runChecksNow(): Promise<void>;
  checkSupport(key: string): Promise<void>;
  checkAll(): Promise<void>;
  supportPreview(key: string): SupportPreview;
}

const LINK_FAILED = 'That link is not an Indian Kanoon judgment';
const DOC_FAILED = 'Lookup failed';
const LOOKUP_FAILED = 'Lookup failed';
const NOT_FOUND = 'That judgment was not found';
const CHECKS_FAILED = 'The citation check could not be run. Try again.';
const PREVIEW_FAILED = 'The app could not prepare this claim to send.';

/** One document this session holds. `text` is null when the service does not allow it to be kept. */
interface HeldDoc {
  text: string | null;
  permissions: DocPermissions;
}

/** A read of one marked passage. */
type PassageReadResult = { status: PassageRead; text: string | null };

/** Everything a result belongs to: one paragraph, one revision, one judgment, one passage. */
const printOf = async (o: { paragraphId: string; revisionKey: string; ikDocId: string; paragraphText: string;
  proposition: string; passageText: string | null; storedPassageHash: string }): Promise<string> => {
  const passageHash = o.passageText === null ? o.storedPassageHash : await sha256Hex(contextText(o.passageText));
  return [o.paragraphId, o.revisionKey, o.ikDocId, await sha256Hex(contextText(o.paragraphText)),
    await sha256Hex(contextText(o.proposition)), passageHash].join('|');
};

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

  const [attribution, setAttribution] = useState<IkAttribution | null>(null);
  const [checks, setChecks] = useState<CitationCheck[]>([]);
  const [checkPrints, setCheckPrints] = useState<ReadonlyMap<string, string>>(new Map());
  const [checksBusy, setChecksBusy] = useState(false);
  const [supportBusy, setSupportBusy] = useState(false);
  const [checksError, setChecksError] = useState<string | null>(null);
  const [viewer, setViewer] = useState<Authorities['viewer']>({ authorityId: null, status: 'loading', text: null });
  const [passageTexts, setPassageTexts] = useState<Record<string, string>>({});
  const [passageReads, setPassageReads] = useState<Record<string, PassageRead>>({});
  const [passagesLoaded, setPassagesLoaded] = useState(false);
  const [currentPrints, setCurrentPrints] = useState<ReadonlyMap<string, string>>(new Map());
  // Documents fetched this session. A document the service does not allow to be kept is never
  // stored here: only the marked slices and the open view hold its text.
  const docs = useRef<Map<string, HeldDoc>>(new Map());
  const fetching = useRef<Set<string>>(new Set());
  const passageRef = useRef<Record<string, string>>({});
  const readsRef = useRef<Record<string, PassageRead>>({});
  const inFlight = useRef<Set<string>>(new Set());

  // One controller for everything this hook starts: its own, aborted on unmount and on the
  // workspace's signal, so no result lands after the workspace is gone.
  const controller = useRef<AbortController>(new AbortController());
  useEffect(() => {
    const own = controller.current;
    return () => { own.abort(); };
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
  const occurrences = useMemo(() => core.citeOccurrences(allParagraphs(matter)), [core, matter]);

  const map = useMemo(() => core.buildMaskMapFromParties(matter.parties), [core, matter.parties]);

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
   * The text of a stored passage, read against its digest. Three states, never two: a slice
   * that is there with another digest is 'changed'; a judgment that cannot be read is
   * 'unreadable'. A document the terms do not allow to be kept is read once for its slices.
   */
  const readPassage = useCallback(async (entry: AuthorityEntry, passage: AuthorityPassage): Promise<PassageReadResult> => {
    const docId = entry.authority.ikDocId;
    let text: string | null = docs.current.get(docId)?.text ?? null;
    if (text === null) {
      if (stopped()) return { status: 'unreadable', text: null };
      if (fetching.current.has(docId)) return { status: 'unreadable', text: null };
      fetching.current.add(docId);
      try {
        const built = build('doc', { docId }, map);
        if (!built.ok) return { status: 'unreadable', text: null };
        const result = await ik.doc(built.body);
        if (stopped()) return { status: 'unreadable', text: null };
        refreshMe?.();
        if (!result.ok || !result.data.found) return { status: 'unreadable', text: null };
        setAttribution(result.data.attribution);
        const permissions = permissionsOf(result.data.permissions);
        if (permissions.allowSessionCache) {
          cache.set(docId, { meta: envelope(result.data.meta, permissions), text: result.data.text });
          docs.current.set(docId, { text: result.data.text, permissions });
        } else {
          // No permission to keep it: nothing is stored, not the cache and not this session's map.
          docs.current.set(docId, { text: null, permissions });
        }
        text = result.data.text;
      } catch {
        return { status: 'unreadable', text: null };
      } finally {
        fetching.current.delete(docId);
      }
    }
    if (passage.start < 0 || passage.end > text.length || passage.start >= passage.end) {
      return { status: 'changed', text: null };
    }
    const slice = text.slice(passage.start, passage.end);
    if ((await sha256Hex(contextText(slice))) !== passage.sha256) return { status: 'changed', text: slice };
    return { status: 'available', text: slice };
  }, [build, ik, cache, map, refreshMe, stopped]);

  /** Fill the memory of passage texts for every stored mark it can read. */
  useEffect(() => {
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
      setPassagesLoaded(true);
      setPassageReads((current) => ({ ...current, ...reads }));
      setPassageTexts((current) => {
        const merged = { ...current, ...found };
        return Object.keys(merged).length === Object.keys(current).length ? current : merged;
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [entries, readPassage, stopped]);

  const currentPassageText = useCallback((authorityId: string, passageId: string): string | null =>
    passageRef.current[`${authorityId}#${passageId}`] ?? passageTexts[`${authorityId}#${passageId}`] ?? null, [passageTexts]);

  // The fingerprint a confirmation has to match right now: the occurrence's ids and the three
  // hashes over the current paragraph, proposition and passage text. A changed passage is hashed
  // as it is now, so the confirmation lapses; the stored digest stands in only when the passage
  // could not be read at all, because a service error is not a change.
  const [fingerprints, setFingerprints] = useState<Map<string, ConfirmationFingerprint>>(new Map());

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const paragraphs = new Map(allParagraphs(matter).map((paragraph) => [paragraph.id, paragraph]));
      const next = new Map<string, ConfirmationFingerprint>();
      for (const occurrence of occurrences) {
        const paragraph = paragraphs.get(occurrence.paragraphId);
        const entry = byId(occurrence.authorityId);
        if (paragraph === undefined || entry === undefined) continue;
        const check = checks.find((c) => c.occurrence.key === occurrence.key);
        // The hashed proposition follows the shared rule unchanged: a marker after the full stop is a
        // display and sending fallback only, so an existing confirmation is not lapsed by this piece.
        const proposition = check?.proposition ?? core.propositionFor(paragraph.text, occurrence.start);
        const passage = currentPassageText(occurrence.authorityId, occurrence.passageId);
        next.set(occurrence.key, {
          key: occurrence.key,
          passageId: occurrence.passageId,
          paragraphId: occurrence.paragraphId,
          authorityId: occurrence.authorityId,
          ikDocId: entry.authority.ikDocId,
          paragraphHash: await sha256Hex(contextText(paragraph.text)),
          propositionHash: await sha256Hex(contextText(proposition)),
          passageHash: passage === null
            ? (matter.confirmations.find((entry) => entry.key === occurrence.key)?.passageHash ?? '')
            : await sha256Hex(contextText(passage)),
        });
      }
      if (!cancelled) setFingerprints(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [matter, occurrences, byId, checks, currentPassageText, core]);

  // The print every result is bound to, over the CURRENT body: after a change to the paragraph,
  // the revision, the judgment or the passage, an older result is simply not shown.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const paragraphs = new Map(allParagraphs(matter).map((paragraph) => [paragraph.id, paragraph]));
      const next = new Map<string, string>();
      for (const occurrence of occurrences) {
        const paragraph = paragraphs.get(occurrence.paragraphId);
        const entry = byId(occurrence.authorityId);
        if (paragraph === undefined || entry === undefined) continue;
        next.set(occurrence.key, await printOf({
          paragraphId: paragraph.id,
          revisionKey: revisionKeyOf(matter, paragraph.id),
          ikDocId: entry.authority.ikDocId,
          paragraphText: paragraph.text,
          proposition: core.propositionFor(paragraph.text, occurrence.start),
          passageText: currentPassageText(occurrence.authorityId, occurrence.passageId),
          storedPassageHash: matter.confirmations.find((c) => c.key === occurrence.key)?.passageHash ?? '',
        }));
      }
      if (!cancelled) setCurrentPrints(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [matter, occurrences, byId, currentPassageText, core]);

  const states = useMemo(() => {
    const out = new Map<string, ConfirmationState>();
    for (const occurrence of occurrences) {
      const stored = matter.confirmations.find((entry) => entry.key === occurrence.key);
      const current = fingerprints.get(occurrence.key);
      out.set(occurrence.key, current === undefined ? (stored === undefined ? 'missing' : 'lapsed')
        : core.identityFromMeta === undefined ? 'missing'
        : confirmationStateOf(stored, current));
    }
    return out;
  }, [occurrences, matter.confirmations, fingerprints, core]);

  const unlistedRemaining = useMemo(() => {
    const known = new Set(entries.map((entry) => entry.authority.id));
    const markers = occurrences.filter((occurrence) => !known.has(occurrence.authorityId)).length;
    // A listed citation without a marker counts too: nobody can confirm it, so it may not pass unseen.
    const listed = entries.map((entry) => entry.authority);
    const plain = allParagraphs(matter).reduce(
      (sum, paragraph) => sum + stripUnlisted(paragraph.text, listed, matter.earlierProceedingRefs).blocking, 0);
    return markers + plain;
  }, [occurrences, entries, matter]);

  /** The read state of the passage a key points at, from this session. */
  const readStateOf = useCallback((key: string): PassageRead => {
    const found = passageOf(key);
    if (found === null) return 'unreadable';
    return readsRef.current[`${found.entry.authority.id}#${found.passage.id}`] ?? 'unreadable';
  }, [passageOf]);

  // One row per occurrence, whether or not the checks have run yet: the gate covers every source
  // occurrence and the advocate can confirm before a recheck. A row without a result says so in
  // its three result cells. A result that belongs to another paragraph, revision, judgment or
  // passage is not shown at all.
  const displayChecks = useMemo(() => {
    const paragraphs = new Map(allParagraphs(matter).map((paragraph) => [paragraph.id, paragraph]));
    return occurrences.map((occurrence): CitationCheck => {
      const found = checks.find((entry) => entry.occurrence.key === occurrence.key);
      if (found !== undefined && checkPrints.get(occurrence.key) === currentPrints.get(occurrence.key)) return found;
      const paragraph = paragraphs.get(occurrence.paragraphId);
      return {
        occurrence,
        proposition: paragraph === undefined ? '' : propositionAt(paragraph.text, occurrence.start, core.propositionFor),
        identity: 'not_checked',
        quotation: 'not_checked',
        support: 'not_checked',
        laterTreatment: 'not_checked',
        differingFields: [],
        firstDifferenceAt: null,
        supportReason: null,
        supportOutcome: 'not_run',
        passageStatus: readStateOf(occurrence.key) === 'unreadable' ? 'lookup_failed' : 'available',
      };
    });
  }, [occurrences, checks, checkPrints, currentPrints, matter, core, readStateOf]);

  const gate = useMemo(() => downloadGate(displayChecks, states, unlistedRemaining, occurrences),
    [displayChecks, states, unlistedRemaining, occurrences]);

  const search = useCallback(async (query: string, page: number): Promise<CallResult<IkSearchResponse>> => {
    const built = build('search', { query, page }, map);
    if (!built.ok) {
      return { ok: false, status: 0, code: built.code, message: built.message, retryable: false };
    }
    if (stopped()) {
      return { ok: false, status: 0, code: 'network', message: 'The search could not be made. Try again.', retryable: true };
    }
    try {
      const result = await ik.search(built.body);
      refreshMe?.();
      if (stopped()) {
        return { ok: false, status: 0, code: 'network', message: 'The search could not be made. Try again.', retryable: true };
      }
      if (result.ok) setAttribution(result.data.attribution);
      // A service error reads as a failed lookup, never as "not found".
      if (!result.ok && (result.status === 502 || result.code === 'upstream_error' || result.code === 'upstream_unavailable')) {
        return { ...result, message: LOOKUP_FAILED };
      }
      return result;
    } catch {
      return { ok: false, status: 0, code: 'network', message: 'The search could not be made. Try again.', retryable: true };
    }
  }, [build, ik, map, refreshMe, stopped]);

  const addHit = useCallback(async (hit: IkSearchHit): Promise<void> => {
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
    const entry: AuthorityEntry = { authority, source: 'search', addedAt: at, identity: 'pending', passages: [] };
    editWith((current) => ({ ...current, authorities: [...current.authorities, entry] }));
  }, [now, newId, editWith]);

  const addLink = useCallback(async (url: string): Promise<{ ok: boolean; message: string }> => {
    const parsed = parseIndianKanoonUrl(url);
    if (parsed === null) return { ok: false, message: LINK_FAILED };
    const built = build('meta', { docId: parsed.docId }, map);
    if (!built.ok) return { ok: false, message: built.message };
    if (stopped()) return { ok: false, message: DOC_FAILED };
    let result;
    try {
      result = await ik.meta(built.body);
    } catch {
      return { ok: false, message: DOC_FAILED };
    }
    if (stopped()) return { ok: false, message: DOC_FAILED };
    refreshMe?.();
    if (!result.ok) return { ok: false, message: result.status === 502 ? DOC_FAILED : result.message };
    if (!result.data.found) return { ok: false, message: NOT_FOUND };
    const meta = result.data.meta;
    const at = now();
    const authority: Authority = {
      id: newId(),
      ikDocId: meta.docId,
      title: meta.title,
      citation: meta.citations[0] ?? '',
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
    editWith((current) => ({ ...current, authorities: [...current.authorities, entry] }));
    return { ok: true, message: meta.title };
  }, [build, ik, map, now, newId, core, editWith, refreshMe, stopped]);

  const removeAuthority = useCallback((authorityId: string): void => {
    editWith((current) => ({
      ...current,
      authorities: current.authorities.filter((entry) => entry.authority.id !== authorityId),
      confirmations: current.confirmations.filter((entry) => entry.authorityId !== authorityId),
    }));
  }, [editWith]);

  const open = useCallback((authorityId: string): void => {
    const entry = byId(authorityId);
    if (entry === undefined) return;
    const docId = entry.authority.ikDocId;
    const held = docs.current.get(docId)?.text ?? cache.get(docId)?.text;
    if (held !== undefined && held !== null) {
      setViewer({ authorityId, status: 'ready', text: held });
      return;
    }
    setViewer({ authorityId, status: 'loading', text: null });
    void (async () => {
      const built = build('doc', { docId }, map);
      if (!built.ok) {
        setViewer({ authorityId, status: 'lookup_failed', text: null });
        return;
      }
      if (stopped()) return;
      try {
        const result = await ik.doc(built.body);
        if (stopped()) return;
        refreshMe?.();
        if (!result.ok) {
          setViewer({ authorityId, status: 'lookup_failed', text: null });
          return;
        }
        if (!result.data.found) {
          setViewer({ authorityId, status: 'not_found', text: null });
          return;
        }
        setAttribution(result.data.attribution);
        const permissions = permissionsOf(result.data.permissions);
        if (permissions.allowSessionCache) {
          cache.set(docId, { meta: envelope(result.data.meta, permissions), text: result.data.text });
          docs.current.set(docId, { text: result.data.text, permissions });
        } else {
          // The opened view is the only place this text lives.
          docs.current.set(docId, { text: null, permissions });
        }
        setViewer({ authorityId, status: 'ready', text: result.data.text });
      } catch {
        if (!stopped()) setViewer({ authorityId, status: 'lookup_failed', text: null });
      }
    })();
  }, [byId, build, ik, cache, map, refreshMe, stopped]);

  const closeViewer = useCallback((): void => setViewer({ authorityId: null, status: 'loading', text: null }), []);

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
        authorities: current.authorities.map((entry) => entry.authority.id !== authorityId ? entry : {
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

  const passageText = useCallback((key: string): string | null => {
    const found = passageOf(key);
    if (found === null) return null;
    return currentPassageText(found.entry.authority.id, found.passage.id);
  }, [passageOf, currentPassageText]);

  const hasLocatableText = useCallback((key: string): boolean =>
    passageText(key) !== null && readStateOf(key) !== 'unreadable', [passageText, readStateOf]);

  const passageFor = useCallback((authorityId: string, passageId: string): string | null =>
    currentPassageText(authorityId, passageId), [currentPassageText]);

  // A confirmation stores confirmedAt, the ids and the three hashes, taken from the text as it is
  // now: the paragraph, the sentence that states the proposition, and the passage it points at.
  // A changed passage is confirmed as it is now, so the new hashes stand.
  const onConfirm = useCallback((key: string): void => {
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
  }, [passageOf, matter, core, now, editWith, readPassage, occurrenceParagraph, occurrenceStart, stopped]);

  /**
   * One run of the checks. The rows it returns belong to the body they were computed from, so
   * the fingerprints are taken from that body: a later change to the paragraph, the revision,
   * the judgment or the passage stops the result from being shown.
   */
  const run = useCallback(async (only: readonly string[] | undefined, support: boolean): Promise<void> => {
    const slot = only === undefined ? '*' : only[0] ?? '*';
    if (inFlight.current.has(slot) || stopped()) return;
    inFlight.current.add(slot);
    setChecksError(null);
    try {
      const snapshot = matter;
      const rows = await runChecksFn({ matterId, matter: snapshot, only, support },
        { ik, cache, model, build, core, now, signal });
      if (stopped()) return;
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
      setCheckPrints((current) => {
        const merged = new Map(current);
        for (const [key, print] of next) merged.set(key, print);
        return merged;
      });
      setChecks((current) => [...current.filter((row) => !rows.some((fresh) => fresh.occurrence.key === row.occurrence.key)), ...rows]);
    } catch {
      if (!stopped()) setChecksError(CHECKS_FAILED);
    } finally {
      inFlight.current.delete(slot);
    }
  }, [runChecksFn, matterId, matter, ik, cache, model, build, core, now, signal, refreshMe, entries, currentPassageText, stopped]);

  /** The tab's own checks: local only, no paid call. */
  const runChecksNow = useCallback(async (): Promise<void> => {
    setChecksBusy(true);
    try {
      await run(undefined, false);
    } finally {
      if (!stopped()) setChecksBusy(false);
    }
  }, [run, stopped]);

  const checkSupport = useCallback(async (key: string): Promise<void> => {
    setSupportBusy(true);
    setChecksBusy(true);
    try {
      await run([key], true);
    } finally {
      if (!stopped()) { setSupportBusy(false); setChecksBusy(false); }
    }
  }, [run, stopped]);

  const checkAll = useCallback(async (): Promise<void> => {
    setSupportBusy(true);
    setChecksBusy(true);
    try {
      await run(occurrences.map((occurrence) => occurrence.key), true);
    } finally {
      if (!stopped()) { setSupportBusy(false); setChecksBusy(false); }
    }
  }, [run, occurrences, stopped]);

  // Opening the tab runs the local checks once; nothing paid is started here.
  const autoRan = useRef(false);
  useEffect(() => {
    // After the passage texts are in memory, so the checks reuse them instead of fetching again.
    if (o.active !== true || !passagesLoaded || autoRan.current) return;
    autoRan.current = true;
    void runChecksNow();
  }, [o.active, passagesLoaded, runChecksNow]);

  /** The exact masked body a support check would send for this occurrence. */
  const supportPreview = useCallback((key: string): SupportPreview => {
    const found = passageOf(key);
    if (found === null) return { ok: false, message: PREVIEW_FAILED };
    const paragraph = allParagraphs(matter).find((entry) => entry.id === occurrenceParagraph(key));
    const passage = passageText(key);
    if (paragraph === undefined || passage === null) return { ok: false, message: PREVIEW_FAILED };
    const request: SupportCheckRequest = { task: 'support_check', matterId,
      requestId: `preview-${occurrenceStart(key)}`, proposition: propositionAt(paragraph.text, occurrenceStart(key), core.propositionFor),
      passage };
    const body = build('model', request, map);
    return body.ok ? { ok: true, text: body.body.json } : { ok: false, message: body.message };
  }, [passageOf, matter, matterId, occurrenceParagraph, occurrenceStart, passageText, core, build, map]);

  const onRecheck = useCallback((key: string): void => {
    void checkSupport(key);
  }, [checkSupport]);

  const reads = useMemo(() => new Map(Object.entries(passageReads)), [passageReads]);

  return {
    entries,
    attribution,
    checks: displayChecks,
    checksBusy,
    supportBusy,
    checksError,
    occurrences,
    passagesLoaded,
    states,
    gate,
    passageReads: reads,
    viewer,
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
    onConfirm,
    onRecheck,
    runChecksNow,
    checkSupport,
    checkAll,
    supportPreview,
  };
};

const FINGERPRINT_FIELDS = ['key', 'passageId', 'paragraphId', 'authorityId', 'ikDocId', 'paragraphHash',
  'propositionHash', 'passageHash'] as const;

/** Local copy of the contract rule, so the hook reads it without another module's state. */
const confirmationStateOf = (stored: CitationConfirmation | undefined, current: ConfirmationFingerprint): ConfirmationState => {
  if (stored === undefined) return 'missing';
  for (const field of FINGERPRINT_FIELDS) {
    if (stored[field] !== current[field]) return 'lapsed';
  }
  return 'current';
};

export type { CitationStatus, IsoDate };
