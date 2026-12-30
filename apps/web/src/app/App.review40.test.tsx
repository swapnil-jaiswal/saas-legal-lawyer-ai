// Review of PR 40, app side: Back and Forward announce, focus and never leave a ghost draft; a first load reads the
// address; the delete question survives only while it is in front, and a refused delete keeps the focus; the new-draft
// form keeps a half-typed title while folded away. Everything runs on the real App and the real MatterWorkspace; only
// the network, Drive, Google sign-in and the clock are fakes (appFakes.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { GoogleAuth } from '../contract';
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

const fakeFetch = (async () =>
  new Response(JSON.stringify({ error: { code: 'internal', message: 'invented failure', retryable: false } }), {
    status: 500,
    headers: { 'content-type': 'application/json' },
  })) as unknown as typeof fetch;

interface RenderOptions {
  fake?: ReturnType<typeof fakeStore>;
  auth?: GoogleAuth;
}

const renderApp = (o: RenderOptions = {}) => {
  const fake = o.fake ?? fakeStore([record({ id: 'd1', title: TITLE }, {})]);
  const sync = fakeStartSync();
  const auth = o.auth ?? fakeAuth(sessionA).auth;
  const view = render(
    <App
      auth={auth}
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
  return { ...view, fake, sync };
};

const nav = async () => screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });

const goTo = async (label: string): Promise<void> => {
  await userEvent.click(within(await nav()).getByRole('button', { name: label }));
};

/** Opens the draft from the drafts list: press its title, then wait for the workspace. */
const openDraft = async (title = TITLE): Promise<void> => {
  await goTo('Drafts');
  await userEvent.click(await screen.findByRole('button', { name: title }));
  await screen.findByLabelText('Bare facts');
};

const workspaceHeading = (): HTMLElement | null => document.getElementById('workspace-heading');
const announcerText = (): string | null => document.getElementById('app-announcer')?.textContent ?? null;

