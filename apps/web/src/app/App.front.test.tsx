// Piece V1-OPEN: only the open draft is on screen.
//
// The page has one place to work. When a draft is open the advocate is in it: the banner, the field that keeps a
// change the store refused and the workspace, and nothing of the drafts view (no meter, no Drive box, no new-draft
// form, no list, no due list). A press on the main navigation puts that view in front instead, and the workspace is
// then kept mounted inside a `hidden` wrapper, so no typed word and no running request is lost, with a bar that says
// the draft is still open and one press that brings it back. Closing it says "Back to drafts" and shows the drafts
// view. Deleting is a question of its own at the foot of the workspace, and one press never deletes.
//
// Everything runs on the real App and the real MatterWorkspace; only the network, Drive, Google sign-in and the clock
// are fakes (appFakes.ts). The store is the in-memory store of appFakes, so every write and every version is read out
// of it in the test.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { DraftStore, GoogleAuth } from '../contract';
import { emptyMatter } from '@arzi/core/matterOps';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA, sessionB } from './appFakes';

const TITLE = 'Invented bail plea';
// The two messages a sync publishes when it needs the advocate: one for a failure, one for a conflict.
const SYNC_FAILED = 'Sync failed. Your drafts are safe on this device.';
const DIFFERENT_ACCOUNT = 'Google Drive is signed in with a different account.';
const TYPED = 'Invented facts typed before the view changed.';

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

interface RenderOptions {
  fake?: ReturnType<typeof fakeStore>;
  auth?: GoogleAuth;
  openStore?: (key: string) => Promise<DraftStore>;
  /** False leaves the workspace unwired, as a test that only wants the stores does. */
  workspace?: boolean;
}

const renderApp = (o: RenderOptions = {}) => {
  const fake = o.fake ?? fakeStore([record({ id: 'd1', title: TITLE }, {})]);
  const sync = fakeStartSync();
  const auth = o.auth ?? fakeAuth(sessionA).auth;
  const view = render(
    <App
      auth={auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={o.openStore ?? (async () => fake.store)}
      deviceIdFor={() => DEVICE}
      startSync={sync.startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => 'new-1'}
      approval={approvals()}
      {...(o.workspace === false
        ? {}
        : {
            workspace: {
              templates: [DEFAULT_TEMPLATE],
              relayBaseUrl: 'https://relay.example.com',
              getIdToken: () => sessionA.idToken,
              fetchImpl: fakeFetch,
            },
          })}
    />
  );
  return { ...view, fake, sync };
};

const nav = async () => screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });

const goTo = async (label: string): Promise<void> => {
  await userEvent.click(within(await nav()).getByRole('button', { name: label }));
};

/** Opens the draft from the drafts list, as the advocate does: press its title, then wait for the workspace. */
const openDraft = async (title = TITLE): Promise<void> => {
  await goTo('Drafts');
  await userEvent.click(await screen.findByRole('button', { name: title }));
  await screen.findByLabelText('Bare facts');
};

/** The workspace heading, which is the draft's own name: the place where reading starts. */
const workspaceHeading = (): HTMLElement | null => document.getElementById('workspace-heading');

/** Opens the "Draft actions" menu of the workspace header, where Close and the delete control live (decision A-30). */
const openDraftActions = async (name = 'More'): Promise<void> => {
  const menu = await screen.findByRole('button', { name });
  if (menu.getAttribute('aria-expanded') !== 'true') await userEvent.click(menu);
};
/** The delete control of the open draft, inside "Draft actions"; opens the menu when it is closed. */
const findDeleteButton = async (): Promise<HTMLElement> => {
  const shown = screen.queryByRole('button', { name: 'Delete this draft' });
  if (shown !== null) return shown;
  await openDraftActions();
  return screen.findByRole('button', { name: 'Delete this draft' });
};


/** The nav items that answer to a screen reader as the page it is on. */
const markedItems = (navigation: HTMLElement): HTMLElement[] =>
  within(navigation)
    .queryAllByRole('button')
    .filter((item) => item.hasAttribute('aria-current'));

