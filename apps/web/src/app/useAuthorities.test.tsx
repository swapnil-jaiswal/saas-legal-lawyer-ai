// The Authorities tab hook: the passage states, the confirmation, the gate, the one-row recheck,
// aborting on unmount and the passage lookup the drafting side uses.
// Fakes of the core are small and faithful; the real blockUnlisted and
// downloadGate from @arzi/core are used through the hook.
import { buildOutgoing } from '../drafting/outgoing';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IkDocResponse, IkMetaResponse, SupportCheckRequest } from '@arzi/core/api';
import type { CitationCheck, CitationConfirmation, CiteOccurrence } from '@arzi/core/citations';
import type { AuthorityPassage } from '@arzi/core/citations';
import type { MaskMap } from '@arzi/core/masking';
import { propositionFor } from '@arzi/core/checks';
import { buildSectionRequest } from '@arzi/core/sections';
import {
  recordSelfCheck as makeSelfCheckRecord, sanitizeSelfChecks, selfCheckFingerprint, type SelfCheckEntry,
} from '@arzi/core/selfCheck';
import { exportGate } from '@arzi/core/exportGate';
import { loadCatalogue, resolveTemplate } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from '@arzi/core/templateData';
import type { DownloadGate } from '@arzi/core/citations';
import type * as M from '@arzi/core/matter';
import type { AuthoritiesOptions } from './useAuthorities';
import { heldTicket, useAuthorities } from './useAuthorities';
import { runChecks } from '../authorities/runChecks';
import { envelope } from '../authorities/docPermissions';
import type { BuildOutgoing, CallResult, ChecksCore, IkClient, JudgmentCache, OutgoingBody, RunChecks } from '../contract';

const AT = '2026-12-13T10:00:00.000Z';
const MATTER_ID = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';
const PARTS = /zorvan|quillfeather|mirel|tandakar/i;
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
  // The shared rule itself, so a proposition asserted here is the one the app hashes and shows.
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
const CHANGED = 'No order of eviction is quite without a hearing';
const paragraphText = `It was held that the order was void {{cite:a1#p1}}.`;
const docText = (slice: string) => `An introductory paragraph.\n\n${slice}\n\nA closing paragraph.`;

const matter = (text: string, slice: string): M.MatterBodyV1 => {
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
        paragraphs: [{ id: 'g1', text, factIds: [], basis: null }] }] } },
  };
};

const hex = async (text: string): Promise<string> => {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text.normalize('NFC').replace(/\s+/g, ' ').trim()));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
};

const KEY = 'g1:a1#p1:0';
const confirmationFor = async (slice: string): Promise<CitationConfirmation> => ({
  key: KEY, passageId: 'p1', paragraphId: 'g1', authorityId: 'a1', ikDocId: '123456', confirmedAt: AT,
  paragraphHash: await hex(paragraphText), propositionHash: await hex('It was held that the order was void.'),
  passageHash: await hex(slice),
});

const base = { attribution: { text: 'Source: a case-law service', url: 'https://ik.example' }, costMicroUsd: 0,
  permissions: { allowModelTransfer: true, allowSessionCache: true } };
const meta = { docId: '123456', title: 'Alpha v. Beta', court: 'High Court', date: '2020-02-02', citations: ['(2020) 1 ABC 1'] };
const META_OK: CallResult<IkMetaResponse> = { ok: true, data: { ...base, found: true, meta } };
const FAIL = { ok: false as const, status: 502, code: 'upstream_error' as const, message: 'x', retryable: true };

type DocAnswer = CallResult<IkDocResponse>;
const docOk = (slice: string): DocAnswer => ({ ok: true, data: { ...base, found: true, meta, text: docText(slice) } });

const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
};

const setup = async (o: { matter?: M.MatterBodyV1; doc?: DocAnswer | ((body: unknown) => Promise<DocAnswer>);
  runChecksFn?: RunChecks; active?: boolean; build?: BuildOutgoing } = {}) => {
  const m = o.matter ?? matter(paragraphText, SLICE);
  const stored = new Map<string, { meta: unknown; text: string }>();
  const cache: JudgmentCache = { get: vi.fn((k: string) => stored.get(k)), set: vi.fn((k: string, v) => void stored.set(k, v)), clear: vi.fn(() => stored.clear()) };
  const answer = o.doc ?? docOk(SLICE);
  const ik = { search: vi.fn(), fragment: vi.fn(), meta: vi.fn(async () => META_OK),
    doc: vi.fn(async (body: unknown) => (typeof answer === 'function' ? answer(body) : answer)) };
  const model = { call: vi.fn(async () => ({ ok: true as const, data: { task: 'support_check' as const, requestId: 'r', truncated: false,
    output: { verdict: 'supports', reason: 'it says so' }, usage: { model: 'light', promptVersion: 'v', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
    drafts: { used: 1, limit: 10, remaining: 9 } } })) };
  const runChecksFn = o.runChecksFn ?? vi.fn(async () => []) as unknown as RunChecks;
  const editWith = vi.fn();
  const options = (next: M.MatterBodyV1): AuthoritiesOptions => ({ matterId: MATTER_ID, matter: next, ik: ik as unknown as IkClient,
    model: model as never, build: o.build ?? build, core, runChecksFn, cache, now: () => AT, newId: () => 'new-id',
    editWith: (change) => { editWith.mock.calls.push([change]); }, refreshMe: () => {}, active: o.active === true });
  const hook = renderHook((p: AuthoritiesOptions) => useAuthorities(p), { initialProps: options(m) });
  return { ...hook, ik, model, cache, runChecksFn, editWith, initial: m, options };
};

const rowsFor = (m: M.MatterBodyV1, over: Partial<CitationCheck> = {}): CitationCheck[] =>
  core.citeOccurrences(m.sections.grounds!.revisions[0]!.paragraphs).map((occurrence): CitationCheck => ({
    occurrence, proposition: 'It was held that the order was void.', identity: 'found', quotation: 'not_applicable',
    support: 'supported', laterTreatment: 'not_checked', differingFields: [], firstDifferenceAt: null, supportReason: null,
    supportOutcome: 'supports', passageStatus: 'available', ...over }));

afterEach(() => vi.restoreAllMocks());

describe('useAuthorities: a passage whose text changed (point 1)', () => {
  it('is a state of its own: the confirmation lapses and the gate blocks', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    m.confirmations = [await confirmationFor(SLICE)];
    const runChecksFn = vi.fn(async (input: { matter: M.MatterBodyV1 }) =>
      rowsFor(input.matter, { passageStatus: 'changed', quotation: 'not_checked' }));
    const h = await setup({ matter: m, doc: docOk(CHANGED), runChecksFn: runChecksFn as unknown as RunChecks, active: true });
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
    await act(async () => { await h.result.current.runChecksNow(); });
    await waitFor(() => expect(h.result.current.states.get(KEY)).toBe('lapsed'));
    expect(h.result.current.passageText(KEY)).toBe(CHANGED);
    // The row the run returned lands after its own hash pass: wait for that row, never for a moment in between.
    await waitFor(() => expect(h.result.current.checks[0]?.identity).toBe('found'));
    expect(h.result.current.checks[0]?.passageStatus).toBe('changed');
    expect(h.result.current.gate.allowed).toBe(false);
    expect(h.result.current.gate.blocking).toContainEqual({ key: KEY, reason: 'lapsed' });
  });

  it('says changed as soon as the read finds it changed, before any run has a row', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    m.confirmations = [await confirmationFor(SLICE)];
    // No run is made: the row on screen is the snapshot's own, which has to say what the read found.
    const h = await setup({ matter: m, doc: docOk(CHANGED), active: true });
    await waitFor(() => expect(h.result.current.states.get(KEY)).toBe('lapsed'));
    expect(h.result.current.checks[0]?.identity).toBe('not_checked');
    expect(h.result.current.checks[0]?.passageStatus).toBe('changed');
    expect(h.result.current.gate.allowed).toBe(false);
    expect(h.result.current.gate.blocking.map((entry) => entry.key)).toContain(KEY);
  });

  it('keeps a confirmation current when the text it reads again is unchanged', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    m.confirmations = [await confirmationFor(SLICE)];
    const h = await setup({ matter: m, doc: docOk(SLICE), active: true });
    await waitFor(() => expect(h.result.current.states.get(KEY)).toBe('current'));
    expect(h.result.current.passageText(KEY)).toBe(SLICE);
  });
});

describe('useAuthorities: a passage that could not be read this session (point 1)', () => {
  it('is never shown as found and blocks the download until it is read again', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    m.confirmations = [await confirmationFor(SLICE)];
    const runChecksFn = vi.fn(async (input: { matter: M.MatterBodyV1 }) => rowsFor(input.matter, { passageStatus: 'lookup_failed', support: 'not_checked', supportOutcome: 'lookup_failed' })) as unknown as RunChecks;
    const h = await setup({ matter: m, doc: FAIL, runChecksFn, active: true });
    await act(async () => { await h.result.current.runChecksNow(); });
    await waitFor(() => expect(h.result.current.checks[0]?.passageStatus).toBe('lookup_failed'));
    expect(h.result.current.passageText(KEY)).toBeNull();
    expect(h.result.current.gate.allowed).toBe(false);
    expect(h.result.current.gate.blocking).toContainEqual({ key: KEY, reason: 'lookup_failed' });
  });
});

// The paragraph puts the marker after the full stop: the shared rule attributes it to the sentence before it, and
// that one string is both what the row shows and what a confirmation hashes.
const AFTER_STOP = 'It was held that the order was void. {{cite:a1#p1}}';
const confirmationAfterStop = async (): Promise<CitationConfirmation> => ({
  key: KEY, passageId: 'p1', paragraphId: 'g1', authorityId: 'a1', ikDocId: '123456', confirmedAt: AT,
  paragraphHash: await hex(AFTER_STOP), propositionHash: await hex('It was held that the order was void.'),
  passageHash: await hex(SLICE),
});

