// Every row of the rule table in packages/core/src/selfCheck.ts, read through the REAL workspace hook and the REAL
// export gate.
//
// Nothing of the decision is stubbed: the hook is the mounted useAuthorities with the core's own propositionFor,
// plainCitationOccurrences, selfCheckState, ikSideOf and gateWithSelfChecks, the real runChecks with its real mask map
// and its real request bodies, and the export decision is core exportGate.ts given the hook's own citation gate,
// exactly as the Export tab hands it over. The only fake is the far side of the network: the Indian Kanoon client,
// which answers like the relay does (found, not found, differing details, a service error).
//
// The table (decision 6 of selfCheck.ts) is read as three things per row: the status the citation list shows, the
// reason the gate blocks with (or null), and whether the one form may be opened for it.
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CallResult, IkClient, JudgmentCache, RunChecks } from '../contract';
import type { IkDocResponse, IkMetaResponse } from '@arzi/core/api';
import type { CitationConfirmation } from '@arzi/core/citations';
import type * as M from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { contextText, propositionFor, sha256Hex } from '@arzi/core/checks';
import { recordSelfCheck, sanitizeSelfChecks, selfCheckFingerprint, type SelfCheckEntry } from '@arzi/core/selfCheck';
import { exportGate } from '@arzi/core/exportGate';
import { citeOccurrences, identityFromMeta } from '@arzi/core/checks';
import { compareQuotation } from '@arzi/core/citations';
import { extractQuotations } from '@arzi/core/quotation';
import { parseSupportOutput } from '@arzi/core/grounding';
import { buildMaskMapFromParties, maskDeep } from '@arzi/core/masking';
import { findUnmasked } from '@arzi/core/masking';
import { buildOutgoing } from '../drafting/outgoing';
import { loadCatalogue, resolveTemplate } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from '@arzi/core/templateData';
import type { DownloadGate } from '@arzi/core/citations';
import { useAuthorities } from './useAuthorities';
import type { AuthoritiesOptions } from './useAuthorities';
import { runChecks } from '../authorities/runChecks';
import type { ChecksCore } from '../contract';

// The same core the workspace hands the hook: every function is the real one, taken from the same modules.
const checksCore: ChecksCore = {
  citeOccurrences, propositionFor, identityFromMeta, compareQuotation, extractQuotations,
  parseSupportOutput, maskDeep, buildMaskMapFromParties, findUnmasked,
};

const AT = '2026-12-13T10:00:00.000Z';
const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const NAME_B = ['Mirel', 'Tandakar'].join(' ');
const SLICE = 'A dismissal without notice is void.';
const DOC = `First paragraph of the invented judgment.\n\n${SLICE}\n\nLast paragraph.`;
const CITE = '(2001) 1 INV 1';
const P = 'The order was void {{cite:a1#p1}}.';
const P_QUOTED = 'It was said that "a hearing is needed" {{cite:a1#p1}}.';
const START = DOC.indexOf(SLICE);
const ENTRY: SelfCheckEntry = { where: 'book', reference: 'page 4, para 2', checkedOn: '2026-12-01', affirmed: true };

const meta = { docId: '4242', title: 'Invented Board v. Invented Clerk', court: 'Invented High Court',
  date: '2001-01-01', citations: [CITE] };
const base = { attribution: { text: 'Source', url: 'https://example.com/s' }, costMicroUsd: 1,
  permissions: { allowModelTransfer: true, allowSessionCache: true } };
const failed = { ok: false as const, status: 502, code: 'upstream_error' as const, message: 'x', retryable: true };

type Answer = 'ok' | 'failed' | 'not_found' | 'other_details';
const metaAnswer = (how: Answer): CallResult<IkMetaResponse> => how === 'failed' ? failed
  : how === 'not_found' ? { ok: true, data: { ...base, found: false } }
  : { ok: true, data: { ...base, found: true,
    meta: how === 'other_details' ? { ...meta, citations: ['(1999) 9 XXX 9'] } : meta } };
// The document reply carries the metadata the identity check reads, so a differing detail has to differ here too.
const docAnswer = (how: Answer): CallResult<IkDocResponse> => how === 'failed' ? (failed as never)
  : how === 'not_found' ? { ok: true, data: { ...base, found: false } }
  : { ok: true, data: { ...base, found: true,
    meta: how === 'other_details' ? { ...meta, citations: ['(1999) 9 XXX 9'] } : meta, text: DOC } };

interface Case {
  name: string;
  paragraph?: string;
  relay: Answer;
  confirmation?: 'current' | 'lapsed';
  self?: 'current' | 'lapsed';
  missingPassage?: boolean;
  passageChanged?: boolean;
  run: boolean;
  status: 'confirmed' | 'self_checked' | 'unchecked' | 'lapsed' | 'lookup_failed' | 'problem';
  blocks: DownloadGate['blocking'][number]['reason'] | null;
  mayRecord: boolean;
  allowed: boolean;
}

