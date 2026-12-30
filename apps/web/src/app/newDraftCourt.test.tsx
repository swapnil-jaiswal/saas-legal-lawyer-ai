// The court picked in the new-draft form is stored with the draft body, never only on the screen. A Delhi draft holds
// templateId 'delhi-hc'; a Lucknow draft stores no templateId at all, so its record is the one made before.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DraftStore, GoogleAuth } from '../contract';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, sessionA } from './appFakes';

const approvals = () => {
  const allowed = new Map<string, string>();
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

const renderApp = (store: DraftStore, auth: GoogleAuth = fakeAuth(sessionA).auth) => {
  let n = 0;
  render(
    <App
      auth={auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => store}
      deviceIdFor={() => DEVICE}
      startSync={fakeStartSync().startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => `new-${n++}`}
      approval={approvals()}
    />,
  );
};

const goToDrafts = async (): Promise<void> => {
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
};

const create = async (title: string): Promise<void> => {
  await userEvent.type(await screen.findByRole('textbox', { name: 'Case title' }), title);
  await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
};

beforeEach(() => window.localStorage.clear());
afterEach(() => window.localStorage.clear());

describe('choosing the court when a writ petition is created', () => {
  it('stores the Delhi template id with the document', async () => {
    const { store } = fakeStore();
    renderApp(store);
    await goToDrafts();
    await userEvent.click(screen.getByRole('radio', { name: 'Delhi High Court' }));
    await create('Invented Delhi writ');
    await vi.waitFor(() => expect(store.put).toHaveBeenCalled());

    const stored = vi.mocked(store.put).mock.calls[0]?.[0];
    if (stored === undefined) throw new Error('nothing was stored');
    expect(stored.meta.paperSize).toBe('A4');
    expect(stored.body.templateId).toBe('delhi-hc');
  });

  it('leaves the Lucknow default out of the stored body', async () => {
    const { store } = fakeStore();
    renderApp(store);
    await goToDrafts();
    await create('Invented Lucknow writ');
    await vi.waitFor(() => expect(store.put).toHaveBeenCalled());

    const stored = vi.mocked(store.put).mock.calls[0]?.[0];
    if (stored === undefined) throw new Error('nothing was stored');
    expect(Object.hasOwn(stored.body, 'templateId')).toBe(false);
    expect(stored.body).toEqual({ ...emptyMatter(), caseDetails: { court: 'Allahabad High Court', bench: 'Lucknow Bench' }, paperLayout: 2 });
  });
});
