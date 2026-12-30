// The app opens on Due, so a stored draft that cannot be read is named there too, and in every view of the drafts.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const SAVE = 'Save its words as a file';
const damaged = [{
  key: 'd9', title: 'Invented damaged', updatedAt: '2026-12-05T10:00:00.000Z',
  record: { meta: { title: 'Invented damaged' }, body: { bareFacts: 'newest words' } },
}];

const renderApp = (records: Parameters<typeof fakeStore>[0], held: typeof damaged) => {
  const fake = fakeStore(records);
  const store = Object.assign(fake.store, { unreadable: async () => held });
  return render(
    <App
      auth={fakeAuth(sessionA).auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => store}
      deviceIdFor={() => DEVICE}
      startSync={fakeStartSync().startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => 'new-1'}
      approval={createApprovalStore({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined })}
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl: (async () => new Response('{}', { status: 500 })) as unknown as typeof fetch,
      }}
    />,
  );
};

let scrollTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  scrollTo.mockRestore();
  localStorage.clear();
});

it('names a damaged draft on Due when no draft can be read, and once in each view of the drafts', async () => {
  renderApp([], damaged);
  expect(await screen.findAllByRole('button', { name: SAVE })).toHaveLength(1);
  expect(screen.getByRole('heading', { level: 1, name: 'Dates due' })).toBeInTheDocument();
  expect(screen.getByText('Invented damaged')).toBeInTheDocument();
  const nav = screen.getByRole('navigation', { name: 'Main' });
  fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
  for (const view of ['Tracker', 'Week', 'List']) {
    const button = screen.queryByRole('button', { name: view });
    if (button !== null) fireEvent.click(button);
    expect(await screen.findAllByRole('button', { name: SAVE })).toHaveLength(1);
  }
});

it('says nothing on Due while every draft can be read', async () => {
  renderApp([record({ id: 'd1', title: 'Invented first draft' })], []);
  expect((await screen.findAllByText('Invented first draft')).length).toBeGreaterThan(0);
  expect(screen.queryByRole('button', { name: SAVE })).toBeNull();
});