/** Folded away or not there at all: either way, none of it is on screen. */
const expectNotOnScreen = (element: Element | null): void => {
  if (element !== null) expect(element).not.toBeVisible();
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

describe('a draft that is open is the only thing on the page', () => {
  it('shows the banner, the unsaved change and the workspace, and nothing of the drafts view', async () => {
    renderApp();
    await screen.findByRole('button', { name: 'Connect Google Drive' });
    await openDraft();

    expect(workspaceHeading()).toBeVisible();
    expect(screen.getByLabelText('Bare facts')).toBeVisible();

    // Nothing of the drafts view: no meter, no Drive box, no new-draft form, no list, no due list.
    expectNotOnScreen(screen.queryByText(/drafts used/));
    expect(screen.queryByRole('button', { name: 'Connect Google Drive' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Case title' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Status' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Drafts' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Dates due' })).toBeNull();
    // The navigation stays: it is how the advocate leaves the draft without closing it.
    expect(within(await nav()).getByRole('button', { name: 'Drafts' })).toBeVisible();
  });

  it('starts at the top of the page, with the focus on the workspace heading', async () => {
    renderApp();
    await openDraft();

    const heading = workspaceHeading();
    expect(heading).not.toBeNull();
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(heading).toHaveFocus();
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it('marks the drafts view as current while the draft is in front, and the chosen view after', async () => {
    renderApp();
    await openDraft();
    // Inside an open draft the view Drafts is current with aria-current="true", not "page".
    expect(within(await nav()).getByRole('button', { name: 'Drafts' })).toHaveAttribute('aria-current', 'true');
    expect(markedItems(await nav())).toHaveLength(1);

    // A press on a view puts that view in front, and that is what the navigation then marks.
    await goTo('Settings');
    expect(within(await nav()).getByRole('button', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');
  });

  it('marks the drafts view while no draft is open', async () => {
    renderApp();
    await goTo('Drafts');
    expect(within(await nav()).getByRole('button', { name: 'Drafts' })).toHaveAttribute('aria-current', 'page');
  });

  it('says the chosen view in the announcer and names the view, never the draft, in the page title', async () => {
    renderApp();
    await openDraft();
    // The title names the view the draft was opened from, never the draft's own long name.
    expect(document.title).toBe('Drafts');
    expect(document.title).not.toContain(TITLE);
    await goTo('Settings');
    expect(document.title).toBe('Settings');
    await waitFor(() => expect(document.getElementById('app-announcer')?.textContent).toBe('Settings'));
  });

  it('opens the draft from the tracker and from the week too', async () => {
    renderApp();
    await goTo('Drafts');

    await userEvent.click(await screen.findByRole('button', { name: 'Tracker' }));
    await userEvent.click(within(screen.getByRole('table')).getByRole('button', { name: TITLE }));
    await screen.findByLabelText('Bare facts');
    expect(screen.getByLabelText('Bare facts')).toBeVisible();
    await openDraftActions();
    await userEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));

    await userEvent.click(await screen.findByRole('button', { name: 'Week' }));
    await userEvent.click(within(screen.getByRole('region', { name: 'Thu 10 Dec 2026' })).getByRole('button', { name: TITLE }));
    await screen.findByLabelText('Bare facts');
    expect(screen.getByLabelText('Bare facts')).toBeVisible();
    expect(workspaceHeading()).toBeVisible();
  });

  it('puts the keyboard on the draft heading the moment a draft opened from the week is drawn', async () => {
    const { fake } = renderApp();
    await goTo('Drafts');
    await userEvent.click(await screen.findByRole('button', { name: 'Week' }));
    // The record is read only when the test lets it, so the draft is drawn after the open has already looked once.
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const read = fake.store.get.getMockImplementation();
    fake.store.get.mockImplementation(async (id: string) => {
      await gate;
      return read === undefined ? null : read(id);
    });
    const row = within(screen.getByRole('region', { name: 'Thu 10 Dec 2026' })).getByRole('button', { name: TITLE });
    row.focus();
    // The clock stands still from here: a look that waits for a timer never comes, only one tied to the drawing does.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      // Enter on a focused button is its click.
      await act(async () => { fireEvent.click(row); });
      expect(workspaceHeading()).toBeNull();

      await act(async () => {
        release();
        for (let i = 0; i < 20; i += 1) await Promise.resolve();
      });
      const heading = workspaceHeading();
      expect(heading).not.toBeNull();
      expect(document.activeElement).not.toBe(document.body);
      expect(heading).toHaveFocus();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('a view in front of an open draft', () => {
  it('keeps the typed text and the same workspace node, and brings the draft back', async () => {
    renderApp();
    await openDraft();
    const field = screen.getByLabelText('Bare facts');
    fireEvent.change(field, { target: { value: TYPED } });
    expect(field).toHaveValue(TYPED);

    // Settings comes in front: the bar says the draft is still open, and the workspace is folded away, not thrown away.
    await goTo('Settings');
    expect(screen.getByRole('radiogroup', { name: 'Interface language' })).toBeVisible();
    expect(screen.getByText(`Still open: ${TITLE}`)).toBeVisible();
    expect(screen.getByLabelText('Bare facts')).not.toBeVisible();
    // The same DOM node, with every word still in it.
    expect(screen.getByLabelText('Bare facts')).toBe(field);
    expect(screen.getByLabelText('Bare facts')).toHaveValue(TYPED);
    // The meter is back with the view it belongs to.
    expect(screen.getByText(/drafts used/)).toBeVisible();

    // The one press that brings the draft back.
    await userEvent.click(screen.getByRole('button', { name: 'Back to the draft' }));
    expect(screen.getByLabelText('Bare facts')).toBeVisible();
    expect(screen.getByLabelText('Bare facts')).toBe(field);
    expect(screen.getByLabelText('Bare facts')).toHaveValue(TYPED);
    expect(screen.queryByText(`Still open: ${TITLE}`)).toBeNull();
    expect(workspaceHeading()).toHaveFocus();
  });

  it('brings the same draft back when it is opened again from the due list', async () => {
    renderApp();
    await openDraft();
    await goTo('Dates due');
    // Phone round, item 9 (changed on purpose): Continue names the open draft here, so it is the one way back and the
    // "Still open" bar is not drawn on Due.
    expect(screen.queryByText(`Still open: ${TITLE}`)).toBeNull();
    expect(screen.getByRole('button', { name: 'Continue · Brief' })).toBeVisible();
    // Review 23: the Continue button still names the open draft, through its accessible description.
    expect(screen.getByRole('button', { name: 'Continue · Brief' })).toHaveAccessibleDescription(TITLE);
    expectNotOnScreen(screen.queryByLabelText('Bare facts'));

    await userEvent.click(screen.getByRole('button', { name: TITLE }));
    expect(screen.getByLabelText('Bare facts')).toBeVisible();
    expect(screen.queryByText(`Still open: ${TITLE}`)).toBeNull();
  });

  it('keeps a sync message that needs the advocate on the banner while the draft is in front', async () => {
    const { sync } = renderApp();
    await openDraft();
    await waitFor(() => expect(sync.started).toHaveLength(1));

    act(() => {
      sync.last().opts.onChange({ state: 'error', lastSyncedAt: null, message: SYNC_FAILED });
    });
    expect(await screen.findByText(SYNC_FAILED)).toBeVisible();

    // A conflict, said the same way: the message reaches the banner through the sync snapshot.
    act(() => {
      sync.last().opts.onChange({ state: 'not_connected', lastSyncedAt: null, message: DIFFERENT_ACCOUNT });
    });
    expect(await screen.findByText(DIFFERENT_ACCOUNT)).toBeVisible();
    expect(screen.queryByText(SYNC_FAILED)).toBeNull();
    // The draft is still the page in front.
    expect(screen.getByLabelText('Bare facts')).toBeVisible();
  });
});

describe('closing the draft', () => {
  it('says Back to drafts and shows the drafts view with its quiet line and the list', async () => {
    const { fake } = renderApp();
    await openDraft();
    // The old box under the list is gone: the workspace carries the draft and its one control, now in its menu.
    expect(screen.queryByRole('heading', { name: 'Open draft' })).toBeNull();

    await openDraftActions();
    const close = screen.getByRole('button', { name: 'Back to drafts' });
    expect(close).toBeVisible();
    await userEvent.click(close);

    expect(await screen.findByRole('heading', { name: 'Drafts' })).toBeVisible();
    // Final polish: the drafts view carries its one quiet line under the work (Back up), and no usage words while
    // more than 2 drafts remain; the meter is in Settings.
    expect(screen.getByRole('link', { name: 'Back up' })).toBeVisible();
    expect(screen.queryByText(/drafts used/)).toBeNull();
    expect(screen.getByRole('button', { name: TITLE })).toBeVisible();
    expect(screen.queryByLabelText('Bare facts')).toBeNull();
    expect(within(await nav()).getByRole('button', { name: 'Drafts' })).toHaveAttribute('aria-current', 'page');
    // Nothing was written by opening and closing it.
    expect(fake.store.replaceIf).not.toHaveBeenCalled();
  });

  it('returns the focus to the row that opened the draft after the scroll to the top', async () => {
    renderApp();
    await goTo('Drafts');
    await userEvent.click(await screen.findByRole('button', { name: 'Tracker' }));
    const opener = within(await screen.findByRole('table')).getByRole('button', { name: TITLE });
    opener.focus();
    await userEvent.click(opener);
    await screen.findByLabelText('Bare facts');

    // The order the two effects run in decides whether the browser's scroll to the focused row is the last word.
    const order: string[] = [];
    const realFocus = opener.focus.bind(opener);
    vi.spyOn(opener, 'focus').mockImplementation(() => {
      order.push('focus');
      realFocus();
    });
    scrollTo.mockClear();
    scrollTo.mockImplementation(() => {
      order.push('scroll');
    });

    await userEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    await screen.findByRole('heading', { name: 'Drafts' });

    expect(order, 'the scroll to the top runs before focus returns, so the focused row stays in view')
      .toContain('scroll');
    expect(order).toContain('focus');
    expect(order.indexOf('scroll'), 'the scroll to the top comes before the focus returns')
      .toBeLessThan(order.indexOf('focus'));
    expect(opener).toHaveFocus();
  });

  it('returns the focus to the clicked row even when the click did not move focus', async () => {
    renderApp();
    await goTo('Drafts');
    await userEvent.click(await screen.findByRole('button', { name: 'Tracker' }));
    const opener = within(await screen.findByRole('table')).getByRole('button', { name: TITLE });
    // Safari does not focus a button on a pointer click: the keyboard stays on the previous control, so the
    // clicked row cannot be read from document.activeElement.
    const elsewhere = within(await nav()).getByRole('button', { name: 'Drafts' });
    elsewhere.focus();
    fireEvent.click(opener);
    await screen.findByLabelText('Bare facts');
    expect(opener).not.toHaveFocus();

    await userEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    await screen.findByRole('heading', { name: 'Drafts' });
    expect(opener).toHaveFocus();
  });

  // Phone round, item 8 (changed on purpose): a draft opened from Dates due goes back to Dates due, where the row that
  // opened it still is, so the keyboard returns to that row instead of the Drafts heading.
  it('returns a draft opened from Dates due to Dates due, with the focus on the row that opened it', async () => {
    renderApp();
    await screen.findByRole('button', { name: 'Connect Google Drive' });
    await goTo('Dates due');
    const row = await screen.findByRole('button', { name: TITLE });
    await userEvent.click(row);
    await screen.findByLabelText('Bare facts');

    await userEvent.click(screen.getByRole('button', { name: 'Back to Dates due' }));
    const heading = await screen.findByRole('heading', { name: 'Dates due' });
    expect(heading).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Drafts' })).toBeNull();
    await waitFor(() => expect(screen.getByRole('button', { name: TITLE })).toHaveFocus());
  });

  // The fallback kept from before the phone round: when the row that opened the draft is gone by the time the draft
  // closes, reading starts at the heading of the list the close returned to, which takes the focus as a target.
  it('puts the focus on the drafts heading when the row that opened the draft is gone', async () => {
    renderApp();
    await goTo('Drafts');
    const opener = await screen.findByRole('button', { name: TITLE });
    await userEvent.click(opener);
    await screen.findByLabelText('Bare facts');

    // While the draft is folded, the Drafts view changes to its Tracker: the list row that opened the draft is gone.
    await goTo('Drafts');
    await userEvent.click(await screen.findByRole('button', { name: 'Tracker' }));
    await screen.findByRole('table');
    expect(opener.isConnected).toBe(false);

    // Continue brings the same draft back; its Back still returns to Drafts.
    await goTo('Dates due');
    expect(screen.getByRole('button', { name: 'Continue · Brief' })).toHaveAccessibleDescription(TITLE);
    await userEvent.click(screen.getByRole('button', { name: 'Continue · Brief' }));
    await screen.findByLabelText('Bare facts');
    await userEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    const heading = await screen.findByRole('heading', { name: 'Drafts' });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(heading).toHaveAttribute('tabindex', '-1');
  });

  // The button that made the draft stays in the page, inside the New draft form that is folded away by then.
  it('puts the focus on the drafts heading after a draft that was just made', async () => {
    renderApp();
    await goTo('Drafts');
    if (screen.queryByRole('textbox', { name: 'Case title' }) === null) {
      await userEvent.click(await screen.findByRole('button', { name: '+ New draft' }));
    }
    await userEvent.type(await screen.findByRole('textbox', { name: 'Case title' }), 'Invented new draft');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    await screen.findByLabelText('Bare facts');
    await userEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    const heading = await screen.findByRole('heading', { name: 'Drafts' });
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it('reads Back to drafts in Hindi too', async () => {
    localStorage.setItem('arzi.uiLang', 'hi');
    renderApp();
    await goTo('मसौदे');
    await userEvent.click(await screen.findByRole('button', { name: TITLE }));
    // The draft's own name is the same in both languages; the words around it are the catalogue's.
    await waitFor(() => expect(workspaceHeading()).toBeVisible());

    // The other new words of the piece sit in the same menu, from the same catalogue.
    await openDraftActions('अधिक');
    expect(screen.getByRole('button', { name: 'मसौदों पर वापस' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'यह मसौदा हटाएँ' })).toBeVisible();
  });

  it('still asks before closing with text that was not saved', async () => {
    const { fake } = renderApp();
    await openDraft();
    // The store refuses every write, so the text cannot be stored yet.
    fake.store.replaceIf.mockRejectedValue(new Error('invented write failure'));
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: 'Invented text the store refuses.' } });

    await openDraftActions();
    await userEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    expect(await screen.findByText(/last change was not saved/i)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Close without saving the last change' })).toBeVisible();
    // The draft is still open, and the drafts view is not in front.
    expect(screen.getByLabelText('Bare facts')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Drafts' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Close without saving the last change' }));
    expect(await screen.findByRole('heading', { name: 'Drafts' })).toBeVisible();
  });

  it('shows the list, never an empty page, while the record is still being read', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    // A store that never answers the read of one record: the draft is asked for and its record is not in hand.
    fake.store.get.mockImplementation(() => new Promise<never>(() => undefined));
    renderApp({ fake });
    await goTo('Drafts');
    await userEvent.click(await screen.findByRole('button', { name: TITLE }));

    expect(screen.getByRole('heading', { name: 'Drafts' })).toBeVisible();
    expect(screen.getByRole('button', { name: TITLE })).toBeVisible();
    expect(screen.queryByLabelText('Bare facts')).toBeNull();
  });

  it('keeps the page of a draft that was deleted elsewhere, says so, and shows the list once it is closed', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    const { sync } = renderApp({ fake });
    await openDraft();
    await waitFor(() => expect(sync.started).toHaveLength(1));

    // Another tab deletes it, and a sync brings the list back without it.
    fake.rows.set('d1', record({ id: 'd1', title: TITLE, deleted: true, versions: { [DEVICE]: 2 }, revision: 2 }, {}));
    act(() => {
      sync.last().opts.onSynced();
    });

    expect(await screen.findByText(/^This draft was deleted in another tab or on another device/)).toBeVisible();
    expect(screen.getByLabelText('Bare facts')).toBeVisible();
    // There is nothing left to delete here.
    expect(screen.queryByRole('button', { name: 'Delete this draft' })).toBeNull();

    await openDraftActions();
    await userEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    expect(await screen.findByRole('heading', { name: 'Drafts' })).toBeVisible();
    expect(screen.queryByLabelText('Bare facts')).toBeNull();
    expect(screen.queryByRole('button', { name: TITLE })).toBeNull();
  });
});

describe('deleting the open draft', () => {
  const deleteButton = async (): Promise<HTMLElement> => findDeleteButton();
  const question = (): string => `Delete "${TITLE}"? You cannot undo this here.`;

  it('asks with the draft named, and one press never deletes', async () => {
    const { fake } = renderApp();
    await openDraft();

    // The delete of the old box under the list is gone; this is the one control that deletes.
    expect(screen.queryByRole('button', { name: 'Delete draft' })).toBeNull();
    expect(await deleteButton()).toHaveClass('btn-quiet');

    await userEvent.click(await deleteButton());
    expect(screen.getByText(question())).toBeVisible();
    expect(screen.getByRole('button', { name: 'Delete draft' })).toBeVisible();
    // The question alone deletes nothing.
    expect(fake.store.remove).not.toHaveBeenCalled();

    // Keep it closes the question and puts the focus back where the press was.
    await userEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByText(question())).toBeNull();
    expect(await deleteButton()).toHaveFocus();
    expect(fake.store.remove).not.toHaveBeenCalled();
    // The draft is still open and still whole.
    expect(screen.getByLabelText('Bare facts')).toBeVisible();
  });

  it('closes the question on Escape, returns the focus and deletes nothing', async () => {
    const { fake } = renderApp();
    await openDraft();

    await userEvent.click(await deleteButton());
    expect(screen.getByText(question())).toBeVisible();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByText(question())).toBeNull();
    expect(await deleteButton()).toHaveFocus();
    expect(fake.store.remove).not.toHaveBeenCalled();
  });

  it('deletes on the second press and shows the drafts view afterwards', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    renderApp({ fake });
    await openDraft();

    await userEvent.click(await deleteButton());
    await userEvent.click(screen.getByRole('button', { name: 'Delete draft' }));

    await waitFor(() => expect(fake.store.remove).toHaveBeenCalledWith('d1', { [DEVICE]: 1 }, DEVICE, NOW));
    expect(fake.rows.get('d1')?.meta).toMatchObject({ deleted: true, versions: { [DEVICE]: 2 } });
    // The drafts view is what shows, with the draft gone from it.
    expect(await screen.findByRole('heading', { name: 'Drafts' })).toBeVisible();
    // Final polish: the drafts view carries its one quiet line under the work (Back up), and no usage words while
    // more than 2 drafts remain; the meter is in Settings.
    expect(screen.getByRole('link', { name: 'Back up' })).toBeVisible();
    expect(screen.queryByText(/drafts used/)).toBeNull();
    expect(screen.queryByRole('button', { name: TITLE })).toBeNull();
    expect(screen.queryByLabelText('Bare facts')).toBeNull();
  });

  it('stays on the draft with the notice when the store refuses the delete', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    renderApp({ fake });
    await openDraft();
    await userEvent.click(await deleteButton());
    // The draft changes while the question is open, so the store refuses the versions the advocate saw. Changed any
    // earlier, a slow machine gives the open editor the time to show the newer version, and then it may be deleted.
    fake.rows.set('d1', record({ id: 'd1', title: TITLE, versions: { [DEVICE]: 1, 'device-other': 1 }, revision: 2 }, {}));
    await userEvent.click(screen.getByRole('button', { name: 'Delete draft' }));

    expect(await screen.findByText(/then delete again/i)).toBeVisible();
    expect(fake.rows.get('d1')?.meta.deleted).toBe(false);
    // The page stays the draft's own: the notice is about this draft.
    expect(screen.getByLabelText('Bare facts')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Drafts' })).toBeNull();
  });
});

