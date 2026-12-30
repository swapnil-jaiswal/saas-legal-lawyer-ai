// Create when the store refuses the new draft: the form comes back with the title, and says why where it can be read.
// Invented words only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
    // From the press on, watch every change of the page: never two visible messages about the refusal at once.
    const saidNow = (): HTMLElement[] => screen.queryAllByText(/Your new draft could not be saved/)
      .filter((line) => line.closest('[inert]') === null && line.closest('[hidden]') === null);
    const counts: number[] = [];
    const watcher = new MutationObserver(() => { counts.push(saidNow().length); });
    watcher.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['inert', 'hidden'] });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
      await settle();
      await waitFor(() => { expect(saidNow()).toHaveLength(1); });
      expect(Math.max(0, ...counts)).toBeLessThanOrEqual(1);
      const said = saidNow();
      expect(said).toHaveLength(1);
      if (count > 0) {
        // Over the list the form's own message stays, inside the open panel, with the title still in its box.
        expect(said[0]).toHaveTextContent('Your new draft could not be saved. Your title is still here. Try again.');
        expect(said[0]!.closest('[role="dialog"]')).not.toBeNull();
      } else {
        // With no drafts the form is the screen itself and its control is always shown here.
        expect(said[0]).toHaveTextContent('Your new draft could not be saved. Try again.');
        expect(said[0]).not.toHaveTextContent('Your title is still here.');
      }
      expect(screen.getByRole('textbox', { name: 'Case title' })).toHaveValue('Invented refused writ');
    } finally {
      watcher.disconnect();
    }
  });
});