describe('useAuthorities: one snapshot decides the rows and the gate (point 1)', () => {
  it('decides nothing while the passage is still being read', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    m.confirmations = [await confirmationFor(SLICE)];
    const heldDoc = deferred<DocAnswer>();
    const j = await setup({ matter: m, doc: () => heldDoc.promise, active: true });
    await act(async () => { await j.result.current.runChecksNow(); });
    // Not lapsed and not current: the session has not read the passage the confirmation points at.
    expect(j.result.current.states.get(KEY)).toBeUndefined();
    expect(j.result.current.states.size).toBe(0);
    expect(j.result.current.checks[0]?.identity).toBe('not_checked');
    expect(j.result.current.checks[0]?.supportReason).toMatch(/^Checking/);
    expect(j.result.current.gate.allowed).toBe(false);
    await act(async () => { heldDoc.resolve(docOk(SLICE)); });
    await waitFor(() => expect(j.result.current.states.get(KEY)).toBe('current'));
  });

  it('keeps a stored confirmation current when the checks land before the judgment text', async () => {
    const m = matter(AFTER_STOP, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    m.confirmations = [await confirmationAfterStop()];
    const heldDoc = deferred<DocAnswer>();
    const runChecksFn = vi.fn(async (input: { matter: M.MatterBodyV1 }) => rowsFor(input.matter)) as unknown as RunChecks;
    const j = await setup({ matter: m, doc: () => heldDoc.promise, runChecksFn, active: true });
    await act(async () => { await j.result.current.runChecksNow(); });
    await act(async () => { heldDoc.resolve(docOk(SLICE)); });
    await waitFor(() => expect(j.result.current.passagesLoaded).toBe(true));
    await waitFor(() => expect(j.result.current.states.get(KEY)).toBe('current'));
    expect(j.result.current.checks[0]?.identity).toBe('found');
    expect(j.result.current.gate.allowed).toBe(true);
  });

  it('keeps a stored confirmation current when the judgment text lands before the checks', async () => {
    const m = matter(AFTER_STOP, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    m.confirmations = [await confirmationAfterStop()];
    const heldRows = deferred<CitationCheck[]>();
    const runChecksFn = vi.fn(async () => heldRows.promise) as unknown as RunChecks;
    const j = await setup({ matter: m, runChecksFn, active: true });
    await waitFor(() => expect(j.result.current.states.get(KEY)).toBe('current'));
    expect(j.result.current.gate.allowed).toBe(false);
    await act(async () => { heldRows.resolve(rowsFor(m)); });
    await waitFor(() => expect(j.result.current.checks[0]?.identity).toBe('found'));
    expect(j.result.current.states.get(KEY)).toBe('current');
    expect(j.result.current.gate.allowed).toBe(true);
  });

  it('drops a result of an older generation instead of showing it', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    m.confirmations = [await confirmationFor(SLICE)];
    const j = await setup({ matter: m, doc: docOk(SLICE), active: true });
    await waitFor(() => expect(j.result.current.states.get(KEY)).toBe('current'));
    // A change to the paragraph while the hashes of the older body are still in flight: no snapshot computed
    // from the older body may land, so nothing says Current for the old text.
    const changed = matter('It was held that the order was void throughout {{cite:a1#p1}}.', SLICE);
    changed.authorities = m.authorities;
    changed.confirmations = m.confirmations;
    j.rerender(j.options(changed));
    expect(j.result.current.states.get(KEY)).toBeUndefined();
    await waitFor(() => expect(j.result.current.states.get(KEY)).toBe('lapsed'));
    expect(j.result.current.gate.allowed).toBe(false);
  });
});

describe('useAuthorities: the paid fetch waits for the tab (point 2)', () => {
  it('makes no call while the tab is closed and one per judgment once it is open', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    const second = {
      authority: { id: 'a2', ikDocId: '654321', title: 'Alpha v. Beta (second)', citation: '(2020) 1 ABC 2',
        court: 'High Court', date: '2020-02-02', fetchedAt: AT },
      source: 'search' as const, addedAt: AT, identity: 'found' as const,
      passages: [{ id: 'p2', start: docText(SLICE).indexOf(SLICE), end: docText(SLICE).indexOf(SLICE) + SLICE.length, sha256: '' }],
    };
    m.authorities.push(second);
    m.sections.grounds!.revisions[0]!.paragraphs[0]!.text = 'Two marks {{cite:a1#p1}} and {{cite:a2#p2}}.';
    const doc = vi.fn(async () => docOk(SLICE));
    const j = await setup({ matter: m, doc, active: false });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(doc).not.toHaveBeenCalled();
    expect(j.result.current.passagesLoaded).toBe(false);
    expect(j.result.current.gate.allowed).toBe(false);

    j.rerender({ ...j.options(m), active: true });
    await waitFor(() => expect(j.result.current.passagesLoaded).toBe(true));
    await waitFor(() => expect(doc).toHaveBeenCalledTimes(2)); // one call per judgment, never one per passage

    // Closed and opened again: this session already holds the judgment, so it is not fetched a second time.
    j.rerender({ ...j.options(m), active: false });
    j.rerender({ ...j.options(m), active: true });
    await waitFor(() => expect(j.result.current.passagesLoaded).toBe(true));
    expect(doc).toHaveBeenCalledTimes(2);
  });
});

describe('useAuthorities: unlisted citations in the current text (point 1)', () => {
  it('counts a listed citation that stands in the text without a marker', async () => {
    const citation = ['(2031)', '4', 'ZQX', '912'].join(' ');
    const m = matter(`The rule in ${citation} applies here {{cite:a1#p1}}.`, SLICE);
    m.authorities[0]!.authority.citation = citation;
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    const h = await setup({ matter: m });
    await waitFor(() => expect(h.result.current.gate.unlisted).toBe(1));
    expect(h.result.current.gate.allowed).toBe(false);
    m.earlierProceedingRefs = [citation];
    h.rerender(h.options({ ...m }));
    await waitFor(() => expect(h.result.current.gate.unlisted).toBe(0));
  });

  it('counts a plain unlisted citation the shared scanner finds', async () => {
    const text = `The rule in ${['(2032)', '4', 'ZQX', '912'].join(' ')} applies here {{cite:a1#p1}}.`;
    const m = matter(text, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    const h = await setup({ matter: m });
    await waitFor(() => expect(h.result.current.gate.unlisted).toBeGreaterThanOrEqual(1));
    expect(h.result.current.gate.allowed).toBe(false);
  });
});

describe('useAuthorities: a result belongs to its own paragraph and revision (point 6)', () => {
  it('is not shown after the paragraph text changes', async () => {
    const m = matter(paragraphText, SLICE);
    const runChecksFn = vi.fn(async (input: { matter: M.MatterBodyV1 }) => rowsFor(input.matter)) as unknown as RunChecks;
    const h = await setup({ matter: m, runChecksFn, active: true });
    await act(async () => { await h.result.current.runChecksNow(); });
    await waitFor(() => expect(h.result.current.checks[0]?.identity).toBe('found'));

    const changed = matter('It was held that the order was void throughout {{cite:a1#p1}}.', SLICE);
    h.rerender(h.options(changed));
    await waitFor(() => expect(h.result.current.checks[0]?.identity).toBe('not_checked'));
  });

  it('resolves a marked passage directly by authority and passage id', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    const h = await setup({ matter: m, active: true });
    await waitFor(() => expect(h.result.current.passageFor('a1', 'p1')).toBe(SLICE));
    expect(h.result.current.passageFor('missing', 'p1')).toBeNull();
    expect(h.result.current.passageFor('missing', 'p1')).toBeNull();
  });
});

describe('useAuthorities: a recheck of one row and the paid check (points 5 and 7)', () => {
  it('runs only that occurrence, and overlapping checks of it are prevented', async () => {
    const m = matter(`${paragraphText} Again {{cite:a1#p1}}.`, SLICE);
    const pending = deferred<CitationCheck[]>();
    const runner = vi.fn(async (_input: unknown, _deps: unknown): Promise<CitationCheck[]> => pending.promise);
    const h = await setup({ matter: m, runChecksFn: runner as unknown as RunChecks });
    act(() => { h.result.current.onRecheck(KEY); h.result.current.onRecheck(KEY); });
    expect(runner).toHaveBeenCalledTimes(1);
    expect(runner.mock.calls[0]?.[0]).toMatchObject({ only: [KEY], support: true });
    await act(async () => { pending.resolve([]); });
  });

  it('runs the local checks without a model call and the support check only when asked', async () => {
    const m = matter(paragraphText, SLICE);
    const runner = vi.fn(async (_input: unknown, _deps: unknown): Promise<CitationCheck[]> => []);
    const h = await setup({ matter: m, runChecksFn: runner as unknown as RunChecks });
    await act(async () => { await h.result.current.runChecksNow(); });
    expect(runner.mock.calls[0]?.[0]).toMatchObject({ support: false });
    await act(async () => { await h.result.current.checkSupport(KEY); });
    expect(runner.mock.calls[1]?.[0]).toMatchObject({ only: [KEY], support: true });
    await act(async () => { await h.result.current.checkAll(); });
    expect(runner.mock.calls[2]?.[0]).toMatchObject({ only: [KEY], support: true });
  });

  it('offers the exact masked text that would be sent', async () => {
    const named = 'It was held that Zorvan Quillfeather was not heard {{cite:a1#p1}}.';
    const m = matter(named, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    const h = await setup({ matter: m, active: true });
    await waitFor(() => expect(h.result.current.passageFor('a1', 'p1')).toBe(SLICE));
    const preview = h.result.current.supportPreview(KEY);
    expect(preview.ok).toBe(true);
    if (preview.ok) {
      expect(preview.text).not.toMatch(PARTS);
      const body = JSON.parse(preview.text) as SupportCheckRequest;
      expect(body).toMatchObject({ task: 'support_check', passage: SLICE });
      expect(body.proposition).toContain('[[PARTY_1]]');
    }
  });
});

describe('useAuthorities: one press at a time (point 2)', () => {
  it('counts every key of "Check all" as in progress, so a recheck during it buys nothing twice', async () => {
    const m = matter(`${paragraphText} Again {{cite:a1#p1}}.`, SLICE);
    const pending = deferred<CitationCheck[]>();
    const runner = vi.fn(async (_input: unknown, _deps: unknown): Promise<CitationCheck[]> => pending.promise);
    const h = await setup({ matter: m, runChecksFn: runner as unknown as RunChecks });
    const keys = h.result.current.occurrences.map((occurrence) => occurrence.key);
    expect(keys).toHaveLength(2);
    act(() => { void h.result.current.checkAll(); });
    expect(runner).toHaveBeenCalledTimes(1);
    // A recheck of the second row while "Check all" runs: the same support check would be paid for twice.
    await act(async () => { await h.result.current.checkSupport(keys[1]!); });
    expect(runner).toHaveBeenCalledTimes(1);
    expect(h.result.current.checksError).toMatch(/already running/);
    await act(async () => { pending.resolve([]); });
    // Once the run is over, the same press is taken.
    act(() => { void h.result.current.onRecheck(keys[1]!); });
    expect(runner).toHaveBeenCalledTimes(2);
    expect(runner.mock.calls[1]?.[0]).toMatchObject({ only: [keys[1]], support: true });
  });

  // LOW 32: the already-running line speaks for every run still going. One of two overlapping runs ending must not
  // clear it while the other still runs; only when the last one ends does it go.
  it('keeps the already-running line until the last of two overlapping runs has ended', async () => {
    const m = matter(`${paragraphText} Again {{cite:a1#p1}}.`, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    const first = deferred<CitationCheck[]>();
    const second = deferred<CitationCheck[]>();
    let call = 0;
    const runner = vi.fn(async (_input: unknown, _deps: unknown): Promise<CitationCheck[]> => {
      call += 1;
      return call === 1 ? first.promise : second.promise;
    });
    const h = await setup({ matter: m, runChecksFn: runner as unknown as RunChecks });
    const keys = h.result.current.occurrences.map((occurrence) => occurrence.key);
    expect(keys).toHaveLength(2);
    // Two single-key support runs on different keys: each takes its own slot, so both run at once.
    act(() => { void h.result.current.checkSupport(keys[0]!); });
    act(() => { void h.result.current.checkSupport(keys[1]!); });
    expect(runner).toHaveBeenCalledTimes(2);
    // A third press repeats a key that is in flight: it is refused and says so.
    await act(async () => { await h.result.current.checkSupport(keys[0]!); });
    expect(h.result.current.checksError).toMatch(/already running/);
    // The first run ends while the second still runs: the line is still true.
    await act(async () => { first.resolve([]); });
    expect(h.result.current.checksError).toMatch(/already running/);
    // The last run ends: now the line goes.
    await act(async () => { second.resolve([]); });
    expect(h.result.current.checksError).toBeNull();
  });
});

describe('useAuthorities: a free run keeps what was paid for (point 3)', () => {
  it('keeps the support result of a row whose paragraph, proposition and passage have not changed', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    const runner = vi.fn(async (input: { matter: M.MatterBodyV1; support: boolean }) => (input.support
      ? rowsFor(input.matter)
      : rowsFor(input.matter, { support: 'not_checked', supportOutcome: 'not_run', supportReason: null })));
    const h = await setup({ matter: m, runChecksFn: runner as unknown as RunChecks, active: true });
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
    // Opening the tab starts its own free run, and a press made while a check runs is refused: wait for that run to
    // be over before pressing, so the paid answer is a fact about the press and not about the processor's speed.
    await waitFor(() => expect(runner).toHaveBeenCalledWith(expect.objectContaining({ support: false }), expect.anything()));
    await waitFor(() => expect(h.result.current.checksBusy).toBe(false));
    await act(async () => { await h.result.current.checkSupport(KEY); });
    await waitFor(() => expect(h.result.current.checks[0]?.support).toBe('supported'));

    await act(async () => { await h.result.current.runChecksNow(); });
    await waitFor(() => expect(h.result.current.checks[0]?.identity).toBe('found'));
    expect(h.result.current.checks[0]?.support).toBe('supported');
    expect(h.result.current.checks[0]?.supportOutcome).toBe('supports');

    // A changed paragraph is another proposition: the old answer belongs to text that is gone.
    const changed = matter('It was held that the order was void throughout {{cite:a1#p1}}.', SLICE);
    changed.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    h.rerender(h.options(changed));
    await act(async () => { await h.result.current.runChecksNow(); });
    await waitFor(() => expect(h.result.current.checks[0]?.identity).toBe('found'));
    expect(h.result.current.checks[0]?.support).toBe('not_checked');
  });
});

describe('useAuthorities: a passage travels only when its text still matches (point 5)', () => {
  it('gives a draft no passage whose stored digest no longer matches', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(CHANGED);
    const h = await setup({ matter: m, doc: docOk(SLICE), active: true });
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
    expect(h.result.current.passageStateOf('a1', 'p1')).toBe('changed');
    expect(h.result.current.passageFor('a1', 'p1')).toBeNull();
    // The row still shows what it read, so the advocate can see what changed.
    expect(h.result.current.passageText(KEY)).toBe(SLICE);
  });

  it('gives a draft no passage this session has not read', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    const h = await setup({ matter: m });
    expect(h.result.current.passageStateOf('a1', 'p1')).toBe('unread');
    expect(h.result.current.passageFor('a1', 'p1')).toBeNull();
  });
});

