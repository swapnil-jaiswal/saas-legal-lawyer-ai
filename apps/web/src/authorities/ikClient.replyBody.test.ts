import { expect, it } from 'vitest';
import { createIkClient } from './ikClient';
import type { OutgoingBody } from '../contract';

it('a reply whose body cannot be read gives a network failure result', async () => {
  const response = {
    ok: true,
    status: 200,
    statusText: 'OK',
    text: async () => {
      throw new TypeError('network error reading body');
    },
  } as unknown as Response;
  const client = createIkClient({
    baseUrl: 'https://relay.example',
    getIdToken: () => 'id-token-2',
    fetchImpl: (async () => response) as unknown as typeof fetch,
  });
  const body = { op: 'meta', json: '{"docId":"123456"}' } as unknown as OutgoingBody<'meta'>;
  const result = await client.meta(body);
  expect(result).toMatchObject({ ok: false, code: 'network', retryable: true });
});