// Review of version 1.5.
describe('what another draft or another device does to the open draft', () => {
  const school = 'Zentapur Vidyalaya';
  const person = { id: 'p1', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' };
  const body = (parties: object[]): Record<string, unknown> =>
    ({ ...emptyMatter(), parties, bareFacts: `Zorvan Quillfeather visited ${school}.` }) as unknown as Record<string, unknown>;

  it('never leaves the delete question of one draft open on another', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE }, {}), record({ id: 'd2', title: 'Invented rent case' }, {})]);
    renderApp({ fake });
    await openDraft();
    await userEvent.click(await findDeleteButton());
    expect(screen.getByRole('alert')).toBeVisible();
    await openDraft('Invented rent case');
    expect(document.getElementById('delete-question')).toBeNull();
  });

  it('masks a word that a sync hid while the draft was open here', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE }, body([person]))]);
    const { sync } = renderApp({ fake });
    await openDraft();
    // The preview is the sheet opened by "Check what will be sent" in the order step now.
    await userEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Masked text' }).textContent).toContain(school);
    fake.rows.set('d1', record({ id: 'd1', title: TITLE, versions: { [DEVICE]: 1, other: 1 }, revision: 2 },
      body([person, { ...person, id: 'h1', role: 'other_person', order: 2, name: school, hidden: true }])));
    act(() => sync.last().opts.onSynced?.());
    await waitFor(() => expect(screen.getByRole('region', { name: 'Masked text' }).textContent).not.toContain(school));
    expect(screen.getByRole('region', { name: 'Masked text' }).textContent).toContain('[[PARTY_2]]');
    expect(fake.rows.size).toBe(1);
  });

  it('keeps typed words on the screen when the draft was deleted elsewhere and no copy can be stored', async () => {
    const fake = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    const { sync } = renderApp({ fake });
    await openDraft();
    fake.store.put.mockRejectedValue(new Error('invented full disk'));
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: TYPED } });
    fake.rows.set('d1', record({ id: 'd1', title: TITLE, deleted: true, versions: { [DEVICE]: 1, other: 1 }, revision: 2 }, {}));
    act(() => sync.last().opts.onSynced?.());
    await act(async () => { await new Promise((done) => setTimeout(done, 1500)); });
    expect(screen.getByLabelText('Bare facts')).toHaveValue(TYPED);
  });
});

