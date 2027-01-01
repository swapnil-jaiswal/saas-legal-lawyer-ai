// The three citation checks the advocate sees beside a marked passage: identity, quotation
// and support, one row per cite marker in the current paragraphs of the matter. Later
// treatment is never checked. Everything outside this file (the Indian Kanoon client, the
// judgment cache, the model client, the only body builder and the core functions) arrives
// in deps, so no request is made here; every body is made by the injected builder, which
// masks it before serialisation. Judgment text stays in memory: the cache belongs to the
// caller and nothing here writes to IndexedDB, localStorage or a backup.
//
// Two rules of this piece live here. A passage digest is taken over contextText(slice), the
// same text `mark` hashed, so a passage across a line break is not called changed. A passage
// the service does not allow to be cached or sent to the model is treated as not permitted:
// the document's permissions are read from the fetched reply and kept with the cached document.
// The text checked is the core's revisionInForce, never a search of this file's own, so the checks
// read exactly the revision the screen and the export gate read. A support answer counts only when
// it answers this task, for this request, and was not cut off. Every follow-on request waits for
// deps.signal: once the workspace has closed, nothing more is read or sent, and no result is written
// anywhere.

import type { IkDocMeta, SupportCheckRequest } from '@arzi/core/api';
import { scanAddedQuotations } from '@arzi/core/addedQuotations';
import type { AddedQuotationScan } from '@arzi/core/addedQuotations';
import {
  contextText, evaluateAddedQuotations, evaluateQuotations, indexDraftQuotations, quotationCandidates,
  quotationDoubtKey, looseQuotations, sameSentenceMarkers,
} from '@arzi/core/checks';
import type { DraftQuotationIndex } from '@arzi/core/checks';
import type { AuthorityEntry, CitationCheck, CiteOccurrence, QuotationCheck, SupportCheck } from '@arzi/core/citations';
import { translate } from '@arzi/core/i18n';
import { sharedWordKeepsOwnMark } from '@arzi/core/paperLayout';
import { s2CiteWords } from '@arzi/core/i18n-areas/s2cite';
import type * as M from '@arzi/core/matter';
import { revisionInForce } from '@arzi/core/sections';
import { unmaskDeep } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import type { RunChecks } from '../contract';
import { withRequestHidden } from '../drafting/docAnswerNames';
import { guardLinkedRequest, withLeaveSkip } from '../drafting/caseGuardRequest';
import { supportHeldTicket } from '../features/authorities/heldText';
import { envelope, permissionsOf, readEnvelope } from './docPermissions';
import type { DocPermissions } from './docPermissions';
import { supportFailureKey } from './supportFailure';

/** The run's input, with the advocate's ticks for held claims: the keys and the exact tickets they confirmed. */
type RunChecksInput = Parameters<RunChecks>[0] & { tickets?: Readonly<Record<string, string>> };
// The live body accessor is the hook's own: the register and the mask map at the moment of a send, not at the press.
type RunChecksDeps = Parameters<RunChecks>[1] & { liveMatter?: () => M.MatterBodyV1;
  /** Guards the texts of a support request with the case register names: the map to mask and check with, or null
   *  when nothing may be sent. Absent: the register map is built from the parties as before. */
  guardTexts?: (texts: readonly string[]) => MaskMap | null;
  /** Plain sentence shown as the row's reason while the linked case record cannot be read or is loading. */
  caseBlockedMessage?: string | null;
  /** The request already on its way for one judgment, if any: it is waited for, never made a second time beside it. */
  pendingDocument?(docId: string): Promise<unknown> | undefined };

/** How long a check waits for a request it did not make. One that never answers must not hold the checks for good. */
export const PENDING_WAIT_MS = 30_000;
const settledOr = (pending: Promise<unknown>, ms: number): Promise<void> => new Promise((resolve) => {
  const timer = setTimeout(resolve, ms);
  const done = (): void => { clearTimeout(timer); resolve(); };
  pending.then(done, done);
});

/** A claim or passage that still shows part of a name or a number is not sent until its exact tick covers it. */
export const CHANGED_SUPPORT_REASON = 'The names of the matter changed while this check was waiting, so support was not checked. Check support again.';
export const HELD_SUPPORT_REASON = 'Part of a party\'s name or a number is still visible in the claim or the passage, so support was not checked. Tick the box and check support again.';

