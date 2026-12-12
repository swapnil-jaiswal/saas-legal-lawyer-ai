// Citation checks, occurrence keys, proposition text, hashing and the download gate.
// Pure: no I/O, no clock. `now` arrives as a parameter. Every function here may see masked text, so it never
// assumes a name is absent.
import type {
  CitationCheck, CiteOccurrence, ConfirmationState, DownloadGate,
} from './citations';
import type {
  CiteOccurrencesFn, ConfirmationStateFn, ContextTextFn, DownloadGateFn, IdentityFromMetaFn, OverallStatusFn,
  PropositionForFn, Sha256HexFn,
} from './signatures';
import { CITE_MARKER_SOURCE } from './citations';

const DIFFERING_FIELDS = ['title', 'citation', 'court', 'date'] as const;
type DifferingField = (typeof DIFFERING_FIELDS)[number];

const FINGERPRINT_FIELDS = ['key', 'passageId', 'paragraphId', 'authorityId', 'ikDocId',
  'paragraphHash', 'propositionHash', 'passageHash'] as const;

// Fields compare as printed text: NFC, one space between words, no leading or trailing space, case kept.
function fieldKey(value: string | null): string {
  return (value ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
}

function sameField(claimed: string | null, found: string | null): boolean {
  return fieldKey(claimed) === fieldKey(found);
}

// Identity of the judgment from the lookup result. A service error is lookup_failed, never not_found.
export const identityFromMeta: IdentityFromMetaFn = (claimed, result, _now) => {
  if (result.kind === 'failed') return { identity: 'lookup_failed', differingFields: [] };
  if (result.kind === 'not_found') return { identity: 'not_found', differingFields: [] };
  const meta = result.meta;
  const wanted = fieldKey(claimed.citation);
  const foundCitations = meta.citations.map(fieldKey);
  const differs: Partial<Record<DifferingField, true>> = {};
  if (!sameField(claimed.title, meta.title)) differs.title = true;
  // The claimed citation must be one of the document's citations; a missing or unknown one differs.
  if (wanted === '' || !foundCitations.includes(wanted)) differs.citation = true;
  if (!sameField(claimed.court, meta.court)) differs.court = true;
  if (!sameField(claimed.date, meta.date)) differs.date = true;
  const differingFields = DIFFERING_FIELDS.filter((f) => differs[f] === true);
  return { identity: differingFields.length === 0 ? 'found' : 'details_differ', differingFields: [...differingFields] };
};

// lookup_failed (identity, passage or support) > not_checked > not_found > unsupported > differing details > found.
// A passage that could not be read this session is lookup_failed, never found. A passage whose digest no longer
// matches the confirmed one is a difference, so it is never found either, and the confirmation it belongs to lapses.
// Later treatment is never checked, so it never decides the status and is never written here.
export const overallStatus: OverallStatusFn = (check) => {
  if (check.identity === 'lookup_failed' || check.passageStatus === 'lookup_failed'
    || check.supportOutcome === 'lookup_failed') return 'lookup_failed';
  if (check.identity === 'not_checked') return 'not_checked';
  if (check.identity === 'not_found') return 'not_found';
  // A confirmed passage that can no longer be located in the judgment is not_found too: the citation is not shown as
  // found, whatever the confirmation says.
  if (check.passageStatus === 'not_found') return 'not_found';
  if (check.support === 'unsupported') return 'found_passage_unsupported';
  if (check.identity === 'details_differ' || check.quotation === 'differs' || check.passageStatus === 'changed') {
    return 'found_details_differ';
  }
  return 'found';
};

// Every citation marker in the draft, in reading order. The key counts markers with the same authority and passage
// zero-based within the paragraph; it is never a displayed number.
export const citeOccurrences: CiteOccurrencesFn = (paragraphs) => {
  const out: CiteOccurrence[] = [];
  for (const paragraph of paragraphs) {
    const marker = new RegExp(CITE_MARKER_SOURCE, 'g');
    let n = 0;
    let hit: RegExpExecArray | null;
    while ((hit = marker.exec(paragraph.text)) !== null) {
      const authorityId = hit[1] ?? '';
      const passageId = hit[2] ?? '';
      out.push({
        key: `${paragraph.id}:${authorityId}#${passageId}:${n}`,
        paragraphId: paragraph.id,
        authorityId,
        passageId,
        start: hit.index,
        end: hit.index + hit[0].length,
      });
      n += 1;
    }
  }
  return out;
};

const SENTENCE_END = new Set(['.', '!', '?']);
const CITE_MARKER = new RegExp(CITE_MARKER_SOURCE, 'g');

function sentenceStart(text: string, at: number): number {
  for (let i = Math.min(at, text.length) - 1; i >= 0; i -= 1) {
    const ch = text[i] ?? '';
    if (SENTENCE_END.has(ch) && /\s/.test(text[i + 1] ?? '')) return i + 1;
  }
  return 0;
}

function sentenceEnd(text: string, at: number): number {
  for (let i = Math.max(at, 0); i < text.length; i += 1) {
    if (SENTENCE_END.has(text[i] ?? '')) return i + 1;
  }
  return text.length;
}

// The proposition is the sentence holding the marker, as it stands in the unnumbered source: citation markers are
// taken out and cross-references stay, so the paragraph's own number never enters the text.
export const propositionFor: PropositionForFn = (paragraphText, markerStart) => {
  if (paragraphText.trim() === '') return '';
  const span = paragraphText.slice(sentenceStart(paragraphText, markerStart), sentenceEnd(paragraphText, markerStart));
  return span
    .replace(CITE_MARKER, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .trim();
};

// SHA-256 over the UTF-8 bytes, lowercase hex. WebCrypto, so the same call works in the browser and in tests.
export const sha256Hex: Sha256HexFn = async (text) => {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
};

// Real, unnumbered source text as it is hashed: NFC, whitespace runs made one space, trimmed. Reference ids stay,
// so a displayed number is never part of the hash.
export const contextText: ContextTextFn = (paragraphText) =>
  paragraphText.normalize('NFC').replace(/\s+/g, ' ').trim();

// A confirmation is current while every id (including ikDocId) and all three hashes still match. There is no
// session or time expiry: age alone never lapses a confirmation.
export const confirmationState: ConfirmationStateFn = (confirmation, current) => {
  if (confirmation === undefined) return 'missing';
  for (const field of FINGERPRINT_FIELDS) {
    if (confirmation[field] !== current[field]) return 'lapsed';
  }
  return 'current';
};

// The gate walks the source occurrences, not the checks: an occurrence with no check yet still blocks, so an
// empty check list can never open the gate. Support is advisory and does not block. A confirmed occurrence whose
// passage has changed lapses, and one whose passage could not be read this session blocks until it is read again.
export const downloadGate: DownloadGateFn = (checks, states, unlistedRemaining, occurrences) => {
  const checked = new Map<string, CitationCheck>();
  for (const check of checks) checked.set(check.occurrence.key, check);
  const blocking: DownloadGate['blocking'] = [];
  for (const occurrence of occurrences) {
    const check = checked.get(occurrence.key);
    const state: ConfirmationState | undefined = states.get(occurrence.key);
    const reason = blockReason(check, state);
    if (reason !== null) blocking.push({ key: occurrence.key, reason });
  }
  return { allowed: blocking.length === 0 && unlistedRemaining === 0, blocking, unlisted: unlistedRemaining };
};

function blockReason(check: CitationCheck | undefined, state: ConfirmationState | undefined): DownloadGate['blocking'][number]['reason'] | null {
  if (check === undefined || check.identity === 'not_checked' || state === undefined || state === 'missing') return 'missing';
  if (state === 'lapsed') return 'lapsed';
  if (check.identity === 'not_found') return 'not_found';
  if (check.identity === 'lookup_failed' || check.passageStatus === 'lookup_failed') return 'lookup_failed';
  // The confirmed passage can no longer be located in the judgment: block it as not_found and wait for a fresh
  // confirmation of a passage that can be read.
  if (check.passageStatus === 'not_found') return 'not_found';
  // The confirmed passage no longer matches its stored digest: the confirmation lapses and the download waits for a
  // fresh confirmation, whatever state the caller passed in.
  if (check.passageStatus === 'changed') return 'lapsed';
  return null;
}
