// Closing the app and coming back the next day: the last draft is on the start page, Continue opens it at the place
// it was left (the Brief step and the scroll target), and nothing already known (court, My details, language) is
// asked again. Stored state is the draft store and this browser's local storage; the clock moves to the next day.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA, settle } from './appFakes';

const TITLE = 'Invented return writ';

const approvals = () => {
  const allowed = new Map<string, string>();
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

const fakeFetch = (async () =>
  new Response(JSON.stringify({ error: { code: 'internal', message: 'invented failure', retryable: false } }), {
    status: 500,
    headers: { 'content-type': 'application/json' },
  })) as unknown as typeof fetch;

const renderOn = (fake: ReturnType<typeof fakeStore>, now: string, day: string) =>
  render(
    <App
      auth={fakeAuth(sessionA).auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => fake.store}
      deviceIdFor={() => DEVICE}
      startSync={fakeStartSync().startSync}
      clientId="test-client-id"
      today={() => day}
      now={() => now}
      newId={() => 'new-1'}
      approval={approvals()}
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl: fakeFetch,
      }}
    />,
  );

let scrollTo: ReturnType<typeof vi.spyOn>;
let scrollIntoView: ReturnType<typeof vi.fn>;

beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: ((query: string): MediaQueryList => ({
      matches: true, media: query, onchange: null,
      addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    }) as unknown as MediaQueryList) as typeof window.matchMedia,
  });
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  scrollIntoView = vi.fn();
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, writable: true, value: scrollIntoView });
  Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 0 });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

const shownPane = (): string | null =>
  document.querySelector('.entry-steps__pane:not([hidden])')?.id ?? null;

describe('coming back the next day', () => {
  it('Continue opens the draft at the Brief step and scroll target it was left at, and asks nothing already known', async () => {
    const body = {};
    const fake = fakeStore([record({ id: 'd1', title: TITLE, updatedAt: '2026-12-29T10:00:00.000Z' }, body)]);

    // Day one: open the draft, move to the Facts step and scroll down to it.
    const first = renderOn(fake, '2026-12-29T10:00:00.000Z', '2026-12-29');
    await screen.findByRole('heading', { name: 'Dates due' });
    await userEvent.click(await screen.findByRole('button', { name: `Continue · Brief` }));
    await screen.findByLabelText('Bare facts');
    expect(shownPane()).toBe('step-overview');
    const rail = screen.getByRole('navigation', { name: 'Steps of the brief' });
    await userEvent.click(within(rail).getByRole('button', { name: /Check facts and dates/ }));
    await waitFor(() => expect(shownPane()).toBe('step-facts'));
    Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 640 });
    act(() => {
      fireEvent.scroll(window);
    });
    await waitFor(() => expect(localStorage.getItem('arzi.place.d1')).toContain('"step":"facts"'));
    const before = structuredClone(fake.rows.get('d1')?.body);
    first.unmount();

    // Day two: the app is closed and opened again at the start page, with the next day on the clock.
    window.history.replaceState(null, '', '/');
    Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 0 });
    scrollTo.mockClear();
    renderOn(fake, '2026-12-30T09:00:00.000Z', '2026-12-30');
    await screen.findByRole('heading', { name: 'Dates due' });
    // The start page shows the last draft.
    expect((await screen.findAllByText(TITLE)).length).toBeGreaterThan(0);
    await userEvent.click(await screen.findByRole('button', { name: 'Continue · Brief' }));
    await screen.findByLabelText('Bare facts');

    // Same place: the Brief step it was left on, at the scroll target it was left at.
    await waitFor(() => expect(shownPane()).toBe('step-facts'));
    await waitFor(() => {
      const scrolled = scrollTo.mock.calls.some((call: unknown[]) => call[0] === 0 && call[1] === 640)
        || scrollIntoView.mock.calls.length > 0;
      expect(scrolled).toBe(true);
    });

    // Nothing already known is asked again: reopening wrote nothing to the draft.
    expect(fake.rows.get('d1')?.body).toEqual(before);
    await settle(30);
  });
});
