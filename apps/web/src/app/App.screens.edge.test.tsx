// Piece W2-DRAFTS, the edges: a stored language the app does not know, a browser that refuses storage, a draft that
// already carries its own type and court, the week in Hindi, and every definition the picker offers in both
// directions (the words change, the stored value never does).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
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

const props = (auth: GoogleAuth, store: ReturnType<typeof fakeStore>['store']) => ({
  auth,
  relay: fakeRelay({ ok: true, data: meOk }),
  openStore: async () => store,
  deviceIdFor: () => DEVICE,
  startSync: fakeStartSync().startSync,
  clientId: 'test-client-id',
  today: () => '2026-12-12',
  now: () => NOW,
  newId: () => 'new-1',
  approval: approvalStore(),
});

const goTo = async (label: string) => {
  // The landmark's name reads in the interface language, as every other word of the frame does.
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: label }));
};

describe('the screens outside an open draft, at their edges', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
    window.history.replaceState(null, '', '/');
  });

  it('reads in English when the browser kept a language it does not know', async () => {
    localStorage.setItem('arzi.uiLang', 'fr');
    const store = fakeStore([record({})]).store;
    render(<App {...props(fakeAuth(sessionA).auth, store)} />);
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('button', { name: 'Drafts' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('en');
  });

  it('opens and still changes its words when the browser refuses storage', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'localStorage');
    const store = fakeStore([record({})]).store;
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('storage is denied by this browser');
      },
    });
    // A fresh module graph, so the language store is built against the refusing browser rather than an earlier one.
    vi.resetModules();
    try {
      const [{ App: FreshApp }, fakes] = await Promise.all([import('./App'), import('./appFakes')]);
      render(
        <FreshApp
          auth={fakes.fakeAuth(fakes.sessionA).auth}
          relay={fakes.fakeRelay({ ok: true, data: fakes.meOk })}
          openStore={async () => store}
          deviceIdFor={() => fakes.DEVICE}
          startSync={fakes.fakeStartSync().startSync}
          clientId="test-client-id"
          today={() => '2026-12-12'}
          now={() => fakes.NOW}
          newId={() => 'new-1'}
          approval={approvalStore()}
        />,
      );
      // Nothing failed: the screens are there and they read in English.
      const nav = await screen.findByRole('navigation', { name: 'Main' });
      expect(within(nav).getByRole('button', { name: 'Settings' })).toBeInTheDocument();
      expect(document.documentElement.lang).toBe('en');

      // The choice still holds for this page, and no write threw on the way.
      await goTo('Settings');
      const ui = screen.getByRole('radiogroup', { name: 'Interface language' });
      await userEvent.click(within(ui).getByRole('radio', { name: 'हिन्दी' }));
      expect(document.documentElement.lang).toBe('hi');
    } finally {
      if (original !== undefined) Object.defineProperty(window, 'localStorage', original);
      vi.resetModules();
    }
  });

  it('shows a draft that carries its own type and court in the tracker, and the week in Hindi', async () => {
    const store = fakeStore([
      record({ id: 'd1', docType: 'stay', court: 'Invented Court, Zorvan', dueDate: '2026-12-10' }),
    ]).store;
    render(<App {...props(fakeAuth(sessionA).auth, store)} />);
    await goTo('Settings');
    const ui = screen.getByRole('radiogroup', { name: 'Interface language' });
    await userEvent.click(within(ui).getByRole('radio', { name: 'हिन्दी' }));

    // The words are Hindi; the stored values are not.
    await goTo('मसौदे');
    await userEvent.click(screen.getByRole('button', { name: 'ट्रैकर' }));
    const table = screen.getByRole('table');
    expect(within(table).getByText('स्थगन आवेदन (Stay application)')).toBeInTheDocument();
    expect(within(table).getByText('Invented Court, Zorvan')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'सप्ताह' }));
    expect(screen.getByRole('heading', { name: 'इस सप्ताह' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'गुरु 10 दिसम्बर 2026' })).toBeInTheDocument();
  });

  it('offers every definition and stores the one chosen, confirmed or not', async () => {
    const store = fakeStore([record({})]);
    render(<App {...props(fakeAuth(sessionA).auth, store.store)} />);
    await goTo('Drafts');
    // A draft exists, so the new-draft form opens from its button beside the heading.
    await userEvent.click(await screen.findByRole('button', { name: '+ New draft' }));
    // The two common starts are radio rows of their own; every other definition sits behind "Other document types".
    expect(screen.getByRole('radio', { name: 'Writ petition' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Stay application only' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: 'Other document types' }));
    const picker = await screen.findByLabelText('Document type');
    // The papers on trial are offered only where their switch is on; this build has it off.
    const offered = ALL_DEFINITIONS.filter((definition) => definition.trial !== true);
    expect(ALL_DEFINITIONS.length - offered.length).toBe(4);
    const others = offered.filter((definition) => definition.id !== 'petition' && definition.id !== 'stay');
    const pickerIds = within(picker).getAllByRole('option').map((option) => (option as HTMLOptionElement).value);
    // The picker lists the others under the five headings, keeping the registry order inside each heading.
    const familyGroups = [
      ['petition'], ['application'], ['appeal'], ['affidavit', 'pleading'], ['notice'],
    ];
    const expectedIds = familyGroups.flatMap((families) =>
      others.filter((definition) => families.includes(definition.family)).map((definition) => definition.id),
    );
    // Together the two rows and the picker offer the registry: nothing invented and nothing left out.
    expect([...['petition', 'stay'], ...pickerIds].sort()).toEqual([...offered.map((definition) => definition.id)].sort());
    expect(pickerIds).toEqual(expectedIds);

    for (const definition of others) {
      await userEvent.selectOptions(picker, definition.id);
      expect(picker).toHaveValue(definition.id);
      const badge = screen.queryByText('Template not yet confirmed');
      if (definition.confirmed) expect(badge).not.toBeInTheDocument();
      else expect(badge).toBeInTheDocument();
    }
  });

  it('stores the same type id from a Hindi screen', async () => {
    localStorage.setItem('arzi.uiLang', 'hi');
    localStorage.setItem('arzi.draftLanguage', 'hi');
    const store = fakeStore();
    render(<App {...props(fakeAuth(sessionA).auth, store.store)} />);
    await goTo('मसौदे');
    await userEvent.click(await screen.findByRole('radio', { name: 'केवल स्थगन प्रार्थना-पत्र' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'मुकदमे का शीर्षक' }), 'Invented stay');
    await userEvent.click(screen.getByRole('button', { name: 'मसौदा बनाकर खोलें' }));

    await vi.waitFor(() =>
      expect(store.store.put).toHaveBeenCalledWith(
        expect.objectContaining({ meta: expect.objectContaining({ title: 'Invented stay', docType: 'stay' }) }),
      ),
    );
    // A Hindi draft language is a default for new drafts only: it is not written into the stored meta by this screen.
    const written = store.store.put.mock.calls[0]?.[0];
    expect(written?.meta).not.toHaveProperty('draftLanguage');
  });

  it('keeps the list usable when a draft holds a type nobody offers any more', async () => {
    // A definition withdrawn from the registry: the draft still lists, and the tracker names the type it holds.
    const store = fakeStore([record({ id: 'd1', docType: 'retired_type' })]).store;
    render(<App {...props(fakeAuth(sessionA).auth, store)} />);
    await goTo('Drafts');
    expect(await screen.findByRole('button', { name: 'Invented bail plea' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Tracker' }));
    expect(within(screen.getByRole('table')).getByText('retired_type')).toBeInTheDocument();
  });
});