describe('useAuthorities: the rows of the last snapshot while a new one is hashed (point 5)', () => {
  const S1 = 'No order of eviction is valid without a hearing';
  const S2 = 'Silence of the record cannot cure a want of notice';
  const TWO_DOC = `An introductory paragraph.\n\n${S1}\n\n${S2}\n\nA closing paragraph.`;
  const P1_TEXT = 'It was held that the order was void {{cite:a1#p1}}.';
  const P2_TEXT = 'The record is silent, so it cannot cure this {{cite:a1#p2}}.';

  /** Two paragraphs, each with its own mark, both pointing at the same judgment. */
  const twoParagphMatter = (second: string): M.MatterBodyV1 => {
    const m = matter(P1_TEXT, S1);
    const at1 = TWO_DOC.indexOf(S1);
    const at2 = TWO_DOC.indexOf(S2);
    m.authorities[0]!.passages = [
      { id: 'p1', start: at1, end: at1 + S1.length, sha256: '' },
      { id: 'p2', start: at2, end: at2 + S2.length, sha256: '' },
    ];
    m.sections.grounds!.revisions[0]!.paragraphs = [
      { id: 'g1', text: P1_TEXT, factIds: [], basis: null },
      { id: 'g2', text: second, factIds: [], basis: null },
    ];
    return m;
  };

  const twoConfirmations = async (m: M.MatterBodyV1): Promise<CitationConfirmation[]> => {
    const paragraphs = new Map(m.sections.grounds!.revisions[0]!.paragraphs.map((paragraph) => [paragraph.id, paragraph]));
    const slices: Record<string, string> = { p1: S1, p2: S2 };
    return Promise.all(core.citeOccurrences([...paragraphs.values()]).map(async (occurrence) => {
      const paragraph = paragraphs.get(occurrence.paragraphId)!;
      return {
        key: occurrence.key, passageId: occurrence.passageId, paragraphId: paragraph.id, authorityId: 'a1',
        ikDocId: '123456', confirmedAt: AT, paragraphHash: await hex(paragraph.text),
        propositionHash: await hex(propositionFor(paragraph.text, occurrence.start)),
        passageHash: await hex(slices[occurrence.passageId]!),
      };
    }));
  };

  it('keeps the row of an untouched paragraph visible and the gate shut until the new snapshot lands', async () => {
    const m = twoParagphMatter(P2_TEXT);
    m.authorities[0]!.passages[0]!.sha256 = await hex(S1);
    m.authorities[0]!.passages[1]!.sha256 = await hex(S2);
    m.confirmations = await twoConfirmations(m);
    const doc = (): Promise<DocAnswer> => Promise.resolve({
      ok: true, data: { ...base, found: true, meta, text: TWO_DOC } } as DocAnswer);
    const runner = vi.fn(async (input: { matter: M.MatterBodyV1 }) => rowsFor(input.matter)) as unknown as RunChecks;
    const h = await setup({ matter: m, doc, runChecksFn: runner, active: true });
    await act(async () => { await h.result.current.runChecksNow(); });
    await waitFor(() => expect(h.result.current.gate.allowed).toBe(true));
    expect(h.result.current.checks.map((check) => check.identity)).toEqual(['found', 'found']);

    // One paragraph is edited while the new snapshot is still being hashed: the other row stays as it read, the
    // edited row says Checking, nothing shows a stale approval and the gate is shut.
    const sections = m.sections.grounds!;
    const edited = 'The record is silent, so it cannot cure the want of notice {{cite:a1#p2}}.';
    const changed: M.MatterBodyV1 = {
      ...m,
      sections: {
        ...m.sections,
        grounds: {
          ...sections,
          revisions: [{ ...sections.revisions[0]!, paragraphs: [
            sections.revisions[0]!.paragraphs[0]!,
            { ...sections.revisions[0]!.paragraphs[1]!, text: edited },
          ] }],
        },
      },
    };
    h.rerender(h.options(changed));
    expect(h.result.current.states.size).toBe(0);
    expect(h.result.current.checks[0]?.identity).toBe('found');
    expect(h.result.current.checks[1]?.identity).toBe('not_checked');
    expect(h.result.current.checks[1]?.supportReason).toMatch(/^Checking/);
    expect(h.result.current.gate.allowed).toBe(false);

    // Once the new snapshot lands every row comes from it, and the edited paragraph is not shown as found.
    await waitFor(() => expect(h.result.current.states.size).toBe(2));
    expect(h.result.current.checks[0]?.identity).toBe('found');
    expect(h.result.current.checks[1]?.identity).toBe('not_checked');
    expect(h.result.current.gate.allowed).toBe(false);
  });

  it('shows nothing old when the register or the read of the passages moved', async () => {
    const m = twoParagphMatter(P2_TEXT);
    m.authorities[0]!.passages[0]!.sha256 = await hex(S1);
    m.authorities[0]!.passages[1]!.sha256 = await hex(S2);
    const runner = vi.fn(async (input: { matter: M.MatterBodyV1 }) => rowsFor(input.matter)) as unknown as RunChecks;
    const h = await setup({ matter: m, doc: (): Promise<DocAnswer> => Promise.resolve(docOk(S1)), runChecksFn: runner, active: true });
    await act(async () => { await h.result.current.runChecksNow(); });
    await waitFor(() => expect(h.result.current.checks[0]?.identity).toBe('found'));

    // A mark is removed from the register: every row goes back to Checking rather than showing what it read before.
    const without = twoParagphMatter(P2_TEXT);
    without.authorities[0]!.passages = [m.authorities[0]!.passages[0]!];
    h.rerender(h.options(without));
    expect(h.result.current.checks.every((check) => check.identity === 'not_checked')).toBe(true);
    expect(h.result.current.gate.allowed).toBe(false);
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
  });
});

describe('useAuthorities: a marker whose passage left the register (point 3)', () => {
  it('is decided once the passages are read: the row says so and the gate stays shut', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    const h = await setup({ matter: m, active: true });
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
    await waitFor(() => expect(h.result.current.checks[0]?.supportReason).toBeNull());

    // The mark is removed and the marker stays in the paragraph: nothing is being read for it any more.
    const without = matter(paragraphText, SLICE);
    without.authorities[0]!.passages = [];
    h.rerender(h.options(without));
    await waitFor(() => expect(h.result.current.checks[0]?.supportReason).toMatch(/no longer in the list/));
    expect(h.result.current.checks[0]?.identity).toBe('not_checked');
    expect(h.result.current.checks[0]?.passageStatus).toBe('not_found');
    expect(h.result.current.gate.allowed).toBe(false);
    expect(h.result.current.gate.blocking).toContainEqual({ key: KEY, reason: 'missing' });
  });

  it('still says Checking while the passages have not been read at all', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages = [];
    const h = await setup({ matter: m, active: false });
    expect(h.result.current.checks[0]?.supportReason).toMatch(/^Checking/);
    expect(h.result.current.gate.allowed).toBe(false);
  });

  it('names only the row whose passage went, and leaves the other marker as it was', async () => {
    const BOTH = 'It was held that the order was void {{cite:a1#p1}} and again {{cite:a1#p9}}.';
    const m = matter(BOTH, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    const h = await setup({ matter: m, active: true });
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
    await waitFor(() => {
      const checks = h.result.current.checks;
      expect(checks).toHaveLength(2);
      expect(checks[0]?.supportReason).toBeNull();
      expect(checks[1]?.supportReason).toMatch(/no longer in the list/);
    });
    const [kept, gone] = h.result.current.checks;
    expect(kept?.supportReason).toBeNull();
    expect(kept?.passageStatus).toBe('available');
    expect(gone?.supportReason).toMatch(/no longer in the list/);
    expect(gone?.passageStatus).toBe('not_found');
    expect(h.result.current.gate.allowed).toBe(false);
  });
});

describe('useAuthorities: a read restarted while the judgment is still being fetched (point 4)', () => {
  const copiedRegister = (m: M.MatterBodyV1): M.MatterBodyV1 =>
    ({ ...m, authorities: m.authorities.map((entry) => ({ ...entry })) });

  it('waits for the same fetch, then reads the passage instead of saying it could not be read', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    m.confirmations = [await confirmationFor(SLICE)];
    const heldDoc = deferred<DocAnswer>();
    const doc = vi.fn(async () => heldDoc.promise);
    const h = await setup({ matter: m, doc, active: true });
    await waitFor(() => expect(doc).toHaveBeenCalledTimes(1));

    // The register gets a new identity while the first fetch still runs: the read effect starts again.
    h.rerender(h.options(copiedRegister(m)));
    expect(h.result.current.passageStateOf('a1', 'p1')).toBe('unread');

    await act(async () => { heldDoc.resolve(docOk(SLICE)); });
    await waitFor(() => expect(h.result.current.passageStateOf('a1', 'p1')).toBe('available'));
    expect(doc).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(h.result.current.states.get(KEY)).toBe('current'));
  });

  it('forgets a failed fetch, so a later read tries again', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    const answers: DocAnswer[] = [FAIL, docOk(SLICE)];
    const doc = vi.fn(async () => answers.shift() ?? docOk(SLICE));
    const h = await setup({ matter: m, doc, active: true });
    await waitFor(() => expect(h.result.current.passageStateOf('a1', 'p1')).toBe('unreadable'));
    expect(doc).toHaveBeenCalledTimes(1);
    h.rerender(h.options(copiedRegister(m)));
    await waitFor(() => expect(doc).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(h.result.current.passageStateOf('a1', 'p1')).toBe('available'));
  });

  it('drops everything when the workspace closes while the fetch runs', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    const heldDoc = deferred<DocAnswer>();
    const doc = vi.fn(async () => heldDoc.promise);
    const h = await setup({ matter: m, doc, active: true });
    await waitFor(() => expect(doc).toHaveBeenCalledTimes(1));
    h.unmount();
    await act(async () => { heldDoc.resolve(docOk(SLICE)); });
    expect(doc).toHaveBeenCalledTimes(1);
  });
});

