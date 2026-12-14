// JX1: the brief's sentence all the way through the real hook and the real export gate. The passage holds only
// the second quotation and a current confirmation stands; the wrong first quotation must still differ and the
// download gate must stay shut.
import { useCallback, useState } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IkDocResponse, IkMetaResponse, IkSearchResponse } from '@arzi/core/api';
import type { CitationConfirmation, DownloadGate } from '@arzi/core/citations';
import { citeOccurrences, contextText, identityFromMeta, propositionFor, sha256Hex } from '@arzi/core/checks';
import { compareQuotation } from '@arzi/core/citations';
import { extractQuotations } from '@arzi/core/quotation';
import { parseSupportOutput } from '@arzi/core/grounding';
import { buildMaskMapFromParties, maskDeep, findUnmasked } from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import { exportGate } from '@arzi/core/exportGate';
import { loadCatalogue, resolveTemplate } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from '@arzi/core/templateData';
import type { AuthoritiesOptions } from './useAuthorities';
import { useAuthorities } from './useAuthorities';
import { runChecks } from '../authorities/runChecks';
import type { BuildOutgoing, CallResult, ChecksCore, IkClient, JudgmentCache } from '../contract';

const AT = '2026-12-13T10:00:00.000Z';
const MATTER_ID = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';
const PASSAGE = 'A dismissal without notice is void.';
const DOC_TEXT = `First paragraph of the invented judgment.\n\n${PASSAGE}\n\nLast paragraph.`;
const META = { docId: '4242', title: 'Invented Board v. Invented Clerk', court: 'Invented High Court',
  date: '2001-01-01', citations: ['(2001) 1 INV 1'] };
const SENTENCE = `The judgment says “Notice is never required.” and “${PASSAGE}” {{cite:a1#p1}}.`;
const KEY = 'g1:a1#p1:0';

const core: ChecksCore = {
  citeOccurrences, propositionFor, identityFromMeta, compareQuotation, extractQuotations,
  parseSupportOutput, maskDeep, buildMaskMapFromParties, findUnmasked,
};
const build: BuildOutgoing = (op, req, map) =>
  ({ ok: true, body: { op, json: JSON.stringify(maskDeep(req, map)) } as never });
const MODEL = { call: vi.fn() };
const NOW = (): string => AT;
const NEW_ID = (): string => 'new-id';
const REFRESH = (): void => {};
const base = { attribution: { text: 'Source attribution', url: 'https://example.com/source' }, costMicroUsd: 1,
  permissions: { allowModelTransfer: true, allowSessionCache: true } };

const shaOf = (text: string): Promise<string> => sha256Hex(contextText(text));

const makeMatter = async (): Promise<M.MatterBodyV1> => {
  const start = DOC_TEXT.indexOf(PASSAGE);
  const markerAt = SENTENCE.indexOf('{{cite:a1#p1}}');
  const confirmation: CitationConfirmation = {
    key: KEY, passageId: 'p1', paragraphId: 'g1', authorityId: 'a1', ikDocId: '4242', confirmedAt: AT,
    paragraphHash: await shaOf(SENTENCE),
    propositionHash: await shaOf(propositionFor(SENTENCE, markerAt)),
    passageHash: await shaOf(PASSAGE),
  };
  return {
    kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' },
    parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
    facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
    confirmations: [confirmation],
    authorities: [{ authority: { id: 'a1', ikDocId: '4242', title: META.title, citation: META.citations[0] ?? '',
      court: META.court, date: META.date, fetchedAt: AT }, source: 'search', addedAt: AT, identity: 'found',
      passages: [{ id: 'p1', start, end: start + PASSAGE.length, sha256: await shaOf(PASSAGE) }] }],
    sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
        paragraphs: [{ id: 'g1', text: SENTENCE, factIds: [], basis: null }] }] } },
    selfChecks: [],
  };
};

const exportDecision = (matter: M.MatterBodyV1, citationGate: DownloadGate) => {
  const catalogue = loadCatalogue(COURT_TEMPLATE_DATA);
  const template = resolveTemplate(DEFAULT_COURT_TEMPLATE_ID, catalogue, DEFAULT_COURT_TEMPLATE_ID)?.template ?? null;
  return exportGate({ matter, template, unconfirmed: [], citationGate, annexures: { items: [], complete: true },
    importPending: false, defects: [], documentId: 'petition', selfCheckedCitations: [] });
};

const setup = async () => {
  const start = await makeMatter();
  const stored = new Map<string, { meta: unknown; text: string }>();
  const cache: JudgmentCache = { get: (k) => stored.get(k), set: (k, v) => void stored.set(k, v),
    clear: () => stored.clear() };
  const ik = {
    search: vi.fn(async (): Promise<CallResult<IkSearchResponse>> => ({ ok: true, data: { ...base, hits: [] } })),
    meta: vi.fn(async (): Promise<CallResult<IkMetaResponse>> => ({ ok: true,
      data: { ...base, found: true, meta: META } })),
    doc: vi.fn(async (): Promise<CallResult<IkDocResponse>> => ({ ok: true,
      data: { ...base, found: true, meta: META, text: DOC_TEXT } })),
    fragment: vi.fn(),
  } as unknown as IkClient;
  const hook = renderHook(() => {
    const [matter, setMatter] = useState<M.MatterBodyV1>(start);
    const editWith = useCallback((change: (current: M.MatterBodyV1) => M.MatterBodyV1) => {
      setMatter((current) => change(current));
    }, []);
    const options: AuthoritiesOptions = {
      matterId: MATTER_ID, matter, ik, model: MODEL as never, build, core, runChecksFn: runChecks,
      cache, now: NOW, newId: NEW_ID, editWith, refreshMe: REFRESH, active: true,
    };
    return useAuthorities(options);
  });
  return hook;
};

afterEach(() => { vi.restoreAllMocks(); });

describe('useAuthorities: a wrong quotation behind a full stop inside another quotation never opens the gate', () => {
  it('reports differs and keeps the export gate shut even with a current confirmation', async () => {
    const hook = await setup();
    await waitFor(() => expect(hook.result.current.passagesLoaded).toBe(true));
    await act(async () => { await hook.result.current.runChecksNow(); });
    // The first row stands before its comparison has run, and the gate is shut then too: wait for the answer itself.
    await waitFor(() => expect(hook.result.current.checks.find((candidate) => candidate.occurrence.key === KEY)?.quotation)
      .toBe('differs'));
    // The comparison can be ready before the identity of the judgment is known: the gate then still reads missing.
    await waitFor(() => expect(hook.result.current.gate.blocking.map((entry) => entry.reason)).toContain('not_found'));
    expect(hook.result.current.gate.allowed).toBe(false);
    expect(hook.result.current.gate.blocking.map((entry) => entry.reason)).toContain('not_found');
    const decision = exportDecision(await makeMatter(), hook.result.current.gateFor('petition'));
    const citations = decision.items.find((item) => item.id === 'citations');
    expect(citations?.status).toBe('block');
    expect(decision.canExport).toBe(false);
  });
});