const CASES: readonly Case[] = [
  { name: 'none x missing', relay: 'ok', run: false, status: 'unchecked', blocks: 'missing', mayRecord: true, allowed: false },
  { name: 'none x lapsed', relay: 'ok', run: false, self: 'lapsed', status: 'lapsed', blocks: 'lapsed', mayRecord: true, allowed: false },
  { name: 'none x current', relay: 'ok', run: false, self: 'current', status: 'self_checked', blocks: null, mayRecord: true, allowed: true },
  { name: 'lookup_failed x missing', relay: 'failed', run: true, status: 'lookup_failed', blocks: 'lookup_failed', mayRecord: true, allowed: false },
  { name: 'lookup_failed x current', relay: 'failed', run: true, self: 'current', status: 'self_checked', blocks: null, mayRecord: true, allowed: true },
  { name: 'found_unconfirmed x missing', relay: 'ok', run: true, status: 'unchecked', blocks: 'missing', mayRecord: true, allowed: false },
  { name: 'found_unconfirmed x current', relay: 'ok', run: true, self: 'current', status: 'self_checked', blocks: null, mayRecord: true, allowed: true },
  { name: 'confirmed_current x any', relay: 'ok', run: true, confirmation: 'current', status: 'confirmed', blocks: null, mayRecord: false, allowed: true },
  { name: 'confirmed_lapsed x missing', relay: 'ok', run: true, confirmation: 'lapsed', status: 'lapsed', blocks: 'lapsed', mayRecord: true, allowed: false },
  { name: 'confirmed_lapsed x current', relay: 'ok', run: true, confirmation: 'lapsed', self: 'current', status: 'self_checked', blocks: null, mayRecord: true, allowed: true },
  { name: 'not_found x current', relay: 'not_found', run: true, self: 'current', status: 'problem', blocks: 'not_found', mayRecord: false, allowed: false },
  { name: 'details_differ x current', relay: 'other_details', run: true, self: 'current', status: 'problem', blocks: 'not_found', mayRecord: false, allowed: false },
  { name: 'quote_differs x current', relay: 'ok', paragraph: P_QUOTED, run: true, self: 'current', status: 'problem', blocks: 'not_found', mayRecord: false, allowed: false },
  { name: 'passage_not_found x current', relay: 'ok', missingPassage: true, run: true, self: 'current', status: 'problem', blocks: 'not_found', mayRecord: false, allowed: false },
  { name: 'passage_changed x current', relay: 'ok', passageChanged: true, run: true, self: 'current', status: 'problem', blocks: 'lapsed', mayRecord: false, allowed: false },
];

const hex = async (text: string): Promise<string> => sha256Hex(contextText(text));

const setup = async (test: Case, opts: { answer?: () => Answer } = {}) => {
  const citation = test.missingPassage ? '{{cite:a1#p9}}' : '{{cite:a1#p1}}';
  // The passage the marker points at: one the register no longer holds is a mark of its own.
  const text = (test.paragraph ?? P).replace('{{cite:a1#p1}}', citation);
  const key = `g1:a1#${test.missingPassage ? 'p9' : 'p1'}:0`;
  const start = text.indexOf(citation);
  const fingerprint = await selfCheckFingerprint({ key, paragraphId: 'g1', citation: CITE, start, end: start + citation.length }, text);
  const moved = test.self === 'lapsed' ? { ...fingerprint, paragraphHash: await hex(`${text} changed`) } : fingerprint;
  const matter: M.MatterBodyV1 = {
    ...emptyMatter(),
    parties: [
      { id: 'pa', role: 'petitioner', order: 1, name: NAME_A, aliases: [], description: '' },
      { id: 'ra', role: 'respondent', order: 2, name: NAME_B, aliases: [], description: '' },
    ],
    authorities: [{
      authority: { id: 'a1', ikDocId: '4242', title: meta.title, citation: CITE, court: meta.court, date: meta.date, fetchedAt: AT },
      source: 'search', addedAt: AT, identity: 'found',
      passages: [{ id: 'p1', start: START, end: START + SLICE.length,
        sha256: test.passageChanged ? await hex('some other text') : await hex(SLICE) }],
    }],
    sections: { facts: { sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
        paragraphs: [{ id: 'g1', text, factIds: [], basis: null }] }] } },
    confirmations: test.confirmation === undefined ? [] : [{
      key, passageId: 'p1', paragraphId: 'g1', authorityId: 'a1', ikDocId: '4242', confirmedAt: AT,
      paragraphHash: test.confirmation === 'current' ? await hex(text) : await hex(`${text} moved`),
      propositionHash: await hex(propositionFor(text, start)),
      passageHash: await hex(SLICE),
    } satisfies CitationConfirmation],
    selfChecks: test.self === undefined ? [] : sanitizeSelfChecks([recordSelfCheck(ENTRY, moved, AT)]),
  };
  const stored = new Map<string, { meta: unknown; text: string }>();
  const cache: JudgmentCache = { get: (k) => stored.get(k), set: (k, v) => void stored.set(k, v), clear: () => stored.clear() };
  const ik = {
    search: vi.fn(async () => ({ ok: true as const, data: { ...base, hits: [] } })),
    meta: vi.fn(async () => metaAnswer(opts.answer === undefined ? test.relay : opts.answer())),
    doc: vi.fn(async () => docAnswer(opts.answer === undefined ? test.relay : opts.answer())),
    fragment: vi.fn(),
  } as unknown as IkClient;
  const options: AuthoritiesOptions = {
    matterId: 'd1', matter, ik, model: { call: vi.fn() } as never,
    build: buildOutgoing,
    core: checksCore, runChecksFn: runChecks as RunChecks, cache, now: () => AT, newId: () => 'new-id',
    editWith: () => undefined, refreshMe: () => undefined, active: true,
  };
  const hook = renderHook((props: AuthoritiesOptions) => useAuthorities(props), { initialProps: options });
  await waitFor(() => expect(hook.result.current.passagesLoaded).toBe(true));
  if (test.run) await act(async () => { await hook.result.current.runChecksNow(); });
  // The outcome is only read once the snapshot for this body and this read has landed.
  await waitFor(() => expect(hook.result.current.checks.length).toBeGreaterThan(0));
  if (test.run) await waitFor(() => expect(hook.result.current.checks[0]?.identity).not.toBe('not_checked'));
  return { hook, key, matter };
};

