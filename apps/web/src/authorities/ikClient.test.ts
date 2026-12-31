// Expects apps/web/src/authorities/ikClient.ts to export createIkClient: CreateIkClient (contract.ts); uses buildOutgoing
// from apps/web/src/drafting/outgoing.ts (P2-WEB-OUTGOING) for the register-name check.
import { describe, expect, it, vi } from 'vitest';
import type { IkDocResponse, IkMetaResponse, IkSearchResponse, IkFragmentResponse } from '@arzi/core/api';
import type { MaskMap } from '@arzi/core/masking';
import type { BuildOutgoing, CreateIkClient, IkClient, OutgoingBody } from '../contract';
import * as ik from './ikClient';
import * as outgoing from '../drafting/outgoing';

// The core masker is replaced by a small faithful fake so this file judges only the web code.
const fake = vi.hoisted(() => {
  type Map_ = { entries: { original: string; token: string }[] };
  const re = (s: string, flags: string) =>
    new RegExp(`(?<![\\w])${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}(?![\\w])`, flags);
  const mask = (t: string, m: Map_) => [...m.entries].sort((a, b) => b.original.length - a.original.length)
    .reduce((s, e) => s.replace(re(e.original, 'gi'), e.token), t);
  const deep = (v: unknown, f: (s: string) => string): unknown =>
    typeof v === 'string' ? f(v) : Array.isArray(v) ? v.map((x) => deep(x, f))
      : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x, f)])) : v;
  return { mask, maskDeep: <T,>(v: T, m: Map_): T => deep(v, (s) => mask(s, m)) as T,
    findUnmasked: (t: string, m: Map_) => m.entries.filter((e) => re(e.original, 'i').test(t)).map((e) => e.original) };
});
vi.mock('@arzi/core/masking', async (original) => ({
  ...await original<Record<string, unknown>>(),
  maskDeep: vi.fn(fake.maskDeep), findUnmasked: vi.fn(fake.findUnmasked), mask: vi.fn(fake.mask),
}));

