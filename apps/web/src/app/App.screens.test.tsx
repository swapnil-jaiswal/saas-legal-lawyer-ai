// Piece W2-DRAFTS: the screens outside an open draft — the drafts view with its tracker and week, the new-draft form
// with its document type, and the settings screen. Every word on these screens comes from the catalogue, the interface
// language is kept in the browser and the page says which language it is in. The version 1 list stays what it was and
// stays first, so nothing an English petition does today changes.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { GoogleAuth } from '../contract';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';

/** An approval store over an in-memory map, so one test never shares an approval with another. */
const approvalStore = () => {
  const allowed = new Map<string, string>();
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

const renderApp = (o: { auth?: GoogleAuth; store?: ReturnType<typeof fakeStore>; me?: typeof meOk } = {}) => {
  const fake = o.store ?? fakeStore([record({})]);
  const sync = fakeStartSync();
  const view = render(
    <App
      auth={o.auth ?? fakeAuth(sessionA).auth}
      relay={fakeRelay({ ok: true, data: o.me ?? meOk })}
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
  return { store: fake, sync, container: view.container };
};

const goTo = async (label: string) => {
  // The landmark's name reads in the interface language, as every other word of the frame does.
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: label }));
};

// Each test starts with a clean address: a place a test left is not the address the next test loads with.
beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('the drafts view', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
  });

  it('shows the version 1 list first, one row per draft', async () => {
    renderApp();
    await goTo('Drafts');
    // The row of version 1 is what the drafts view opens on: one per draft, read-only until its "Dates" fold
    // opens (decision F-D).
    expect(await screen.findByRole('button', { name: 'Invented bail plea' })).toBeInTheDocument();
    expect(screen.getByLabelText('Status')).not.toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Dates', description: 'Invented bail plea' }));
    expect(screen.getByLabelText('Status')).toBeVisible();
    expect(screen.getByLabelText('Due date')).toBeInTheDocument();
    expect(screen.getByLabelText('Next date')).toBeInTheDocument();
    expect(screen.getByLabelText('Urgent')).toBeInTheDocument();
    expect(screen.getByLabelText('Note')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Invented bail plea' })).toHaveLength(1);
  });

  it('offers the tracker with its filters and table, and the week', async () => {
    renderApp();
    await goTo('Drafts');

    await userEvent.click(screen.getByRole('button', { name: 'Tracker' }));
    // Every filter of the tracker, and the table it narrows. The new-draft form keeps its own document type picker, so
    // the filters are read inside their own region; they fold behind "Filters (0)" until opened (decision 13).
    const filters = screen.getByRole('region', { name: 'Filters' });
    await userEvent.click(within(filters).getByRole('button', { name: 'Filters (0)' }));
    expect(within(filters).getByLabelText('Document type')).toBeInTheDocument();
    expect(within(filters).getByLabelText('Court')).toBeInTheDocument();
    expect(within(filters).getByLabelText('Status')).toBeInTheDocument();
    expect(within(filters).getByLabelText('Due from')).toBeInTheDocument();
    expect(within(filters).getByLabelText('Due to')).toBeInTheDocument();
    expect(within(filters).getByLabelText('Urgent only')).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByRole('columnheader', { name: 'Document type' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Order note' })).toBeInTheDocument();
    // A version 1 draft has no type of its own: the tracker shows the petition it was made as, by its title.
    expect(within(table).getByText('Writ petition')).toBeInTheDocument();
    expect(within(table).getByRole('button', { name: 'Invented bail plea' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Week' }));
    expect(screen.getByRole('heading', { name: 'This week' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Thu 10 Dec 2026' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(await screen.findByRole('button', { name: 'Invented bail plea' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Dates', description: 'Invented bail plea' }));
    expect(screen.getByLabelText('Due date')).toBeInTheDocument();
  });

  it('narrows the tracker table with the filter the advocate sets', async () => {
    renderApp();
    await goTo('Drafts');
    await userEvent.click(screen.getByRole('button', { name: 'Tracker' }));
    const table = screen.getByRole('table');
    expect(within(table).getByRole('button', { name: 'Invented bail plea' })).toBeInTheDocument();

    await userEvent.click(within(screen.getByRole('region', { name: 'Filters' }))
      .getByRole('button', { name: 'Filters (0)' }));
    await userEvent.selectOptions(screen.getByLabelText('Status'), 'filed');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText('No drafts yet.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(within(screen.getByRole('table')).getByRole('button', { name: 'Invented bail plea' })).toBeInTheDocument();
  });

  it('works from the keyboard: the view switch answers Enter, the picker answers the arrow keys', async () => {
    renderApp();
    await goTo('Drafts');

    const tracker = screen.getByRole('button', { name: 'Tracker' });
    tracker.focus();
    expect(tracker).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('table')).toBeInTheDocument();

    const filters = screen.getByRole('region', { name: 'Filters' });
    await userEvent.click(within(filters).getByRole('button', { name: 'Filters (0)' }));
    const picker = within(filters).getByLabelText('Document type');
    picker.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(picker).toHaveFocus();
  });
});

describe('the new-draft form and the document type', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
  });

  it('stores the type the advocate chose on the new draft', async () => {
    const { store } = renderApp({ store: fakeStore() });
    await goTo('Drafts');

    // The common starts are radio rows: "Stay application only" chooses the stay type in one press.
    await userEvent.click(screen.getByRole('radio', { name: 'Stay application only' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented stay');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));

    await vi.waitFor(() =>
      expect(store.store.put).toHaveBeenCalledWith(
        expect.objectContaining({ meta: expect.objectContaining({ title: 'Invented stay', docType: 'stay' }) }),
      ),
    );
  });

  it('stores petition for a draft made without touching the picker', async () => {
    const { store } = renderApp({ store: fakeStore() });
    await goTo('Drafts');
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented petition');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    await vi.waitFor(() =>
      expect(store.store.put).toHaveBeenCalledWith(
        expect.objectContaining({ meta: expect.objectContaining({ docType: 'petition' }) }),
      ),
    );
  });

  it('says a type is not yet confirmed while it is chosen', async () => {
    renderApp({ store: fakeStore() });
    await goTo('Drafts');
    // Every other type is behind "Other document types", which opens the picker.
    await userEvent.click(screen.getByRole('radio', { name: 'Other document types' }));
    const picker = await screen.findByLabelText('Document type');
    await userEvent.selectOptions(picker, 'misc_application');
    expect(screen.getByText('Template not yet confirmed')).toBeInTheDocument();
  });
  it('shows the calendar card only when a draft has a date', async () => {
    renderApp({ store: fakeStore([record({ id: 'd1', title: 'Invented bail plea', dueDate: null, nextDate: null }, {})]) });
    await goTo('Drafts');
    await screen.findByRole('button', { name: 'Invented bail plea' });
    expect(screen.queryByRole('region', { name: 'Calendar file' })).toBeNull();
    cleanup();
    renderApp({ store: fakeStore([record({ id: 'd1', title: 'Invented dated plea', dueDate: '2026-12-20' }, {})]) });
    await goTo('Drafts');
    expect(await screen.findByRole('region', { name: 'Calendar file' })).toBeInTheDocument();
  });
  it('shows the calendar card only when a draft has a date', async () => {
    renderApp({ store: fakeStore([record({ id: 'd1', title: 'Invented bail plea', dueDate: null, nextDate: null }, {})]) });
    await goTo('Drafts');
    await screen.findByRole('button', { name: 'Invented bail plea' });
    expect(screen.queryByRole('region', { name: 'Calendar file' })).toBeNull();
    cleanup();
    renderApp({ store: fakeStore([record({ id: 'd1', title: 'Invented dated plea', dueDate: '2026-12-20' }, {})]) });
    await goTo('Drafts');
    expect(await screen.findByRole('region', { name: 'Calendar file' })).toBeInTheDocument();
  });
});

describe('the settings screen', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
  });

  it('is a place of its own that holds the language settings', async () => {
    renderApp();
    await goTo('Settings');
    expect(screen.getByRole('radiogroup', { name: 'Interface language' })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Draft language' })).toBeInTheDocument();
    // A version 1 session reads in English and a draft is written in English until the advocate says otherwise.
    expect(within(screen.getByRole('radiogroup', { name: 'Interface language' })).getByRole('radio', { name: 'English' })).toBeChecked();
    expect(document.documentElement.lang).toBe('en');
  });

  it('keeps the court format settings in one closed fold below Interface language', async () => {
    renderApp();
    await goTo('Settings');
    const ui = screen.getByRole('radiogroup', { name: 'Interface language' });
    const toggle = screen.getByText('Court formats (advanced)');
    const fold = toggle.closest('details');
    expect(fold).not.toBeNull();
    expect(fold?.open).toBe(false);
    expect(ui.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(fold?.contains(screen.getByRole('heading', { name: 'Page settings for courts and forums' }))).toBe(true);
    expect(fold?.contains(screen.getByRole('heading', { name: 'Registry defect checks' }))).toBe(true);
    await userEvent.click(toggle);
    expect(fold?.open).toBe(true);
  });

  it('keeps the interface language in the browser and sets the page language', async () => {
    renderApp();
    await goTo('Settings');
    const ui = screen.getByRole('radiogroup', { name: 'Interface language' });
    await userEvent.click(within(ui).getByRole('radio', { name: 'हिन्दी' }));

    expect(document.documentElement.lang).toBe('hi');
    expect(localStorage.getItem('arzi.uiLang')).toBe('hi');
    // The screens outside an open draft read in Hindi now, from the same catalogue.
    await goTo('मसौदे');
    expect(await screen.findByRole('button', { name: 'Invented bail plea' })).toBeInTheDocument();
    const hindiDates = screen.getByRole('button', { name: 'तारीखें', description: 'Invented bail plea' });
    expect(hindiDates).toHaveAccessibleName('तारीखें');
    expect(hindiDates).toHaveAccessibleDescription('Invented bail plea');
    await userEvent.click(hindiDates);
    expect(screen.getByLabelText('स्थिति')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'सूची' })).toBeInTheDocument();
    // A draft exists, so the new-draft form is behind its own button beside the heading.
    await userEvent.click(screen.getByRole('button', { name: '+ नया मसौदा' }));
    expect(screen.getByRole('button', { name: 'मसौदा बनाकर खोलें' })).toBeInTheDocument();
  });

  it('keeps the draft list first and opens the new-draft form from the button beside the heading', async () => {
    renderApp();
    await goTo('Drafts');
    // A draft exists: the list is in sight and the form is not open yet.
    expect(await screen.findByRole('button', { name: 'Invented bail plea' })).toBeInTheDocument();
    const open = screen.getByRole('button', { name: '+ New draft' });
    expect(open).toHaveClass('continue-card__new');
    expect(open.style.minHeight).toBe('var(--tap-target, 44px)');
    expect(open).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('textbox', { name: 'Case title' })).toBeNull();
    await userEvent.click(open);
    expect(open).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('textbox', { name: 'Case title' })).toBeInTheDocument();
    // The panel is modal over the list: the list stays in its place under it, and the page behind is inert.
    expect(screen.getByRole('dialog', { name: 'New draft' })).toHaveAttribute('aria-modal', 'true');
    expect(open.closest('[inert]')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Invented bail plea', hidden: true })).toBeInTheDocument();
    // Cancel folds the form away through the shell and gives the focus back to "+ New draft"; the list is still there.
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('textbox', { name: 'Case title' })).toBeNull();
    expect(open).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => expect(document.activeElement).toBe(open));
    expect(open.closest('[inert]')).toBeNull();
    expect(screen.getByRole('button', { name: 'Invented bail plea' })).toBeInTheDocument();
    // Escape closes it the same way.
    await userEvent.click(open);
    expect(screen.getByRole('textbox', { name: 'Case title' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('textbox', { name: 'Case title' })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(open));
  });

  it('carries one quiet line under the work of Due and Drafts and the full usage meter in Settings', async () => {
    const { container } = renderApp();
    await screen.findByRole('navigation', { name: 'Main' });
    // Due: one .status-row after the work, saying where drafts are saved and the way to Back up; no usage words while
    // more than 2 drafts remain, no meter and no second way to Settings.
    const row = await waitFor(() => {
      const found = container.querySelector('.status-row');
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    const dueHeading = screen.getByRole('heading', { level: 1, name: 'Dates due' });
    expect(dueHeading.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(row).getByRole('link', { name: 'Back up' })).toBeInTheDocument();
    expect(within(row).queryByRole('link', { name: 'Settings' })).toBeNull();
    expect(screen.queryByText(/drafts used/)).toBeNull();
    expect(screen.queryByText(/drafts? left/)).toBeNull();
    expect(container.querySelector('.usage-meter')).toBeNull();
    expect(container.querySelector('.usage-meter__track')).toBeNull();
    // Drafts: the same one line, after the list.
    await goTo('Drafts');
    const draftsRow = container.querySelector('.status-row') as HTMLElement;
    expect(draftsRow).not.toBeNull();
    const draftsHeading = screen.getByRole('heading', { level: 1, name: 'Drafts' });
    expect(draftsHeading.compareDocumentPosition(draftsRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Settings: the full meter (with its bars), the usage words, the account and no status row.
    await goTo('Settings');
    expect(container.querySelector('.status-row')).toBeNull();
    expect(container.querySelector('.usage-meter__track')).not.toBeNull();
    expect(await screen.findByText(/2 of 10 drafts used, 8 left/)).toBeInTheDocument();
    const account = screen.getByRole('region', { name: 'Account' });
    expect(within(account).getByText('Signed in as advocate@example.com')).toBeInTheDocument();
  });

  it('takes Back up from the quiet line to the Backup view', async () => {
    const { container } = renderApp();
    await screen.findByRole('navigation', { name: 'Main' });
    await waitFor(() => expect(container.querySelector('.status-row')).not.toBeNull());
    await userEvent.click(within(container.querySelector('.status-row') as HTMLElement).getByRole('link', { name: 'Back up' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Backup' })).toBeInTheDocument();
    expect(container.querySelector('.status-row')).toBeNull();
  });

  it('says how many drafts are left only when 2 or fewer remain', async () => {
    const two = { ...meOk, usage: { ...meOk.usage, drafts: { used: 8, limit: 10, remaining: 2 } } };
    const { container } = renderApp({ me: two });
    await screen.findByRole('navigation', { name: 'Main' });
    expect(await screen.findByText('2 drafts left')).toBeInTheDocument();
    expect((container.querySelector('.status-row') as HTMLElement).textContent).toContain('2 drafts left');
    expect(container.querySelector('.usage-meter__track')).toBeNull();
  });

  it('says 1 draft left and no drafts left in their own words', async () => {
    const one = { ...meOk, usage: { ...meOk.usage, drafts: { used: 9, limit: 10, remaining: 1 } } };
    const first = renderApp({ me: one });
    expect(await screen.findByText('1 draft left')).toBeInTheDocument();
    first.container.remove();
    cleanup();
    const none = { ...meOk, usage: { ...meOk.usage, drafts: { used: 10, limit: 10, remaining: 0 } } };
    renderApp({ me: none });
    expect(await screen.findByText('No drafts left')).toBeInTheDocument();
  });

  it('names the view in the page title, never the draft', async () => {
    renderApp();
    await goTo('Drafts');
    expect(document.title).toBe('Drafts');
    await goTo('Settings');
    expect(document.title).toBe('Settings');
    await goTo('Dates due');
    expect(document.title).toBe('Dates due');
  });

  it('keeps the draft language and the Devanagari numerals as the default for new drafts', async () => {
    renderApp();
    await goTo('Settings');
    const draft = screen.getByRole('radiogroup', { name: 'Draft language' });
    const numerals = screen.getByRole('checkbox', { name: 'Write numbers in Devanagari' });
    // Numerals mean nothing for an English draft, so the box is there to read but not to change.
    expect(numerals).toBeDisabled();

    await userEvent.click(within(draft).getByRole('radio', { name: 'हिन्दी' }));
    expect(localStorage.getItem('arzi.draftLanguage')).toBe('hi');
    expect(screen.getByRole('checkbox', { name: 'Write numbers in Devanagari' })).toBeEnabled();

    await userEvent.click(screen.getByRole('checkbox', { name: 'Write numbers in Devanagari' }));
    expect(localStorage.getItem('arzi.devanagariNumerals')).toBe('true');
  });

  it('opens on the language this browser kept, also after the page is loaded again', async () => {
    localStorage.setItem('arzi.uiLang', 'hi');
    renderApp();
    // The navigation reads in the language the browser kept, its landmark's name included.
    const nav = await screen.findByRole('navigation', { name: 'मुख्य' });
    await userEvent.click(within(nav).getByRole('button', { name: 'सेटिंग्स' }));
    const ui = screen.getByRole('radiogroup', { name: 'इंटरफ़ेस की भाषा' });
    expect(within(ui).getByRole('radio', { name: 'हिन्दी' })).toBeChecked();
    expect(document.documentElement.lang).toBe('hi');
  });
});