/** Goes Back or Forward once and lets the popstate event and the app's answer settle. */
const historyGo = async (direction: 'back' | 'forward'): Promise<void> => {
  await act(async () => {
    if (direction === 'back') window.history.back();
    else window.history.forward();
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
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
  scrollTo.mockRestore();
  localStorage.clear();
});

describe('Back and Forward announce and start reading at the right place', () => {
  it('says the view or tab it lands on, focuses the view heading when no draft shows, and brings a draft back with its heading focused', async () => {
    renderApp();
    await openDraft();
    await userEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/draft'));
    await goTo('Settings');
    await waitFor(() => expect(window.location.hash).toBe('#/settings'));
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeVisible();

    // Back into the draft on the Sections tab: the draft comes to the front the way a press brings it, the tab is
    // announced, and the reading starts at the draft's own heading and the top of the page.
    scrollTo.mockClear();
    await historyGo('back');
    await waitFor(() => expect(workspaceHeading()).toBeVisible());
    expect(window.location.hash).toBe('#/draft/d1/draft');
    expect(screen.getByRole('tab', { name: 'Draft' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(workspaceHeading()).toHaveFocus());
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    await waitFor(() => expect(announcerText()).toBe('Draft'));

    // Back across the stages of the same draft: the Brief stage is back and its stage name is announced.
    await historyGo('back');
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/brief'));
    expect(screen.getByRole('tab', { name: 'Brief' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(announcerText()).toBe('Brief'));

    // Back to the Drafts view: no draft shows, the Drafts heading takes the focus, and the view is announced.
    await historyGo('back');
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Drafts' })).toBeVisible());
    expect(window.location.hash).toBe('#/drafts');
    expect(screen.getByLabelText('Bare facts', { exact: false })).not.toBeVisible();
    await waitFor(() => expect(document.getElementById('drafts-heading')).toHaveFocus());
    await waitFor(() => expect(announcerText()).toBe('Drafts'));

    // Back once more to Due: its heading takes the focus and the view is announced.
    await historyGo('back');
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Dates due' })).toBeVisible());
    await waitFor(() => expect(document.getElementById('due-heading')).toHaveFocus());
    await waitFor(() => expect(announcerText()).toBe('Dates due'));
  });

  it('leaves no ghost when Back lands on a draft that was deleted: it closes it, shows Drafts and puts #/drafts in the address', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    renderApp({ fake });
    await openDraft();
    await goTo('Settings');
    await waitFor(() => expect(window.location.hash).toBe('#/settings'));

    // The draft is deleted while the appendix is elsewhere: the list, read again, no longer holds it.
    fake.rows.set('d1', record({ id: 'd1', title: TITLE, deleted: true, versions: { [DEVICE]: 2 }, revision: 2 }, {}));
    await goTo('Drafts');
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'));
    expect(screen.queryByRole('button', { name: TITLE })).toBeNull();

    // Back to Settings, then Back to the deleted draft's history entry.
    await historyGo('back');
    await waitFor(() => expect(window.location.hash).toBe('#/settings'));
    await historyGo('back');
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'));

    // No ghost: Drafts shows, the draft is closed, nothing says it is still open, and its page is gone.
    expect(await screen.findByRole('heading', { name: 'Drafts' })).toBeVisible();
    expect(screen.queryByText(`Still open: ${TITLE}`)).toBeNull();
    expect(screen.queryByRole('button', { name: TITLE })).toBeNull();
    expect(screen.queryByText('Bare facts')).toBeNull();
    await waitFor(() => expect(document.getElementById('drafts-heading')).toHaveFocus());
    await waitFor(() => expect(announcerText()).toBe('Drafts'));
  });

  it('leaves no ghost when Back lands on a draft that is not in the list', async () => {
    renderApp();
    await openDraft();
    await goTo('Dates due');
    await waitFor(() => expect(window.location.hash).toBe('#/due'));

    await act(async () => {
      window.history.pushState(null, '', '#/draft/unknown-id/entry');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'));
    expect(await screen.findByRole('heading', { name: 'Drafts' })).toBeVisible();
    expect(screen.queryByText('Bare facts')).toBeNull();
    expect(screen.queryByText(/Still open:/)).toBeNull();
  });
});

describe('a first load reads the address', () => {
  it('opens the view the address names instead of replacing it with the default', async () => {
    window.history.replaceState(null, '', '#/drafts');
    renderApp();
    expect(await screen.findByRole('heading', { name: 'Drafts' })).toBeVisible();
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'));
    expect(document.title).toBe('Drafts');
  });

  it('opens a draft on its tab once the list has loaded and the draft exists there', async () => {
    window.history.replaceState(null, '', '#/draft/d1/sections');
    renderApp();
    await screen.findByLabelText('Bare facts');
    expect(screen.getByRole('heading', { name: TITLE })).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Draft' })).toHaveAttribute('aria-selected', 'true');
    // The old tab id lands on its stage and the address takes the stage's own name.
    await waitFor(() => expect(window.location.hash).toBe('#/draft/d1/draft'));
    expect(document.title).toBe('Drafts');
  });

  it('does not open a draft the list does not hold: it falls back to Drafts with #/drafts', async () => {
    window.history.replaceState(null, '', '#/draft/missing-id/entry');
    renderApp();
    expect(await screen.findByRole('heading', { name: 'Drafts' })).toBeVisible();
    expect(screen.queryByLabelText('Bare facts')).toBeNull();
    expect(screen.queryByText(/Still open:/)).toBeNull();
    await waitFor(() => expect(window.location.hash).toBe('#/drafts'));
  });
});

describe('the delete question', () => {
  const question = (): string => `Delete "${TITLE}"? You cannot undo this here.`;

  const openQuestion = async (): Promise<void> => {
    const menu = await screen.findByRole('button', { name: 'More' });
    if (menu.getAttribute('aria-expanded') !== 'true') await userEvent.click(menu);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete this draft' }));
  };

  it('keeps its Escape only while the focus is inside the question', async () => {
    renderApp();
    await openDraft();
    await openQuestion();
    expect(screen.getByText(question())).toBeVisible();

    // The focus moves out of the question (to a tab): its Escape must be left to that place.
    screen.getByRole('tab', { name: 'Draft' }).focus();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Draft' }), { key: 'Escape' });
    expect(screen.getByText(question())).toBeVisible();

    // Back inside the question, Escape is the same answer as "Keep it".
    screen.getByRole('button', { name: 'Keep it' }).focus();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Keep it' }), { key: 'Escape' });
    expect(screen.queryByText(question())).toBeNull();
  });

  it('closes only the question on the first Escape, then the More panel on the second, giving the focus back each time', async () => {
    renderApp();
    await openDraft();
    const more = await screen.findByRole('button', { name: 'More' });
    expect(more).not.toHaveAttribute('aria-haspopup');
    await openQuestion();
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(more.getAttribute('aria-controls')!)).not.toBeNull();

    // First press: the question closes, the panel stays open and the focus goes back on "Delete this draft".
    fireEvent.keyDown(screen.getByRole('button', { name: 'Keep it' }), { key: 'Escape' });
    expect(screen.queryByText(question())).toBeNull();
    expect(more).toHaveAttribute('aria-expanded', 'true');
    const deleteAgain = screen.getByRole('button', { name: 'Delete this draft' });
    await waitFor(() => expect(deleteAgain).toHaveFocus());

    // Second press: the panel closes and the focus goes back on More.
    fireEvent.keyDown(deleteAgain, { key: 'Escape' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Delete this draft' })).toBeNull();
    expect(more).toHaveFocus();
  });

  it('returns the focus to "Delete this draft" when the store refuses the delete', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    renderApp({ fake });
    await openDraft();
    fake.rows.set('d1', record({ id: 'd1', title: TITLE, versions: { [DEVICE]: 1, 'device-other': 1 }, revision: 2 }, {}));

    await openQuestion();
    await userEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
    expect(await screen.findByText(/then delete again/i)).toBeVisible();
    const again = await screen.findByRole('button', { name: 'Delete this draft' });
    await waitFor(() => expect(again).toHaveFocus());
    expect(screen.getByLabelText('Bare facts')).toBeVisible();
  });
});

describe('the new-draft form while folded', () => {
  it('keeps a half-typed title when "+ New draft" closes it, and focuses the title field when it opens again', async () => {
    renderApp();
    await goTo('Drafts');
    const open = await screen.findByRole('button', { name: '+ New draft' });
    expect(open).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(open);
    const title = screen.getByRole('textbox', { name: 'Case title' });
    await waitFor(() => expect(title).toHaveFocus());
    await userEvent.type(title, 'Invented half typed');

    // Closing folds the form away without losing what was typed in it.
    await userEvent.click(open);
    expect(open).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('textbox', { name: 'Case title' })).toBeNull();

    // Opening it again shows the same words and puts the focus back on the title field.
    await userEvent.click(open);
    const again = screen.getByRole('textbox', { name: 'Case title' });
    expect(again).toHaveValue('Invented half typed');
    await waitFor(() => expect(again).toHaveFocus());
  });
});
