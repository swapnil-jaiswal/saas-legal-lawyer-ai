// S-4 ADMIN CLIENT and LOG LINE. Every it.fails case waits for its piece, which takes each `.fails` away
// (docs/REFERENCE_PAPERS.md, part S).
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { AuditRow } from '@arzi/core/apiAdmin';
import { createAdminLaterClient } from './adminLaterClient';
import { AuditStrip } from './AuditStrip';

const EMAIL = 'advocate@example.com';
const REQ = { email: EMAIL, on: true, idempotencyId: '0f0e0d0c-0b0a-4908-8706-050403020100' };
const send = async (status: number, body: unknown) => {
  const fetchImpl = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body), { status }));
  const onGone = vi.fn();
  const client = createAdminLaterClient({ relayUrl: 'https://relay.example.com', getToken: () => 't', onGone,
    fetchImpl: fetchImpl as unknown as typeof fetch });
  expect(client.setPapers).toBeDefined();
  return { answer: await client.setPapers?.(REQ), fetchImpl, onGone };
};

describe('setPapers', () => {
  it.fails('posts the change and gives the answer back', async () => {
    const value = { result: 'applied', before: { on: false }, after: { on: true } };
    const { answer, fetchImpl } = await send(200, value);
    expect(answer).toEqual({ ok: true, value });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('https://relay.example.com/v1/admin/set-reference-papers');
    expect(JSON.parse(String(fetchImpl.mock.calls[0]?.[1].body))).toEqual(REQ);
  });

  it.fails('an older relay answers 404 and the admin stays signed in', async () => {
    const { answer, onGone } = await send(404, { error: { code: 'not_found', message: 'x' } });
    expect(answer).toEqual({ ok: false, kind: 'gone' });
    expect(onGone).not.toHaveBeenCalled();
  });

  it.fails('a damaged answer can be sent again', async () => {
    const { answer } = await send(200, { result: 'applied', before: { on: false }, after: { on: 'yes' } });
    expect(answer).toEqual({ ok: false, kind: 'refused', status: 503, code: 'upstream_error' });
  });
});

it.fails('the action log says what was changed and for whom', () => {
  const row = (id: string, action: AuditRow['action']): AuditRow => ({ id, atMs: Date.UTC(2030, 0, 15), by: 'owner', action,
    outcome: 'applied', email: EMAIL, service: null, kind: null, amount: null, paused: null });
  render(<AuditStrip rows={[row('2030-01:2', 'papers-off'), row('2030-01:1', 'papers-on')]} />);
  const items = screen.getAllByRole('listitem');
  expect(items[0]).toHaveTextContent(`turned reference papers off for ${EMAIL}`);
  expect(items[1]).toHaveTextContent(`turned reference papers on for ${EMAIL}`);
});
