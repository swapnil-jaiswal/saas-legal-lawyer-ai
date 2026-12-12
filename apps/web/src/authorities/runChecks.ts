// The three citation checks the advocate sees beside a marked passage: identity, quotation
// and support, one row per cite marker in the current paragraphs of the matter. Later
// treatment is never checked. Everything outside this file (the Indian Kanoon client, the
// judgment cache, the model client, the only body builder and the core functions) arrives
// in deps, so no request is made here; every body is made by the injected builder, which
// masks it before serialisation. Judgment text stays in memory: the cache belongs to the
// caller and nothing here writes to IndexedDB, localStorage or a backup.

import type { IkDocMeta, SupportCheckRequest } from '@arzi/core/api';
import type { AuthorityEntry, CitationCheck, CiteOccurrence, QuotationCheck, SupportCheck } from '@arzi/core/citations';
import type * as M from '@arzi/core/matter';
import type { RunChecks } from '../contract';

/** What one judgment lookup gave back. Kept for the rest of the run, and in the session cache when it is a document. */
type Loaded = { kind: 'found'; meta: IkDocMeta; text: string } | { kind: 'not_found' } | { kind: 'failed' };
/** The same answer, shaped for identityFromMeta. */
type MetaAnswer = { kind: 'found'; meta: IkDocMeta } | { kind: 'not_found' } | { kind: 'failed' };
/** Where the marked passage stands: its text, or why it could not be read. */
type Located = { status: 'available'; text: string } | { status: 'not_found' | 'lookup_failed' | 'changed' };

const NEVER_CHECKED = 'not_checked' as const;

/** The current revision of every section, in the order the matter holds its sections. */
const currentParagraphs = (matter: M.MatterBodyV1): M.Paragraph[] => {
  const paragraphs: M.Paragraph[] = [];
  for (const draft of Object.values(matter.sections)) {
    if (!draft) continue;
    const revision = draft.revisions.find((r) => r.rev === draft.currentRev) ?? draft.revisions[draft.revisions.length - 1];
    if (revision) paragraphs.push(...revision.paragraphs);
  }
  return paragraphs;
};

