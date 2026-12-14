// Finding 3 through the real hook and the real export gate: a sentence with two marked passages compares its
// quotations with both. Both passages failing the same quotation is a blocking mismatch even with current
// confirmations, and a quotation that matches either passage passes.
import { useCallback, useState } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IkDocResponse, IkMetaResponse, IkSearchResponse } from '@arzi/core/api';
import type { CitationConfirmation, CiteOccurrence, DownloadGate } from '@arzi/core/citations';
import { citeOccurrences, contextText, identityFromMeta, propositionFor, sha256Hex } from '@arzi/core/checks';
import { compareQuotation } from '@arzi/core/citations';
import { extractQuotations } from '@arzi/core/quotation';
import { parseSupportOutput } from '@arzi/core/grounding';
import { buildMaskMapFromParties, findUnmasked, maskDeep } from '@arzi/core/masking';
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
const P1 = 'Notice is required before dismissal.';
const P2 = 'Service of notice must be proved.';
const DOC_TEXT = `First paragraph of the invented judgment.\n\n${P1}\n\n${P2}\n\nLast paragraph.`;
const META = { docId: '4242', title: 'Invented Board v. Invented Clerk', court: 'Invented High Court',
  date: '2001-01-01', citations: ['(2001) 1 INV 1'] };
const WRONG = `The judgment says “Notice is never required” {{cite:a1#p1}} {{cite:a1#p2}}.`;
const RIGHT = `The judgment says “Notice is required before dismissal” {{cite:a1#p1}} {{cite:a1#p2}}.`;
const KEY1 = 'g1:a1#p1:0';
const KEY2 = 'g1:a1#p2:1';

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

const makeMatter = async (text: string, confirmed: boolean): Promise<M.MatterBodyV1> => {
  const start1 = DOC_TEXT.indexOf(P1);
  const start2 = DOC_TEXT.indexOf(P2);
  const markers: CiteOccurrence[] = citeOccurrences([{ id: 'g1', text, factIds: [], basis: null }]);
  const confirmations: CitationConfirmation[] = [];
  if (confirmed) {
    for (const [marker, passageId, passage] of [[markers[0], 'p1', P1], [markers[1], 'p2', P2]] as const) {
      if (marker === undefined) continue;
      confirmations.push({
        key: marker.key, passageId, paragraphId: 'g1', authorityId: 'a1', ikDocId: '4242', confirmedAt: AT,
        paragraphHash: await shaOf(text),
        propositionHash: await shaOf(propositionFor(text, marker.start)),
        passageHash: await shaOf(passage),
      });
    }
  }
  return {
    kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' },
    parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
    facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
    confirmations,
    authorities: [{ authority: { id: 'a1', ikDocId: '4242', title: META.title, citation: META.citations[0] ?? '',
      court: META.court, date: META.date, fetchedAt: AT }, source: 'search', addedAt: AT, identity: 'found',
      passages: [
        { id: 'p1', start: start1, end: start1 + P1.length, sha256: await shaOf(P1) },
        { id: 'p2', start: start2, end: start2 + P2.length, sha256: await shaOf(P2) },
      ] }],
    sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
        paragraphs: [{ id: 'g1', text, factIds: [], basis: null }] }] } },
    selfChecks: [],
  };
};

const exportDecision = (matter: M.MatterBodyV1, citationGate: DownloadGate) => {
  const catalogue = loadCatalogue(COURT_TEMPLATE_DATA);
  const template = resolveTemplate(DEFAULT_COURT_TEMPLATE_ID, catalogue, DEFAULT_COURT_TEMPLATE_ID)?.template ?? null;
  return exportGate({ matter, template, unconfirmed: [], citationGate, annexures: { items: [], complete: true },
    importPending: false, defects: [], documentId: 'petition', selfCheckedCitations: [] });
};

const setup = async (text: string, confirmed: boolean) => {
  const start = await makeMatter(text, confirmed);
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
  await waitFor(() => expect(hook.result.current.passagesLoaded).toBe(true));
  await act(async () => { await hook.result.current.runChecksNow(); });
  return { hook, matter: start };
};

afterEach(() => { vi.restoreAllMocks(); });

describe('useAuthorities: a sentence with two marked passages', () => {
  it('blocks when both passages fail the same quotation, even with current confirmations', async () => {
    const { hook, matter } = await setup(WRONG, true);
    await waitFor(() => {
      const rows = hook.result.current.checks.filter((row) => row.occurrence.key === KEY1 || row.occurrence.key === KEY2);
      expect(rows).toHaveLength(2);
      expect(rows.every((row) => row.quotation === 'differs')).toBe(true);
      // Wait for the run's own answer, not only the local comparison: a carried row can say differs before its
      // identity is known, and the gate then reads missing instead of not_found.
      expect(hook.result.current.gate.blocking.map((entry) => entry.reason)).toContain('not_found');
    });
    const rows = hook.result.current.checks;
    expect(rows.filter((row) => row.occurrence.key === KEY1 || row.occurrence.key === KEY2)
      .every((row) => (row as { quotationDoubt?: boolean }).quotationDoubt !== true)).toBe(true);
    expect(hook.result.current.gate.allowed).toBe(false);
    expect(hook.result.current.gate.blocking.map((entry) => entry.reason)).toContain('not_found');
    const decision = exportDecision(matter, hook.result.current.gateFor('petition'));
    expect(decision.canExport).toBe(false);
    expect(decision.items.find((item) => item.id === 'citations')?.status).toBe('block');
  });

  it('passes when the quotation matches either marked passage', async () => {
    const { hook } = await setup(RIGHT, true);
    await waitFor(() => {
      const rows = hook.result.current.checks.filter((row) => row.occurrence.key === KEY1 || row.occurrence.key === KEY2);
      expect(rows).toHaveLength(2);
      expect(rows.every((row) => row.quotation === 'exact')).toBe(true);
      expect(hook.result.current.gate.allowed).toBe(true);
    });
    expect(hook.result.current.gate.allowed).toBe(true);
  });
});
