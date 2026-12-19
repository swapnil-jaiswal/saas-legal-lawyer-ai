// An explicit open from a list (or the Continue card) starts the draft on its Overview step, even when the draft is
// the one already open and its workspace is only hidden behind another view, never unmounted. Coming back with
// "Back to the draft" is not an open: the advocate's step stays.
//
// Everything runs on the real App and the real MatterWorkspace; only the network, Drive, Google sign-in and the clock
// are fakes (appFakes.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const TITLE = 'Invented bail plea';

const approvals = () => {
  const allowed = new Map<string, string>();
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

/** A network that answers every call with a refused relay answer: nothing here sends a draft anywhere. */
const fakeFetch = (async () =>
  new Response(JSON.stringify({ error: { code: 'internal', message: 'invented failure', retryable: false } }), {
    status: 500,
    headers: { 'content-type': 'application/json' },
  })) as unknown as typeof fetch;

const wideLists = new Map<string, MediaQueryList>();
const WIDE_MATCH_MEDIA = ((query: string): MediaQueryList => {
  const seen = wideLists.get(query);
  if (seen !== undefined) return seen;
  const list = {
    matches: true,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  } as unknown as MediaQueryList;
  wideLists.set(query, list);
  return list;
}) as typeof window.matchMedia;

let restoreMatchMedia: (() => void) | null = null;
const atWide = (): void => {
  const own = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: WIDE_MATCH_MEDIA });
  restoreMatchMedia = () => {
    if (own === undefined) Reflect.deleteProperty(window, 'matchMedia');
    else Object.defineProperty(window, 'matchMedia', own);
  };
};

const renderApp = () => {
  const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
  const sync = fakeStartSync();
  render(
    <App
      auth={fakeAuth(sessionA).auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => fake.store}
      deviceIdFor={() => DEVICE}
      startSync={sync.startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => 'new-1'}
      approval={approvals()}
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl: fakeFetch,
      }}
    />
  );
};

const nav = async () => screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
const goTo = async (label: string): Promise<void> => {
  await userEvent.click(within(await nav()).getByRole('button', { name: label }));
};

const shownPanes = (): string[] =>
  [...document.querySelectorAll('.entry-steps__pane')].filter((el) => !(el as HTMLElement).hidden)
    .map((el) => el.id);

const pressTitleInList = async (): Promise<void> => {
  await goTo('Drafts');
  await userEvent.click(await screen.findByRole('button', { name: TITLE }));
};

const goToParties = async (): Promise<void> => {
  const rail = await screen.findByRole('navigation', { name: 'Steps of the brief' });
  await userEvent.click(within(rail).getByRole('button', { name: /Parties/ }));
  await waitFor(() => expect(shownPanes()).toEqual(['step-parties']));
};

let scrollTo: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  atWide();
});

afterEach(() => {
  cleanup();
  scrollTo.mockRestore();
  restoreMatchMedia?.();
  restoreMatchMedia = null;
  localStorage.clear();
});

describe('an explicit open starts the draft on its Overview', () => {
  it('a press on the draft already open, from the drafts list, goes back to Overview', async () => {
    renderApp();
    await pressTitleInList();
    await waitFor(() => expect(shownPanes()).toEqual(['step-overview']));
    await goToParties();

    // The drafts view comes in front; the workspace stays mounted, hidden, on Parties.
    await pressTitleInList();
    await waitFor(() => expect(shownPanes()).toEqual(['step-overview']));
  });

  it('"Back to the draft" is not an open: the step the advocate was on stays', async () => {
    renderApp();
    await pressTitleInList();
    await waitFor(() => expect(shownPanes()).toEqual(['step-overview']));
    await goToParties();

    await goTo('Settings');
    await userEvent.click(await screen.findByRole('button', { name: 'Back to the draft' }));
    await waitFor(() => expect(document.getElementById('workspace-heading')).toBeVisible());
    expect(shownPanes()).toEqual(['step-parties']);
  });
});
