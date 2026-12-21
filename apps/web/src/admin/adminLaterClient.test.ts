// Admin page LATER items, piece AL-4: the client of the four new admin paths. Contract tests (AL-0), red until AL-4
// builds admin/adminLaterClient.ts. Same rules as v1's adminClient.
import { describe, expect, it, vi } from 'vitest';
import { createAdminLaterClient } from './adminLaterClient';

const RELAY = 'https://relay.example.com';
const ID = '0f0e0d0c-0b0a-4908-8706-050403020100';
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const make = (response: () => Response, token: string | null = 'id-token-x') => {
  const fetchImpl = vi.fn(async () => response());
  const onGone = vi.fn();
  const client = createAdminLaterClient({ relayUrl: RELAY, getToken: () => token, fetchImpl: fetchImpl as unknown as typeof fetch, onGone });
  return { client, fetchImpl, onGone };
};

describe('createAdminLaterClient', () => {
  it('posts JSON with the bearer token to each new path, credentials omitted, no cache', async () => {
    const { client, fetchImpl } = make(() => json(200, { days: [] }));
    expect(await client.errors()).toEqual({ ok: true, value: { days: [] } });
    await client.refusals({ email: 'advocate@example.com' });
    await client.setOverride({ email: 'advocate@example.com', override: { draftsPerMonth: 3 }, idempotencyId: ID });
    await client.announce({ text: 'Office closed on Monday.', idempotencyId: ID });
    await client.setLimit?.({ limit: 'drafting', value: 20_000_000, idempotencyId: ID });
    await client.pauseAll?.({ paused: true, idempotencyId: ID });
    await client.setNote?.({ email: 'advocate@example.com', text: 'Delhi High Court, Court 32', idempotencyId: ID });
    const urls = fetchImpl.mock.calls.map((call) => (call as unknown[])[0]);
    expect(urls).toEqual([`${RELAY}/v1/admin/errors`, `${RELAY}/v1/admin/refusals`, `${RELAY}/v1/admin/set-override`,
      `${RELAY}/v1/admin/announce`, `${RELAY}/v1/admin/set-limit`, `${RELAY}/v1/admin/pause-all`,
      `${RELAY}/v1/admin/set-note`]);
    const init = (fetchImpl.mock.calls[0] as unknown[])[1] as RequestInit;
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('omit');
    expect(init.cache).toBe('no-store');
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer id-token-x');
    expect(JSON.parse(String(init.body))).toEqual({});
    const limitInit = (fetchImpl.mock.calls[4] as unknown[])[1] as RequestInit;
    expect(JSON.parse(String(limitInit.body))).toEqual({ limit: 'drafting', value: 20_000_000, idempotencyId: ID });
  });

  it('a 404 is gone and calls onGone; another error is refused with its code; a throw is network', async () => {
    const gone = make(() => json(404, { error: { code: 'not_found', message: 'x' } }));
    expect(await gone.client.errors()).toEqual({ ok: false, kind: 'gone' });
    expect(gone.onGone).toHaveBeenCalledTimes(1);
    const capped = make(() => json(409, { error: { code: 'bonus_cap_reached', message: 'x' } }));
    expect(await capped.client.setOverride({ email: 'advocate@example.com', override: { draftsPerMonth: 99 }, idempotencyId: ID }))
      .toEqual({ ok: false, kind: 'refused', status: 409, code: 'bonus_cap_reached' });
    const down = make(() => { throw new Error('offline'); });
    expect(await down.client.errors()).toEqual({ ok: false, kind: 'network' });
  });

  it('no token held: gone without a request and without onGone', async () => {
    const { client, fetchImpl, onGone } = make(() => json(200, {}), null);
    expect(await client.refusals({ email: 'advocate@example.com' })).toEqual({ ok: false, kind: 'gone' });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(onGone).not.toHaveBeenCalled();
  });
});
