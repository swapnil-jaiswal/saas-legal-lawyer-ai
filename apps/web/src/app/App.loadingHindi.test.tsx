// A Hindi screen from the first minute: the line shown while the drafts are read is in Hindi too.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, sessionA } from './appFakes';

afterEach(() => { cleanup(); window.location.hash = ''; localStorage.clear(); });

describe('a Hindi screen from the first minute', () => {
  it('shows no English while the drafts are still being read', async () => {
    localStorage.setItem('arzi.uiLang', 'hi');
    const fake = fakeStore([]);
    let release: () => void = () => undefined;
    const late = new Promise<void>((resolve) => { release = resolve; });
    const list = fake.store.list.getMockImplementation();
    if (!list) throw new Error('fake store has no list');
    fake.store.list.mockImplementation(async () => { await late; return list(); });
    render(
      <App auth={fakeAuth(sessionA).auth} relay={fakeRelay({ ok: true, data: meOk })} openStore={async () => fake.store}
        deviceIdFor={() => DEVICE} startSync={fakeStartSync().startSync} clientId="test-client-id"
        today={() => '2026-12-12'} now={() => NOW} newId={() => 'new-1'}
        workspace={{ templates: [DEFAULT_TEMPLATE], relayBaseUrl: 'https://relay.example.com', getIdToken: () => sessionA.idToken,
          fetchImpl: vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch }} />,
    );
    await vi.waitFor(() => expect(fake.store.list).toHaveBeenCalled());
    expect(screen.queryByText('Loading drafts…')).not.toBeInTheDocument();
    expect(screen.getByText('मसौदे खुल रहे हैं…')).toBeInTheDocument();
    release();
  });
});