describe('useAuthorities: only the run that took the slots owns the busy flags (point 1)', () => {
  it('leaves the flags of a held "Check all" set when a recheck is refused', async () => {
    const m = matter(`${paragraphText} Again {{cite:a1#p1}}.`, SLICE);
    const pending = deferred<CitationCheck[]>();
    const runner = vi.fn(async (_input: unknown, _deps: unknown): Promise<CitationCheck[]> => pending.promise);
    const h = await setup({ matter: m, runChecksFn: runner as unknown as RunChecks });
    const keys = h.result.current.occurrences.map((occurrence) => occurrence.key);
    await act(async () => { void h.result.current.checkAll(); });
    expect(h.result.current.supportBusy).toBe(true);
    expect(h.result.current.checksBusy).toBe(true);

    // A refused press runs no work: it may not clear the flags of the run that is still going.
    await act(async () => { await h.result.current.checkSupport(keys[1]!); });
    expect(runner).toHaveBeenCalledTimes(1);
    expect(h.result.current.checksError).toMatch(/already running/);
    expect(h.result.current.supportBusy).toBe(true);
    expect(h.result.current.checksBusy).toBe(true);

    await act(async () => { pending.resolve([]); });
    expect(h.result.current.supportBusy).toBe(false);
    expect(h.result.current.checksBusy).toBe(false);
  });

  it('leaves the flag of a held local run set when another local run is refused', async () => {
    const m = matter(paragraphText, SLICE);
    const pending = deferred<CitationCheck[]>();
    const runner = vi.fn(async (_input: unknown, _deps: unknown): Promise<CitationCheck[]> => pending.promise);
    const h = await setup({ matter: m, runChecksFn: runner as unknown as RunChecks });
    await act(async () => { void h.result.current.runChecksNow(); });
    expect(h.result.current.checksBusy).toBe(true);
    await act(async () => { await h.result.current.runChecksNow(); });
    expect(runner).toHaveBeenCalledTimes(1);
    expect(h.result.current.checksError).toMatch(/already running/);
    expect(h.result.current.checksBusy).toBe(true);
    await act(async () => { pending.resolve([]); });
    expect(h.result.current.checksBusy).toBe(false);
  });

  it('sets no flag at all for a press refused while a paid run holds every key', async () => {
    const m = matter(`${paragraphText} Again {{cite:a1#p1}}.`, SLICE);
    const pending = deferred<CitationCheck[]>();
    const runner = vi.fn(async (_input: unknown, _deps: unknown): Promise<CitationCheck[]> => pending.promise);
    const h = await setup({ matter: m, runChecksFn: runner as unknown as RunChecks });
    await act(async () => { void h.result.current.checkAll(); });
    await act(async () => { await h.result.current.checkAll(); });
    expect(runner).toHaveBeenCalledTimes(1);
    expect(h.result.current.supportBusy).toBe(true);
    await act(async () => { pending.resolve([]); });
    expect(h.result.current.supportBusy).toBe(false);
  });
});

describe('useAuthorities: the workspace closing (point 3)', () => {
  it('aborts its own work on unmount and passes the signal to the runner', async () => {
    const m = matter(paragraphText, SLICE);
    const held = deferred<CitationCheck[]>();
    const runner = vi.fn(async (_input: unknown, _deps: unknown): Promise<CitationCheck[]> => held.promise);
    const h = await setup({ matter: m, runChecksFn: runner as unknown as RunChecks });
    act(() => { void h.result.current.runChecksNow(); });
    const signal = (runner.mock.calls[0]?.[1] as { signal?: AbortSignal } | undefined)?.signal;
    expect(signal?.aborted).toBe(false);
    h.unmount();
    expect(signal?.aborted).toBe(true);
    // The work that was already running finishes on an aborted signal: nothing is applied.
    await act(async () => { held.resolve([]); });
    expect(h.result.current.checks[0]?.identity).toBe('not_checked');
  });
});

// ---- A passage travels to the model only when the terms allow it (finding 2) ----

/** The same document, with the permissions the service gave it. */
const docWith = (slice: string, permissions: { allowModelTransfer: boolean; allowSessionCache: boolean }): DocAnswer =>
  ({ ok: true, data: { ...base, permissions, found: true, meta, text: docText(slice) } });
const NO_TRANSFER = { allowModelTransfer: false, allowSessionCache: true };
const NO_CACHE = { allowModelTransfer: true, allowSessionCache: false };

/** The bodies a first draft would send, built the way the drafting side builds them, from this hook's resolver. */
const draftRequest = (m: M.MatterBodyV1, h: { result: { current: { passageFor(a: string, p: string): string | null } } }) =>
  buildSectionRequest({ m, matterId: MATTER_ID, sectionId: 'grounds', instruction: null, requestId: 'r-1',
    passageText: (authorityId, passageId) => h.result.current.passageFor(authorityId, passageId) });

describe('useAuthorities: a passage goes to the model only when its digest matches and the terms allow it (point 2)', () => {
  it('gives no passage when the service forbids sending the text to a model', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    const h = await setup({ matter: m, doc: docWith(SLICE, NO_TRANSFER), active: true });
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
    // The read itself was fine: the passage is in the tab, and its own row can show it.
    expect(h.result.current.passageStateOf('a1', 'p1')).toBe('available');
    expect(h.result.current.passageText(KEY)).toBe(SLICE);
    // But it may not travel.
    expect(h.result.current.passageFor('a1', 'p1')).toBeNull();
  });

  it('leaves that passage out of the first-draft request the drafting side builds', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    const h = await setup({ matter: m, doc: docWith(SLICE, NO_TRANSFER), active: true });
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
    const request = draftRequest(m, h);
    expect(request.authorities).toEqual([]);
    const built = build('model', request, core.buildMaskMapFromParties(m.parties));
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.body.json).not.toContain(SLICE);
  });

  it('gives the passage when the terms allow the transfer (the other direction)', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    const h = await setup({ matter: m, doc: docWith(SLICE, { allowModelTransfer: true, allowSessionCache: true }), active: true });
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
    expect(h.result.current.passageFor('a1', 'p1')).toBe(SLICE);
    const request = draftRequest(m, h);
    expect(request.authorities.map((entry) => entry.passages.map((p) => p.text))).toEqual([[SLICE]]);
  });

  it('gives no passage when the service allows the transfer but the text no longer matches its digest', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(CHANGED);
    const h = await setup({ matter: m, doc: docWith(SLICE, { allowModelTransfer: true, allowSessionCache: true }), active: true });
    await waitFor(() => expect(h.result.current.passageStateOf('a1', 'p1')).toBe('changed'));
    expect(h.result.current.passageFor('a1', 'p1')).toBeNull();
    expect(draftRequest(m, h).authorities).toEqual([]);
  });

  it('needs both permissions: a cache without a transfer, and a transfer without a cache', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    // Forbidden to keep the text: it is handed on once, if the transfer is allowed at all.
    const once = await setup({ matter: m, doc: docWith(SLICE, NO_CACHE), active: true });
    await waitFor(() => expect(once.result.current.passagesLoaded).toBe(true));
    expect(once.result.current.passageFor('a1', 'p1')).toBe(SLICE);
    // Allowed to keep it, but forbidden to send it: the cache is no permission to transfer.
    const held = await setup({ matter: m, doc: docWith(SLICE, NO_TRANSFER), active: true });
    await waitFor(() => expect(held.result.current.passagesLoaded).toBe(true));
    expect(held.result.current.passageFor('a1', 'p1')).toBeNull();
  });

  it('offers no support-preview body the terms forbid sending', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    const h = await setup({ matter: m, doc: docWith(SLICE, NO_TRANSFER), active: true });
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
    const preview = h.result.current.supportPreview(KEY);
    expect(preview.ok).toBe(false);
    if (preview.ok) return;
    expect(preview.message).toMatch(/permission|may not be sent|model/i);
  });

  it('keeps one judgment\'s permission off another judgment\'s passage', async () => {
    const m = matter('One {{cite:a1#p1}} and two {{cite:a2#p2}}.', SLICE);
    const start = docText(SLICE).indexOf(SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    m.authorities.push({ authority: { id: 'a2', ikDocId: '654321', title: 'Alpha v. Beta (second)',
      citation: '(2020) 1 ABC 2', court: 'High Court', date: '2020-02-02', fetchedAt: AT }, source: 'search',
      addedAt: AT, identity: 'found', passages: [{ id: 'p2', start, end: start + SLICE.length, sha256: await hex(SLICE) }] });
    // The first judgment may be sent to a model, the second may not.
    const doc = vi.fn(async (body: unknown) => {
      const asked = JSON.parse((body as { json: string }).json) as { docId?: string };
      return asked.docId === '654321' ? docWith(SLICE, NO_TRANSFER) : docWith(SLICE, { allowModelTransfer: true, allowSessionCache: true });
    });
    const h = await setup({ matter: m, doc, active: true });
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
    expect(h.result.current.passageFor('a1', 'p1')).toBe(SLICE);
    expect(h.result.current.passageFor('a2', 'p2')).toBeNull();
  });

  it('treats a cached document with no permission envelope as no permission to transfer', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    // Another reader left this judgment in the cache without saying what the terms allowed.
    const h = await setup({ matter: m, active: false });
    h.cache.set('123456', { meta, text: docText(SLICE) });
    h.rerender({ ...h.options(m), active: true });
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
    expect(h.result.current.passageStateOf('a1', 'p1')).toBe('available');
    expect(h.result.current.passageFor('a1', 'p1')).toBeNull();
    expect(h.ik.doc).not.toHaveBeenCalled();
  });

  it('still hands a permitted passage on after the checks have let the fetched text go', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    const h = await setup({ matter: m, doc: docWith(SLICE, NO_CACHE), runChecksFn: runChecks, active: true });
    await waitFor(() => expect(h.result.current.checks[0]?.identity).toBe('found'));
    // The full text is gone by now; the marked passage it read is what a draft is given.
    expect(h.cache.set).not.toHaveBeenCalled();
    expect(h.result.current.passageFor('a1', 'p1')).toBe(SLICE);
  });
});

// ---- One visit, one request for each judgment, even when the cache is forbidden (finding 7) ----

