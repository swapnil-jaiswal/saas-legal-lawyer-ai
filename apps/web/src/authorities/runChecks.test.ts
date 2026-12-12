// Expects apps/web/src/authorities/runChecks.ts to export runChecks: RunChecks (contract.ts).
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { IkDocResponse, IkMetaResponse, ModelResponse, SupportCheckRequest } from '@arzi/core/api';
import type { AuthorityEntry, CiteOccurrence } from '@arzi/core/citations';
import type { MaskMap } from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import type { BuildOutgoing, CallResult, ChecksCore, IkClient, JudgmentCache, OutgoingBody, RunChecks } from '../contract';
import * as mod from './runChecks';

const runChecks: RunChecks = mod.runChecks;
const AT = '2026-12-13T10:00:00.000Z';
const MATTER_ID = '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f';
const PARTS = /zorvan|quillfeather|mirel|tandakar/i;

// Small faithful fakes of the core, so these tests judge runChecks alone.
const re = (s: string, f: string) => new RegExp(`(?<![\\w])${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}(?![\\w])`, f);
const deep = (v: unknown, f: (s: string) => string): unknown => typeof v === 'string' ? f(v) : Array.isArray(v) ? v.map((x) => deep(x, f))
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x, f)])) : v;
const maskDeep = <T,>(v: T, m: MaskMap) => deep(v, (s) => [...m.entries].sort((a, b) => b.original.length - a.original.length)
  .reduce((t, e) => t.replace(re(e.original, 'gi'), e.token), s)) as T;
const findUnmasked = (t: string, m: MaskMap) => m.entries.filter((e) => re(e.original, 'i').test(t)).map((e) => e.original);
const MARK = /\{\{cite:([A-Za-z0-9_-]+)#([A-Za-z0-9_-]+)\}\}/g;
const core: ChecksCore = {
  citeOccurrences: (ps) => ps.flatMap((p) => [...p.text.matchAll(MARK)].map((x, n): CiteOccurrence =>
    ({ key: `${p.id}:${x[1]}#${x[2]}:${n}`, paragraphId: p.id, authorityId: x[1] ?? '', passageId: x[2] ?? '', start: x.index, end: x.index + x[0].length }))),
  propositionFor: (text) => text.replace(MARK, '').trim(),
  identityFromMeta: (_claimed, r) => ({ identity: r.kind === 'found' ? 'found' : r.kind === 'not_found' ? 'not_found' : 'lookup_failed', differingFields: [] }),
  compareQuotation: (quote, source) => (source.includes(quote) ? { exact: true, firstDifferenceAt: null } : { exact: false, firstDifferenceAt: 0 }),
  extractQuotations: (text) => [...text.matchAll(/"([^"]+)"/g)].filter((x) => (x[1] ?? '').split(/\s+/).length >= 8)
    .map((x) => ({ text: x[1] ?? '', start: x.index + 1, end: x.index + 1 + (x[1] ?? '').length })),
  parseSupportOutput: (raw) => (raw && typeof raw === 'object' && ['supports', 'does_not_support', 'unclear'].includes((raw as M.SupportOutput).verdict) ? raw as M.SupportOutput : null),
  maskDeep, findUnmasked,
  buildMaskMapFromParties: (ps) => ({ entries: [...ps].sort((a, b) => a.order - b.order)
    .flatMap((p, i) => [p.name, ...p.aliases].filter((s) => s.trim()).map((original) => ({ original, token: `[[PARTY_${i + 1}]]` }))) }),
};
const build: BuildOutgoing = (op, req, map) => {
  const json = JSON.stringify(maskDeep(req, map));
  if (findUnmasked(json, map).length > 0) return { ok: false, code: 'unmasked_name', message: 'refused' };
  return { ok: true, body: { op, json } as unknown as OutgoingBody<typeof op> };
};

const HELD = 'No order of eviction can be passed without giving the occupant a fair hearing first';
const TEXT = `The petitioner Zorvan Quillfeather was not heard.\n\n${HELD}.`;
const P_START = TEXT.indexOf(HELD); const P_END = P_START + HELD.length;
let SHA = '';
beforeAll(async () => {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(HELD));
  SHA = [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
});
const base = { attribution: { text: 'Source: a case-law service', url: 'https://ik.example' }, costMicroUsd: 0, permissions: { allowModelTransfer: true, allowSessionCache: true } };
const meta = { docId: '123456', title: 'Alpha v. Beta', court: 'High Court', date: '2020-02-02', citations: ['(2020) 1 ABC 1'] };
const META_OK: CallResult<IkMetaResponse> = { ok: true, data: { ...base, found: true, meta } };
const DOC_OK: CallResult<IkDocResponse> = { ok: true, data: { ...base, found: true, meta, text: TEXT } };
const FAIL = { ok: false as const, status: 502, code: 'upstream_error' as const, message: 'x', retryable: true };

const entry = (): AuthorityEntry => ({ authority: { id: 'a1', ikDocId: '123456', title: 'Alpha v. Beta', citation: '(2020) 1 ABC 1', court: 'High Court',
  date: '2020-02-02', fetchedAt: AT }, source: 'search', addedAt: AT, identity: 'found', passages: [{ id: 'p1', start: P_START, end: P_END, sha256: SHA }] });
const matter = (texts: string[]): M.MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'pb', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' }],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [], authorities: [entry()], confirmations: [],
  sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [{ rev: 1, createdAt: AT,
    instruction: null, model: 'm', promptVersion: 'v', paragraphs: texts.map((text, i) => ({ id: `g${i + 1}`, text, factIds: [], basis: null })) }] } } });

