// Q5 manual citation: confirming a judgment by hand stores only a digest of the passage, never the passage itself,
// issues no network call, and never covers an Indian Kanoon authority that already holds the citation.
import { useCallback, useState } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { compareQuotation } from '@arzi/core/citations';
import { extractQuotations } from '@arzi/core/quotation';
import { citeOccurrences, identityFromMeta, propositionFor } from '@arzi/core/checks';
import { emptyMatter } from '@arzi/core/matterOps';
import type * as M from '@arzi/core/matter';
import type { AuthoritiesOptions } from './useAuthorities';
import { useAuthorities } from './useAuthorities';
import type { BuildOutgoing, ChecksCore, IkClient, JudgmentCache } from '../contract';

const AT = '2031-03-14T10:00:00.000Z';
const CITE = ['(2031)', '4', 'ZQX', '912'].join(' ');
const OTHER = ['(2032)', '9', 'ZQX', '13'].join(' ');
const PASSAGE = 'The invented court held that the impugned order is without jurisdiction and is set aside.';

const core: ChecksCore = {
  citeOccurrences, propositionFor, identityFromMeta, compareQuotation, extractQuotations,
  parseSupportOutput: () => null,
  maskDeep: <T,>(v: T) => v,
  findUnmasked: () => [],
  buildMaskMapFromParties: () => ({ entries: [] }),
};
const section = (text: string): M.MatterBodyV1['sections'] => ({
  grounds: { sectionId: 'grounds', status: 'approved', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'g-1', text, factIds: [], basis: null }] }] },
});
const matterFor = (text: string, authorities: M.MatterBodyV1['authorities'] = []): M.MatterBodyV1 => ({
  ...emptyMatter(), sections: section(text), authorities,
});
const manual = (citation: string) => ({
  citation, passage: PASSAGE, paragraphNumber: '12', sourceUrl: 'https://example.com/judgment/1', affirmed: true as const,
});

const setup = (start: M.MatterBodyV1) => {
  let saved = start;
  const ik = {
    search: vi.fn(), meta: vi.fn(), doc: vi.fn(), fragment: vi.fn(),
  } as unknown as IkClient;
  const buildSpy = vi.fn(() => ({ ok: true, body: { op: 'search', json: '{}' } as never }));
  const build = buildSpy as unknown as BuildOutgoing;
  const model = { call: vi.fn() };
  const cache: JudgmentCache = { get: () => undefined, set: () => undefined, clear: () => undefined };
  const editSpy = vi.fn<(change: (current: M.MatterBodyV1) => M.MatterBodyV1) => void>();
  const hook = renderHook(() => {
    const [matter, setMatter] = useState(start);
    const editWith = useCallback((change: (current: M.MatterBodyV1) => M.MatterBodyV1) => {
      editSpy(change);
      setMatter((current) => { const next = change(current); saved = next; return next; });
    }, []);
    const options: AuthoritiesOptions = {
      matterId: 'd1', matter, ik, model: model as never, build, core,
      runChecksFn: async () => [], cache, now: () => AT, newId: () => 'a-manual', editWith, active: false,
    };
    const authorities = useAuthorities(options);
    return { authorities, matter };
  });
  return { hook, saved: () => saved, editWith: editSpy, ik: ik as unknown as Record<string, ReturnType<typeof vi.fn>>,
    build: buildSpy, model };
};

beforeEach(() => { vi.restoreAllMocks(); });

