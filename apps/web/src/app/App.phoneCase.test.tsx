// Phone round, items 8 and 9, on the real App and the real MatterWorkspace (only the store, Drive, sign-in and the clock
// are fakes, appFakes.ts):
// - body[data-draft-front="on"] while the draft is the page in front, and "off" otherwise until the app unmounts (the
//   Dictate session reads it to draw its foot mic only on the draft);
// - the frame drops its "Arzi / Sign out" bar on a phone inside a draft (class app-layout--draft-front), and Settings
//   carries Sign out under Account on a phone;
// - the draft's Back returns to the list it was opened from, Due or Drafts;
// - Continue is the one resume control: it brings the open draft back where it was (no "Still open" bar on Due then),
//   and opens any other draft on the stage it was last on, not on Overview.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

const TITLE = 'Invented bail plea';
const OTHER = 'Invented older writ';
const TYPED = 'Invented facts typed before the view changed.';
const continueCard = (): HTMLElement => {
  const card = document.querySelector('.continue-card');
  if (!(card instanceof HTMLElement)) throw new Error('no continue card');
  return card;
};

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

const twoDrafts = () => fakeStore([
  record({ id: 'd1', title: TITLE, updatedAt: '2026-12-02T10:00:00.000Z' }, {}),
  record({ id: 'd2', title: OTHER, updatedAt: '2026-12-01T10:00:00.000Z' }, {}),
]);

const renderApp = (fake = twoDrafts()) => {
  const sync = fakeStartSync();
  const signIn = fakeAuth(sessionA);
  const view = render(
    <App
      auth={signIn.auth}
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
    />,
  );
  return { ...view, auth: signIn.auth };
};

const nav = async () => screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
const goTo = async (label: string): Promise<void> => {
  await userEvent.click(within(await nav()).getByRole('button', { name: label }));
};
const openFromDrafts = async (title = TITLE): Promise<void> => {
  await goTo('Drafts');
  await userEvent.click(await screen.findByRole('button', { name: title }));
  await screen.findByLabelText('Bare facts');
};
const openFromDue = async (title = TITLE): Promise<void> => {
  await goTo('Dates due');
  await userEvent.click(await screen.findByRole('button', { name: title }));
  await screen.findByLabelText('Bare facts');
};
const frame = (): HTMLElement => {
  const element = document.querySelector<HTMLElement>('.app-layout');
  if (element === null) throw new Error('no app frame');
  return element;
};
const selectedStage = (): string | null =>
  document.querySelector('.stage-stepper [role="tab"][aria-selected="true"]')?.textContent ?? null;
const stageTab = (name: string): HTMLElement => {
  const strip = document.querySelector<HTMLElement>('.stage-stepper');
  if (strip === null) throw new Error('no stage strip');
  return within(strip).getByRole('tab', { name });
};

// matchMedia answering every query the same way: true is a phone below 640 px for the queries App asks.
const setPhone = (phone: boolean | null): void => {
  if (phone === null) {
    Reflect.deleteProperty(window, 'matchMedia');
    return;
  }
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string): MediaQueryList => ({
      matches: query.includes('max-width') ? phone : !phone,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }) as MediaQueryList,
  });
};

let scrollTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  setPhone(null);
  scrollTo.mockRestore();
  localStorage.clear();
});

