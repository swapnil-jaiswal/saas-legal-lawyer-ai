// Piece W2-DRAFTS: the screens outside an open draft — the drafts view with its tracker and week, the new-draft form
// with its document type, and the settings screen. Every word on these screens comes from the catalogue, the interface
// language is kept in the browser and the page says which language it is in. The version 1 list stays what it was and
// stays first, so nothing an English petition does today changes.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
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

const renderApp = (o: { auth?: GoogleAuth; store?: ReturnType<typeof fakeStore> } = {}) => {
  const fake = o.store ?? fakeStore([record({})]);
  const sync = fakeStartSync();
  render(
    <App
      auth={o.auth ?? fakeAuth(sessionA).auth}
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
  return { store: fake, sync };
};

const goTo = async (label: string) => {
  // The landmark's name reads in the interface language, as every other word of the frame does.
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: label }));
};

describe('the drafts view', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
  });

  it('shows the version 1 list first, one row per draft', async () => {
    renderApp();
    await goTo('Drafts');
    // The editable row of version 1 is what the drafts view opens on.
    expect(await screen.findByLabelText('Status')).toBeInTheDocument();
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
    // the filters are read inside their own region.
    const filters = screen.getByRole('region', { name: 'Filters' });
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
    expect(screen.getByRole('region', { name: 'Thu 2026-12-10' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(await screen.findByLabelText('Due date')).toBeInTheDocument();
  });

  it('narrows the tracker table with the filter the advocate sets', async () => {
    renderApp();
    await goTo('Drafts');
    await userEvent.click(screen.getByRole('button', { name: 'Tracker' }));
    const table = screen.getByRole('table');
    expect(within(table).getByRole('button', { name: 'Invented bail plea' })).toBeInTheDocument();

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

    const picker = within(screen.getByRole('region', { name: 'Filters' })).getByLabelText('Document type');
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

    const picker = await screen.findByLabelText('Document type');
    expect(picker).toHaveValue('petition');
    await userEvent.selectOptions(picker, 'stay');
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Invented stay');
    await userEvent.click(screen.getByRole('button', { name: 'Create draft' }));

    await vi.waitFor(() =>
      expect(store.store.put).toHaveBeenCalledWith(
        expect.objectContaining({ meta: expect.objectContaining({ title: 'Invented stay', docType: 'stay' }) }),
      ),
    );
  });

  it('stores petition for a draft made without touching the picker', async () => {
    const { store } = renderApp({ store: fakeStore() });
    await goTo('Drafts');
    await screen.findByLabelText('Document type');
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Invented petition');
    await userEvent.click(screen.getByRole('button', { name: 'Create draft' }));
    await vi.waitFor(() =>
      expect(store.store.put).toHaveBeenCalledWith(
        expect.objectContaining({ meta: expect.objectContaining({ docType: 'petition' }) }),
      ),
    );
  });

  it('says a type is not yet confirmed while it is chosen', async () => {
    renderApp({ store: fakeStore() });
    await goTo('Drafts');
    const picker = await screen.findByLabelText('Document type');
    await userEvent.selectOptions(picker, 'misc_application');
    expect(screen.getByText('Not yet confirmed')).toBeInTheDocument();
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

  it('keeps the interface language in the browser and sets the page language', async () => {
    renderApp();
    await goTo('Settings');
    const ui = screen.getByRole('radiogroup', { name: 'Interface language' });
    await userEvent.click(within(ui).getByRole('radio', { name: 'हिन्दी' }));

    expect(document.documentElement.lang).toBe('hi');
    expect(localStorage.getItem('arzi.uiLang')).toBe('hi');
    // The screens outside an open draft read in Hindi now, from the same catalogue.
    await goTo('मसौदे');
    expect(await screen.findByLabelText('स्थिति')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'सूची' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'मसौदा बनाएँ' })).toBeInTheDocument();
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
