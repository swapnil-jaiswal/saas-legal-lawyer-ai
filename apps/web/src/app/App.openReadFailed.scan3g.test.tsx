// A draft that cannot be read when it is opened shows a notice and closes the workspace, and a second press on the same
// draft reads it again. A read that fails late, after another draft was opened, changes nothing.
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
const OTHER_TITLE = 'Invented lease notice';
const NOTICE = 'This draft could not be read. Try again.';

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

const renderApp = (store: ReturnType<typeof fakeStore>['store']) => {
  const sync = fakeStartSync();
  render(
    <App
      auth={fakeAuth(sessionA).auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => store}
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

/** The Drafts list, shown and ready; the press that follows is the first read of the draft. */
const listShown = async (title: string): Promise<void> => {
  await goTo('Drafts');
  await screen.findByRole('button', { name: title });
};

describe('a draft that cannot be read when opened', () => {
  it('shows the notice and closes the workspace; a second press reads it again and opens it', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    const real = fake.store.get.getMockImplementation()!;
    let armed = false;
    let failures = 1;
    fake.store.get.mockImplementation(async (id: string) => {
      if (armed && id === 'd1' && failures > 0) {
        failures -= 1;
        throw new Error('invented read failure');
      }
      return real(id);
    });
    renderApp(fake.store);

    await listShown(TITLE);
    armed = true;
    await userEvent.click(screen.getByRole('button', { name: TITLE }));
    expect(await screen.findByText(NOTICE)).toBeTruthy();
    expect(shownPanes()).toEqual([]);

    await userEvent.click(screen.getByRole('button', { name: TITLE }));
    await waitFor(() => expect(shownPanes()).toEqual(['step-overview']));
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('a late failure after another draft was opened shows nothing and does not close that draft', async () => {
    const fake = fakeStore([
      record({ id: 'd1', title: TITLE }, {}),
      record({ id: 'd2', title: OTHER_TITLE }, {}),
    ]);
    const real = fake.store.get.getMockImplementation()!;
    let armed = false;
    let rejectFirst: ((reason: Error) => void) | null = null;
    fake.store.get.mockImplementation(async (id: string) => {
      if (armed && id === 'd1' && rejectFirst === null) {
        return new Promise<never>((_resolve, reject) => {
          rejectFirst = reject;
        });
      }
      return real(id);
    });
    renderApp(fake.store);

    await listShown(TITLE);
    armed = true;
    await userEvent.click(screen.getByRole('button', { name: TITLE }));
    await waitFor(() => expect(rejectFirst).not.toBeNull());
    await listShown(OTHER_TITLE);
    await userEvent.click(screen.getByRole('button', { name: OTHER_TITLE }));
    await waitFor(() => expect(shownPanes()).toEqual(['step-overview']));

    (rejectFirst as ((reason: Error) => void) | null)?.(new Error('invented late read failure'));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(shownPanes()).toEqual(['step-overview']);
  });
});
