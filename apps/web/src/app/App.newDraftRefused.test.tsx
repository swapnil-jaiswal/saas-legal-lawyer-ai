// Create when the store refuses the new draft: the form comes back with the title, and says why where it can be read.
// Invented words only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA, settle } from './appFakes';

afterEach(() => { cleanup(); window.location.hash = ''; });

describe('a new draft that the store refuses', () => {
  it.each([0, 1])('keeps the title and says why in reach, with %i drafts already there', async (count) => {
    const fake = fakeStore(count === 0 ? [] : [record({ id: 'd1', title: 'Invented older writ' })]);
    fake.store.put = vi.fn(async () => { throw new Error('refused'); });
    render(
      <App auth={fakeAuth(sessionA).auth} relay={fakeRelay({ ok: true, data: meOk })} openStore={async () => fake.store}
        deviceIdFor={() => DEVICE} startSync={fakeStartSync().startSync} clientId="test-client-id"
        today={() => '2026-12-12'} now={() => NOW} newId={() => 'new-1'}
        workspace={{ templates: [DEFAULT_TEMPLATE], relayBaseUrl: 'https://relay.example.com', getIdToken: () => sessionA.idToken,
          fetchImpl: vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch }} />,
    );
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Drafts' }));
    await settle();
    if (count > 0) fireEvent.click(screen.getByRole('button', { name: '+ New draft' }));
    const title = screen.getByRole('textbox', { name: 'Case title' });
    fireEvent.change(title, { target: { value: 'Invented refused writ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    await settle();
    expect(screen.getByRole('textbox', { name: 'Case title' })).toHaveValue('Invented refused writ');
    const said = screen.getAllByText(/Your new draft could not be saved/).filter((line) => line.closest('[inert]') === null);
    expect(said).toHaveLength(1);
  });
});