describe('useAuthorities: manual confirmation', () => {
  it('reports a failure instead of losing the confirmation when WebCrypto is unavailable', async () => {
    const s = setup({ ...emptyMatter() });
    vi.stubGlobal('crypto', {});
    try {
      let result: unknown;
      await act(async () => { result = await s.hook.result.current.authorities.confirmManually(CITE, manual(CITE)); });
      expect(result).toEqual({ ok: false, code: 'failed' });
      expect(s.editWith).not.toHaveBeenCalled();
      expect(s.saved().authorities).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('stores only the passage digest and makes no network call', async () => {
    const s = setup(matterFor('Zq ground.'));
    let result: unknown;
    await act(async () => { result = await s.hook.result.current.authorities.confirmManually(CITE, manual(CITE)); });
    expect(result).toEqual({ ok: true });
    const stored = s.saved();
    expect(stored.authorities).toHaveLength(1);
    const entry = stored.authorities[0]!;
    expect(entry.source).toBe('manual');
    expect(entry.authority.ikDocId).toBe('');
    expect(entry.manualConfirmation?.passageHash).toMatch(/^[0-9a-f]{64}$/);
    const json = JSON.stringify(stored);
    expect(json).not.toContain(PASSAGE);
    expect(json).not.toContain('without jurisdiction');
    expect('passage' in (entry.manualConfirmation ?? {})).toBe(false);
    for (const fn of Object.values(s.ik)) expect(fn).not.toHaveBeenCalled();
    expect(s.build).not.toHaveBeenCalled();
    expect(s.model.call).not.toHaveBeenCalled();
  });

  it('opens the gate for a paragraph holding only the manual citation, and keeps it shut with another unlisted one', async () => {
    const only = setup(matterFor(`Relied on ${CITE} here.`));
    await act(async () => { await only.hook.result.current.authorities.confirmManually(CITE, manual(CITE)); });
    await waitFor(() => expect(only.hook.result.current.authorities.gate.allowed).toBe(true));

    const mixed = setup(matterFor(`Relied on ${CITE} and ${OTHER} here.`));
    await act(async () => { await mixed.hook.result.current.authorities.confirmManually(CITE, manual(CITE)); });
    await waitFor(() => expect(mixed.saved().authorities).toHaveLength(1));
    expect(mixed.hook.result.current.authorities.gate.allowed).toBe(false);
  });

  it('refuses to attach to an Indian Kanoon authority that already holds the citation', async () => {
    const entry: M.MatterBodyV1['authorities'][number] = {
      source: 'search', addedAt: AT, identity: 'found', passages: [],
      authority: { id: 'a-1', ikDocId: '4242', title: 'Zq v. State', citation: CITE, court: 'Zq Court',
        date: null, fetchedAt: AT },
    };
    const s = setup(matterFor(`Relied on {{cite:a-1#p1}} here.`, [entry]));
    let result: unknown;
    await act(async () => { result = await s.hook.result.current.authorities.confirmManually(CITE, manual(CITE)); });
    expect(result).toEqual({ ok: false, code: 'ik_listed' });
    expect(s.editWith).not.toHaveBeenCalled();
    expect(s.saved().authorities[0]?.manualConfirmation).toBeUndefined();
    expect(s.saved().authorities[0]?.identity).toBe('found');
    const auth = s.hook.result.current.authorities;
    expect(auth.checks.length).toBeGreaterThan(0);
    expect(auth.gate.allowed).toBe(false);
  });

  // Decision (review Sol #15): confirming a judgment covers each of its parallel citations, in the tab's gate and in
  // the gate of one document, with the same resolver the core export gate uses.
  it('covers each parallel citation of a confirmed judgment, and still stops an unlisted one', async () => {
    const both = `${CITE}; ${OTHER}`;
    const prose = `Zq v. State, ${both} (नमूना 😀)`;
    for (const typed of [both, prose]) {
      for (const ground of [`Relied on ${OTHER} here.`, `Relied on ${CITE} here.`, `Relied on ${CITE} and ${OTHER} here.`]) {
        const s = setup(matterFor(ground));
        await act(async () => { await s.hook.result.current.authorities.confirmManually(typed, manual(typed)); });
        await waitFor(() => expect(s.saved().authorities).toHaveLength(1));
        await waitFor(() => expect(s.hook.result.current.authorities.gate.allowed).toBe(true));
        expect(s.hook.result.current.authorities.gateFor('petition').allowed).toBe(true);
      }
    }
    const unlisted = ['(2033)', '1', 'ZQX', '7'].join(' ');
    const mixed = setup(matterFor(`Relied on ${OTHER} and ${unlisted} here.`));
    await act(async () => { await mixed.hook.result.current.authorities.confirmManually(both, manual(both)); });
    await waitFor(() => expect(mixed.saved().authorities).toHaveLength(1));
    expect(mixed.hook.result.current.authorities.gate.allowed).toBe(false);
    expect(mixed.hook.result.current.authorities.gateFor('petition').allowed).toBe(false);
  });

  it('does not let a manual confirmation cover a parallel citation held by an Indian Kanoon authority', async () => {
    const ik: M.MatterBodyV1['authorities'][number] = {
      source: 'search', addedAt: AT, identity: 'found', passages: [],
      authority: { id: 'a-1', ikDocId: '4242', title: 'Zq v. State', citation: `${CITE}; ${OTHER}`, court: 'Zq Court',
        date: null, fetchedAt: AT },
    };
    const s = setup(matterFor(`Relied on ${OTHER} here.`, [ik]));
    await act(async () => { await s.hook.result.current.authorities.confirmManually(OTHER, manual(OTHER)); });
    expect(s.saved().authorities[0]?.manualConfirmation).toBeUndefined();
    expect(s.hook.result.current.authorities.gate.allowed).toBe(false);
    expect(s.hook.result.current.authorities.gateFor('petition').allowed).toBe(false);
  });
});