/** What one judgment lookup gave back. Kept for the rest of the run, and in the session cache when it may be. */
type Loaded = { kind: 'found'; meta: IkDocMeta; text: string; permissions: DocPermissions }
  | { kind: 'not_found' } | { kind: 'failed' };
/** The same answer, shaped for identityFromMeta. */
type MetaAnswer = { kind: 'found'; meta: IkDocMeta } | { kind: 'not_found' } | { kind: 'failed' };
/** Where the marked passage stands: its text, or why it could not be read. */
type Located = { status: 'available'; text: string; permissions: DocPermissions }
  | { status: 'not_found' }
  | { status: 'lookup_failed' }
  | { status: 'changed' };

const NEVER_CHECKED = 'not_checked' as const;

/** No permission is reported as its own reason, never as a failed lookup. */
const NO_MODEL_PERMISSION = 'The service permissions do not allow sending this passage to the model, so support was not checked.';
const BODY_REFUSED = 'The claim could not be prepared to send, so support was not checked.';
const NAME_NOT_SAVED = 'A name from the case register could not be added to the hidden words of this paper, so nothing was sent. Try again.';
const CASE_BLOCKED = 'The register of this case could not be read, so support was not checked. Try again.';
const CHANGED_PASSAGE = 'The passage has changed since it was marked, so support was not checked.';
/** An answer that does not belong to this check, or that was cut off, leaves the row unchecked with a retry. */
const CUT_OFF_ANSWER = 'The answer was cut off before it was complete, so support was not checked. Check support again.';
const OTHER_ANSWER = 'The answer did not belong to this check, so support was not checked. Check support again.';
/** A word of the case is still open: this check and every later one of the run wait for the card. */
export const NAMES_FIRST_REASON = translate('en', 'case_names.answer_first');

/** The parties without what the case guard itself adds while a run goes: hiding more never changes what was seen. */
const partiesSeen = (parties: readonly M.Party[], before: readonly M.Party[]): string => {
  const known = new Set(before.map((party) => party.id));
  return JSON.stringify(parties
    .filter((party) => (party as { guard?: unknown }).guard !== true || known.has(party.id))
    .map((party) => ({ ...party, guard: undefined })));
};

/** The current revision of every section, in the order the matter holds its sections. */
const currentParagraphs = (matter: M.MatterBodyV1): M.Paragraph[] => {
  const paragraphs: M.Paragraph[] = [];
  for (const draft of Object.values(matter.sections)) {
    // The core's own selector, so a legacy draft that stores two revisions with the same number is read the
    // same way here as it is by the screen, the export gate and the printed document.
    const revision = revisionInForce(draft);
    if (revision) paragraphs.push(...revision.paragraphs);
  }
  return paragraphs;
};

/** The digest a passage was stored with, in hex. Null when the platform cannot compute one. */
const sha256Hex = async (text: string): Promise<string | null> => {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
};

const metaAnswer = (loaded: Loaded): MetaAnswer =>
  loaded.kind === 'found' ? { kind: 'found', meta: loaded.meta } : loaded.kind === 'not_found' ? { kind: 'not_found' } : { kind: 'failed' };

export const runChecks: RunChecks = (input, deps) => runChecksRun(input as RunChecksInput, deps);

