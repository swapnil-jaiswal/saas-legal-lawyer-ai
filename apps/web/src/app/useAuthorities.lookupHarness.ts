// A small harness for the Authorities hook with a lookup the test answers by hand. Every name is invented.
import { act, renderHook } from '@testing-library/react';
import { vi } from 'vitest';
import type { IkDocResponse } from '@arzi/core/api';
import type { AuthorityEntry } from '@arzi/core/citations';
import type * as M from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { propositionFor, sha256Hex, contextText } from '@arzi/core/checks';
import type { AuthoritiesOptions } from './useAuthorities';
import { useAuthorities } from './useAuthorities';
import type { BuildOutgoing, CallResult, ChecksCore, IkClient, JudgmentCache } from '../contract';

export const AT = '2026-12-13T10:00:00.000Z';
export const TEXT = 'Invented judgment words about a made up boundary wall.';
const core: ChecksCore = {
  citeOccurrences: () => [],
  propositionFor,
  identityFromMeta: (_c, r) => ({ identity: r.kind === 'found' ? 'found' : r.kind === 'not_found' ? 'not_found' : 'lookup_failed', differingFields: [] }),
  compareQuotation: () => ({ exact: true, firstDifferenceAt: null }),
  extractQuotations: () => [],
  parseSupportOutput: () => null,
  maskDeep: <T,>(v: T) => v,
  findUnmasked: () => [],
  buildMaskMapFromParties: () => ({ entries: [] }),
};
const build: BuildOutgoing = (op, req) => ({ ok: true, body: { op, json: JSON.stringify(req) } as never });

export const listed = async (id: string, identity: AuthorityEntry['identity'], marked = false): Promise<AuthorityEntry> => ({
  authority: { id, ikDocId: `9${id}`, title: `Invented report ${id}`, citation: '(2031) 4 ZQX 1', court: 'Invented Court',
    date: '2001-01-01', fetchedAt: AT },
  source: 'search', addedAt: AT, identity,
  passages: marked ? [{ id: 'p1', start: 0, end: 8, sha256: await sha256Hex(contextText(TEXT.slice(0, 8))) }] : [],
});

export const found = (docId: string): CallResult<IkDocResponse> => ({ ok: true, data: {
  attribution: { text: 'Source', url: 'https://example.com/s' }, costMicroUsd: 1,
  permissions: { allowModelTransfer: true, allowSessionCache: true }, found: true, text: TEXT,
  meta: { docId, title: `Invented report ${docId.slice(1)}`, court: 'Invented Court', date: '2001-01-01',
    citations: ['(2031) 4 ZQX 1'] },
} });
export const down: CallResult<IkDocResponse> = { ok: false, status: 502, code: 'upstream_error', message: 'x', retryable: true };

export const setup = (entries: AuthorityEntry[], answer: (docId: string) => Promise<CallResult<IkDocResponse>>,
  active = false) => {
  let saved: M.MatterBodyV1 = { ...emptyMatter(), authorities: entries };
  const doc = vi.fn((body: { json: string }) => answer((JSON.parse(body.json) as { docId: string }).docId));
  const ik = { search: vi.fn(), fragment: vi.fn(), meta: vi.fn(), doc } as unknown as IkClient;
  const cache: JudgmentCache = { get: () => undefined, set: () => undefined, clear: () => undefined };
  let ids = 0;
  const options: AuthoritiesOptions = {
    matterId: 'd1', matter: saved, ik, model: { call: vi.fn() } as never, build, core,
    runChecksFn: async () => [], cache, now: () => AT, newId: () => `id-${ids += 1}`,
    editWith: (change) => { saved = change(saved); }, active,
  };
  const hook = renderHook((p: AuthoritiesOptions) => useAuthorities(p), { initialProps: options });
  /** The workspace hands the changed matter back on its next render. */
  const settle = async (): Promise<void> => {
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    await act(async () => { hook.rerender({ ...options, matter: saved }); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  };
  return { hook, doc, settle, saved: () => saved };
};