// Changed on purpose (review 15, agreed with the Dictate session): the mark is "on" while the draft is in front and
// "off" while it is folded or no draft is open; it is never deleted while the app is up, only when the app unmounts.
describe('body[data-draft-front] follows the draft in front', () => {
  it('is "on" only while the draft is the page in front, and "off" while a view is in front of it', async () => {
    renderApp();
    await screen.findByRole('heading', { name: 'Dates due' });
    expect(document.body.dataset.draftFront).toBe('off');

    await openFromDrafts();
    expect(document.body.dataset.draftFront).toBe('on');
    expect(document.body.matches('[data-draft-front="on"]')).toBe(true);

    // A view in front of the folded draft: "off", never "on" and never gone.
    await goTo('Settings');
    expect(document.body.dataset.draftFront).toBe('off');
    expect(document.body.matches('[data-draft-front="on"]')).toBe(false);
    await goTo('Dates due');
    expect(document.body.dataset.draftFront).toBe('off');

    // Brought back by Continue: the mark is "on" again.
    await userEvent.click(screen.getByRole('button', { name: 'Continue · Brief' }));
    expect(document.body.dataset.draftFront).toBe('on');
  });

  it('is "off" when the draft closes, and gone only when the app unmounts', async () => {
    const { unmount } = renderApp();
    await openFromDrafts();
    expect(document.body.dataset.draftFront).toBe('on');
    // The draft was opened from Drafts, so Back returns there.
    await userEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    await screen.findByRole('heading', { name: 'Drafts' });
    expect(document.body.dataset.draftFront).toBe('off');
    expect(document.body.hasAttribute('data-draft-front')).toBe(true);

    await userEvent.click(await screen.findByRole('button', { name: TITLE }));
    await screen.findByLabelText('Bare facts');
    expect(document.body.dataset.draftFront).toBe('on');
    unmount();
    expect(document.body.dataset.draftFront).toBeUndefined();
    expect(document.body.hasAttribute('data-draft-front')).toBe(false);
  });

  it('is never removed between a fold and the next open: every value it takes while the app is up is "on" or "off"', async () => {
    const seen: (string | null)[] = [];
    const watch = new MutationObserver(() => { seen.push(document.body.getAttribute('data-draft-front')); });
    watch.observe(document.body, { attributes: true, attributeFilter: ['data-draft-front'] });
    renderApp();
    await screen.findByRole('heading', { name: 'Dates due' });
    await openFromDrafts();
    await goTo('Dates due');
    await userEvent.click(screen.getByRole('button', { name: 'Continue · Brief' }));
    await userEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    await screen.findByRole('heading', { name: 'Drafts' });
    watch.disconnect();
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((value) => value === 'on' || value === 'off')).toBe(true);
  });
});

