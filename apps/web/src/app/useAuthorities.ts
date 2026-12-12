// The Authorities tab: search, the viewer, the passage marks, the citation check and
// the download gate. Judgment text is held in the memory-only cache and never in the
// matter; an entry stores only metadata, offsets and a SHA-256 per passage.
// A passage is fetched once per session and kept in memory, so running a section does
// not go back to the service for text it already holds. A confirmation stores
// confirmedAt, the ids and the three hashes; it lapses when any of them no longer
// matches, and it stays current when the missing text is fetched again unchanged.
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
import { parseIndianKanoonUrl } from '@arzi/core/citations';
import { contextText, sha256Hex } from '@arzi/core/checks';
import type { IkAttribution, IkSearchHit, IkSearchResponse } from '@arzi/core/api';
import type {
  BuildOutgoing,
  CallResult,
  ChecksCore,
  IkClient,
  JudgmentCache,
  ModelClient,
  RunChecks,
} from '../contract';
import { allParagraphs } from './matterBody';

export type ViewerStatus = 'loading' | 'ready' | 'lookup_failed' | 'not_found' | 'not_permitted';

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
}

export interface Authorities {
  entries: AuthorityEntry[];
  attribution: IkAttribution | null;
  checks: CitationCheck[];
  checksBusy: boolean;
  checksError: string | null;
  occurrences: CiteOccurrence[];
  /** True once every stored passage this session can read has been fetched. */
  passagesLoaded: boolean;
  states: ReadonlyMap<string, ConfirmationState>;
  gate: DownloadGate;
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
  onConfirm(key: string): void;
  onRecheck(key: string): void;
  runChecksNow(): Promise<void>;
}

const LINK_FAILED = 'That link is not an Indian Kanoon judgment';
const DOC_FAILED = 'Lookup failed';
const LOOKUP_FAILED = 'Lookup failed';
const NOT_FOUND = 'That judgment was not found';