// The requests are counted on the fakes the hook really uses, with the real runChecks behind it: the passage read
// and the checks that follow share one fetched judgment instead of buying it twice.
describe('useAuthorities: one visit asks for each judgment once, also with no session cache (point 7)', () => {
  const marked = async (over: Partial<M.MatterBodyV1> = {}): Promise<M.MatterBodyV1> => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    return { ...m, ...over };
  };

  it('one marked passage: one document request, and no metadata request at all', async () => {
    const h = await setup({ matter: await marked(), doc: docWith(SLICE, NO_CACHE), runChecksFn: runChecks, active: true });
    await waitFor(() => expect(h.result.current.checks[0]?.identity).toBe('found'));
    // The document reply already carries the metadata, so the checks need no second lookup of it.
    expect(h.ik.doc).toHaveBeenCalledTimes(1);
    expect(h.ik.meta).not.toHaveBeenCalled();
    // Nothing of the text was kept where the terms forbid it.
    expect(h.cache.set).not.toHaveBeenCalled();
  });

  it('two marks in one judgment: still one document request and no metadata request', async () => {
    const m = matter(`Two marks {{cite:a1#p1}} and {{cite:a1#p1}}.`, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    const h = await setup({ matter: m, doc: docWith(SLICE, NO_CACHE), runChecksFn: runChecks, active: true });
    await waitFor(() => expect(h.result.current.checks).toHaveLength(2));
    await waitFor(() => expect(h.result.current.checks.every((row) => row.identity === 'found')).toBe(true));
    expect(h.ik.doc).toHaveBeenCalledTimes(1);
    expect(h.ik.meta).not.toHaveBeenCalled();
  });

  it('two judgments: one document request for each, and no metadata request', async () => {
    const m = matter('Two marks {{cite:a1#p1}} and {{cite:a2#p2}}.', SLICE);
    const start = docText(SLICE).indexOf(SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    m.authorities.push({ authority: { id: 'a2', ikDocId: '654321', title: 'Alpha v. Beta (second)',
      citation: '(2020) 1 ABC 2', court: 'High Court', date: '2020-02-02', fetchedAt: AT }, source: 'search',
      addedAt: AT, identity: 'found', passages: [{ id: 'p2', start, end: start + SLICE.length, sha256: await hex(SLICE) }] });
    const h = await setup({ matter: m, doc: docWith(SLICE, NO_CACHE), runChecksFn: runChecks, active: true });
    await waitFor(() => expect(h.result.current.checks).toHaveLength(2));
    await waitFor(() => expect(h.result.current.checks.every((row) => row.identity === 'found')).toBe(true));
    expect(h.ik.doc).toHaveBeenCalledTimes(2);
    expect(h.ik.meta).not.toHaveBeenCalled();
  });

  it('a failed fetch keeps nothing, so its retry asks again, and it asks once', async () => {
    const m = await marked();
    const answers: DocAnswer[] = [FAIL, FAIL, docOk(SLICE)];
    const doc = vi.fn(async () => answers.shift() ?? docOk(SLICE));
    const h = await setup({ matter: m, doc, runChecksFn: runChecks, active: true });
    await waitFor(() => expect(h.result.current.checks[0]?.passageStatus).toBe('lookup_failed'));
    const afterFailure = { doc: doc.mock.calls.length, meta: h.ik.meta.mock.calls.length };
    // The reader and the checks each asked once: a failed read is not an answer to hand on.
    expect(afterFailure).toEqual({ doc: 2, meta: 1 });

    // The retry asks once more, and nothing was kept from the failure.
    await act(async () => { await h.result.current.runChecksNow(); });
    expect(doc.mock.calls.length).toBe(afterFailure.doc + 1);
    expect(h.ik.meta.mock.calls.length).toBe(afterFailure.meta + 1);
  });

  it('a tab opened, closed and opened again asks for nothing more', async () => {
    const m = await marked();
    const h = await setup({ matter: m, doc: docWith(SLICE, NO_CACHE), runChecksFn: runChecks, active: true });
    await waitFor(() => expect(h.result.current.checks[0]?.identity).toBe('found'));
    const first = { doc: h.ik.doc.mock.calls.length, meta: h.ik.meta.mock.calls.length };
    h.rerender({ ...h.options(m), active: false });
    h.rerender({ ...h.options(m), active: true });
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect({ doc: h.ik.doc.mock.calls.length, meta: h.ik.meta.mock.calls.length }).toEqual(first);
  });

  it('asks once for each judgment when the cache is allowed too, and keeps it there', async () => {
    const h = await setup({ matter: await marked(), runChecksFn: runChecks, active: true });
    await waitFor(() => expect(h.result.current.checks[0]?.identity).toBe('found'));
    expect(h.ik.doc).toHaveBeenCalledTimes(1);
    expect(h.ik.meta).not.toHaveBeenCalled();
    expect(h.cache.set).toHaveBeenCalledTimes(1);
  });

  it('asks once for a judgment whose text may be neither kept nor sent', async () => {
    const h = await setup({ matter: await marked(), doc: docWith(SLICE, { allowModelTransfer: false, allowSessionCache: false }),
      runChecksFn: runChecks, active: true });
    await waitFor(() => expect(h.result.current.checks[0]?.identity).toBe('found'));
    expect(h.ik.doc).toHaveBeenCalledTimes(1);
    expect(h.ik.meta).not.toHaveBeenCalled();
    expect(h.cache.set).not.toHaveBeenCalled();
    // The local run carries no claim about support at all.
    expect(h.model.call).not.toHaveBeenCalled();
  });
});

// ---- One judgment, one request: every mark in it and the checks read the same text ----
// The reviewer's case: two marks saved in one judgment the terms do not allow to be kept cost two document requests on
// one visit, before any Check was pressed. The neighbours of that case are here too: three marks, two judgments, a tab
// opened twice while the first request is still running and a mark added later.

const SECOND = 'An introductory paragraph';
const THIRD = 'A closing paragraph';

/** A mark of the same judgment: the text it points at, with its digest. */
const markAt = async (id: string, text: string): Promise<AuthorityPassage> => {
  const start = docText(SLICE).indexOf(text);
  return { id, start, end: start + text.length, sha256: await hex(text) };
};

/** The matter with one paragraph that marks every passage given, in one judgment, each on its own words. */
const withMarks = async (ids: readonly string[], texts: readonly string[]): Promise<M.MatterBodyV1> => {
  const m = matter(ids.map((id) => `It was held {{cite:a1#${id}}}.`).join(' '), SLICE);
  m.authorities[0]!.passages = await Promise.all(ids.map((id, index) => markAt(id, texts[index] ?? SECOND)));
  return m;
};

describe('useAuthorities: every mark in one judgment reads the same one request', () => {
  it('two marks in one uncached judgment: one document request for the visit', async () => {
    const m = await withMarks(['p1', 'p2'], [SLICE, SECOND]);
    const h = await setup({ matter: m, doc: docWith(SLICE, NO_CACHE), runChecksFn: runChecks, active: true });
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
    await waitFor(() => expect(h.result.current.checks.every((row) => row.identity === 'found')).toBe(true));
    expect(h.result.current.passageStateOf('a1', 'p2')).toBe('available');
    expect(h.result.current.passageText('g1:a1#p2:1')).toBe(SECOND);
    // The reviewer's count: two requests on one visit, before any Check.
    expect(h.ik.doc).toHaveBeenCalledTimes(1);
    expect(h.ik.meta).not.toHaveBeenCalled();
  });

  it('three marks in one uncached judgment: still one document request', async () => {
    const m = await withMarks(['p1', 'p2', 'p3'], [SLICE, SECOND, THIRD]);
    const h = await setup({ matter: m, doc: docWith(SLICE, NO_CACHE), runChecksFn: runChecks, active: true });
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
    await waitFor(() => expect(h.result.current.checks).toHaveLength(3));
    expect(h.result.current.passageText('g1:a1#p3:2')).toBe(THIRD);
    expect(h.ik.doc).toHaveBeenCalledTimes(1);
  });

  it('two judgments with two marks each: one document request for each judgment', async () => {
    const m = await withMarks(['p1', 'p2'], [SLICE, SECOND]);
    m.authorities.push({ authority: { id: 'a2', ikDocId: '654321', title: 'Alpha v. Beta (second)',
      citation: '(2020) 1 ABC 2', court: 'High Court', date: '2020-02-02', fetchedAt: AT }, source: 'search',
      addedAt: AT, identity: 'found', passages: [await markAt('q1', SLICE), await markAt('q2', SECOND)] });
    m.sections.grounds!.revisions[0]!.paragraphs[0]!.text = `One {{cite:a1#p1}}, two {{cite:a1#p2}}, three {{cite:a2#q1}} and four {{cite:a2#q2}}.`;
    const h = await setup({ matter: m, doc: docWith(SLICE, NO_CACHE), runChecksFn: runChecks, active: true });
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
    await waitFor(() => expect(h.result.current.checks).toHaveLength(4));
    expect(h.ik.doc).toHaveBeenCalledTimes(2);
  });

  it('a tab opened twice while the first request is still running: one document request', async () => {
    const m = await withMarks(['p1'], [SLICE]);
    const held = deferred<DocAnswer>();
    const doc = vi.fn(() => held.promise);
    const h = await setup({ matter: m, doc, runChecksFn: vi.fn(async () => []) as unknown as RunChecks, active: false });
    // The advocate presses Open twice before the judgment arrives.
    await act(async () => {
      h.result.current.open('a1');
      h.result.current.open('a1');
    });
    await act(async () => { held.resolve(docWith(SLICE, NO_CACHE)); await held.promise; });
    await waitFor(() => expect(h.result.current.viewer.status).toBe('ready'));
    expect(h.ik.doc).toHaveBeenCalledTimes(1);
    expect(h.result.current.viewer.text).toBe(docText(SLICE));
  });

  it('a mark added later, while that judgment is on screen: no request of its own', async () => {
    const m = await withMarks(['p1'], [SLICE]);
    const h = await setup({ matter: m, doc: docWith(SLICE, NO_CACHE), runChecksFn: runChecks, active: true });
    await waitFor(() => expect(h.result.current.checks[0]?.identity).toBe('found'));
    // The advocate opens the judgment and marks another passage in it. The read pass let go of the text the terms
    // forbid keeping, so opening the judgment asks once; the mark inside the open text asks for nothing more.
    await act(async () => { h.result.current.open('a1'); });
    await waitFor(() => expect(h.result.current.viewer.status).toBe('ready'));
    const beforeMark = h.ik.doc.mock.calls.length;
    await act(async () => { h.result.current.mark('a1', 0, SECOND.length); });
    const later = { ...m, authorities: [{ ...m.authorities[0]!, passages: [...m.authorities[0]!.passages,
      await markAt('p2', SECOND)] }] };
    later.sections.grounds!.revisions[0]!.paragraphs[0]!.text = 'One {{cite:a1#p1}} and two {{cite:a1#p2}}.';
    h.rerender(h.options(later));
    await waitFor(() => expect(h.result.current.passageText('g1:a1#p2:1')).toBe(SECOND));
    await waitFor(() => expect(h.result.current.passageStateOf('a1', 'p2')).toBe('available'));
    expect(h.ik.doc.mock.calls.length).toBe(beforeMark);
  });

  it('an open pressed while the read is fetching waits for the same request', async () => {
    const m = await withMarks(['p1', 'p2'], [SLICE, SECOND]);
    const held = deferred<DocAnswer>();
    const doc = vi.fn(() => held.promise);
    const h = await setup({ matter: m, doc, runChecksFn: vi.fn(async () => []) as unknown as RunChecks, active: true });
    // The read pass starts the one request; the advocate presses Open while it is still running.
    await waitFor(() => expect(doc).toHaveBeenCalled());
    await act(async () => { h.result.current.open('a1'); });
    await act(async () => { held.resolve(docWith(SLICE, NO_CACHE)); await held.promise; });
    await waitFor(() => expect(h.result.current.viewer.status).toBe('ready'));
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
    expect(h.ik.doc).toHaveBeenCalledTimes(1);
    expect([h.result.current.passageStateOf('a1', 'p1'), h.result.current.passageStateOf('a1', 'p2')])
      .toEqual(['available', 'available']);
  });

  it('a mark whose slice the judgment no longer carries: one request, and no read claimed', async () => {
    const m = await withMarks(['p1', 'p2'], [SLICE, SECOND]);
    m.authorities[0]!.passages[1]!.sha256 = await hex('words that were never there');
    const h = await setup({ matter: m, doc: docWith(SLICE, NO_CACHE), runChecksFn: runChecks, active: true });
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
    expect(h.result.current.passageStateOf('a1', 'p2')).toBe('changed');
    expect(h.result.current.passageStateOf('a1', 'p1')).toBe('available');
    expect(h.result.current.passageFor('a1', 'p2')).toBeNull();
    expect(h.ik.doc).toHaveBeenCalledTimes(1);
  });

  it('one judgment failing does not spoil the other: the good one is asked once and is kept', async () => {
    const m = await withMarks(['p1'], [SLICE]);
    m.authorities.push({ authority: { id: 'a2', ikDocId: '654321', title: 'Alpha v. Beta (second)',
      citation: '(2020) 1 ABC 2', court: 'High Court', date: '2020-02-02', fetchedAt: AT }, source: 'search',
      addedAt: AT, identity: 'found', passages: [await markAt('q1', SLICE)] });
    m.sections.grounds!.revisions[0]!.paragraphs[0]!.text = 'One {{cite:a1#p1}} and two {{cite:a2#q1}}.';
    const doc = vi.fn(async (body: unknown) => {
      const asked = JSON.parse((body as { json: string }).json) as { docId?: string };
      return asked.docId === '654321' ? FAIL : docWith(SLICE, NO_CACHE);
    });
    const h = await setup({ matter: m, doc, runChecksFn: runChecks, active: true });
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
    expect(h.result.current.passageStateOf('a1', 'p1')).toBe('available');
    expect(h.result.current.passageStateOf('a2', 'q1')).toBe('unreadable');
    const asked = doc.mock.calls.map(([body]) => (JSON.parse((body as { json: string }).json) as { docId?: string }).docId);
    // The judgment that answered was asked once. The one that failed is asked again by the checks that follow: a
    // failed read is never handed on as an answer.
    expect(asked.filter((docId) => docId === '123456')).toHaveLength(1);
    expect(asked.filter((docId) => docId === '654321')).toHaveLength(2);
  });

  it('a mark read after the terms let the text go asks once more, and says why', async () => {
    const m = await withMarks(['p1'], [SLICE]);
    const h = await setup({ matter: m, doc: docWith(SLICE, NO_CACHE), runChecksFn: runChecks, active: true });
    await waitFor(() => expect(h.result.current.checks[0]?.identity).toBe('found'));
    expect(h.ik.doc).toHaveBeenCalledTimes(1);
    // Nothing of that text is held now: a judgment the terms forbid keeping is fetched again for a new read, and only
    // for a new read.
    const later = { ...m, authorities: [{ ...m.authorities[0]!, passages: [...m.authorities[0]!.passages,
      await markAt('p2', SECOND)] }] };
    later.sections.grounds!.revisions[0]!.paragraphs[0]!.text = 'One {{cite:a1#p1}} and two {{cite:a1#p2}}.';
    h.rerender(h.options(later));
    await waitFor(() => expect(h.result.current.passageStateOf('a1', 'p2')).toBe('available'));
    expect(h.ik.doc).toHaveBeenCalledTimes(2);
  });
});

// ---- A refusal learned anywhere reaches the one permission lookup drafting reads (point 1) ------------------------
// The lookup is the same whichever way the app learned the terms: a read, an open, a local check, a support check or a
// stored record. A refusal found while checking citations stops the drafting side exactly as one found while opening
// the judgment does, and a judgment nothing was learned about allows nothing.
describe('useAuthorities: the terms of a judgment reach one lookup, however they were learned (point 1)', () => {
  const REFUSE = { allowModelTransfer: false, allowSessionCache: true };
  const REFUSE_AND_KEEP_NOTHING = { allowModelTransfer: false, allowSessionCache: false };
  const UNKNOWN = { allowModelTransfer: false, allowSessionCache: false };

  const marked = async (): Promise<M.MatterBodyV1> => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    return m;
  };

  // One way the app learns the terms of the judgment, and the press that makes it learn them.
  const SOURCES: { name: string; learn: (h: Awaited<ReturnType<typeof setup>>) => Promise<void> }[] = [
    { name: 'opening the judgment', learn: async (h) => {
      await act(async () => { h.result.current.open('a1'); });
      await waitFor(() => expect(h.result.current.viewer.status).toBe('ready'));
    } },
    { name: 'the tab\'s own citation check', learn: async (h) => {
      await act(async () => { await h.result.current.runChecksNow(); });
    } },
    { name: 'a paid support check', learn: async (h) => {
      await act(async () => { await h.result.current.checkSupport(KEY); });
    } },
  ];

  for (const source of SOURCES) {
    it(`reaches the lookup from ${source.name}, in both directions`, async () => {
      const m = await marked();
      const allows = await setup({ matter: m, doc: docWith(SLICE, { allowModelTransfer: true, allowSessionCache: true }),
        runChecksFn: runChecks });
      await source.learn(allows);
      expect(allows.result.current.termsOf('a1')).toEqual({ allowModelTransfer: true, allowSessionCache: true });
      expect(allows.result.current.termsOf('a9').allowModelTransfer).toBe(false);

      const refuses = await setup({ matter: m, doc: docWith(SLICE, REFUSE), runChecksFn: runChecks });
      await source.learn(refuses);
      expect(refuses.result.current.termsOf('a1')).toEqual(REFUSE);
    });
  }

  it('reads a stored record, and refuses one that carries no permission at all', async () => {
    const m = await marked();
    const h = await setup({ matter: m, active: false });
    h.cache.set('123456', { meta: envelope(meta, { allowModelTransfer: true, allowSessionCache: true }), text: docText(SLICE) });
    expect(h.result.current.termsOf('a1')).toEqual({ allowModelTransfer: true, allowSessionCache: true });
    // Another reader left the judgment in the cache without saying what the terms allowed.
    h.cache.set('123456', { meta, text: docText(SLICE) });
    expect(h.result.current.termsOf('a1')).toEqual(UNKNOWN);
    expect(h.ik.doc).not.toHaveBeenCalled();
  });

  it('refuses a judgment it has learned nothing about, and allows it once a reply says so', async () => {
    const m = await marked();
    const h = await setup({ matter: m, active: false });
    // Added from a search hit: a search says nothing about the terms of the judgment it names.
    expect(h.result.current.termsOf('a1')).toEqual(UNKNOWN);
    expect(h.result.current.termsOf('not-on-the-list')).toEqual(UNKNOWN);
    await act(async () => { h.result.current.open('a1'); });
    await waitFor(() => expect(h.result.current.termsOf('a1'))
      .toEqual({ allowModelTransfer: true, allowSessionCache: true }));
  });

  it('never lets a later permission undo a refusal', async () => {
    const m = await marked();
    let asked = 0;
    const doc = vi.fn(async () => (asked++ === 0 ? docWith(SLICE, REFUSE_AND_KEEP_NOTHING)
      : docWith(SLICE, { allowModelTransfer: true, allowSessionCache: true })));
    const h = await setup({ matter: m, doc, runChecksFn: runChecks });
    await act(async () => { h.result.current.open('a1'); });
    await waitFor(() => expect(h.result.current.termsOf('a1')).toEqual(REFUSE_AND_KEEP_NOTHING));
    // The checks that follow have had their use of a text the terms forbade keeping, so it is let go. The judgment is
    // then asked for again, and this reply allows the transfer.
    await act(async () => { await h.result.current.runChecksNow(); });
    await act(async () => { h.result.current.closeViewer(); });
    await act(async () => { h.result.current.open('a1'); });
    await waitFor(() => expect(asked).toBe(2));
    expect(h.result.current.termsOf('a1').allowModelTransfer).toBe(false);
  });

  it('stops the drafting side on a refusal found by the checks, though the first read allowed the passage', async () => {
    const m = await marked();
    let asked = 0;
    // The read that fills the tab allowed the transfer and forbade keeping the text, so nothing of it is cached and the
    // checks that follow have to ask for the judgment again.
    const doc = vi.fn(async () => (asked++ === 0 ? docWith(SLICE, NO_CACHE) : docWith(SLICE, REFUSE_AND_KEEP_NOTHING)));
    const h = await setup({ matter: m, doc, runChecksFn: runChecks, active: true });
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
    // The tab's own check has run by now, and it reused the text the read fetched rather than asking again.
    await waitFor(() => expect(h.result.current.checks[0]?.identity).toBe('found'));
    expect(asked).toBe(1);
    // The preview the advocate sees carries the passage, because the terms read so far allowed it.
    expect(h.result.current.passageFor('a1', 'p1')).toBe(SLICE);
    expect(draftRequest(m, h).authorities.map((entry) => entry.passages.map((p) => p.text))).toEqual([[SLICE]]);

    await act(async () => { await h.result.current.runChecksNow(); });
    // The body built again at Confirm no longer carries the passage, so the preview is out of date and nothing is sent.
    expect(h.result.current.passageFor('a1', 'p1')).toBeNull();
    expect(draftRequest(m, h).authorities).toEqual([]);
  });
});

