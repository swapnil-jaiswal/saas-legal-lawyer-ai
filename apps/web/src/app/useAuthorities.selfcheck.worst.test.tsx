// FX2 point 5, first part: a plain citation of a listed judgment takes the WORST side of every marker of that
// judgment, not the side of the first row found. One occurrence whose quotation differs is a finding about the
// judgment, so a plain citation of the same judgment may not read as if nothing was wrong with it.
//
// The hook is the real useAuthorities over the real core (citeOccurrences, propositionFor, identityFromMeta,
// selfCheckFingerprint, selfCheckState, sideOfListed), and the only fake is the far side: the checks' own rows, which
// arrive through the injected runChecksFn, and the Indian Kanoon client.
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IkDocResponse, IkMetaResponse } from '@arzi/core/api';
import type { CitationCheck, CiteOccurrence } from '@arzi/core/citations';
import { identityFromMeta, propositionFor, citeOccurrences, contextText, sha256Hex } from '@arzi/core/checks';
import { compareQuotation } from '@arzi/core/citations';
import { extractQuotations } from '@arzi/core/quotation';
import { parseSupportOutput } from '@arzi/core/grounding';
import { buildMaskMapFromParties, maskDeep, findUnmasked } from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { recordSelfCheck as makeSelfCheckRecord, sanitizeSelfChecks, selfCheckFingerprint,
  type SelfCheckEntry } from '@arzi/core/selfCheck';
import { buildOutgoing } from '../drafting/outgoing';
import type { AuthoritiesOptions } from './useAuthorities';
import { useAuthorities } from './useAuthorities';
import type { ChecksCore, IkClient, JudgmentCache, RunChecks } from '../contract';

const AT = '2026-12-13T10:00:00.000Z';
const DOTTED = ['(2031)', '4', 'Z.Q.X.', '912'].join(' ');
const PLAIN = ['(2031)', '4', 'ZQX', '912'].join(' ');
const HELD = 'No order of eviction is passed without a hearing';
const DOC = `An opening paragraph.\n\n${HELD}.\n\nA closing paragraph.`;
const START = DOC.indexOf(HELD);
const Q_OK = `It was held that "${HELD}" {{cite:a1#p1}}.`;
const Q_BAD = 'It was held that "No order of eviction may ever be passed against any tenant at all" {{cite:a1#p1}}.';
const PLAIN_TEXT = `The rule in ${PLAIN} was followed.`;
const PAGE: SelfCheckEntry = { where: 'book', reference: 'page 9, para 1', checkedOn: '2026-12-01', affirmed: true };

const checksCore: ChecksCore = {
  citeOccurrences, propositionFor, identityFromMeta, compareQuotation, extractQuotations,
  parseSupportOutput, maskDeep, buildMaskMapFromParties, findUnmasked,
};

const meta = { docId: '4242', title: 'Invented Board v. Invented Clerk', court: 'Invented High Court',
  date: '2001-01-01', citations: [DOTTED] };
const base = { attribution: { text: 'Source', url: 'https://example.com/s' }, costMicroUsd: 1,
  permissions: { allowModelTransfer: true, allowSessionCache: true } };
const META: IkMetaResponse = { ...base, found: true, meta };
const DOC_OK: IkDocResponse = { ...base, found: true, meta, text: DOC };

const drafted = (sectionId: M.SectionId, paragraphs: M.Paragraph[]): M.SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs }],
});
const para = (id: string, text: string): M.Paragraph => ({ id, text, factIds: [], basis: null });

/** A row as the checks write it, for one occurrence of the marker. */
const rowOf = (occurrence: CiteOccurrence, over: Partial<CitationCheck>): CitationCheck => ({
  occurrence, proposition: propositionFor('', occurrence.start), identity: 'found', quotation: 'not_checked',
  support: 'not_checked', laterTreatment: 'not_checked', differingFields: [], firstDifferenceAt: null,
  supportReason: null, supportOutcome: 'not_run', passageStatus: 'available', ...over,
});

afterEach(() => vi.restoreAllMocks());

describe('a plain citation takes the worst marker of its listed judgment', () => {
  it('reads every marker, so one differing quotation is not hidden by a clean one', async () => {
    const sha = await sha256Hex(contextText(HELD));
    const matter: M.MatterBodyV1 = {
      ...emptyMatter(),
      parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
      authorities: [{ authority: { id: 'a1', ikDocId: '4242', title: meta.title, citation: DOTTED, court: meta.court,
        date: meta.date, fetchedAt: AT }, source: 'search', addedAt: AT, identity: 'found',
        passages: [{ id: 'p1', start: START, end: START + HELD.length, sha256: sha }] }],
      sections: { facts: drafted('facts', [para('f1', Q_OK), para('f2', Q_BAD), para('f3', PLAIN_TEXT)]) },
    };
    // The plain citation was checked by the advocate himself, over the text as it stands.
    const start = PLAIN_TEXT.indexOf(PLAIN);
    const occurrenceId = 'f3:plain:0';
    const fingerprint = await selfCheckFingerprint({ key: occurrenceId, paragraphId: 'f3', citation: PLAIN,
      start, end: start + PLAIN.length }, PLAIN_TEXT);
    matter.selfChecks = sanitizeSelfChecks([makeSelfCheckRecord(PAGE, fingerprint, AT)]);

    const occurrences = citeOccurrences([para('f1', Q_OK), para('f2', Q_BAD)]);
    // One occurrence of the judgment is clean, the other quotes different words.
    const rows = [rowOf(occurrences[0]!, { quotation: 'exact' }), rowOf(occurrences[1]!, { quotation: 'differs',
      firstDifferenceAt: 3 })];
    const ik = { search: vi.fn(), fragment: vi.fn(),
      meta: vi.fn(async () => ({ ok: true as const, data: META })),
      doc: vi.fn(async () => ({ ok: true as const, data: DOC_OK })) } as unknown as IkClient;
    const cache: JudgmentCache = { get: () => undefined, set: () => undefined, clear: () => undefined };
    const options: AuthoritiesOptions = {
      matterId: 'd-1', matter, ik, model: { call: vi.fn() } as never, build: buildOutgoing, core: checksCore,
      runChecksFn: (async () => rows) as unknown as RunChecks, cache, now: () => AT, newId: () => 'n-1',
      editWith: () => undefined, active: true,
    };
    const hook = renderHook((props: AuthoritiesOptions) => useAuthorities(props), { initialProps: options });
    await waitFor(() => expect(hook.result.current.passagesLoaded).toBe(true));
    await act(async () => { await hook.result.current.runChecksNow(); });
    // Both rows are in the snapshot: the differing one is a finding, the clean one is decided by the passage read.
    await waitFor(() => expect(hook.result.current.checks.length).toBeGreaterThanOrEqual(2))
    // The plain citation's answer is derived from the rows once they are in, so it is waited for on its own: on a busy
    // machine the row count arrives one turn before the marker it decides, and reading it then is reading nothing.
    await waitFor(() => expect(hook.result.current.outcomeOf('f3:plain:0').status).toBe('problem'));
    // The finding stands, and the plain citation of the same judgment reads it: no form over a quoted sentence that
    // does not match, whatever the advocate recorded.
    const outcome = hook.result.current.outcomeOf('f3:plain:0');
    expect(outcome.status).toBe('problem');
    expect(outcome.mayRecord).toBe(false);
    expect(hook.result.current.gateFor('petition').allowed).toBe(false);
  });
});