export const useAuthorities = (o: AuthoritiesOptions): Authorities => {
  const { matterId, matter, ik, model, build, core, runChecksFn, cache, now, newId, editWith, refreshMe } = o;

  const [attribution, setAttribution] = useState<IkAttribution | null>(null);
  const [checks, setChecks] = useState<CitationCheck[]>([]);
  const [checksBusy, setChecksBusy] = useState(false);
  const [checksError, setChecksError] = useState<string | null>(null);
  const [viewer, setViewer] = useState<Authorities['viewer']>({ authorityId: null, status: 'loading', text: null });
  const [passageTexts, setPassageTexts] = useState<Record<string, string>>({});
  const [passagesLoaded, setPassagesLoaded] = useState(false);
  // Documents fetched this session. Memory only: the cache owns judgment text.
  const docs = useRef<Map<string, string>>(new Map());
  const fetching = useRef<Set<string>>(new Set());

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

  /** The text of a stored passage: read from the fetched document and checked against its digest. */
  const textOf = useCallback(async (entry: AuthorityEntry, passage: AuthorityPassage): Promise<string | null> => {
    const docId = entry.authority.ikDocId;
    let text = docs.current.get(docId);
    if (text === undefined) {
      const key = `${entry.authority.id}#${passage.id}`;
      if (fetching.current.has(docId)) return null;
      fetching.current.add(docId);
      const built = build('doc', { docId }, map);
      if (!built.ok) {
        fetching.current.delete(docId);
        return null;
      }
      try {
        const result = await ik.doc(built.body);
        refreshMe?.();
        if (!result.ok || !result.data.found) {
          fetching.current.delete(docId);
          return null;
        }
        setAttribution(result.data.attribution);
        text = result.data.text;
        docs.current.set(docId, text);
        cache.set(docId, { meta: result.data.meta, text });
      } catch {
        fetching.current.delete(docId);
        return null;
      }
      fetching.current.delete(docId);
      void key;
    }
    const slice = text.slice(passage.start, passage.end);
    // A changed document breaks the digest: the passage is not locatable any more.
    if ((await sha256Hex(contextText(slice))) !== passage.sha256) return null;
    return slice;
  }, [build, ik, cache, map, refreshMe]);

  /** Fill the memory of passage texts for every stored mark it can read. */
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const found: Record<string, string> = {};
      for (const entry of entries) {
        for (const passage of entry.passages) {
          const key = `${entry.authority.id}#${passage.id}`;
          if (passageTexts[key] !== undefined) {
            found[key] = passageTexts[key];
            continue;
          }
          const text = await textOf(entry, passage);
          if (text !== null) found[key] = text;
        }
      }
      if (cancelled) return;
      setPassagesLoaded(true);
      setPassageTexts((current) => {
        const merged = { ...current, ...found };
        return Object.keys(merged).length === Object.keys(current).length ? current : merged;
      });
    })();
    return () => {
      cancelled = true;
    };
    // The entries are the matter's own array: a change to it is a new array.
  }, [entries, textOf, passageTexts]);

  const currentPassageText = useCallback((authorityId: string, passageId: string): string | null =>
    passageTexts[`${authorityId}#${passageId}`] ?? null, [passageTexts]);

  // The fingerprint a confirmation has to match right now: the occurrence's ids and the three
  // hashes over the current paragraph, proposition and passage text.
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
          // Until the text is fetched the stored digest stands in, so a confirmation neither
          // lapses nor is called current on a guess: a service error is not a change.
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

  const unlistedRemaining = useMemo(() => occurrences.filter((occurrence) =>
    !entries.some((entry) => entry.authority.id === occurrence.authorityId)).length, [occurrences, entries]);

  // One row per occurrence, whether or not the checks have run yet: the gate covers every source
  // occurrence and the advocate can confirm before a recheck. A row without a result says so in
  // its three result cells.
  const displayChecks = useMemo(() => {
    const paragraphs = new Map(allParagraphs(matter).map((paragraph) => [paragraph.id, paragraph]));
    return occurrences.map((occurrence): CitationCheck => {
      const found = checks.find((entry) => entry.occurrence.key === occurrence.key);
      if (found !== undefined) return found;
      const paragraph = paragraphs.get(occurrence.paragraphId);
      return {
        occurrence,
        proposition: paragraph === undefined ? '' : core.propositionFor(paragraph.text, occurrence.start),
        identity: 'not_checked',
        quotation: 'not_checked',
        support: 'not_checked',
        laterTreatment: 'not_checked',
        differingFields: [],
        firstDifferenceAt: null,
        supportReason: null,
        supportOutcome: 'not_run',
        passageStatus: 'available',
      };
    });
  }, [occurrences, checks, matter, core]);

  const gate = useMemo(() => downloadGateOf(checks, states, unlistedRemaining, occurrences),
    [checks, states, unlistedRemaining, occurrences]);

  const search = useCallback(async (query: string, page: number): Promise<CallResult<IkSearchResponse>> => {
    const built = build('search', { query, page }, map);
    if (!built.ok) {
      return { ok: false, status: 0, code: built.code, message: built.message, retryable: false };
    }
    try {
      const result = await ik.search(built.body);
      refreshMe?.();
      if (result.ok) setAttribution(result.data.attribution);
      // A service error reads as a failed lookup, never as "not found".
      if (!result.ok && (result.status === 502 || result.code === 'upstream_error' || result.code === 'upstream_unavailable')) {
        return { ...result, message: LOOKUP_FAILED };
      }
      return result;
    } catch {
      return { ok: false, status: 0, code: 'network', message: 'The search could not be made. Try again.', retryable: true };
    }
  }, [build, ik, map, refreshMe]);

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
    let result;
    try {
      result = await ik.meta(built.body);
    } catch {
      return { ok: false, message: DOC_FAILED };
    }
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
  }, [build, ik, map, now, newId, core, editWith, refreshMe]);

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
    const held = docs.current.get(docId) ?? cache.get(docId)?.text;
    if (held !== undefined) {
      docs.current.set(docId, held);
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
      try {
        const result = await ik.doc(built.body);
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
        docs.current.set(docId, result.data.text);
        cache.set(docId, { meta: result.data.meta, text: result.data.text });
        setViewer({ authorityId, status: 'ready', text: result.data.text });
      } catch {
        setViewer({ authorityId, status: 'lookup_failed', text: null });
      }
    })();
  }, [byId, build, ik, cache, map, refreshMe]);

  const closeViewer = useCallback((): void => setViewer({ authorityId: null, status: 'loading', text: null }), []);

  const mark = useCallback((authorityId: string, start: number, end: number): void => {
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start) return;
    const docId = byId(authorityId)?.authority.ikDocId;
    if (docId === undefined) return;
    const text = docs.current.get(docId);
    if (text === undefined || end > text.length) return;
    const slice = text.slice(start, end);
    const id = newId();
    void sha256Hex(contextText(slice)).then((sha256) => {
      editWith((current) => ({
        ...current,
        authorities: current.authorities.map((entry) => entry.authority.id !== authorityId ? entry : {
          ...entry,
          passages: [...entry.passages, { id, start, end, sha256 }],
        }),
      }));
    });
  }, [byId, newId, editWith]);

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
    return passageTexts[`${found.entry.authority.id}#${found.passage.id}`] ?? null;
  }, [passageOf, passageTexts]);

  const hasLocatableText = useCallback((key: string): boolean => passageText(key) !== null, [passageText]);

  // A confirmation stores confirmedAt, the ids and the three hashes, taken from the text as it is
  // now: the paragraph, the sentence that states the proposition, and the passage it points at.
  const onConfirm = useCallback((key: string): void => {
    void (async () => {
      const found = passageOf(key);
      if (found === null) return;
      const paragraph = allParagraphs(matter).find((entry) => entry.id === occurrenceParagraph(key));
      if (paragraph === undefined) return;
      const passage = await textOf(found.entry, found.passage);
      if (passage === null) return;
      const check = checks.find((entry) => entry.occurrence.key === key);
      const proposition = check?.proposition ?? core.propositionFor(paragraph.text, occurrenceStart(key));
      const confirmation: CitationConfirmation = {
        key,
        passageId: found.passage.id,
        paragraphId: paragraph.id,
        authorityId: found.entry.authority.id,
        ikDocId: found.entry.authority.ikDocId,
        confirmedAt: now(),
        paragraphHash: await sha256Hex(contextText(paragraph.text)),
        propositionHash: await sha256Hex(contextText(proposition)),
        passageHash: await sha256Hex(contextText(passage)),
      };
      editWith((current) => ({
        ...current,
        confirmations: [...current.confirmations.filter((entry) => entry.key !== key), confirmation],
      }));
    })();
  }, [passageOf, matter, checks, core, now, editWith, textOf, occurrenceParagraph, occurrenceStart]);

  const runChecksNow = useCallback(async (): Promise<void> => {
    setChecksBusy(true);
    setChecksError(null);
    try {
      const result = await runChecksFn({ matterId, matter }, { ik, cache, model, build, core, now });
      refreshMe?.();
      setChecks(result);
    } catch {
      setChecksError('The citation check could not be run. Try again.');
    }
    setChecksBusy(false);
  }, [runChecksFn, matterId, matter, ik, cache, model, build, core, now, refreshMe]);

  const onRecheck = useCallback((key: string): void => {
    void (async () => {
      const single = await runChecksFn({ matterId, matter }, { ik, cache, model, build, core, now });
      refreshMe?.();
      setChecks((current) => {
        const fresh = single.find((check) => check.occurrence.key === key);
        if (fresh === undefined) return current;
        return [...current.filter((check) => check.occurrence.key !== key), fresh];
      });
    })();
  }, [runChecksFn, matterId, matter, ik, cache, model, build, core, now, refreshMe]);

  return {
    entries,
    attribution,
    checks: displayChecks,
    checksBusy,
    checksError,
    occurrences,
    passagesLoaded,
    states,
    gate,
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
    onConfirm,
    onRecheck,
    runChecksNow,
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

/** The gate blocks on any occurrence that is not confirmed and current, even before the checks run. */
const downloadGateOf = (checks: CitationCheck[], states: ReadonlyMap<string, ConfirmationState>,
  unlistedRemaining: number, occurrences: CiteOccurrence[]): DownloadGate => {
  const blocking: DownloadGate['blocking'] = [];
  for (const occurrence of occurrences) {
    const state = states.get(occurrence.key);
    const check = checks.find((entry) => entry.occurrence.key === occurrence.key);
    if (state === undefined || state === 'missing') {
      blocking.push({ key: occurrence.key, reason: 'missing' });
      continue;
    }
    if (state === 'lapsed') {
      blocking.push({ key: occurrence.key, reason: 'lapsed' });
      continue;
    }
    if (check !== undefined && check.identity === 'not_found') {
      blocking.push({ key: occurrence.key, reason: 'not_found' });
      continue;
    }
    if (check !== undefined && (check.identity === 'lookup_failed' || check.passageStatus === 'lookup_failed')) {
      blocking.push({ key: occurrence.key, reason: 'lookup_failed' });
    }
  }
  return { allowed: blocking.length === 0 && unlistedRemaining === 0, blocking, unlisted: unlistedRemaining };
};

export type { CitationStatus, IsoDate };