// -- one document's citation result (part A finding 2) -----------------------------------------------------------
// The export gate of the selected file may be stopped only by a citation in a text that file prints. The Authorities
// tab keeps the matter-wide gate, so both answers are asserted here: `gate` for the tab, `gateFor` for one document.

const staySection = (text: string): M.SectionDraft => ({
  sectionId: 'stay_application', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 's1', text, factIds: [], basis: null }] }],
});

/** One paragraph in the petition's grounds and one in the stay application, over the same marked judgment. */
const twoTexts = async (petitionText: string, stayText: string): Promise<M.MatterBodyV1> => {
  const m = matter(petitionText, SLICE);
  m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
  m.sections.stay_application = staySection(stayText);
  return m;
};

describe('useAuthorities: the citation result of one document (part A finding 2)', () => {
  const STAY_KEY = 's1:a1#p1:0';

  it('leaves a marker that stands only in the stay out of the petition result, and keeps it in the tab', async () => {
    const h = await setup({ matter: await twoTexts('The order is said to be void.', `The stay relies on it {{cite:a1#p1}}.`) });
    await waitFor(() => expect(h.result.current.occurrences).toHaveLength(1));
    // The tab's view is the whole matter: the stay stops it.
    expect(h.result.current.gate.allowed).toBe(false);
    expect(h.result.current.gate.blocking.map((entry) => entry.key)).toContain(STAY_KEY);
    // The petition prints no stay text, so its own result is untouched by it.
    expect(h.result.current.gateFor('petition')).toMatchObject({ allowed: true, blocking: [], unlisted: 0 });
    // The stay prints it, so the stay's own result stops.
    expect(h.result.current.gateFor('stay').allowed).toBe(false);
    expect(h.result.current.gateFor('stay').blocking.map((entry) => entry.key)).toContain(STAY_KEY);
  });

  it('leaves a marker that stands only in the petition out of the stay result, and keeps it in the tab', async () => {
    const h = await setup({ matter: await twoTexts(`The order is void {{cite:a1#p1}}.`, 'The stay relies on it.') });
    await waitFor(() => expect(h.result.current.occurrences).toHaveLength(1));
    expect(h.result.current.gate.allowed).toBe(false);
    expect(h.result.current.gateFor('stay')).toMatchObject({ allowed: true, blocking: [], unlisted: 0 });
    expect(h.result.current.gateFor('petition').allowed).toBe(false);
  });

  it('counts a plain citation of the petition for the petition alone', async () => {
    const cite = ['(2031)', '4', 'ZQX', '912'].join(' ');
    const h = await setup({ matter: await twoTexts(`The rule in ${cite} applies here.`, 'The stay relies on it.') });
    await waitFor(() => expect(h.result.current.gate.unlisted).toBe(1));
    expect(h.result.current.gate.allowed).toBe(false);
    expect(h.result.current.gateFor('petition')).toMatchObject({ unlisted: 1, allowed: false });
    expect(h.result.current.gateFor('stay')).toMatchObject({ unlisted: 0, allowed: true });
  });

  it('counts a plain citation of the stay for the stay alone', async () => {
    const cite = ['(2032)', '4', 'ZQX', '912'].join(' ');
    const h = await setup({ matter: await twoTexts('The order is said to be void.', `The stay relies on ${cite}.`) });
    await waitFor(() => expect(h.result.current.gate.unlisted).toBe(1));
    expect(h.result.current.gate.allowed).toBe(false);
    expect(h.result.current.gateFor('stay')).toMatchObject({ unlisted: 1, allowed: false });
    expect(h.result.current.gateFor('petition')).toMatchObject({ unlisted: 0, allowed: true });
  });
});

