// A check the advocate records for a judgment that has no law report citation: it stands, and the form names the case.
// The real hook and the real checks; the lookup is a stub and every name is invented.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import type * as M from '@arzi/core/matter';
import { buildMaskMapFromParties, findUnmasked, maskDeep } from '@arzi/core/masking';
import { parseSupportOutput } from '@arzi/core/grounding';
import { compareQuotation } from '@arzi/core/citations';
import { citeOccurrences, identityFromMeta, propositionFor } from '@arzi/core/checks';
import { extractQuotations } from '@arzi/core/quotation';
import { useAuthorities } from './useAuthorities';
import type { AuthoritiesOptions } from './useAuthorities';
import { runChecks } from '../authorities/runChecks';
import type { BuildOutgoing, IkClient, JudgmentCache } from '../contract';

const core = { citeOccurrences, propositionFor, identityFromMeta, compareQuotation, extractQuotations, parseSupportOutput,
  maskDeep, buildMaskMapFromParties, findUnmasked };
const TEXT = 'Para one.\n\nThe Court held that a wall may not be raised without notice to the neighbour.';
const AT = '2026-12-13T10:00:00.000Z';

const setup = () => {
  let saved: M.MatterBodyV1 = emptyMatter();
  const ik = { search: vi.fn(), fragment: vi.fn(), meta: vi.fn(), doc: vi.fn(async () => ({ ok: true, data: {
    attribution: { text: 'S', url: 'https://example.com' }, costMicroUsd: 1,
    permissions: { allowModelTransfer: true, allowSessionCache: true }, found: true, text: TEXT,
    meta: { docId: '901', title: 'Invented Holder v. Invented Ward', court: 'Invented Court', date: '2001-01-01',
      citations: [] } } })) } as unknown as IkClient;
  let ids = 0;
  const held = new Map<string, never>();
  const cache: JudgmentCache = { get: (k) => held.get(k), set: (k, v) => { held.set(k, v as never); }, clear: () => held.clear() };
  const build: BuildOutgoing = (op, req) => ({ ok: true, body: { op, json: JSON.stringify(req), ...(req as object) } as never });
  const options: AuthoritiesOptions = { matterId: 'd1', matter: saved, ik, model: { call: vi.fn() } as never, build, core,
    runChecksFn: runChecks, cache, now: () => AT, newId: () => `id-${ids += 1}`,
    editWith: (change) => { saved = change(saved); }, active: true };
  const hook = renderHook((p: AuthoritiesOptions) => useAuthorities(p), { initialProps: options });
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 3; i += 1) {
      await act(async () => { await new Promise((r) => setTimeout(r, 15)); });
      await act(async () => { hook.rerender({ ...options, matter: saved }); });
    }
  };
  return { hook, settle, get: () => saved, set: (next: M.MatterBodyV1) => { saved = next; } };
};

describe('a self-check on a judgment with no law report citation', () => {
  it('names the case in the form and stands once recorded', async () => {
    const s = setup();
    await act(async () => { await s.hook.result.current.addHit({ docId: '901', title: 'Invented Holder v. Invented Ward',
      court: 'Invented Court', date: '2001-01-01' } as never); });
    await s.settle();
    const id = s.get().authorities[0]!.authority.id;
    act(() => s.hook.result.current.open(id)); await s.settle();
    act(() => s.hook.result.current.mark(id, TEXT.indexOf('The Court'), TEXT.length)); await s.settle();
    const passage = s.get().authorities[0]!.passages[0]!.id;
    s.set({ ...s.get(), sections: { facts: { currentRev: 1, revisions: [{ rev: 1,
      paragraphs: [{ id: 'q1', text: `No wall without notice {{cite:${id}#${passage}}}.`, refs: [] }] }] } } } as never);
    await s.settle();
    await act(async () => { await s.hook.result.current.runChecksNow(); }); await s.settle();
    const key = s.hook.result.current.checks[0]!.occurrence.key;
    expect(s.hook.result.current.selfCheckCitation(key)).toBe('Invented Holder v. Invented Ward');
    act(() => s.hook.result.current.recordSelfCheck(key,
      { where: 'book', reference: 'p 4', checkedOn: '2026-12-13', affirmed: true }));
    await s.settle();
    expect(s.hook.result.current.outcomeOf(key).status).toBe('self_checked');
    expect(s.hook.result.current.gate.allowed).toBe(true);
  });
});
