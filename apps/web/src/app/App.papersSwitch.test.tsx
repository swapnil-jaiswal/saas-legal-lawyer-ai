// S-8 APP WIRING: what the workspace is told about the switch (docs/REFERENCE_PAPERS.md, part S).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MeResponse } from '@arzi/core/api';
import type { RelayClient, RelayResult } from '../contract';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeStartSync, fakeStore, meOk, record, sessionA, sessionB } from './appFakes';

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
const FORBIDDEN: RelayResult<MeResponse> = { ok: false, status: 403, code: 'not_allowed', message: 'Not allowed' };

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

  it('on, it stays on while /v1/me is read again and goes off with the answer', async () => {
    const { refresh } = await open(ON);
    expect(seen.props?.referencePapers).toBe(true);
    const answer = await refresh();
    expect(seen.props?.referencePapers).toBe(true);
    await answer(OFF);
    expect(seen.props?.referencePapers).toBeUndefined();
  });

  it('a failed read turns it off and the next good one turns it on again', async () => {
    const { refresh } = await open(ON);
    expect(seen.props?.referencePapers).toBe(true);
    await (await refresh())(DOWN);
    expect(seen.props?.referencePapers).toBeUndefined();
    await (await refresh())(ON);
    expect(seen.props?.referencePapers).toBe(true);
  });

  it('a 403 not_allowed answer turns it off and closes the workspace', async () => {
    const { refresh } = await open(ON);
    expect(seen.props?.referencePapers).toBe(true);
    await (await refresh())(FORBIDDEN);
    expect(await screen.findByText(/This account is not on the approved list/)).toBeInTheDocument();
    expect(screen.queryByText('workspace')).toBeNull();
  });
});

describe('signing out, another account and a bad answer', () => {
  type Pending = { resolve(r: RelayResult<MeResponse>): void; reject(e: unknown): void };
  const setup = async (first: RelayResult<MeResponse>) => {
    const waiting: Pending[] = [];
    let calls = 0;
    const relay = { health: vi.fn(), me: vi.fn(() => (++calls === 1 ? Promise.resolve(first)
      : new Promise<RelayResult<MeResponse>>((resolve, reject) => { waiting.push({ resolve, reject }); }))) } as unknown as RelayClient;
    const allowed = new Map<string, string>([['arzi-approved:sub-0001', '1'], ['arzi-approved:sub-0002', '1']]);
    const { auth, emit } = fakeAuth(sessionA);
    render(<App auth={auth} relay={relay} openStore={async () => fakeStore([record({ id: 'd1' })]).store}
      deviceIdFor={() => DEVICE} startSync={fakeStartSync().startSync} clientId="test-client-id" today={() => '2026-12-12'}
      now={() => NOW} newId={() => 'new-1'}
      approval={createApprovalStore({ getItem: (k) => allowed.get(k) ?? null, setItem: (k, v) => void allowed.set(k, v),
        removeItem: (k) => void allowed.delete(k) })}
      workspace={{ templates: [], relayBaseUrl: 'https://relay.example.com', getIdToken: () => 't', fetchImpl: vi.fn() }} />);
    const openDraft = async () => {
      await userEvent.click(await screen.findByRole('button', { name: 'Invented bail plea' }));
      await screen.findByText('workspace');
    };
    await openDraft();
    const startNext = async () => {
      act(() => { seen.props?.onRelayCall(); });
      await waitFor(() => expect(waiting).toHaveLength(1));
    };
    return { auth, emit, waiting, openDraft, startNext };
  };

  it('signing out drops it: signed in again, the same account waits for a new answer', async () => {
    const h = await setup(ON);
    expect(seen.props?.referencePapers).toBe(true);
    act(() => { h.auth.signOut(); });
    await waitFor(() => expect(screen.queryByText('workspace')).toBeNull());
    act(() => { h.emit(sessionA); });
    await waitFor(() => expect(h.waiting).toHaveLength(1));
    if (screen.queryByText('workspace') === null) await h.openDraft();
    await waitFor(() => expect(seen.props?.referencePapers).toBeUndefined());
    await act(async () => { h.waiting.shift()?.resolve(ON); });
    await waitFor(() => expect(seen.props?.referencePapers).toBe(true));
  });

  it('another account is off until its own answer says on', async () => {
    const h = await setup(ON);
    expect(seen.props?.referencePapers).toBe(true);
    act(() => { h.emit(sessionB); });
    await waitFor(() => expect(h.waiting).toHaveLength(1));
    if (screen.queryByText('workspace') === null) await h.openDraft();
    await waitFor(() => expect(seen.props?.referencePapers).toBeUndefined());
    await act(async () => { h.waiting.shift()?.resolve(ON); });
    await waitFor(() => expect(seen.props?.referencePapers).toBe(true));
  });

  it('a rejected read switches it off and keeps the open draft mounted', async () => {
    const h = await setup(ON);
    expect(seen.props?.referencePapers).toBe(true);
    await h.startNext();
    await act(async () => { h.waiting.shift()?.reject(new Error('invented network failure')); });
    await waitFor(() => expect(seen.props?.referencePapers).toBeUndefined());
    expect(screen.getByText('workspace')).toBeInTheDocument();
  });

  it('a failed answer leaves the open draft mounted, so texts already read stay in memory', async () => {
    const h = await setup(ON);
    await h.startNext();
    await act(async () => { h.waiting.shift()?.resolve(DOWN); });
    await waitFor(() => expect(seen.props?.referencePapers).toBeUndefined());
    expect(screen.getByText('workspace')).toBeInTheDocument();
  });

  it('a late rejection after the effect was cancelled does not set the switch', async () => {
    const h = await setup(ON);
    await h.startNext();
    act(() => { h.emit(sessionB); });
    await waitFor(() => expect(h.waiting).toHaveLength(2));
    if (screen.queryByText('workspace') === null) await h.openDraft();
    await act(async () => { h.waiting[1]?.resolve(ON); });
    await waitFor(() => expect(seen.props?.referencePapers).toBe(true));
    await act(async () => {
      h.waiting[0]?.reject(new Error('invented late failure'));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(seen.props?.referencePapers).toBe(true);
  });
});
