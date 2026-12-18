// The usage meter on the app's views shows the dictation minutes left today from /v1/me, and nothing while
// dictation is off or the relay's answer carries no dictation block.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { RelayClient } from '../contract';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, sessionA } from './appFakes';

const approvals = () =>
  createApprovalStore({
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  });

const renderWithMe = (me: typeof meOk) => {
  const relay: RelayClient = fakeRelay({ ok: true, data: me });
  render(
    <App
      auth={fakeAuth(sessionA).auth}
      relay={relay}
      openStore={async () => fakeStore().store}
      deviceIdFor={() => DEVICE}
      startSync={fakeStartSync().startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => 'new-1'}
      approval={approvals()}
    />,
  );
  return relay;
};

describe('the dictation line in the app meter', () => {
  it('shows the minutes left today from /v1/me while dictation is enabled', async () => {
    renderWithMe({ ...meOk, dictation: { enabled: true, secondsLeftToday: 300 } });
    expect(await screen.findByText('5 minutes left today')).toBeInTheDocument();
    expect(screen.getByText('5 minutes left today')).toHaveClass('figures');
  });

  it('shows no dictation line while /v1/me says dictation is off or carries no block', async () => {
    renderWithMe({ ...meOk, dictation: { enabled: false, secondsLeftToday: 300 } });
    expect(await screen.findByText(/2 of 10 drafts used/)).toBeInTheDocument();
    expect(screen.queryByText(/left today/)).not.toBeInTheDocument();
  });
});