const createIkClient: CreateIkClient = ik.createIkClient;
const buildOutgoing: BuildOutgoing = outgoing.buildOutgoing;
const MAP: MaskMap = { entries: [{ original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' }, { original: 'Mirel Tandakar', token: '[[PARTY_2]]' }] };

const asBody = <Op extends 'search' | 'meta' | 'doc' | 'fragment'>(op: Op, json: string) => ({ op, json }) as unknown as OutgoingBody<Op>;
const base = { attribution: { text: 'Source: a case-law service', url: 'https://ik.example' }, costMicroUsd: 0,
  permissions: { allowModelTransfer: true, allowSessionCache: true } };
const meta = { docId: '123456', title: 'Alpha v. Beta', court: 'High Court', date: '2020-02-02', citations: ['(2020) 1 ABC 1'] };
const searchReply: IkSearchResponse = { ...base, hits: [{ docId: '123456', title: 'Alpha v. Beta', court: 'High Court', date: null, citation: null, snippet: 'hearing' }] };
const metaReply: IkMetaResponse = { ...base, found: true, meta };
const docReply: IkDocResponse = { ...base, found: true, meta, text: 'First paragraph.\n\nSecond paragraph.' };
const fragReply: IkFragmentResponse = { ...base, found: true, fragments: ['a hearing was given'] };

const res = (status: number, b: unknown) => new Response(typeof b === 'string' ? b : JSON.stringify(b), { status });
const setup = (answer: () => Promise<Response>, token: string | null = 'id-token-2') => {
  const fetchImpl = vi.fn(answer);
  const client = createIkClient({ baseUrl: 'https://relay.example', getIdToken: () => token, fetchImpl });
  const call = (i = 0) => {
    const [input, init] = fetchImpl.mock.calls[i] as unknown as [RequestInfo | URL, RequestInit | undefined];
    return { url: String(input instanceof Request ? input.url : input), init, headers: new Headers(init?.headers) };
  };
  return { fetchImpl, client, call };
};

describe('createIkClient', () => {
  it('sends each route to its own /v1/ik path as a POST with the Bearer token', async () => {
    const cases = [
      ['search', searchReply, (c: IkClient) => c.search(asBody('search', '{"query":"hearing","page":0}'))],
      ['meta', metaReply, (c: IkClient) => c.meta(asBody('meta', '{"docId":"123456"}'))],
      ['doc', docReply, (c: IkClient) => c.doc(asBody('doc', '{"docId":"123456"}'))],
      ['fragment', fragReply, (c: IkClient) => c.fragment(asBody('fragment', '{"docId":"123456","query":"hearing"}'))],
    ] as const;
    for (const [op, reply, run] of cases) {
      const { client, call } = setup(async () => res(200, reply));
      await expect(run(client)).resolves.toEqual({ ok: true, data: reply });
      expect(call().url).toBe(`https://relay.example/v1/ik/${op}`);
      expect(call().init?.method).toBe('POST');
      expect(call().headers.get('Authorization')).toBe('Bearer id-token-2');
    }
  });

  it('the fetch body equals body.json byte for byte', async () => {
    const json = '{"docId":"123456",   "query":"hearing"}';
    const { client, call } = setup(async () => res(200, fragReply));
    await client.fragment(asBody('fragment', json));
    expect(call().init?.body).toBe(json);
  });

  it('a query with a register name never reaches fetch with the name', async () => {
    const { client, fetchImpl } = setup(async () => res(200, searchReply));
    const built = buildOutgoing('search', { query: 'Zorvan Quillfeather eviction', page: 0 }, MAP);
    if (built.ok) { await client.search(built.body); expect(fetchImpl).toHaveBeenCalledTimes(1); }
    for (const [, init] of fetchImpl.mock.calls as unknown as [unknown, RequestInit | undefined][]) {
      expect(String(init?.body).toLowerCase()).not.toMatch(/zorvan|quillfeather|mirel|tandakar/);
    }
  });

  it('not_found is a 200 answer with found false, passed on as data', async () => {
    const miss: IkDocResponse = { ...base, found: false };
    const { client } = setup(async () => res(200, miss));
    await expect(client.doc(asBody('doc', '{"docId":"999"}'))).resolves.toEqual({ ok: true, data: miss });
  });

  it('a missing token ends before fetch', async () => {
    const { client, fetchImpl } = setup(async () => res(200, metaReply), null);
    expect((await client.meta(asBody('meta', '{"docId":"1"}'))).ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('a 502 from the relay stays an error with its code, never found:false', async () => {
    const { client } = setup(async () => res(502, { error: { code: 'upstream_error', message: 'x', retryable: true } }));
    const r = await client.meta(asBody('meta', '{"docId":"1"}'));
    expect(r).toMatchObject({ ok: false, status: 502, code: 'upstream_error', retryable: true });
  });

  it('the IK cap refusal keeps its code', async () => {
    const { client } = setup(async () => res(429, { error: { code: 'ik_cap_reached', message: 'x', retryable: false } }));
    expect(await client.search(asBody('search', '{"query":"a","page":0}'))).toMatchObject({ ok: false, status: 429, code: 'ik_cap_reached' });
  });

  it('a rejected fetch is network', async () => {
    const { client } = setup(async () => { throw new TypeError('offline'); });
    expect(await client.doc(asBody('doc', '{"docId":"1"}'))).toMatchObject({ ok: false, code: 'network' });
  });

  it('an unreadable 200 is invalid_output', async () => {
    const { client } = setup(async () => res(200, 'not json'));
    const r = await client.search(asBody('search', '{"query":"a","page":0}'));
    expect(r.ok ? 'ok' : r.code).toBe('invalid_output');
  });

  it('writes nothing to localStorage, sessionStorage or IndexedDB', async () => {
    const ls = vi.spyOn(Storage.prototype, 'setItem');
    const idb = vi.spyOn(indexedDB, 'open');
    const { client } = setup(async () => res(200, docReply));
    await client.doc(asBody('doc', '{"docId":"123456"}'));
    expect(ls).not.toHaveBeenCalled();
    expect(idb).not.toHaveBeenCalled();
    ls.mockRestore(); idb.mockRestore();
  });
});