describe('the frame inside a draft (item 8)', () => {
  it('marks the frame app-layout--draft-front only while the draft is in front, and keeps the bar in the code', async () => {
    renderApp();
    await screen.findByRole('heading', { name: 'Dates due' });
    expect(frame()).not.toHaveClass('app-layout--draft-front');
    await openFromDrafts();
    expect(frame()).toHaveClass('app-layout--draft-front');
    // The bar is hidden on a phone by layout.css alone; a laptop keeps it, so it is still drawn.
    expect(document.querySelector('.app-layout__header')).not.toBeNull();
    await goTo('Settings');
    expect(frame()).not.toHaveClass('app-layout--draft-front');
  });

  it('puts Sign out under Settings, Account on a phone, and it signs out', async () => {
    setPhone(true);
    const { auth } = renderApp();
    await goTo('Settings');
    const account = screen.getByRole('heading', { name: 'Account' }).closest('section');
    if (account === null) throw new Error('no account section');
    const signOut = within(account).getByRole('button', { name: 'Sign out' });
    expect(signOut.style.minHeight).toBe('48px');
    await userEvent.click(signOut);
    expect(auth.signOut).toHaveBeenCalledTimes(1);
  });

  it('leaves Settings, Account as it was on a laptop: Sign out stays only in the bar', async () => {
    setPhone(false);
    renderApp();
    await goTo('Settings');
    const account = screen.getByRole('heading', { name: 'Account' }).closest('section');
    if (account === null) throw new Error('no account section');
    expect(within(account).queryByRole('button', { name: 'Sign out' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Sign out' })).toHaveLength(1);
  });
});

describe('Back returns to the list the draft was opened from (item 8)', () => {
  it('returns to Dates due from a draft opened on Dates due, and says so', async () => {
    renderApp();
    await openFromDue(OTHER);
    const back = screen.getByRole('button', { name: 'Back to Dates due' });
    expect(back).toHaveTextContent('Dates due');
    expect(back).not.toHaveTextContent('Back to Dates due');
    expect(screen.queryByRole('button', { name: 'Back to drafts' })).toBeNull();
    await userEvent.click(back);
    expect(await screen.findByRole('heading', { name: 'Dates due' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Drafts' })).toBeNull();
  });

  it('returns to Drafts from a draft opened on Drafts, as before', async () => {
    renderApp();
    await openFromDrafts(OTHER);
    await userEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    expect(await screen.findByRole('heading', { name: 'Drafts' })).toBeVisible();
  });

  it('returns to Drafts once the same draft is opened again from Drafts', async () => {
    renderApp();
    await openFromDue(OTHER);
    await openFromDrafts(OTHER);
    await userEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    expect(await screen.findByRole('heading', { name: 'Drafts' })).toBeVisible();
  });
});

describe('Continue is the one resume control on Due (item 9)', () => {
  it('brings the open draft back where it was, with no "Still open" bar on Due', async () => {
    renderApp();
    await openFromDrafts();
    await userEvent.click(stageTab('Draft'));
    expect(selectedStage()).toBe('Draft');
    await goTo('Dates due');
    // Continue names the open draft: it is the one way back, so the bar is not drawn on Due.
    expect(screen.getByRole('button', { name: 'Continue · Draft' })).toBeVisible();
    // Review 20: the card shows the draft's title, and the button is described by it.
    expect(within(continueCard()).getByText(TITLE)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Continue · Draft' })).toHaveAccessibleDescription(TITLE);
    expect(screen.queryByText(`Still open: ${TITLE}`)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Back to the draft' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Continue · Draft' }));
    // Where it was: the same stage, not Brief.
    expect(selectedStage()).toBe('Draft');
    expect(document.getElementById('workspace-heading')).toBeVisible();
  });

  it('keeps the typed words of the open draft when Continue brings it back', async () => {
    renderApp();
    await openFromDrafts();
    const field = screen.getByLabelText('Bare facts');
    fireEvent.change(field, { target: { value: TYPED } });
    await goTo('Dates due');
    await userEvent.click(screen.getByRole('button', { name: 'Continue · Brief' }));
    expect(screen.getByLabelText('Bare facts')).toBe(field);
    expect(screen.getByLabelText('Bare facts')).toHaveValue(TYPED);
    expect(screen.getByLabelText('Bare facts')).toBeVisible();
  });

  it('still draws the "Still open" bar on Settings, and on Due when Continue names another draft', async () => {
    renderApp();
    await openFromDrafts(OTHER);
    await goTo('Settings');
    expect(screen.getByText(`Still open: ${OTHER}`)).toBeVisible();
    await goTo('Dates due');
    // Continue names the most recently edited draft, not the open one: the bar stays the way back.
    expect(screen.getByRole('button', { name: 'Continue · Brief' })).toBeVisible();
    // Review 20: the card shows that draft's title, not the open one's, and the button is described by it.
    expect(within(continueCard()).getByText(TITLE)).toBeVisible();
    expect(within(continueCard()).queryByText(OTHER)).toBeNull();
    expect(screen.getByRole('button', { name: 'Continue · Brief' })).toHaveAccessibleDescription(TITLE);
    expect(screen.getByText(`Still open: ${OTHER}`)).toBeVisible();
  });

  it('opens a closed draft on the stage it was last on, not on Brief', async () => {
    renderApp(fakeStore([record({ id: 'd1', title: TITLE }, {})]));
    await openFromDrafts();
    await userEvent.click(stageTab('Draft'));
    expect(selectedStage()).toBe('Draft');
    await userEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    await screen.findByRole('heading', { name: 'Drafts' });
    await goTo('Dates due');
    await userEvent.click(await screen.findByRole('button', { name: 'Continue · Draft' }));
    await waitFor(() => expect(document.getElementById('workspace-heading')).toBeVisible());
    expect(selectedStage()).toBe('Draft');
    // Opened from Due by Continue: Back returns to Due.
    await userEvent.click(screen.getByRole('button', { name: 'Back to Dates due' }));
    expect(await screen.findByRole('heading', { name: 'Dates due' })).toBeVisible();
  });

  it('opens a draft never opened in this session on Brief', async () => {
    renderApp(fakeStore([record({ id: 'd1', title: TITLE }, {})]));
    await goTo('Dates due');
    await userEvent.click(await screen.findByRole('button', { name: 'Continue · Brief' }));
    await screen.findByLabelText('Bare facts');
    expect(selectedStage()).toBe('Brief');
  });
});
