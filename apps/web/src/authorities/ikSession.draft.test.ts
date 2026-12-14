// S2-7: a saved draft holds no judgment text beyond the passage the advocate confirmed.
// The Authorities tab is run for real (as in app/useAuthorities.test.tsx) over a fake Indian Kanoon client: one passage
// is read, one confirmation is made, and the body the tab edited is the body a store would write. judgmentLeaks over
// that body and the judgment finds nothing, because the draft keeps offsets and a digest only.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { IkDocResponse, IkMetaResponse } from '@arzi/core/api';
import type { CitationConfirmation, CiteOccurrence } from '@arzi/core/citations';
import type { MaskMap } from '@arzi/core/masking';
import { propositionFor } from '@arzi/core/checks';
import type * as M from '@arzi/core/matter';
import type { AuthoritiesOptions } from '../app/useAuthorities';
import { useAuthorities } from '../app/useAuthorities';
import type { BuildOutgoing, CallResult, ChecksCore, IkClient, JudgmentCache, OutgoingBody, RunChecks } from '../contract';
import { judgmentLeaks } from './ikSession';

const AT = '2026-12-13T10:00:00.000Z';
const MATTER_ID = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';
const MARK = /\{\{cite:([A-Za-z0-9_-]+)#([A-Za-z0-9_-]+)\}\}/g;
const re = (s: string, f: string) => new RegExp(`(?<![\\w])${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}(?![\\w])`, f);
const deep = (v: unknown, f: (s: string) => string): unknown => typeof v === 'string' ? f(v) : Array.isArray(v) ? v.map((x) => deep(x, f))
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x, f)])) : v;
const maskDeep = <T,>(v: T, m: MaskMap) => deep(v, (s) => [...m.entries].sort((a, b) => b.original.length - a.original.length)
  .reduce((t, e) => t.replace(re(e.original, 'gi'), e.token), s)) as T;
const findUnmasked = (t: string, m: MaskMap) => m.entries.filter((e) => re(e.original, 'i').test(t)).map((e) => e.original);

const core: ChecksCore = {
  citeOccurrences: (ps) => ps.flatMap((p) => [...p.text.matchAll(MARK)].map((x, n): CiteOccurrence =>
    ({ key: `${p.id}:${x[1]}#${x[2]}:${n}`, paragraphId: p.id, authorityId: x[1] ?? '', passageId: x[2] ?? '', start: x.index, end: x.index + x[0].length }))),
  propositionFor,
  identityFromMeta: (_claimed, r) => ({ identity: r.kind === 'found' ? 'found' : r.kind === 'not_found' ? 'not_found' : 'lookup_failed', differingFields: [] }),
  compareQuotation: (quote, source) => (source.includes(quote) ? { exact: true, firstDifferenceAt: null } : { exact: false, firstDifferenceAt: 0 }),
  extractQuotations: () => [],
  parseSupportOutput: (raw) => (raw && typeof raw === 'object' ? raw as M.SupportOutput : null),
  maskDeep, findUnmasked,
  buildMaskMapFromParties: (ps) => ({ entries: [...ps].sort((a, b) => a.order - b.order)
    .flatMap((p, i) => [p.name, ...p.aliases].filter((s) => s.trim()).map((original) => ({ original, token: `[[PARTY_${i + 1}]]` }))) }),
};
const build: BuildOutgoing = (op, req, map) => {
  const json = JSON.stringify(maskDeep(req, map));
  if (findUnmasked(json, map).length > 0) return { ok: false, code: 'unmasked_name', message: 'refused' };
  return { ok: true, body: { op, json } as unknown as OutgoingBody<typeof op> };
};

const SLICE = 'No order of eviction is valid without a hearing';
const paragraphText = 'It was held that the order was void {{cite:a1#p1}}.';
const docText = (slice: string) => `An introductory paragraph.\n\n${slice}\n\nA closing paragraph.`;

const matter = (slice: string): M.MatterBodyV1 => {
  const start = docText(slice).indexOf(slice);
  return {
    kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' },
    parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
    facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [], confirmations: [],
    authorities: [{ authority: { id: 'a1', ikDocId: '123456', title: 'Alpha v. Beta', citation: '(2020) 1 ABC 1',
      court: 'High Court', date: '2020-02-02', fetchedAt: AT }, source: 'search', addedAt: AT, identity: 'found',
      passages: [{ id: 'p1', start, end: start + slice.length, sha256: '' }] }],
    sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: 'm', promptVersion: 'v',
        paragraphs: [{ id: 'g1', text: paragraphText, factIds: [], basis: null }] }] } },
  };
};