const setup = (o: { meta?: CallResult<IkMetaResponse>; doc?: CallResult<IkDocResponse>; verdict?: string; model?: 'fail'; cache?: JudgmentCache } = {}) => {
  const sent: string[] = [];
  const ik = { search: vi.fn(), fragment: vi.fn(), meta: vi.fn(async (b: OutgoingBody<'meta'>) => { sent.push(b.json); return o.meta ?? META_OK; }),
    doc: vi.fn(async (b: OutgoingBody<'doc'>) => { sent.push(b.json); return o.doc ?? DOC_OK; }) };
  const call = vi.fn(async (b: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> => {
    sent.push(b.json);
    if (o.model === 'fail') return FAIL;
    const req = JSON.parse(b.json) as SupportCheckRequest;
    return { ok: true, data: { task: 'support_check', requestId: req.requestId, truncated: false, output: { verdict: o.verdict ?? 'supports', reason: 'it says so' },
      usage: { model: 'light', promptVersion: 's1', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 }, drafts: { used: 1, limit: 10, remaining: 9 } } };
  });
  const store = new Map<string, { meta: unknown; text: string }>();
  const cache = o.cache ?? { get: vi.fn((k: string) => store.get(k)), set: vi.fn((k: string, v: { meta: unknown; text: string }) => void store.set(k, v)), clear: vi.fn(() => store.clear()) };
  const deps = { ik: ik as unknown as IkClient, cache, model: { call }, build, core, now: () => AT };
  return { deps, ik, call, cache, sent };
};
const NO_QUOTE = 'Zorvan Quillfeather was evicted without any hearing at all {{cite:a1#p1}}.';
const run = (texts: string[], deps: ReturnType<typeof setup>['deps']) => runChecks({ matterId: MATTER_ID, matter: matter(texts) }, deps);

afterEach(() => vi.restoreAllMocks());

describe('runChecks', () => {
  it('no markers means [] and no lookup or model call', async () => {
    const s = setup();
    expect(await run(['A paragraph with no citation marker.'], s.deps)).toEqual([]);
    expect(s.ik.meta).not.toHaveBeenCalled(); expect(s.ik.doc).not.toHaveBeenCalled(); expect(s.call).not.toHaveBeenCalled();
  });

  it('reports each occurrence as its own row with four separate checks; treatment never checked', async () => {
    const rows = await run([`${NO_QUOTE} Again {{cite:a1#p1}}.`], setup().deps);
    expect(rows.map((r) => r.occurrence.key)).toEqual(['g1:a1#p1:0', 'g1:a1#p1:1']);
    for (const r of rows) expect(r).toMatchObject({ identity: 'found', quotation: 'not_applicable', support: 'supported', laterTreatment: 'not_checked' });
  });

  it('a 502 from meta is lookup_failed, never not_found', async () => {
    const [r] = await run([NO_QUOTE], setup({ meta: FAIL }).deps);
    expect(r?.identity).toBe('lookup_failed');
  });

  it('a definite miss from meta is not_found', async () => {
    const [r] = await run([NO_QUOTE], setup({ meta: { ok: true, data: { ...base, found: false } } }).deps);
    expect(r?.identity).toBe('not_found');
  });

  it('a failed document is a lookup failure, not a mismatch', async () => {
    const [r] = await run([`It was held that "${HELD}" {{cite:a1#p1}}.`], setup({ doc: FAIL }).deps);
    expect(r?.passageStatus).toBe('lookup_failed');
    expect(r?.quotation).not.toBe('differs');
    expect(r?.support).not.toBe('unsupported');
  });

  it('the support check is one masked single-claim body per occurrence with the passage text', async () => {
    const s = setup();
    await run([NO_QUOTE], s.deps);
    expect(s.call).toHaveBeenCalledTimes(1);
    const json = s.call.mock.calls[0]?.[0].json ?? '{}';
    expect(json).not.toMatch(PARTS);
    const req = JSON.parse(json) as SupportCheckRequest;
    expect(Object.keys(req).sort()).toEqual(['matterId', 'passage', 'proposition', 'requestId', 'task']);
    expect(req).toMatchObject({ task: 'support_check', matterId: MATTER_ID, passage: HELD });
    expect(req.proposition).toContain('[[PARTY_1]]');
  });

  it('no register name reaches any body sent to IK or the model', async () => {
    const s = setup();
    await run([NO_QUOTE, `Mirel Tandakar ignored that "${HELD}" {{cite:a1#p1}}.`], s.deps);
    expect(s.sent.length).toBeGreaterThan(0);
    for (const json of s.sent) expect(json).not.toMatch(PARTS);
  });

  it('a verdict against the claim is unsupported; a failed model call is never unsupported', async () => {
    const [r] = await run([NO_QUOTE], setup({ verdict: 'does_not_support' }).deps);
    expect(r).toMatchObject({ support: 'unsupported', supportOutcome: 'does_not_support' });
    const [f] = await run([NO_QUOTE], setup({ model: 'fail' }).deps);
    expect(f?.support).toBe('not_checked');
  });

  it('checks quotations: exact, differs, not_applicable', async () => {
    const rows = await run([`It was held that "${HELD}" {{cite:a1#p1}}.`,
      '"No order of eviction may ever be passed against a tenant in any case" {{cite:a1#p1}}.', NO_QUOTE], setup().deps);
    expect(rows.map((r) => r.quotation)).toEqual(['exact', 'differs', 'not_applicable']);
  });

  it('a second run in the session reuses the cache and fetches no document', async () => {
    const s = setup();
    await run([NO_QUOTE], s.deps);
    await run([NO_QUOTE], s.deps);
    expect(s.ik.doc).toHaveBeenCalledTimes(1);
  });

  it('a document that is not found is never cached', async () => {
    const s = setup({ doc: { ok: true, data: { ...base, found: false } } });
    await run([NO_QUOTE], s.deps);
    await run([NO_QUOTE], s.deps);
    expect(s.cache.set).not.toHaveBeenCalled();
    expect(s.ik.doc).toHaveBeenCalledTimes(2);
  });

  it('writes nothing to localStorage, sessionStorage or IndexedDB', async () => {
    const ls = vi.spyOn(Storage.prototype, 'setItem');
    const idb = vi.spyOn(indexedDB, 'open');
    await run([NO_QUOTE], setup().deps);
    expect(ls).not.toHaveBeenCalled();
    expect(idb).not.toHaveBeenCalled();
  });
});
