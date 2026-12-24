// Expects apps/web/src/drafting/modelClient.ts to export createModelClient: CreateModelClient (contract.ts).
import { translate } from '@arzi/core/i18n';
import { relayFault } from '@arzi/core/relayFaults';
import { describe, expect, it, vi } from 'vitest';
import type { ModelResponse } from '@arzi/core/api';
import type { CreateModelClient, OutgoingBody } from '../contract';
import * as modelClient from './modelClient';

const createModelClient: CreateModelClient = modelClient.createModelClient;

// Stands in for builder output; the odd spacing proves the client sends json byte for byte.
const JSON_TEXT = '{"matterId":"5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f",  "requestId":"r-7","task":"extract","maskedText":"[[PARTY_1]] got notice"}';
const body = { op: 'model', json: JSON_TEXT } as unknown as OutgoingBody<'model'>;

const reply: ModelResponse = { task: 'extract', requestId: 'r-7', output: { facts: [], chronology: [], questions: [] }, truncated: false,
  usage: { model: 'light-model', promptVersion: 'v1', inputTokens: 10, outputTokens: 5, costMicroUsd: 3 },
  drafts: { used: 1, limit: 10, remaining: 9 } };

const res = (status: number, b: unknown) =>
  new Response(typeof b === 'string' ? b : JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });
const errorBody = (code: string, retryable?: boolean) => ({ error: { code, message: 'refused', ...(retryable === undefined ? {} : { retryable }) } });

const setup = (answer: () => Promise<Response>, token: string | null = 'id-token-1') => {
  const fetchImpl = vi.fn(answer);
  const client = createModelClient({ baseUrl: 'https://relay.example', getIdToken: () => token, fetchImpl });
  const sent = () => {
    const [input, init] = fetchImpl.mock.calls[0] as unknown as [RequestInfo | URL, RequestInit | undefined];
    const url = input instanceof Request ? input.url : String(input);
    const headers = input instanceof Request ? input.headers : new Headers(init?.headers);
    return { url, headers, method: (input instanceof Request ? input.method : init?.method) ?? 'GET', body: init?.body };
  };
  return { fetchImpl, client, sent };
};

describe('createModelClient', () => {
  it('POSTs to /v1/model with the Bearer token', async () => {
    const { client, sent } = setup(async () => res(200, reply));
    await client.call(body);
    expect(sent().url).toBe('https://relay.example/v1/model');
    expect(sent().method).toBe('POST');
    expect(sent().headers.get('Authorization')).toBe('Bearer id-token-1');
  });

  it('sends body.json byte for byte', async () => {
    const { client, sent } = setup(async () => res(200, reply));
    await client.call(body);
    expect(sent().body).toBe(JSON_TEXT);
  });

  it('puts nothing from the body into the URL or the headers', async () => {
    const { client, sent } = setup(async () => res(200, reply));
    await client.call(body);
    const { url, headers } = sent();
    const values = [url, ...[...headers.entries()].map(([k, v]) => `${k}:${v}`)].join('\n');
    for (const bit of ['PARTY_1', '5b0f8a52', 'r-7', 'notice']) expect(values).not.toContain(bit);
  });

  it('returns the relay answer on a valid 200', async () => {
    const { client } = setup(async () => res(200, reply));
    await expect(client.call(body)).resolves.toEqual({ ok: true, data: reply });
  });

  it('a missing token ends before fetch', async () => {
    const { client, fetchImpl } = setup(async () => res(200, reply), null);
    const r = await client.call(body);
    expect(r.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('a malformed 200 is invalid_output', async () => {
    for (const bad of ['not json', '', { task: 'extract', requestId: 'r-7' }, { ...reply, usage: 'none' }]) {
      const { client } = setup(async () => res(200, bad));
      const r = await client.call(body);
      expect(r.ok ? 'ok' : r.code).toBe('invalid_output');
    }
  });

  it('takes a known code, status and retryable from the relay error body', async () => {
    const { client } = setup(async () => res(429, errorBody('spend_ceiling_reached', false)));
    const r = await client.call(body);
    expect(r).toMatchObject({ ok: false, status: 429, code: 'spend_ceiling_reached', retryable: false });
    const again = await setup(async () => res(503, errorBody('upstream_unavailable', true))).client.call(body);
    expect(again).toMatchObject({ ok: false, status: 503, code: 'upstream_unavailable', retryable: true });
  });

  it('never takes an unknown code from the relay', async () => {
    const r = await setup(async () => res(502, errorBody('please_retry_forever', true))).client.call(body);
    expect(r.ok).toBe(false);
    if (!r.ok) { expect(r.code).not.toBe('please_retry_forever'); expect(r.status).toBe(502); }
  });

  it('never invents client-only codes from the relay body', async () => {
    for (const code of ['network', 'unmasked_name', 'invalid_output']) {
      const r = await setup(async () => res(500, errorBody(code))).client.call(body);
      expect(r.ok ? 'ok' : r.code).not.toBe(code);
    }
  });

  it('returns a refusal instead of rejecting when the answer body cannot be read', async () => {
    const response = { ok: true, status: 200, statusText: 'OK',
      text: () => Promise.reject(new TypeError('body stream failed')) } as unknown as Response;
    const client = createModelClient({ baseUrl: 'https://relay.example', getIdToken: () => 'id-token-1',
      fetchImpl: vi.fn(async () => response) as unknown as typeof fetch });
    const r = await client.call(body);
    expect(r).toMatchObject({ ok: false, status: 200 });
  });

  it('tells an answer that broke off on the way as a lost connection, not as a fault of the app', async () => {
    const stream = new ReadableStream({ start: (controller) => { controller.error(new TypeError('connection reset')); } });
    const r = await setup(async () => new Response(stream, { status: 200 })).client.call(body);
    expect(r).toMatchObject({ ok: false, status: 200, code: 'network', retryable: true });
    const fault = relayFault('model', r.ok ? null : r.code);
    expect(translate('en', fault.keys.happened)).toBe(translate('en', relayFault('model', 'network').keys.happened));
    expect(fault.counted).toBe('unknown');
  });

  it('a rejected fetch is network', async () => {
    const r = await setup(async () => { throw new TypeError('Failed to fetch https://relay.example/v1/model'); }).client.call(body);
    expect(r).toMatchObject({ ok: false, code: 'network' });
  });
});