const hex = async (text: string): Promise<string> => {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text.normalize('NFC').replace(/\s+/g, ' ').trim()));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
};

const KEY = 'g1:a1#p1:0';
const base = { attribution: { text: 'Source: a case-law service', url: 'https://ik.example' }, costMicroUsd: 0,
  permissions: { allowModelTransfer: true, allowSessionCache: true } };
const meta = { docId: '123456', title: 'Alpha v. Beta', court: 'High Court', date: '2020-02-02', citations: ['(2020) 1 ABC 1'] };
const META_OK: CallResult<IkMetaResponse> = { ok: true, data: { ...base, found: true, meta } };
const docOk = (slice: string): CallResult<IkDocResponse> => ({ ok: true, data: { ...base, found: true, meta, text: docText(slice) } });

/** The tab over a fake client, with the body it edits handed back the way a store would hold it. */
const setup = async (slice: string) => {
  const start = matter(slice).authorities[0]!.passages[0]!.start;
  const m = matter(slice);
  m.authorities[0]!.passages[0]!.sha256 = await hex(slice);
  const stored = new Map<string, { meta: unknown; text: string }>();
  const cache: JudgmentCache = { get: vi.fn((k: string) => stored.get(k)), set: vi.fn((k: string, v) => void stored.set(k, v)),
    clear: vi.fn(() => stored.clear()) };
  const ik = { search: vi.fn(), fragment: vi.fn(), meta: vi.fn(async () => META_OK),
    doc: vi.fn(async () => docOk(slice)) };
  const model = { call: vi.fn() };
  let saved: M.MatterBodyV1 = m;
  const runChecksFn = vi.fn(async () => []) as unknown as RunChecks;
  const options = (): AuthoritiesOptions => ({ matterId: MATTER_ID, matter: saved, ik: ik as unknown as IkClient,
    model: model as never, build, core, runChecksFn, cache, now: () => AT, newId: () => 'new-id',
    editWith: (change) => { saved = change(saved); }, refreshMe: () => {}, active: true });
  const hook = renderHook((p: AuthoritiesOptions) => useAuthorities(p), { initialProps: options() });
  return { ...hook, cache, ik, start, matter: m, saved: () => saved, options };
};

describe('a saved draft holds no judgment text beyond the passage confirmed', () => {
  it('keeps offsets and a digest only, so judgmentLeaks finds nothing in the body the tab saved', async () => {
    const h = await setup(SLICE);
    await waitFor(() => expect(h.result.current.passageStateOf('a1', 'p1')).toBe('available'));

    await act(async () => { h.result.current.onConfirm(KEY); });
    await waitFor(() => expect(h.saved().confirmations).toHaveLength(1));

    const body = JSON.stringify(h.saved());
    expect(body).not.toContain(SLICE);
    expect(judgmentLeaks(body, docText(SLICE), [])).toEqual([]);
    // The digest the draft carries is a hash of the passage, not the passage.
    const confirmation = h.saved().confirmations[0] as CitationConfirmation;
    expect(confirmation.passageHash).toBe(await hex(SLICE));
    expect(Object.keys(confirmation).sort()).toEqual(['authorityId', 'confirmedAt', 'ikDocId', 'key', 'paragraphHash',
      'passageId', 'paragraphId', 'propositionHash', 'passageHash'].sort());
  });

  it('lets the confirmed passage back through judgmentLeaks as the one allowed run and holds nothing else', async () => {
    const h = await setup(SLICE);
    await waitFor(() => expect(h.result.current.passageStateOf('a1', 'p1')).toBe('available'));
    await act(async () => { h.result.current.onConfirm(KEY); });
    await waitFor(() => expect(h.saved().confirmations).toHaveLength(1));
    const body = JSON.stringify(h.saved());
    // The passage itself is not in the draft either: it lives only in the session cache, so even the allowed run is
    // absent. Allowing it in the check changes nothing, which is the point.
    expect(judgmentLeaks(body, docText(SLICE), [SLICE])).toEqual([]);
    // The whole judgment is not in a draft that stored a passage text by mistake: this is the check that catches it.
    const leaky = JSON.stringify({ ...h.saved(), bareFacts: `I read that ${SLICE} and the order fell.` });
    expect(judgmentLeaks(leaky, docText(SLICE), []).length).toBeGreaterThan(0);
  });
});
