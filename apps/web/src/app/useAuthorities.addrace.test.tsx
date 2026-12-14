// GX3 part C: adding the same judgment by a search hit and by a pasted link at the same moment stores it once and
// each answer says what was really stored.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { IkMetaResponse } from '@arzi/core/api';
import type { CiteOccurrence } from '@arzi/core/citations';
import type * as M from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { propositionFor } from '@arzi/core/checks';
import type { AuthoritiesOptions } from './useAuthorities';
import { useAuthorities } from './useAuthorities';
import type { BuildOutgoing, CallResult, ChecksCore, IkClient, JudgmentCache } from '../contract';

const AT = '2026-12-13T10:00:00.000Z';
const MARK = /\{\{cite:([A-Za-z0-9_-]+)#([A-Za-z0-9_-]+)\}\}/g;
const core: ChecksCore = {
  citeOccurrences: (ps) => ps.flatMap((p) => [...p.text.matchAll(MARK)].map((x, n): CiteOccurrence =>
    ({ key: `${p.id}:${x[1]}#${x[2]}:${n}`, paragraphId: p.id, authorityId: x[1] ?? '', passageId: x[2] ?? '',
      start: x.index, end: x.index + x[0].length }))),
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
const base = { attribution: { text: 'Source', url: 'https://example.com/s' }, costMicroUsd: 1,
  permissions: { allowModelTransfer: true, allowSessionCache: true } };
const metaFor = (docId: string) => ({ docId, title: `Invented report ${docId}`, court: 'Invented Court',
  date: '2001-01-01', citations: [`(2031) 4 ZQX ${docId.slice(0, 3)}`] });
const hit = (docId: string) => ({ docId, title: `Invented report ${docId}`, court: 'Invented Court', date: null,
  citation: null, snippet: 'made up words' });

const setup = (metaWait: 'immediate' | 'deferred' = 'immediate') => {
  let saved: M.MatterBodyV1 = { ...emptyMatter() };
  let release: (() => void) | null = null;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const ik = {
    search: vi.fn(), fragment: vi.fn(),
    meta: vi.fn(async (body: { json: string }): Promise<CallResult<IkMetaResponse>> => {
      if (metaWait === 'deferred') await gate;
      const parsed = JSON.parse(body.json) as { docId: string };
      return { ok: true, data: { ...base, found: true, meta: metaFor(parsed.docId) } };
    }),
    doc: vi.fn(),
  } as unknown as IkClient;
  const editWith = vi.fn((change: (current: M.MatterBodyV1) => M.MatterBodyV1) => { saved = change(saved); });
  const cache: JudgmentCache = { get: () => undefined, set: () => undefined, clear: () => undefined };
  const options: AuthoritiesOptions = {
    matterId: 'd1', matter: saved, ik, model: { call: vi.fn() } as never, build, core,
    runChecksFn: async () => [], cache, now: () => AT, newId: () => `id-${editWith.mock.calls.length + 1}`,
    editWith, active: false,
  };
  const hook = renderHook((p: AuthoritiesOptions) => useAuthorities(p), { initialProps: options });
  return { hook, saved: () => saved, editWith, release: () => release?.() };
};

describe('adding by search and by link at the same moment', () => {
  it('stores one judgment and the link says it was already on the list', async () => {
    const s = setup('deferred');
    let answer: { ok: boolean; message: string; alreadyListed?: boolean } | undefined;
    let pending: Promise<unknown> = Promise.resolve();
    act(() => { pending = s.hook.result.current.addLink('https://indiankanoon.org/doc/777/'); });
    await act(async () => { await s.hook.result.current.addHit(hit('777')); });
    expect(s.saved().authorities).toHaveLength(1);
    expect(s.saved().authorities[0]?.source).toBe('search');
    s.release();
    await act(async () => { answer = await pending as typeof answer; });
    expect(answer).toMatchObject({ ok: true, alreadyListed: true });
    expect(s.editWith).toHaveBeenCalledTimes(1);
    expect(s.saved().authorities).toHaveLength(1);
    expect(s.saved().authorities[0]?.source).toBe('search');
  });

  it('stores one judgment when the link lands first and the search hit adds nothing', async () => {
    const s = setup('immediate');
    let answer: { ok: boolean; message: string; alreadyListed?: boolean } | undefined;
    await act(async () => { answer = await s.hook.result.current.addLink('https://indiankanoon.org/doc/777/'); });
    expect(answer).toMatchObject({ ok: true });
    expect(answer?.alreadyListed).not.toBe(true);
    await act(async () => { await s.hook.result.current.addHit(hit('777')); });
    expect(s.editWith).toHaveBeenCalledTimes(1);
    expect(s.saved().authorities).toHaveLength(1);
    expect(s.saved().authorities[0]?.source).toBe('link');
  });

  it('stores one judgment when two links for the same judgment land together', async () => {
    const s = setup('immediate');
    const answers: ({ ok: boolean; message: string; alreadyListed?: boolean } | undefined)[] = [];
    await act(async () => {
      const both = Promise.all([
        s.hook.result.current.addLink('https://indiankanoon.org/doc/777/'),
        s.hook.result.current.addLink('https://indiankanoon.org/doc/777/'),
      ]);
      const done = await both;
      answers.push(done[0], done[1]);
    });
    expect(answers.filter((a) => a?.ok === true && a?.alreadyListed !== true)).toHaveLength(1);
    expect(answers.filter((a) => a?.ok === true && a?.alreadyListed === true)).toHaveLength(1);
    expect(s.editWith).toHaveBeenCalledTimes(1);
    expect(s.saved().authorities).toHaveLength(1);
  });

  it('stores one judgment when the same search hit is added twice together', async () => {
    const s = setup('immediate');
    await act(async () => {
      await Promise.all([s.hook.result.current.addHit(hit('777')), s.hook.result.current.addHit(hit('777'))]);
    });
    expect(s.editWith).toHaveBeenCalledTimes(1);
    expect(s.saved().authorities).toHaveLength(1);
  });
});