describe('another account or no account', () => {
  it('never shows a hidden draft of the account before, when another account signs in', async () => {
    const { auth, emit } = fakeAuth(sessionA);
    const a = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    const b = fakeStore([record({ id: 'b1', title: 'Invented second account plea' }, {})]);
    renderApp({
      auth,
      openStore: async (key) => (key === 'sub-0001' ? a.store : b.store),
    });
    await openDraft();
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: TYPED } });

    act(() => {
      emit(sessionB);
    });
    expect(await screen.findByText('Invented second account plea')).toBeInTheDocument();

    // Not on screen, not in the tree: the workspace of the account that was left is gone, hidden or not.
    expect(screen.queryByLabelText('Bare facts')).toBeNull();
    expect(document.body.textContent ?? '').not.toContain(TYPED);
    expect(screen.queryByText(`Still open: ${TITLE}`)).toBeNull();
    // The second account has its own store, and its drafts view is a view of that store.
    expect(b.store.list).toHaveBeenCalled();
    expect(a.store.list).toHaveBeenCalled();
  });

  it('never shows the open draft of the account before after a sign-out', async () => {
    const { auth } = fakeAuth(sessionA);
    renderApp({ auth });
    await openDraft();
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: TYPED } });

    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Sign in to Arzi' })).toBeVisible();
    expect(screen.queryByLabelText('Bare facts')).toBeNull();
    expect(document.body.textContent ?? '').not.toContain(TYPED);
  });
});
