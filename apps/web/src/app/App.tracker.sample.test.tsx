// The Tracker view is for the advocate's own drafts: the sample case is left out of its rows and its filters, as it
// already is in Due. Invented data only.
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { GoogleAuth } from '../contract';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const approvalStore = () => {
  const allowed = new Map<string, string>();
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

const renderApp = () => {
  const fake = fakeStore([
    record({ id: 'sample1', title: 'Sample: writ petition', docType: 'petition', sample: true }),
    record({ id: 'd2', title: 'Invented stay application', docType: 'stay', dueDate: null }),
  ]);
  const sync = fakeStartSync();
  render(
    <App
      auth={fakeAuth(sessionA).auth as GoogleAuth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => fake.store}
      deviceIdFor={() => DEVICE}
      startSync={sync.startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => 'new-1'}
      approval={approvalStore()}
    />,
  );
  return fake;
};

beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
});

describe('the Tracker view and the sample case', () => {
  it('lists no sample row and offers no filter option that only the sample holds', async () => {
    renderApp();
    const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
    await userEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tracker' }));

    const table = screen.getByRole('table');
    expect(within(table).getByRole('button', { name: 'Invented stay application' })).toBeInTheDocument();
    expect(within(table).queryByRole('button', { name: 'Sample: writ petition' })).toBeNull();

    const filters = screen.getByRole('region', { name: 'Filters' });
    await userEvent.click(within(filters).getByRole('button', { name: 'Filters (0)' }));
    const types = Array.from((screen.getByLabelText('Document type') as HTMLSelectElement).options).map((o) => o.value);
    expect(types).not.toContain('petition');
    expect(types).toContain('stay');
  });
});
