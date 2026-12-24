// A judgment added from a search hit whose citation is null must still be found, confirmed and downloaded at once.
// The hook, the real checks rules (identityFromMeta included), the real runChecks and the real gate are wired here;
// only the relay's two answers and the outgoing body builder are fakes.
import { useCallback, useState } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IkDocResponse, IkMetaResponse, IkSearchResponse } from '@arzi/core/api';
import { compareQuotation } from '@arzi/core/citations';
import { extractQuotations } from '@arzi/core/quotation';
import { citeOccurrences, identityFromMeta, propositionFor } from '@arzi/core/checks';
import type * as M from '@arzi/core/matter';
import type { AuthoritiesOptions } from './useAuthorities';
import { useAuthorities } from './useAuthorities';
import { runChecks } from '../authorities/runChecks';
import type { BuildOutgoing, CallResult, ChecksCore, IkClient, JudgmentCache } from '../contract';

const AT = '2026-12-13T10:00:00.000Z';
const MATTER_ID = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';
const PASSAGE = 'A dismissal without notice is void.';
const DOC_TEXT = `First paragraph of the invented judgment.\n\n${PASSAGE}\n\nLast paragraph.`;
const DOC_META = { docId: '4242', title: 'Invented Board v. Invented Clerk', court: 'Invented High Court',
  date: '2001-01-01', citations: ['(2001) 1 INV 1'] };
const HIT = { docId: '4242', title: DOC_META.title, court: DOC_META.court, date: DOC_META.date,
  citation: null, snippet: 'invented snippet' };
const KEY = 'g1:a1#p1:0';

const core: ChecksCore = {
  citeOccurrences, propositionFor, identityFromMeta, compareQuotation, extractQuotations,
  parseSupportOutput: () => null,
  maskDeep: <T,>(v: T) => v,
  findUnmasked: () => [],
  buildMaskMapFromParties: () => ({ entries: [] }),
};
const build: BuildOutgoing = (op, req) => ({ ok: true, body: { op, json: JSON.stringify(req) } as never });
const NOW = (): string => AT;
const REFRESH = (): void => {};
const MODEL = { call: vi.fn() };

const base = { attribution: { text: 'Source attribution', url: 'https://example.com/source' }, costMicroUsd: 1,
  permissions: { allowModelTransfer: true, allowSessionCache: true } };

const initialMatter = (citation: string, withPassage: boolean): M.MatterBodyV1 => {
  const start = DOC_TEXT.indexOf(PASSAGE);
  return {
    kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' },
    parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
    facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [], confirmations: [],
    authorities: withPassage ? [{ authority: { id: 'a1', ikDocId: '4242', title: DOC_META.title, citation,
      court: DOC_META.court, date: DOC_META.date, fetchedAt: AT }, source: 'search', addedAt: AT, identity: 'pending',
      passages: [{ id: 'p1', start, end: start + PASSAGE.length, sha256: '' }] }] : [],
    sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
        paragraphs: [{ id: 'g1', text: `A dismissal without notice is void {{cite:a1#p1}}.`, factIds: [], basis: null }] }] } },
  };
};

const setup = (start: M.MatterBodyV1) => {
  const stored = new Map<string, { meta: unknown; text: string }>();
  const cache: JudgmentCache = { get: (k) => stored.get(k), set: (k, v) => void stored.set(k, v),
    clear: () => stored.clear() };
  const ik = {
    search: vi.fn(async (): Promise<CallResult<IkSearchResponse>> => ({ ok: true,
      data: { ...base, hits: [{ ...HIT }] } })),
    meta: vi.fn(async (): Promise<CallResult<IkMetaResponse>> => ({ ok: true,
      data: { ...base, found: true, meta: DOC_META } })),
    doc: vi.fn(async (): Promise<CallResult<IkDocResponse>> => ({ ok: true,
      data: { ...base, found: true, meta: DOC_META, text: DOC_TEXT } })),
    fragment: vi.fn(),
  } as unknown as IkClient;
  const ids = ['a1', 'p1'];
  const makeOptions = (matter: M.MatterBodyV1, editWith: AuthoritiesOptions['editWith'], newId: () => string): AuthoritiesOptions => ({
    matterId: MATTER_ID, matter, ik, model: MODEL as never, build, core, runChecksFn: runChecks,
    cache, now: NOW, newId, editWith, refreshMe: REFRESH, active: true,
  });
  const hook = renderHook(() => {
    const [matter, setMatter] = useState<M.MatterBodyV1>(start);
    const editWith = useCallback((change: (current: M.MatterBodyV1) => M.MatterBodyV1) => {
      setMatter((current) => change(current));
    }, []);
    const newId = useCallback(() => ids.shift() ?? `id-${String(ids.length)}`, []);
    const authorities = useAuthorities(makeOptions(matter, editWith, newId));
    return { authorities, matter };
  });
  return { hook, ik };
};

