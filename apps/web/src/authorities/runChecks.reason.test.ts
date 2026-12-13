// S2-5: the plain reason a refused support check carries. Same fakes as runChecks.test.ts, so these judge the reason
// alone: which code gives which words, that the relay's own message never reaches the row, that a build refusal keeps
// the BODY_REFUSED path, and that nothing was sent in either of those cases.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { IkDocResponse, IkMetaResponse, ModelResponse, SupportCheckRequest } from '@arzi/core/api';
import type { AuthorityEntry, CiteOccurrence } from '@arzi/core/citations';
import type { MaskMap } from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import type { BuildOutgoing, CallResult, ChecksCore, IkClient, JudgmentCache, OutgoingBody, RunChecks } from '../contract';
import { propositionFor } from '@arzi/core/checks';
import * as mod from './runChecks';

const runChecks: RunChecks = mod.runChecks;
const AT = '2026-12-13T10:00:00.000Z';
const MATTER_ID = '7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f';
const PARTS = /zorvan|quillfeather|mirel|tandakar/i;
const BODY_REFUSED = 'The claim could not be prepared to send, so support was not checked.';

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
  propositionFor,
  identityFromMeta: (_claimed, r) => ({ identity: r.kind === 'found' ? 'found' : r.kind === 'not_found' ? 'not_found' : 'lookup_failed', differingFields: [] }),
  compareQuotation: (quote, source) => (source.replace(/\s+/g, ' ').includes(quote.replace(/\s+/g, ' '))
    ? { exact: true, firstDifferenceAt: null } : { exact: false, firstDifferenceAt: 0 }),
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

const entry = (): AuthorityEntry => ({ authority: { id: 'a1', ikDocId: '123456', title: 'Alpha v. Beta', citation: '(2020) 1 ABC 1', court: 'High Court',
  date: '2020-02-02', fetchedAt: AT }, source: 'search', addedAt: AT, identity: 'found', passages: [{ id: 'p1', start: P_START, end: P_END, sha256: SHA }] });
const matter = (texts: string[]): M.MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'pb', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' }],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [], authorities: [entry()], confirmations: [],
  sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null, revisions: [{ rev: 1, createdAt: AT,
    instruction: null, model: 'm', promptVersion: 'v', paragraphs: texts.map((text, i) => ({ id: `g${i + 1}`, text, factIds: [], basis: null })) }] } } });

type Refusal = { status: number; code: string; message: string; retryable?: boolean };
/** A run whose model call is refused with exactly this. */
const setup = (o: { refusal?: Refusal; build?: BuildOutgoing } = {}) => {
  const sent: string[] = [];
  const ik = { search: vi.fn(), fragment: vi.fn(),
    meta: vi.fn(async (b: OutgoingBody<'meta'>) => { sent.push(b.json); return META_OK; }),
    doc: vi.fn(async (b: OutgoingBody<'doc'>) => { sent.push(b.json); return DOC_OK; }) };
  const call = vi.fn(async (b: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> => {
    sent.push(b.json);
    const r = o.refusal;
    if (r) return { ok: false, status: r.status, message: r.message, retryable: r.retryable ?? false,
      code: r.code as Extract<CallResult<ModelResponse>, { ok: false }>['code'] };
    const req = JSON.parse(b.json) as SupportCheckRequest;
    return { ok: true, data: { task: 'support_check', requestId: req.requestId, truncated: false,
      output: { verdict: 'supports', reason: 'it says so' },
      usage: { model: 'light', promptVersion: 's1', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 }, drafts: { used: 1, limit: 10, remaining: 9 } } };
  });
  const store = new Map<string, { meta: unknown; text: string }>();
  const cache: JudgmentCache = { get: vi.fn((k: string) => store.get(k)), set: vi.fn((k: string, v: { meta: unknown; text: string }) => void store.set(k, v)), clear: vi.fn(() => store.clear()) };
  const deps = { ik: ik as unknown as IkClient, cache, model: { call }, build: o.build ?? build, core, now: () => AT };
  return { deps, ik, call, cache, sent };
};
const NO_QUOTE = 'Zorvan Quillfeather was evicted without any hearing at all {{cite:a1#p1}}.';
const run = (texts: string[], deps: ReturnType<typeof setup>['deps']) => runChecks({ matterId: MATTER_ID, matter: matter(texts) }, deps);

afterEach(() => vi.restoreAllMocks());

describe('the reason on a refused support check', () => {
  it('a 429 quota_exceeded leaves the claim unchecked with the plain allowance reason', async () => {
    const s = setup({ refusal: { status: 429, code: 'quota_exceeded', retryable: false, message: 'Server words that must never show: Zorvan Quillfeather' } });
    const [r] = await run([NO_QUOTE], s.deps);
    expect(r?.supportOutcome).toBe('lookup_failed');
    expect(r?.support).toBe('not_checked');
    expect(r?.supportReason).toBe('The monthly allowance for checks is used up.');
    // The lookup itself was fine: only the support call was refused.
    expect(r).toMatchObject({ identity: 'found', quotation: 'not_applicable', passageStatus: 'available' });
  });

  it('the relay message is never in the row, and no name leaves with the reason', async () => {
    const s = setup({ refusal: { status: 403, code: 'not_allowed', message: 'Server words that must never show: Zorvan Quillfeather' } });
    const [r] = await run([NO_QUOTE], s.deps);
    expect(r?.supportReason).toBe('This account may not run support checks.');
    // The proposition in the row is the advocate's own text and stays local; the reason carries no name and no
    // word of the relay's message, and nothing sent leaves with either.
    expect(r?.supportReason).not.toMatch(PARTS);
    expect(r?.supportReason).not.toContain('Server words');
    for (const json of s.sent) expect(json).not.toMatch(PARTS);
  });

  it('a fetch that never left the browser (status 0, network) says the connection failed', async () => {
    const [r] = await run([NO_QUOTE], setup({ refusal: { status: 0, code: 'network', retryable: true, message: 'failed to fetch' } }).deps);
    expect(r?.supportOutcome).toBe('lookup_failed');
    expect(r?.supportReason).toBe('The internet connection failed. Try again.');
  });

  it('the status alone never decides: status 0 with an unknown code is the service reason', async () => {
    const [r] = await run([NO_QUOTE], setup({ refusal: { status: 0, code: 'something_new', message: 'x' } }).deps);
    expect(r?.supportReason).toBe('The checking service did not answer. Try again later.');
  });

  it('an answer that arrived keeps its own reason', async () => {
    const s = setup();
    const [r] = await run([NO_QUOTE], s.deps);
    expect(r?.supportReason).toBe('it says so');
  });

  it('a refusal at the build step keeps the body refused path and sends no model call', async () => {
    // The builder refuses the model body (an unmasked name) but still builds both lookup bodies.
    const refusedBuild = ((op, req, map) => (op === 'model'
      ? { ok: false as const, code: 'unmasked_name' as const, message: 'a name in the text is not hidden yet' }
      : build(op, req, map))) as BuildOutgoing;
    const s = setup({ build: refusedBuild });
    const [r] = await run([NO_QUOTE], s.deps);
    expect(r?.supportOutcome).toBe('not_run');
    expect(r?.support).toBe('not_checked');
    expect(r?.supportReason).toBe(BODY_REFUSED);
    expect(s.call).not.toHaveBeenCalled();
    // Only the two lookup bodies were built; the refusal words never reach a body.
    for (const json of s.sent) expect(json).not.toContain('unmasked_name');
  });
});