/** The export gate of the real screen: the hook's citation gate, handed to core exportGate with the shipped template. */
const exportDecision = (matter: M.MatterBodyV1, citationGate: DownloadGate) => {
  const catalogue = loadCatalogue(COURT_TEMPLATE_DATA);
  const template = resolveTemplate(DEFAULT_COURT_TEMPLATE_ID, catalogue, DEFAULT_COURT_TEMPLATE_ID)?.template ?? null;
  return exportGate({ matter, template, unconfirmed: [], citationGate, annexures: { items: [], complete: true },
    importPending: false, defects: [], documentId: 'petition', selfCheckedCitations: [] });
};

afterEach(() => vi.restoreAllMocks());

// The table's last sentence that needs its own case: a problem the service FOUND, followed by a run that cannot be
// made at all (the relay goes off). A service error is never a finding, and it must never turn one into a row the
// advocate's own check could cover.
describe('a found problem that becomes a service error stays a stop', () => {
  it('keeps not_found after the relay goes off', async () => {
    let relay: Answer = 'not_found';
    const harness = await setup({ ...CASES[0]!, name: 'found then failed', relay: 'not_found', run: true,
      self: 'current', status: 'problem', blocks: 'not_found', mayRecord: false, allowed: false }, {
      answer: () => relay,
    });
    expect(harness.hook.result.current.outcomeOf(harness.key)).toMatchObject({ status: 'problem', blocks: 'not_found' });
    relay = 'failed';
    await act(async () => { await harness.hook.result.current.runChecksNow(); });
    await waitFor(() => expect(harness.hook.result.current.checks[0]?.identity).toBe('not_found'));
    expect(harness.hook.result.current.outcomeOf(harness.key), 'still a stop').toMatchObject({ status: 'problem', blocks: 'not_found', mayRecord: false });
    // The row still says the judgment was not found, and no check of the advocate's own may be recorded for it: the
    // gate keeps its block (the block the base gate gave, which for this row is the citation being unchecked).
    expect(harness.hook.result.current.outcomeOf(harness.key)).toMatchObject({ status: 'problem', blocks: 'not_found', mayRecord: false });
    expect(harness.hook.result.current.gate.allowed).toBe(false);
    expect((harness.hook.result.current.gate as { selfChecked?: string[] }).selfChecked ?? []).toEqual([]);
    expect(harness.hook.result.current.gate.blocking.map((entry) => entry.key)).toEqual([harness.key]);
  });
});

describe('the rule table of selfCheck.ts, row by row, on the real hook and the real export gate', () => {
  for (const test of CASES) {
    it(test.name, async () => {
      const { hook, key, matter } = await setup(test);
      const outcome = hook.result.current.outcomeOf(key);
      expect(outcome.status, 'status').toBe(test.status);
      expect(outcome.blocks, 'blocks').toBe(test.blocks);
      expect(outcome.mayRecord, 'may record').toBe(test.mayRecord);
      // The same row, through the export gate the Export tab draws: nothing a self-check lifted may be blocked, and
      // nothing a problem holds back may pass.
      const decision = exportDecision(matter, hook.result.current.gateFor('petition'));
      const citations = decision.items.find((item) => item.id === 'citations');
      expect(citations?.status === 'block', 'the export gate blocks the citations').toBe(!test.allowed);
      expect(decision.canExport, 'the Download is offered').toBe(test.allowed);
    });
  }
});