// -- one key for one citation, one file per paragraph (S2-FIX) ----------------------------------------------------
// A listed citation and the same citation standing plain in a paragraph are ONE citation to every reader that
// compares them by core citations.ts `citationKey`: "(2031) 4 Z.Q.X. 912" and "(2031) 4 ZQX 912" are one reporter.
// The workspace hook compared them by normalizeCitation, which keeps the dots, so a plain occurrence found no listed
// authority and took no Indian Kanoon side: a self-check the advocate recorded for it lifted the download even
// though the app had found that judgment NOT FOUND under its other spelling.

const DOTTED_CITE = ['(2031)', '4', 'Z.Q.X.', '912'].join(' ');
const PLAIN_CITE = ['(2031)', '4', 'ZQX', '912'].join(' ');
const PAGE: SelfCheckEntry = { where: 'book', reference: 'page 14, para 9', checkedOn: '2026-12-01', affirmed: true };

const drafted = (sectionId: M.SectionId, paragraphs: M.Paragraph[]): M.SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs }],
});
const para = (id: string, text: string): M.Paragraph => ({ id, text, factIds: [], basis: null });

/** A stored self-check for exactly the text as it stands now, so its state is current. */
const currentRecord = async (key: string, paragraphId: string, citation: string, text: string): Promise<NonNullable<M.MatterBodyV1['selfChecks']>[number]> => {
  const start = text.indexOf(citation);
  const fingerprint = await selfCheckFingerprint({ key, paragraphId, citation, start, end: start + citation.length }, text);
  return sanitizeSelfChecks([makeSelfCheckRecord(PAGE, fingerprint, AT)])[0]!;
};

/** What the checks return when Indian Kanoon answered that the judgment does not exist. */
const notFoundRows = (paragraphId: string, text: string): CitationCheck[] =>
  core.citeOccurrences([{ id: paragraphId, text, factIds: [], basis: null }]).map((occurrence): CitationCheck => ({
    occurrence, proposition: 'The stay relies on it.', identity: 'not_found', quotation: 'not_checked',
    support: 'not_checked', laterTreatment: 'not_checked', differingFields: [], firstDifferenceAt: null,
    supportReason: null, supportOutcome: 'not_run', passageStatus: 'available' }));

/** The export decision of the petition, exactly as the Export tab hands the hook's citation gate over. */
const exportDecision = (m: M.MatterBodyV1, citationGate: DownloadGate, selfCheckedCitations: readonly string[]) => {
  const catalogue = loadCatalogue(COURT_TEMPLATE_DATA);
  const template = resolveTemplate(DEFAULT_COURT_TEMPLATE_ID, catalogue, DEFAULT_COURT_TEMPLATE_ID)?.template ?? null;
  return exportGate({ matter: m, template, unconfirmed: [], citationGate, annexures: { items: [], complete: true },
    importPending: false, defects: [], documentId: 'petition', selfCheckedCitations: [...selfCheckedCitations] });
};

describe('useAuthorities: a self-check never covers a citation not found under its other spelling', () => {
  const PLAIN_OCCURRENCE = 'f1:plain:0';
  const plainText = `The rule in ${PLAIN_CITE} applies here.`;
  const markerText = 'The stay relies on it {{cite:a1#p1}}.';

  // The list writes the citation dotted; the petition's own paragraph writes it plain; the stay marks the listed
  // judgment. Indian Kanoon answers that the judgment does not exist.
  const matterFor = async (withRecord: boolean): Promise<M.MatterBodyV1> => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.authority.citation = DOTTED_CITE;
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    m.sections = { facts: drafted('facts', [para('f1', plainText)]),
      stay_application: drafted('stay_application', [para('s1', markerText)]) };
    m.selfChecks = withRecord ? [await currentRecord(PLAIN_OCCURRENCE, 'f1', PLAIN_CITE, plainText)] : [];
    return m;
  };

  it('takes the plain occurrence\'s side from the listed authority, so the download stays stopped', async () => {
    const m = await matterFor(true);
    const runChecksFn = vi.fn(async () => notFoundRows('s1', markerText));
    const h = await setup({ matter: m, runChecksFn: runChecksFn as unknown as RunChecks, active: true });
    // The one citation, however it is spelled, has one Indian Kanoon side: NOT FOUND.
    await waitFor(() => expect(h.result.current.outcomeOf(PLAIN_OCCURRENCE).status).toBe('problem'));
    // The row is a definite problem, and no form may be opened over it.
    expect(h.result.current.outcomeOf(PLAIN_OCCURRENCE)).toMatchObject({ status: 'problem', blocks: 'not_found', mayRecord: false });
    // The petition's own exit: the citation it prints was not found, and the planted current self-check does not lift
    // it (before the shared key: allowed, unlisted 0, it named the plain citation as covered).
    const gate = h.result.current.gateFor('petition');
    expect(gate.allowed).toBe(false);
    expect(gate.unlisted).toBe(1);
    expect((gate as { selfChecked?: string[] }).selfChecked ?? []).not.toContain(PLAIN_OCCURRENCE);
    // The same, through the export gate the Download button asks.
    const decision = exportDecision(m, gate, h.result.current.selfCheckedCitations);
    expect(decision.canExport).toBe(false);
    expect(decision.items.find((item) => item.id === 'citations')?.status).toBe('block');
  });

  it('writes no record for a row the rule table says may not be recorded', async () => {
    const m = await matterFor(false);
    const runChecksFn = vi.fn(async () => notFoundRows('s1', markerText));
    const h = await setup({ matter: m, runChecksFn: runChecksFn as unknown as RunChecks, active: true });
    await waitFor(() => expect(h.result.current.outcomeOf(PLAIN_OCCURRENCE).status).toBe('problem'));
    await act(async () => { h.result.current.recordSelfCheck(PLAIN_OCCURRENCE, PAGE); });
    // Long enough for the three hashes a write would take; nothing may be written.
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(h.editWith).not.toHaveBeenCalled();
  });

  it('still records the advocate\'s own check where the table allows one', async () => {
    const m = await matterFor(false);
    const h = await setup({ matter: m });
    expect(h.result.current.outcomeOf(PLAIN_OCCURRENCE).mayRecord).toBe(true);
    await act(async () => { h.result.current.recordSelfCheck(PLAIN_OCCURRENCE, PAGE); });
    await waitFor(() => expect(h.editWith).toHaveBeenCalledTimes(1));
    const change = h.editWith.mock.calls[0]![0] as (current: M.MatterBodyV1) => M.MatterBodyV1;
    const next = change(m);
    expect(next.selfChecks).toHaveLength(1);
    expect(next.selfChecks![0]).toMatchObject({ key: PLAIN_OCCURRENCE, paragraphId: 'f1', reference: 'page 14, para 9' });
  });
});

describe('useAuthorities: a paragraph id standing in the petition and the stay counts for both files', () => {
  const MARKER_OCCURRENCE = 'g1:a1#p1:0';
  const plainText = `The rule in ${PLAIN_CITE} applies here.`;

  it('counts the citation and the plain citation the stay application really prints', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    // The same two paragraph ids stand in the petition's grounds and in the stay application: both files print them.
    m.sections = {
      grounds: drafted('grounds', [para('g1', paragraphText), para('g2', plainText)]),
      stay_application: drafted('stay_application', [para('g1', paragraphText), para('g2', plainText)]),
    };
    const h = await setup({ matter: m });
    await waitFor(() => expect(h.result.current.gate.unlisted).toBe(1));
    // The petition prints them: a marker with nothing behind it and a plain citation of a listed judgment.
    expect(h.result.current.gateFor('petition').blocking.map((entry) => entry.key)).toContain(MARKER_OCCURRENCE);
    expect(h.result.current.gateFor('petition')).toMatchObject({ allowed: false, unlisted: 1 });
    // The stay prints its own copy of both, so its own exit is stopped the same way (before: allowed, unlisted 0).
    expect(h.result.current.gateFor('stay').blocking.map((entry) => entry.key)).toContain(MARKER_OCCURRENCE);
    expect(h.result.current.gateFor('stay')).toMatchObject({ allowed: false, unlisted: 1 });
  });
});

describe('useAuthorities: a definite finding blocks confirmation and the gate', () => {
  it('refuses to confirm a differing quotation and keeps the gate shut over an old confirmation', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.passages[0]!.sha256 = await hex(SLICE);
    m.confirmations = [await confirmationFor(SLICE)];
    const runChecksFn = vi.fn(async (input: { matter: M.MatterBodyV1 }) =>
      rowsFor(input.matter, { quotation: 'differs', firstDifferenceAt: 0 }));
    const h = await setup({ matter: m, runChecksFn: runChecksFn as unknown as RunChecks, active: true });
    await waitFor(() => expect(h.result.current.checks.find((c) => c.occurrence.key === KEY)?.quotation).toBe('differs'),
      { timeout: 4000 });
    expect(h.result.current.gate.allowed).toBe(false);
    expect(h.result.current.gate.blocking.map((b) => b.key)).toContain(KEY);
    await act(async () => { h.result.current.onConfirm(KEY); });
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(h.editWith).not.toHaveBeenCalled();
  });
});

describe('useAuthorities: adding the same judgment twice changes nothing', () => {
  const hit = (docId: string) => ({ docId, title: 'Made up report', court: 'Test Court', date: null,
    citation: null, snippet: 'made up words' });

  it('does not add a search hit whose judgment is already on the list', async () => {
    const m = matter(paragraphText, SLICE);
    const h = await setup({ matter: m });
    await act(async () => { await h.result.current.addHit(hit('123456')); });
    expect(h.editWith).not.toHaveBeenCalled();
    await act(async () => { await h.result.current.addHit(hit('777')); });
    expect(h.editWith).toHaveBeenCalledTimes(1);
  });

  it('does not add a pasted link whose judgment is already on the list and says so', async () => {
    const m = matter(paragraphText, SLICE);
    const h = await setup({ matter: m });
    let answer: { ok: boolean; message: string; alreadyListed?: boolean } | undefined;
    await act(async () => { answer = await h.result.current.addLink('https://indiankanoon.org/doc/123456/'); });
    expect(answer).toMatchObject({ ok: true, alreadyListed: true });
    expect(h.ik.meta).not.toHaveBeenCalled();
    expect(h.editWith).not.toHaveBeenCalled();
  });
});

