// A slow judgment answer must not replace the judgment the advocate opened after it: the viewer shows the last
// judgment asked for, whichever lookup answers first. Invented names and numbers only.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { IkDocResponse } from '@arzi/core/api';
import type { AuthorityEntry } from '@arzi/core/citations';
import type { MaskMap } from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import type { AuthoritiesOptions } from './useAuthorities';
import { useAuthorities } from './useAuthorities';
import type { BuildOutgoing, CallResult, ChecksCore, IkClient, JudgmentCache, OutgoingBody, RunChecks } from '../contract';

const AT = '2026-12-13T10:00:00.000Z';
const MATTER_ID = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';

const maskDeep = <T,>(v: T): T => v;
const findUnmasked = (): string[] => [];
const core = {
  citeOccurrences: () => [], propositionFor: () => '', identityFromMeta: () => ({ identity: 'found', differingFields: [] }),
  compareQuotation: () => ({ exact: true, firstDifferenceAt: null }), extractQuotations: () => [],
  parseSupportOutput: () => null, maskDeep, findUnmasked, buildMaskMapFromParties: (): MaskMap => ({ entries: [] }),
} as unknown as ChecksCore;
const build: BuildOutgoing = (op, req) =>
  ({ ok: true, body: { op, json: JSON.stringify(req) } as unknown as OutgoingBody<typeof op> });

const base = { attribution: { text: 'Source: a case-law service', url: 'https://ik.example' }, costMicroUsd: 0,
  permissions: { allowModelTransfer: true, allowSessionCache: true } };
const meta = (docId: string, title: string) =>
  ({ docId, title, court: 'High Court', date: '2020-02-02', citations: ['(2020) 1 ABC 1'] });

const entry = (id: string, ikDocId: string, title: string): AuthorityEntry => ({
  authority: { id, ikDocId, title, citation: '(2020) 1 ABC 1', court: 'High Court', date: '2020-02-02', fetchedAt: AT },
  source: 'search', addedAt: AT, identity: 'found', passages: [],
});

const matter = (): M.MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [], confirmations: [],
  authorities: [entry('a1', '123456', 'Alpha v. Beta'), entry('a2', '654321', 'Gamma v. Delta')],
  sections: {},
});

const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
};

const okDoc = (docId: string, title: string, text: string): CallResult<IkDocResponse> =>
  ({ ok: true, data: { ...base, found: true, meta: meta(docId, title), text } });

const setup = async () => {
  const cache: JudgmentCache = { get: vi.fn(() => undefined), set: vi.fn(), clear: vi.fn() };
  const held = new Map<string, ReturnType<typeof deferred<CallResult<IkDocResponse>>>>();
  const ik = {
    search: vi.fn(), fragment: vi.fn(), meta: vi.fn(),
    doc: vi.fn((body: unknown) => {
      const docId = (JSON.parse((body as { json: string }).json) as { docId: string }).docId;
      const d = deferred<CallResult<IkDocResponse>>();
      held.set(docId, d);
      return d.promise;
    }),
  };
  const options: AuthoritiesOptions = {
    matterId: MATTER_ID, matter: matter(), ik: ik as unknown as IkClient, model: { call: vi.fn() } as never,
    build, core, runChecksFn: vi.fn(async () => []) as unknown as RunChecks, cache,
    now: () => AT, newId: () => 'new-id', editWith: () => {}, refreshMe: () => {}, active: false,
  };
  const hook = renderHook((p: AuthoritiesOptions) => useAuthorities(p), { initialProps: options });
  return { ...hook, ik, held };
};

describe('useAuthorities: a slow judgment answer never replaces the one opened after it', () => {
  it('keeps the judgment opened last when the earlier lookup answers later', async () => {
    const h = await setup();
    act(() => {
      h.result.current.open('a1');
      h.result.current.open('a2');
    });
    await waitFor(() => expect(h.held.has('123456') && h.held.has('654321')).toBe(true));
    // The second judgment answers first, then the first one's slower answer arrives.
    await act(async () => {
      h.held.get('654321')!.resolve(okDoc('654321', 'Gamma v. Delta', 'Gamma judgment text.'));
      await h.held.get('654321')!.promise;
    });
    await waitFor(() => expect(h.result.current.viewer.authorityId).toBe('a2'));
    expect(h.result.current.viewer.status).toBe('ready');
    await act(async () => {
      h.held.get('123456')!.resolve(okDoc('123456', 'Alpha v. Beta', 'Alpha judgment text.'));
      await h.held.get('123456')!.promise;
    });
    expect(h.result.current.viewer.authorityId).toBe('a2');
    expect(h.result.current.viewer.text).toBe('Gamma judgment text.');
  });

  it('keeps the judgment already on screen when an earlier lookup fails late', async () => {
    const h = await setup();
    act(() => {
      h.result.current.open('a1');
      h.result.current.open('a2');
    });
    await waitFor(() => expect(h.held.has('123456') && h.held.has('654321')).toBe(true));
    await act(async () => {
      h.held.get('654321')!.resolve(okDoc('654321', 'Gamma v. Delta', 'Gamma judgment text.'));
      await h.held.get('654321')!.promise;
    });
    await waitFor(() => expect(h.result.current.viewer.status).toBe('ready'));
    await act(async () => {
      h.held.get('123456')!.resolve({ ok: false, status: 503, code: 'upstream_busy', message: 'busy', retryable: true });
      await h.held.get('123456')!.promise;
    });
    expect(h.result.current.viewer.authorityId).toBe('a2');
    expect(h.result.current.viewer.status).toBe('ready');
  });
});