const runChecksRun = async (input: RunChecksInput, deps: RunChecksDeps): Promise<CitationCheck[]> => {
  const stopped = (): boolean => deps.signal?.aborted === true;
  const paragraphs = currentParagraphs(input.matter);
  const occurrences = deps.core.citeOccurrences(paragraphs);
  if (occurrences.length === 0) return [];
  const only = input.only === undefined ? null : new Set(input.only);
  const wantSupport = input.support !== false;
  if (stopped()) return [];

  const map = deps.core.buildMaskMapFromParties(input.matter.parties, { sharedWordOwnToken: sharedWordKeepsOwnMark(input.matter) });
  const texts = new Map(paragraphs.map((p) => [p.id, p.text] as const));
  const markersByParagraph = new Map<string, CiteOccurrence[]>();
  for (const occurrence of occurrences) {
    const held = markersByParagraph.get(occurrence.paragraphId);
    if (held === undefined) markersByParagraph.set(occurrence.paragraphId, [occurrence]);
    else held.push(occurrence);
  }
  const quotationIndexes = new Map<string, DraftQuotationIndex>();
  const quotationIndexFor = (paragraphId: string): DraftQuotationIndex => {
    const held = quotationIndexes.get(paragraphId);
    if (held !== undefined) return held;
    const built = indexDraftQuotations(texts.get(paragraphId) ?? '');
    quotationIndexes.set(paragraphId, built);
    return built;
  };
  const addedScans = new Map<string, AddedQuotationScan>();
  const addedScanFor = (paragraphId: string, text: string): AddedQuotationScan => {
    const held = addedScans.get(paragraphId);
    if (held !== undefined) return held;
    const built = scanAddedQuotations(text);
    addedScans.set(paragraphId, built);
    return built;
  };
  const entries = new Map(input.matter.authorities.map((e) => [e.authority.id, e] as const));
  const loaded = new Map<string, Loaded>();
  const locatedBy = new Map<string, Located>();
  const stamp = deps.now();
  const rows: CitationCheck[] = [];
  let heldForNames = false;

  /** One meta and one document request per judgment in a run, and none for a cached one. */
  const fetchDocument = async (docId: string): Promise<Loaded> => {
    if (stopped()) return { kind: 'failed' };
    const metaBody = deps.build('meta', { docId }, map);
    if (!metaBody.ok) return { kind: 'failed' };
    const meta = await deps.ik.meta(metaBody.body);
    if (stopped()) return { kind: 'failed' };
    if (!meta.ok) return { kind: 'failed' };
    if (!meta.data.found) return { kind: 'not_found' };
    const docBody = deps.build('doc', { docId }, map);
    if (!docBody.ok) return { kind: 'failed' };
    const doc = await deps.ik.doc(docBody.body);
    if (stopped()) return { kind: 'failed' };
    if (!doc.ok) return { kind: 'failed' };
    if (!doc.data.found) return { kind: 'not_found' };
    // Permissions belong to the document, and a missing one means no.
    const permissions = permissionsOf(doc.data.permissions);
    // Only a document that was really read, and may be kept, is cached; a miss or a failure is looked up again.
    if (permissions.allowSessionCache) {
      deps.cache.set(docId, { meta: envelope(doc.data.meta, permissions), text: doc.data.text });
    }
    return { kind: 'found', meta: doc.data.meta, text: doc.data.text, permissions };
  };

  const load = async (docId: string): Promise<Loaded> => {
    const known = loaded.get(docId);
    if (known) return known;
    const pending = deps.pendingDocument?.(docId);
    if (pending !== undefined) await settledOr(pending, PENDING_WAIT_MS);
    const cached = deps.cache.get(docId);
    if (cached) {
      const held = readEnvelope(cached.meta);
      return { kind: 'found', meta: held.meta as IkDocMeta, text: cached.text, permissions: held.permissions };
    }
    const result = await fetchDocument(docId);
    loaded.set(docId, result);
    return result;
  };

  /**
   * The marked passage of the stored entry. A failed lookup stays a lookup failure: it is
   * never reported as a missing judgment and never as a changed or differing passage. A slice
   * whose digest no longer matches is a change of its own, never a failed read.
   */
  const locate = async (entry: AuthorityEntry, marker: CiteOccurrence, doc: Loaded): Promise<Located> => {
    if (doc.kind === 'failed') return { status: 'lookup_failed' };
    if (doc.kind === 'not_found') return { status: 'not_found' };
    const stored = entry.passages.find((p) => p.id === marker.passageId);
    if (!stored) return { status: 'not_found' };
    if (stored.start < 0 || stored.end > doc.text.length || stored.start >= stored.end) return { status: 'changed' };
    const text = doc.text.slice(stored.start, stored.end);
    const digest = await sha256Hex(contextText(text));
    // Without a digest from the platform the stored offsets alone decide; nothing is called
    // changed on a guess.
    if (digest !== null && digest !== stored.sha256) return { status: 'changed' };
    return { status: 'available', text, permissions: doc.permissions };
  };

  // The marked passages of the sentence a marker belongs to, or null for one that could not be read: a quotation
  // matches the sentence when it matches any of them, and a difference is definite only when all could be read.
  const passageSources = async (marker: CiteOccurrence, quoteIndex: DraftQuotationIndex): Promise<{ texts: (string | null)[]; ids: string[] }> => {
    const here = markersByParagraph.get(marker.paragraphId) ?? [marker];
    const texts: (string | null)[] = [];
    const ids: string[] = [];
    const seen = new Set<string>();
    for (const other of sameSentenceMarkers(quoteIndex, here, marker)) {
      const otherEntry = entries.get(other.authorityId);
      if (!otherEntry) continue;
      const inside = `${other.authorityId}#${other.passageId}`;
      if (seen.has(inside)) continue;
      seen.add(inside);
      ids.push(inside);
      const cached = locatedBy.get(other.key);
      if (cached !== undefined) { texts.push(cached.status === 'available' ? cached.text : null); continue; }
      const otherDoc = await load(otherEntry.authority.ikDocId);
      if (stopped()) return { texts, ids };
      const where = await locate(otherEntry, other, otherDoc);
      if (stopped()) return { texts, ids };
      texts.push(where.status === 'available' ? where.text : null);
    }
    return { texts, ids };
  };

  for (let index = 0; index < occurrences.length; index += 1) {
    const marker = occurrences[index];
    if (!marker) continue;
    if (only !== null && !only.has(marker.key)) continue;
    if (stopped()) return rows;
    const paragraphText = texts.get(marker.paragraphId) ?? '';
    const proposition = deps.core.propositionFor(paragraphText, marker.start);
    const entry = entries.get(marker.authorityId);

    if (!entry) {
      // A marker the register does not hold: nothing could be asked of the service, so
      // nothing claims that the judgment does not exist.
      rows.push({ identity: 'lookup_failed', quotation: 'not_checked', support: NEVER_CHECKED, laterTreatment: NEVER_CHECKED,
        occurrence: marker, proposition, differingFields: [], firstDifferenceAt: null, supportReason: null,
        supportOutcome: 'not_run', passageStatus: 'lookup_failed' });
      continue;
    }

    // Q5: a judgment the advocate confirmed by hand is not on Indian Kanoon. No lookup is made for it, and this
    // screen never claims the app checked it.
    if (entry.authority.ikDocId.trim() === '') {
      rows.push({ identity: 'not_checked', quotation: 'not_checked', support: NEVER_CHECKED,
        laterTreatment: NEVER_CHECKED, occurrence: marker, proposition, differingFields: [], firstDifferenceAt: null,
        supportReason: null, supportOutcome: 'not_run', passageStatus: 'available' });
      continue;
    }

    const doc = await load(entry.authority.ikDocId);
    if (stopped()) return rows;
    const identity = deps.core.identityFromMeta({ title: entry.authority.title, citation: entry.authority.citation,
      court: entry.authority.court, date: entry.authority.date }, metaAnswer(doc), stamp);

    const located = await locate(entry, marker, doc);
    if (stopped()) return rows;
    locatedBy.set(marker.key, located);
    const quoteIndex = quotationIndexFor(marker.paragraphId);
    const candidates = quotationCandidates(quoteIndex, marker.start);
    const loose = looseQuotations(quoteIndex, (markersByParagraph.get(marker.paragraphId) ?? [marker])
      .filter((other) => entries.has(other.authorityId)), marker);
    let quotation: QuotationCheck = candidates.length === 0 ? 'not_applicable' : 'not_checked';
    let firstDifferenceAt: number | null = null;
    let doubt = false;
    if (candidates.length + loose.length > 0 && located.status === 'available') {
      const sourceSet = await passageSources(marker, quoteIndex);
      if (stopped()) return rows;
      const verdict = evaluateQuotations(candidates, sourceSet.texts, false, deps.core.compareQuotation, loose, sourceSet.ids);
      quotation = verdict.quotation;
      firstDifferenceAt = verdict.firstDifferenceAt;
      doubt = verdict.doubt;
    } else if (candidates.length === 0 && loose.length === 0 && located.status === 'available') {
      // The old check found no quotation for this citation: only then are added marks (< >, &quot;, backticks)
      // read, and an added quotation can be exact or a doubt, never a difference and never a stop.
      const verdict = evaluateAddedQuotations(paragraphText, marker.start, located.text, deps.core.compareQuotation,
        addedScanFor(marker.paragraphId, paragraphText));
      quotation = verdict.quotation;
      firstDifferenceAt = verdict.firstDifferenceAt;
      doubt = verdict.doubt;
    }

    // Support is advisory and paid: it runs only when the caller asked for it. One masked
    // single-claim request per occurrence on the light tier. A failed call leaves the claim
    // unchecked, never unsupported.
    let support: SupportCheck = NEVER_CHECKED;
    let supportOutcome: CitationCheck['supportOutcome'] = 'not_run';
    let supportReason: string | null = null;
    if (!wantSupport) {
      supportOutcome = 'not_run';
    } else if (located.status === 'lookup_failed') {
      supportOutcome = 'lookup_failed';
    } else if (located.status === 'not_found') {
      supportOutcome = 'lookup_failed';
      supportReason = 'The judgment could not be found, so support was not checked.';
    } else if (located.status === 'changed') {
      supportReason = CHANGED_PASSAGE;
    } else if (!located.permissions.allowModelTransfer) {
      supportReason = NO_MODEL_PERMISSION;
    } else if (heldForNames) {
      // The card is open for an earlier check of this run: nothing more goes until it is answered.
      supportReason = deps.caseBlockedMessage ?? NAMES_FIRST_REASON;
    } else if (proposition.trim() === '') {
      // Nothing to state as the claim: the body would be refused, so nothing is built or sent.
      supportReason = BODY_REFUSED;
    } else {
      const passage = located.text;
      // The last look, after every lookup and immediately before the model call: the exact claim and the exact
      // passage, against the register and the mask map as they stand NOW, not the snapshot taken at the press. A claim
      // or passage that still shows part of a name or a number goes only with a valid tick for these present words.
      const liveMatter = deps.liveMatter?.() ?? input.matter;
      if (partiesSeen(liveMatter.parties, input.matter.parties) !== partiesSeen(input.matter.parties, input.matter.parties)) {
        // The register changed while this check waited, here or on another device. What would go out now is not what the
        // advocate saw at the press, so nothing is sent, not even masked the new way: they press once more.
        const liveBefore = deps.liveMatter === undefined ? map
          : deps.core.buildMaskMapFromParties(liveMatter.parties, { sharedWordOwnToken: sharedWordKeepsOwnMark(liveMatter) });
        const guarded = supportHeldTicket(proposition, passage, liveBefore, liveMatter.parties);
        supportOutcome = 'not_run';
        supportReason = guarded === null ? CHANGED_SUPPORT_REASON : HELD_SUPPORT_REASON;
      } else {
        const requestBase: SupportCheckRequest = { task: 'support_check', matterId: input.matterId,
          requestId: `check-${stamp}-${index}`, proposition, passage };
        const caseGuarded = guardLinkedRequest({ matter: liveMatter, people: input.people ?? null,
          build: () => requestBase, newId: deps.newId ?? (() => crypto.randomUUID()),
          names: input.nameGate?.names() ?? input.names ?? { choices: null, leaves: {} } });
        // Every text this request carries: the drafted claim and the judgment passage. null: nothing is sent.
        const guardedMap = caseGuarded.open.length > 0 ? undefined : deps.guardTexts?.([proposition, passage]);
        if (guardedMap === null) {
          supportOutcome = 'not_run';
          supportReason = deps.caseBlockedMessage ?? CASE_BLOCKED;
        } else if (caseGuarded.open.length > 0) {
          // A word of the case is still open: nothing is sent and the card asks first.
          input.nameGate?.ask(caseGuarded.open, input.retry ?? (() => { void runChecks(input, deps); }));
          supportOutcome = 'not_run';
          supportReason = deps.caseBlockedMessage ?? NAMES_FIRST_REASON;
          heldForNames = true;
        } else {
        const sendMatter = caseGuarded.matter;
        const saveAdded = input.applyGuardedMatter ?? deps.applyGuardedMatter;
        const reportAdded = input.onGuardedNames ?? deps.onGuardedNames;
        const reportFailed = input.onGuardFailed ?? deps.onGuardFailed;
        let saved = true;
        if (caseGuarded.added.length > 0) {
          if (saveAdded === undefined || !saveAdded(sendMatter, liveMatter)) {
            saved = false;
            supportOutcome = 'not_run';
            supportReason = NAME_NOT_SAVED;
            reportFailed?.();
          } else {
            reportAdded?.(caseGuarded.added);
          }
        }
        const liveMapBase = guardedMap ?? (deps.liveMatter === undefined && sendMatter === liveMatter
          ? map : deps.core.buildMaskMapFromParties(sendMatter.parties, { sharedWordOwnToken: sharedWordKeepsOwnMark(sendMatter) }));
        // The guard's left-out words ride on the map: masking keeps them and the last check ignores them.
        const liveMap = withLeaveSkip(liveMapBase, caseGuarded.leave);
        const guarded = supportHeldTicket(proposition, passage, liveMap, sendMatter.parties);
        if (!saved) {
          // The added name could not be saved on the paper, so nothing is sent behind the lawyer's back.
        } else if (guarded !== null && input.tickets?.[marker.key] !== guarded.ticket) {
          supportOutcome = 'not_run';
          supportReason = HELD_SUPPORT_REASON;
        } else {
          const request = caseGuarded.request;
          // Walk the built request for unregistered names and numbers in the drafted claim; the judgment passage is
          // published text and stays out, as authorities do. The same map unmasks the reply.
          const addedMap = withRequestHidden(liveMap, null, sendMatter, request);
          // The guard's left-out words ride on the map: masking keeps them and the last check ignores them.
          const kept = Array.isArray(liveMap.skip)
            ? liveMap.skip.filter((word): word is string => typeof word === 'string' && word !== '') : [];
          const requestMap = kept.length === 0 ? addedMap : { ...addedMap, skip: kept };
          const body = deps.build('model', request, requestMap);
          if (!body.ok) {
            supportReason = BODY_REFUSED;
          } else {
            const answer = await deps.model.call(body.body);
            if (stopped()) return rows;
            if (!answer.ok) {
              supportOutcome = 'lookup_failed';
              // The refusal becomes a plain reason of our own, in English, because a row carries English and the panel
              // shows it to this reader in their language. The relay's message is never read, never shown and never kept.
              supportReason = s2CiteWords[supportFailureKey(answer)]?.en ?? null;
            } else if (answer.data.truncated !== false) {
              // A reply that was cut off has no verdict to trust, and it is refused before anything parses it.
              supportOutcome = 'lookup_failed';
              supportReason = CUT_OFF_ANSWER;
            } else if (answer.data.task !== request.task || answer.data.requestId !== request.requestId) {
              // An answer to another request says nothing about this claim, whatever it holds.
              supportOutcome = 'lookup_failed';
              supportReason = OTHER_ANSWER;
            } else {
              const output = deps.core.parseSupportOutput(answer.data.output);
              if (output) {
                const named = unmaskDeep(output, requestMap);
                supportOutcome = named.verdict;
                supportReason = named.reason;
                support = output.verdict === 'supports' ? 'supported'
                  : output.verdict === 'does_not_support' ? 'unsupported'
                    : output.verdict === 'unclear' ? 'unclear' : NEVER_CHECKED;
              } else {
                supportReason = BODY_REFUSED;
              }
            }
          }
        }
        }
      }
    }

    const row: CitationCheck = { identity: identity.identity, quotation, support, laterTreatment: NEVER_CHECKED,
      occurrence: marker, proposition, differingFields: identity.differingFields, firstDifferenceAt, supportReason,
      supportOutcome, passageStatus: located.status };
    if (doubt) (row as CitationCheck & Record<string, unknown>)[quotationDoubtKey] = true;
    rows.push(row);
  }

  return rows;
};