// Finding 1.3: a search or a support-check proposition that still shows part of a party's name or a number is held
// behind the tick for exactly that text. A full registered name stays refused as before.
describe('useAuthorities: a held search and a held proposition wait for the tick', () => {
  const PHONE = ['98765', '43210'].join(' ');
  const AADHAAR = ['2345', '6789', '0123'].join(' ');
  const heldMatter = (text: string): M.MatterBodyV1 => {
    const m = matter(text, SLICE);
    m.parties = [{ id: 'pa', role: 'petitioner', order: 1, name: 'Balmir Qoshelle', aliases: [], description: '' }];
    return m;
  };

  it('sends no search that still shows a surname or a number until the exact text is confirmed', async () => {
    const h = await setup({ matter: heldMatter('It was held that the order was void {{cite:a1#p1}}.') });
    h.ik.search.mockResolvedValue({ ok: false, status: 502, code: 'upstream_error', message: 'x', retryable: true });
    for (const query of ['Qoshelle possession dispute', 'Balmir land', `cheque bounce ${PHONE}`,
      `identity ${AADHAAR} mismatch`]) {
      const refused = await h.result.current.search(query, 0);
      expect(refused.ok).toBe(false);
      expect(h.result.current.searchHold(query)).not.toBeNull();
      expect(h.ik.search).not.toHaveBeenCalled();
    }
    const query = 'Qoshelle possession dispute';
    const heldQuery = h.result.current.searchHold(query);
    expect(heldQuery).not.toBeNull();
    await h.result.current.search(query, 0, heldTicket(heldQuery!, [query]));
    expect(h.ik.search).toHaveBeenCalledTimes(1);
  });

  it('refuses a search confirmation once a new warning appears for the same query', async () => {
    const m = heldMatter('It was held that the order was void {{cite:a1#p1}}.');
    m.parties = [];
    const h = await setup({ matter: m });
    h.ik.search.mockResolvedValue({ ok: true, data: { attribution: { text: 'Source', url: 'https://ik.example' },
      costMicroUsd: 0, permissions: { allowModelTransfer: true, allowSessionCache: true }, hits: [] } });
    const query = `Qoshelle possession ${PHONE}`;
    const first = h.result.current.searchHold(query);
    expect(first).toEqual({ names: [], numbers: ['phone'] });
    const oldTicket = heldTicket(first!, [query]);
    await h.result.current.search(query, 0, oldTicket);
    expect(h.ik.search).toHaveBeenCalledTimes(1);
    const added = heldMatter('It was held that the order was void {{cite:a1#p1}}.');
    h.rerender(h.options(added));
    const next = h.result.current.searchHold(query);
    expect(next).toEqual({ names: ['Qoshelle'], numbers: ['phone'] });
    await h.result.current.search(query, 0, oldTicket);
    expect(h.ik.search).toHaveBeenCalledTimes(1);
    await h.result.current.search(query, 0, heldTicket(next!, [query]));
    expect(h.ik.search).toHaveBeenCalledTimes(2);
  });

  it('does not hold a full registered name, which the body builder refuses as before', async () => {
    const h = await setup({ matter: heldMatter('It was held that the order was void {{cite:a1#p1}}.') });
    expect(h.result.current.searchHold('Balmir Qoshelle possession')).toBeNull();
  });

  it('holds a support-check proposition with Qoshelle and both numbers until that exact proposition is confirmed', async () => {
    const prop = `It was held that Qoshelle was called on ${PHONE} and his Aadhaar ${AADHAAR} was taken`;
    const runner = vi.fn(async (_input: unknown, _deps: unknown) => []);
    const h = await setup({ matter: heldMatter(`${prop} {{cite:a1#p1}}.`),
      runChecksFn: runner as unknown as RunChecks });
    expect(h.result.current.supportHold(KEY)).toEqual({ names: ['Qoshelle'], numbers: ['phone', 'aadhaar_like'] });
    await act(async () => { await h.result.current.checkSupport(KEY); });
    expect(runner).not.toHaveBeenCalled();
    const proposition = `${prop}.`;
    const held = h.result.current.supportHold(KEY);
    expect(held).toEqual({ names: ['Qoshelle'], numbers: ['phone', 'aadhaar_like'] });
    await act(async () => { await h.result.current.checkSupport(KEY, heldTicket(held!, [proposition, ''])); });
    expect(runner).toHaveBeenCalledTimes(1);
    expect(runner.mock.calls[0]?.[0] as unknown).toMatchObject({ only: [KEY], support: true });
  });

  it('holds a support check whose marked passage still shows a surname and numbers, and skips it in Check all', async () => {
    const passage = `Qoshelle was called on ${PHONE} and his Aadhaar ${AADHAAR} was taken.`;
    const claim = 'The order was void {{cite:a1#p1}}.';
    const m = matter(claim, passage);
    m.parties = [{ id: 'pa', role: 'petitioner', order: 1, name: 'Balmir Qoshelle', aliases: [], description: '' }];
    m.authorities[0]!.passages[0]!.sha256 = await hex(passage);
    const runner = vi.fn(async (_input: unknown, _deps: unknown) => []);
    const h = await setup({ matter: m, doc: docOk(passage), runChecksFn: runner as unknown as RunChecks, active: true });
    await waitFor(() => expect(h.result.current.passagesLoaded).toBe(true));
    await waitFor(() => expect(runner).toHaveBeenCalledWith(expect.objectContaining({ support: false }), expect.anything()));
    await waitFor(() => expect(h.result.current.checksBusy).toBe(false));
    runner.mockClear();
    const held = h.result.current.supportHold(KEY);
    expect(held).toEqual({ names: ['Qoshelle'], numbers: ['phone', 'aadhaar_like'] });
    await act(async () => { await h.result.current.checkSupport(KEY); });
    expect(runner).not.toHaveBeenCalled();
    await act(async () => { await h.result.current.checkAll(); });
    expect(runner).not.toHaveBeenCalled();
    expect(h.result.current.supportSkipped).toEqual([KEY]);
    const proposition = propositionFor(claim, claim.indexOf('{{cite:a1#p1}}'));
    await act(async () => { await h.result.current.checkSupport(KEY, heldTicket(held!, [proposition, passage])); });
    expect(runner).toHaveBeenCalledTimes(1);
    expect(runner.mock.calls[0]?.[0] as unknown).toMatchObject({ only: [KEY], support: true });
  });

  it('Recheck after the tick forwards the confirmation to the runner', async () => {
    const prop = `The order about ${PHONE} was void`;
    const claim = `${prop} {{cite:a1#p1}}.`;
    const runner = vi.fn(async (_input: unknown, _deps: unknown) => []);
    const h = await setup({ matter: heldMatter(claim), runChecksFn: runner as unknown as RunChecks });
    const held = h.result.current.supportHold(KEY);
    expect(held).toEqual({ names: [], numbers: ['phone'] });
    act(() => { h.result.current.onRecheck(KEY); });
    expect(runner).not.toHaveBeenCalled();
    const proposition = propositionFor(claim, claim.indexOf('{{cite:a1#p1}}'));
    act(() => { h.result.current.onRecheck(KEY, heldTicket(held!, [proposition, ''])); });
    expect(runner).toHaveBeenCalledTimes(1);
    expect(runner.mock.calls[0]?.[0] as unknown).toMatchObject({ only: [KEY], support: true });
  });

  it('Check all pressed before the passage loads sends nothing once the passage shows a surname and numbers', async () => {
    const passage = `Qoshelle was called on ${PHONE} and his Aadhaar ${AADHAAR} was taken.`;
    const claim = 'The order was void {{cite:a1#p1}}.';
    const m = matter(claim, passage);
    m.parties = [{ id: 'pa', role: 'petitioner', order: 1, name: 'Balmir Qoshelle', aliases: [], description: '' }];
    m.authorities[0]!.passages[0]!.sha256 = await hex(passage);
    const gate = deferred<DocAnswer>();
    // Only the paid run uses the real checks; the tab's own local run, which starts once the passages load, is a stub.
    const supportOnly = ((input: Parameters<RunChecks>[0], deps: Parameters<RunChecks>[1]) =>
      (input.support ? runChecks(input, deps) : Promise.resolve([]))) as RunChecks;
    const h = await setup({ matter: m, doc: () => gate.promise, runChecksFn: supportOnly, active: true });
    let pending!: Promise<void>;
    act(() => { pending = h.result.current.checkAll(); });
    gate.resolve(docOk(passage));
    await act(async () => { await pending; });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(h.model.call).not.toHaveBeenCalled();
    expect(h.result.current.supportSkipped).toEqual([KEY]);
    const held = h.result.current.supportHold(KEY);
    expect(held).toEqual({ names: ['Qoshelle'], numbers: ['phone', 'aadhaar_like'] });
    const proposition = propositionFor(claim, claim.indexOf('{{cite:a1#p1}}'));
    await act(async () => { await h.result.current.checkSupport(KEY, heldTicket(held!, [proposition, passage])); });
    expect(h.model.call).toHaveBeenCalledTimes(1);
  });

  it('Check all sends nothing when the register gains a surname while the lookup is pending', async () => {
    const passage = 'Qoshelle received the notice.';
    const claim = 'The order was void {{cite:a1#p1}}.';
    const m = matter(claim, passage);
    m.parties = [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
    m.authorities[0]!.passages[0]!.sha256 = await hex(passage);
    const gate = deferred<DocAnswer>();
    const supportOnly = ((input: Parameters<RunChecks>[0], deps: Parameters<RunChecks>[1]) =>
      (input.support ? runChecks(input, deps) : Promise.resolve([]))) as RunChecks;
    const h = await setup({ matter: m, doc: () => gate.promise, runChecksFn: supportOnly, active: true });
    let pending!: Promise<void>;
    act(() => { pending = h.result.current.checkAll(); });
    const changed = { ...m, parties: [{ id: 'pa', role: 'petitioner' as const, order: 1,
      name: 'Balmir Qoshelle', aliases: [], description: '' }] };
    h.rerender(h.options(changed));
    gate.resolve(docOk(passage));
    await act(async () => { await pending; });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(h.model.call).not.toHaveBeenCalled();
    expect(h.result.current.supportSkipped).toEqual([KEY]);
    expect(h.result.current.supportHold(KEY)).toEqual({ names: ['Qoshelle'], numbers: [] });
  });

  it('Check all skips a held proposition and says which one it skipped', async () => {
    const text = `It was held that Qoshelle was called on ${PHONE} {{cite:a1#p1}}. The order was void {{cite:a1#p1}}.`;
    const runner = vi.fn(async (_input: unknown, _deps: unknown) => []);
    const h = await setup({ matter: heldMatter(text), runChecksFn: runner as unknown as RunChecks });
    const keys = h.result.current.occurrences.map((occurrence) => occurrence.key);
    expect(keys).toEqual(['g1:a1#p1:0', 'g1:a1#p1:1']);
    await act(async () => { await h.result.current.checkAll(); });
    expect(runner).toHaveBeenCalledTimes(1);
    expect(runner.mock.calls[0]?.[0] as unknown).toMatchObject({ only: ['g1:a1#p1:1'], support: true });
    expect(h.result.current.supportSkipped).toEqual(['g1:a1#p1:0']);
  });
});

// The identity badge of a judgment added from a search stays "Checking" after its text is fetched, unless the fetch
// records what the lookup found.
describe('useAuthorities: a fetched judgment records its identity', () => {
  it('changes a pending entry to found once the judgment text is fetched by opening it', async () => {
    const m = matter(paragraphText, SLICE);
    m.authorities[0]!.identity = 'pending';
    const h = await setup({ matter: m });
    await act(async () => { h.result.current.open('a1'); });
    await waitFor(() => expect(h.result.current.viewer.status).toBe('ready'));
    expect(h.editWith).toHaveBeenCalled();
    const change = h.editWith.mock.calls[0]![0] as (current: M.MatterBodyV1) => M.MatterBodyV1;
    const next = change(m);
    expect(next.authorities[0]!.identity).toBe('found');
  });
});

describe('a search text that is too long', () => {
  it('is refused as too long, without a call, not as a disagreement between the app and the service', async () => {
    const h = await setup({ build: buildOutgoing });
    let result: unknown;
    await act(async () => { result = await h.result.current.search('rent '.repeat(80).trim(), 0); });
    expect(result).toMatchObject({ ok: false, code: 'payload_too_large' });
    expect(h.ik.search).not.toHaveBeenCalled();
  });
});
