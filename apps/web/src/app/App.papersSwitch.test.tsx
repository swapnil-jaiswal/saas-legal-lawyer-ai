// S-8 APP WIRING: what the workspace is told about the switch. Every it.fails case waits for its piece, which takes each `.fails` away
// (docs/REFERENCE_PAPERS.md, part S).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MeResponse } from '@arzi/core/api';
import type { RelayClient, RelayResult } from '../contract';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const seen = vi.hoisted(() => ({ props: null as null | { referencePapers?: boolean; onRelayCall(): void } }));
vi.mock('./MatterWorkspace', () => ({
  MatterWorkspace: (props: { referencePapers?: boolean; onRelayCall(): void }) => {
    seen.props = props;
    return <p>workspace</p>;
  },
}));
beforeEach(() => { localStorage.clear(); window.history.replaceState(null, '', '/'); seen.props = null; });
afterEach(() => { cleanup(); localStorage.clear(); });

const ON: RelayResult<MeResponse> = { ok: true, data: { ...meOk, referencePapers: true } };
const OFF: RelayResult<MeResponse> = { ok: true, data: meOk };
const DOWN: RelayResult<MeResponse> = { ok: false, status: 503, code: 'upstream_unavailable', message: '' };

/** Opens the draft. The first /v1/me answers `first`; each later one waits for the test. */
const open = async (first: RelayResult<MeResponse>) => {
  const waiting: ((result: RelayResult<MeResponse>) => void)[] = [];
  let calls = 0;
  const relay = { health: vi.fn(), me: vi.fn(() => (++calls === 1 ? Promise.resolve(first)
    : new Promise<RelayResult<MeResponse>>((resolve) => { waiting.push(resolve); }))) } as unknown as RelayClient;
  const allowed = new Map<string, string>();
  render(<App auth={fakeAuth(sessionA).auth} relay={relay} openStore={async () => fakeStore([record({ id: 'd1' })]).store}
    deviceIdFor={() => DEVICE} startSync={fakeStartSync().startSync} clientId="test-client-id" today={() => '2026-12-12'}
    now={() => NOW} newId={() => 'new-1'}
    approval={createApprovalStore({ getItem: (k) => allowed.get(k) ?? null, setItem: (k, v) => void allowed.set(k, v),
      removeItem: (k) => void allowed.delete(k) })}
    workspace={{ templates: [], relayBaseUrl: 'https://relay.example.com', getIdToken: () => 't', fetchImpl: vi.fn() }} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Invented bail plea' }));
  await screen.findByText('workspace');
  const refresh = async (): Promise<(result: RelayResult<MeResponse>) => Promise<void>> => {
    act(() => { seen.props?.onRelayCall(); });
    await waitFor(() => expect(waiting).toHaveLength(1));
    return async (result) => { await act(async () => { waiting.shift()?.(result); }); };
  };
  return { refresh };
};

describe('the switch on its way to the workspace', () => {
  it('off, or an older relay: the workspace is told nothing', async () => {
    await open(OFF);
    expect(seen.props?.referencePapers).toBeUndefined();
  });

  it.fails('on, it stays on while /v1/me is read again and goes off with the answer', async () => {
    const { refresh } = await open(ON);
    expect(seen.props?.referencePapers).toBe(true);
    const answer = await refresh();
    expect(seen.props?.referencePapers).toBe(true);
    await answer(OFF);
    expect(seen.props?.referencePapers).toBeUndefined();
  });

  it.fails('a failed read turns it off and the next good one turns it on again', async () => {
    const { refresh } = await open(ON);
    expect(seen.props?.referencePapers).toBe(true);
    await (await refresh())(DOWN);
    expect(seen.props?.referencePapers).toBeUndefined();
    await (await refresh())(ON);
    expect(seen.props?.referencePapers).toBe(true);
  });
});
