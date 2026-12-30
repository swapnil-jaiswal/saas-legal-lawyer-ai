// "Open a sample case" opens the sample itself, never a paper made from the sample; a paper made from the sample
// stays marked in its body only. Invented data only.
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DraftRecord } from '@arzi/core/types';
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

const SAMPLE_TITLE = 'Sample: writ petition against cancellation of a fair price shop licence';

const renderApp = (rows: DraftRecord[]) => {
  const fake = fakeStore(rows);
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

const pressOpenSample = async () => {
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
  await userEvent.click(screen.getByRole('button', { name: 'Open a sample case' }));
};

beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
});

describe('Open a sample case and a paper made from the sample', () => {
  it('takes a stay made from the sample for the advocate\'s own paper and makes a fresh sample', async () => {
    const fake = renderApp([
      record({ id: 'd2', title: 'Invented stay application', docType: 'stay', sample: true }, { sample: true }),
    ]);
    await pressOpenSample();
    await waitFor(() => expect(fake.store.put).toHaveBeenCalledTimes(1));
    const written = fake.store.put.mock.calls[0]![0];
    expect(written.meta.sample).toBe(true);
    expect(written.meta.title).toBe(SAMPLE_TITLE);
    expect((written.body as { sample?: unknown }).sample).toBe(true);
  });

  it('opens the sample itself when it is live, beside a paper made from it', async () => {
    const fake = renderApp([
      record({ id: 'sample1', title: SAMPLE_TITLE, docType: 'petition', sample: true }, { sample: true }),
      record({ id: 'd2', title: 'Invented stay application', docType: 'stay', sample: true }, { sample: true }),
    ]);
    await pressOpenSample();
    await waitFor(() => expect(fake.store.get ?? fake.store.put).toBeDefined());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fake.store.put).not.toHaveBeenCalled();
  });
});
