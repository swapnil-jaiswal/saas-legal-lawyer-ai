// The Credits view and the small link that reaches it: shown at the foot of every signed-in screen only while their
// data is really used (the relay says the service is set up, or a draft on this device already holds an authority from
// it), and the four things their terms ask the view to say.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DraftRecord } from '@arzi/core/types';
import type { MeResponse } from '@arzi/core/api';
import type { GoogleAuth, RelayClient } from '../contract';
import { s2CiteWords } from '@arzi/core/i18n-areas/s2cite';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const w = (key: string): string => s2CiteWords[key]?.en ?? key;

/** An approval store over an in-memory map, approved for the signed-in account before it opens. */
const approvedFor = (sub: string) => {
  const allowed = new Map([[sub, '1']]);
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

const meWith = (ikConnected: boolean | undefined): MeResponse => {
  const base: MeResponse = { ...meOk };
  return ikConnected === undefined ? base : { ...base, ikConnected };
};

const renderApp = (o: { auth: GoogleAuth; relay: RelayClient; store: DraftRecord[] }) => {
  const { store } = fakeStore(o.store);
  const sync = fakeStartSync();
  let n = 0;
  const view = render(
    <App
      auth={o.auth}
      relay={o.relay}
      openStore={async () => store}
      deviceIdFor={() => DEVICE}
      startSync={sync.startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => `new-${(n += 1)}`}
      approval={approvedFor(sessionA.sub)}
    />,
  );
  return { store, view };
};

const draftWithAuthority = (): DraftRecord => record({ id: 'd1' }, {
  kind: 'matter',
  authorities: [{ source: 'link', addedAt: '2026-01-01T00:00:00.000Z', identity: 'found', passages: [],
    authority: { id: 'au1', ikDocId: '4242', title: 'Invented Board v. Invented Clerk', citation: 'Test citation',
      court: 'Invented High Court', date: '2001-01-01', fetchedAt: '2026-01-01T00:00:00.000Z' } }],
});

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('the Credits link at the foot of every signed-in screen', () => {
  it('is there when the relay says the service is set up, and opens the view with all four things it must say', async () => {
    renderApp({ auth: fakeAuth(sessionA).auth, relay: fakeRelay({ ok: true, data: meWith(true) }), store: [record({})] });
    const link = await screen.findByRole('button', { name: w('s2cite.ik.credits_link') });
    await userEvent.click(link);
    expect(await screen.findByRole('heading', { name: w('s2cite.ik.credits_heading'), level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: w('s2cite.ik.credits_line') })).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: 'Powered by IKanoon' })).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'indiankanoon.org' }))
      .toHaveAttribute('href', 'https://indiankanoon.org/');
    expect(screen.getByText(w('s2cite.ik.credits_source'))).toBeInTheDocument();
    expect(screen.getByText(w('s2cite.ik.credits_no_endorsement'))).toBeInTheDocument();
  });

  it('is there when a draft on this device already holds their data, even with an older relay that says nothing', async () => {
    renderApp({ auth: fakeAuth(sessionA).auth, relay: fakeRelay({ ok: true, data: meWith(undefined) }), store: [draftWithAuthority()] });
    expect(await screen.findByRole('button', { name: w('s2cite.ik.credits_link') })).toBeInTheDocument();
  });

  it('is there when the relay says the service is not set up but a draft holds an authority from it', async () => {
    renderApp({ auth: fakeAuth(sessionA).auth, relay: fakeRelay({ ok: true, data: meWith(false) }), store: [draftWithAuthority()] });
    expect(await screen.findByRole('button', { name: w('s2cite.ik.credits_link') })).toBeInTheDocument();
  });

  it('is not there when nothing of their data is used: no service, no stored authority, nothing credited', async () => {
    const { store } = renderApp({
      auth: fakeAuth(sessionA).auth,
      relay: fakeRelay({ ok: true, data: meWith(false) }),
      store: [record({}), record({ id: 'd2', title: 'Invented second plea' })],
    });
    await screen.findByRole('navigation', { name: 'Main' });
    // The screen is open and its foot is drawn; only the credit is absent.
    // The account is open: its quiet saved line stands under the work (the usage meter lives in Settings).
    await vi.waitFor(() => expect(screen.getByRole('link', { name: 'Back up' })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: w('s2cite.ik.credits_link') })).toBeNull();
    // The store was read, and it holds no authority of theirs.
    await vi.waitFor(() => expect(store.all).toHaveBeenCalled());
  });

  it('is not there for an older relay that says nothing and a device holding no authority either', async () => {
    renderApp({ auth: fakeAuth(sessionA).auth, relay: fakeRelay({ ok: true, data: meWith(undefined) }), store: [record({})] });
    await screen.findByRole('navigation', { name: 'Main' });
    // The account is open: its quiet saved line stands under the work (the usage meter lives in Settings).
    await vi.waitFor(() => expect(screen.getByRole('link', { name: 'Back up' })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: w('s2cite.ik.credits_link') })).toBeNull();
  });
});