/** The quotation a marker is about: the last one that ends before the marker begins. */
const quotationBefore = (quotes: readonly { text: string; start: number; end: number }[], marker: CiteOccurrence) => {
  let found: { text: string; start: number; end: number } | null = null;
  for (const quote of quotes) {
    if (quote.end <= marker.start && (found === null || quote.end > found.end)) found = quote;
  }
  return found;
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

export const runChecks: RunChecks = async (input, deps) => {
  const paragraphs = currentParagraphs(input.matter);
  const occurrences = deps.core.citeOccurrences(paragraphs);
  if (occurrences.length === 0) return [];

  const map = deps.core.buildMaskMapFromParties(input.matter.parties);
  const texts = new Map(paragraphs.map((p) => [p.id, p.text] as const));
  const entries = new Map(input.matter.authorities.map((e) => [e.authority.id, e] as const));
  const loaded = new Map<string, Loaded>();
  const stamp = deps.now();
  const rows: CitationCheck[] = [];

  /** One meta and one document request per judgment in a run, and none for a cached one. */
  const fetchDocument = async (docId: string): Promise<Loaded> => {
    const metaBody = deps.build('meta', { docId }, map);
    if (!metaBody.ok) return { kind: 'failed' };
    const meta = await deps.ik.meta(metaBody.body);
    if (!meta.ok) return { kind: 'failed' };
    if (!meta.data.found) return { kind: 'not_found' };
    const docBody = deps.build('doc', { docId }, map);
    if (!docBody.ok) return { kind: 'failed' };
    const doc = await deps.ik.doc(docBody.body);
    if (!doc.ok) return { kind: 'failed' };
    if (!doc.data.found) return { kind: 'not_found' };
    // Only a document that was really read is cached; a miss or a failure is looked up again.
    deps.cache.set(docId, { meta: doc.data.meta, text: doc.data.text });
    return { kind: 'found', meta: doc.data.meta, text: doc.data.text };
  };

  const load = async (docId: string): Promise<Loaded> => {
    const known = loaded.get(docId);
    if (known) return known;
    const cached = deps.cache.get(docId);
    const result = cached
      ? ({ kind: 'found', meta: cached.meta as IkDocMeta, text: cached.text } as Loaded)
      : await fetchDocument(docId);
    if (!cached) loaded.set(docId, result);
    return result;
  };

  /**
   * The marked passage of the stored entry. A failed lookup stays a lookup failure: it is
   * never reported as a missing judgment and never as a changed or differing passage.
   */
  const locate = async (entry: AuthorityEntry, marker: CiteOccurrence, doc: Loaded): Promise<Located> => {
    if (doc.kind === 'failed') return { status: 'lookup_failed' };
    if (doc.kind === 'not_found') return { status: 'not_found' };
    const stored = entry.passages.find((p) => p.id === marker.passageId);
    if (!stored) return { status: 'not_found' };
    if (stored.start < 0 || stored.end > doc.text.length || stored.start >= stored.end) return { status: 'changed' };
    const text = doc.text.slice(stored.start, stored.end);
    const digest = await sha256Hex(text);
    // Without a digest from the platform the stored offsets alone decide; nothing is called
    // changed on a guess.
    if (digest !== null && digest !== stored.sha256) return { status: 'changed' };
    return { status: 'available', text };
  };

  for (let index = 0; index < occurrences.length; index += 1) {
    const marker = occurrences[index];
    if (!marker) continue;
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

    const doc = await load(entry.authority.ikDocId);
    const identity = deps.core.identityFromMeta({ title: entry.authority.title, citation: entry.authority.citation,
      court: entry.authority.court, date: entry.authority.date }, metaAnswer(doc), stamp);

    const located = await locate(entry, marker, doc);
    const quote = quotationBefore(deps.core.extractQuotations(paragraphText), marker);
    let quotation: QuotationCheck = quote ? 'not_checked' : 'not_applicable';
    let firstDifferenceAt: number | null = null;
    if (quote && located.status === 'available') {
      const compared = deps.core.compareQuotation(quote.text, located.text);
      quotation = compared.exact ? 'exact' : 'differs';
      if (!compared.exact) firstDifferenceAt = compared.firstDifferenceAt;
    }

    // Support is advisory: one masked single-claim request per occurrence on the light tier.
    // A failed call leaves the claim unchecked, never unsupported.
    let support: SupportCheck = NEVER_CHECKED;
    let supportOutcome: CitationCheck['supportOutcome'] = 'not_run';
    let supportReason: string | null = null;
    if (located.status === 'lookup_failed') {
      supportOutcome = 'lookup_failed';
    } else if (located.status === 'available') {
      const request: SupportCheckRequest = { task: 'support_check', matterId: input.matterId,
        requestId: `check-${stamp}-${index}`, proposition, passage: located.text };
      const body = deps.build('model', request, map);
      if (body.ok) {
        const answer = await deps.model.call(body.body);
        if (!answer.ok) {
          supportOutcome = 'lookup_failed';
        } else {
          const output = deps.core.parseSupportOutput(answer.data.output);
          if (output) {
            supportOutcome = output.verdict;
            supportReason = output.reason;
            support = output.verdict === 'supports' ? 'supported'
              : output.verdict === 'does_not_support' ? 'unsupported' : NEVER_CHECKED;
          }
        }
      }
    }

    rows.push({ identity: identity.identity, quotation, support, laterTreatment: NEVER_CHECKED, occurrence: marker,
      proposition, differingFields: identity.differingFields, firstDifferenceAt, supportReason, supportOutcome,
      passageStatus: located.status });
  }

  return rows;
};