beforeEach(() => { vi.restoreAllMocks(); });

describe('useAuthorities: a search hit with no citation, the whole way', () => {
  it('searches, adds, marks, checks, confirms and opens the gate, filling the citation from the lookup', async () => {
    const h = setup(initialMatter('', false));
    const auth = () => h.hook.result.current.authorities;

    let answer: CallResult<IkSearchResponse> | undefined;
    await act(async () => { answer = await auth().search('dismissal without notice', 0); });
    expect(answer?.ok).toBe(true);
    const hit = answer?.ok ? answer.data.hits[0] : undefined;
    expect(hit?.citation).toBeNull();

    await act(async () => { await auth().addHit(hit!); });
    await waitFor(() => expect(auth().entries).toHaveLength(1));
    expect(auth().entries[0]?.authority.citation).toBe('');

    const authorityId = auth().entries[0]!.authority.id;
    await act(async () => { auth().open(authorityId); });
    await waitFor(() => expect(auth().viewer.status).toBe('ready'));
    await waitFor(() => expect(h.hook.result.current.matter.authorities[0]?.authority.citation).toBe('(2001) 1 INV 1'));

    const start = DOC_TEXT.indexOf(PASSAGE);
    await act(async () => { auth().mark(authorityId, start, start + PASSAGE.length); });
    await waitFor(() => expect(h.hook.result.current.matter.authorities[0]?.passages).toHaveLength(1));

    await act(async () => { await auth().runChecksNow(); });
    await waitFor(() => expect(auth().checks.find((row) => row.occurrence.key === KEY)?.identity).toBe('found'));
    const row = auth().checks.find((candidate) => candidate.occurrence.key === KEY);
    expect(row?.quotation).toBe('not_applicable');
    expect(auth().gate.allowed).toBe(false);

    await act(async () => { auth().onConfirm(KEY); });
    await waitFor(() => expect(h.hook.result.current.matter.confirmations).toHaveLength(1));
    await waitFor(() => expect(auth().gate.allowed).toBe(true));
  });

  it('puts an old draft holding an empty citation right at the next check', async () => {
    const h = setup(initialMatter('', true));
    const auth = () => h.hook.result.current.authorities;
    await waitFor(() => expect(auth().checks.find((row) => row.occurrence.key === KEY)?.identity).not.toBe('not_checked'));
    await act(async () => { await auth().runChecksNow(); });
    await waitFor(() => expect(auth().checks.find((row) => row.occurrence.key === KEY)?.identity).toBe('found'));
    await waitFor(() => expect(h.hook.result.current.matter.authorities[0]?.authority.citation).toBe('(2001) 1 INV 1'));
    expect(auth().gate.blocking.every((entry) => entry.reason !== 'not_found')).toBe(true);
  });

  it('keeps a typed citation that really differs as a finding and names typed and found', async () => {
    const h = setup(initialMatter('(2001) 9 INV 999', true));
    const auth = () => h.hook.result.current.authorities;
    await act(async () => { await auth().runChecksNow(); });
    await waitFor(() => expect(auth().checks.find((row) => row.occurrence.key === KEY)?.identity).toBe('details_differ'));
    const row = auth().checks.find((candidate) => candidate.occurrence.key === KEY);
    expect(row?.differingFields).toEqual(['citation']);
    expect((row as unknown as { differingDetails?: unknown })?.differingDetails).toEqual([
      { field: 'citation', typed: '(2001) 9 INV 999', found: '(2001) 1 INV 1' },
    ]);
    expect(auth().gate.allowed).toBe(false);
  });

  it('asks to confirm a title-only judgment when the lookup answers a same-titled judgment', async () => {
    const start = initialMatter('', true);
    const held = start.authorities[0]!;
    held.authority = { ...held.authority, citation: '', court: '', date: null, title: DOC_META.title };
    held.passages = [];
    const otherMeta = { ...DOC_META, docId: '9999', court: 'Other Invented Court', date: '2002-02-02',
      citations: ['(2002) 2 INV 2'] };
    const h = setup(start);
    const answer = { ok: true, data: { ...base, found: true, meta: otherMeta, text: DOC_TEXT } } as const;
    (h.ik.meta as unknown as { mockResolvedValue: (value: unknown) => void }).mockResolvedValue(answer);
    (h.ik.doc as unknown as { mockResolvedValue: (value: unknown) => void }).mockResolvedValue(answer);
    const auth = () => h.hook.result.current.authorities;
    await act(async () => { auth().open(held.authority.id); });
    await waitFor(() => expect(h.hook.result.current.matter.authorities[0]?.identity).toBe('details_differ'));
    await act(async () => { await auth().runChecksNow(); });
    expect(auth().gate.allowed).toBe(false);
  });
});
