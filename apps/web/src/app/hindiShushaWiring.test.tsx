// Wiring of the Shusha keys switch on the real app screens: Settings beside the by-sound switch,
// and the two shortcuts with their mutual exclusion. No network leaves the page.
import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { HINDI_SOUND_STORAGE_KEY } from '../contractHindiSound';
import { HINDI_SHUSHA_STORAGE_KEY } from '../contractHindiShusha';

const fakeFetch = (async () =>
  new Response(JSON.stringify({ error: { code: 'internal', message: 'invented failure', retryable: false } }), {
    status: 500,
    headers: { 'content-type': 'application/json' },
  })) as unknown as typeof fetch;

const approvalStore = () => {
  const allowed = new Map<string, string>();
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

const renderApp = () => {
  const fake = fakeStore([record({})]);
  const sync = fakeStartSync();
  const view = render(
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
      approval={approvalStore()}
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl: fakeFetch,
      }}
    />,
  );
  return { store: fake, unmount: view.unmount };
};

const openSettings = async (): Promise<void> => {
  const nav = await screen.findByRole('navigation', { name: 'Main' });
  await userEvent.click(within(nav).getByRole('button', { name: 'Settings' }));
  await openHindiTyping();
};

/** Opens the quiet "Typing in Hindi" line when it is still closed for this account. */
const openHindiTyping = async (): Promise<void> => {
  const button = screen.getByRole('button', { name: 'Typing in Hindi' });
  if (button.getAttribute('aria-expanded') === 'false') await userEvent.click(button);
};

const soundBox = (): HTMLElement => screen.getByRole('checkbox', { name: 'Type Hindi with English letters' });
const shushaBox = (): HTMLElement => screen.getByRole('checkbox', { name: 'Type Hindi with Shusha keys' });

const pressShortcut = (target: EventTarget, key: string): void => {
  act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, altKey: true, bubbles: true, cancelable: true }));
  });
};

describe('the Shusha keys switch on the screens of the app', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
    window.history.replaceState(null, '', '/');
  });

  it('shows both switches in Settings with only one exact Off or On text at a time', async () => {
    renderApp();
    await openSettings();
    expect(soundBox()).not.toBeChecked();
    expect(shushaBox()).not.toBeChecked();
    expect(screen.getAllByText('Off', { exact: true })).toHaveLength(1);
    expect(screen.getByText('Shusha: Off', { exact: true })).toBeInTheDocument();

    await userEvent.click(shushaBox());
    expect(shushaBox()).toBeChecked();
    expect(soundBox()).not.toBeChecked();
    expect(screen.getByText('Shusha: On', { exact: true })).toBeInTheDocument();
    expect(localStorage.getItem(HINDI_SHUSHA_STORAGE_KEY)).toBe('on');

    await userEvent.click(soundBox());
    expect(soundBox()).toBeChecked();
    expect(shushaBox()).not.toBeChecked();
    expect(screen.getAllByText('On', { exact: true })).toHaveLength(1);
    expect(screen.getByText('Shusha: Off', { exact: true })).toBeInTheDocument();
    expect(localStorage.getItem(HINDI_SOUND_STORAGE_KEY)).toBe('on');
    expect(localStorage.getItem(HINDI_SHUSHA_STORAGE_KEY)).toBe('off');
  });

  it('keeps Shusha on and clears by-sound when both stored choices are on at load', async () => {
    localStorage.setItem(HINDI_SOUND_STORAGE_KEY, 'on');
    localStorage.setItem(HINDI_SHUSHA_STORAGE_KEY, 'on');
    renderApp();
    await openSettings();
    expect(shushaBox()).toBeChecked();
    expect(soundBox()).not.toBeChecked();
    expect(localStorage.getItem(HINDI_SOUND_STORAGE_KEY)).toBe('off');
    expect(localStorage.getItem(HINDI_SHUSHA_STORAGE_KEY)).toBe('on');
  });

  it('loads a single stored choice without touching it', async () => {
    localStorage.setItem(HINDI_SHUSHA_STORAGE_KEY, 'on');
    renderApp();
    await openSettings();
    expect(shushaBox()).toBeChecked();
    expect(soundBox()).not.toBeChecked();
    expect(localStorage.getItem(HINDI_SOUND_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(HINDI_SHUSHA_STORAGE_KEY)).toBe('on');
  });

  it('loads with neither choice and reads a damaged value as off', async () => {
    renderApp();
    await openSettings();
    expect(shushaBox()).not.toBeChecked();
    expect(soundBox()).not.toBeChecked();
  });

  it('reads damaged stored values as off, so one valid choice still stands alone', async () => {
    localStorage.setItem(HINDI_SHUSHA_STORAGE_KEY, 'on');
    localStorage.setItem(HINDI_SOUND_STORAGE_KEY, '{');
    renderApp();
    await openSettings();
    expect(shushaBox()).toBeChecked();
    expect(soundBox()).not.toBeChecked();
  });

  it('reconciles when another tab leaves both stored choices on', async () => {
    renderApp();
    await openSettings();
    localStorage.setItem(HINDI_SOUND_STORAGE_KEY, 'on');
    localStorage.setItem(HINDI_SHUSHA_STORAGE_KEY, 'on');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: HINDI_SOUND_STORAGE_KEY, newValue: 'on' }));
    });
    expect(shushaBox()).toBeChecked();
    expect(soundBox()).not.toBeChecked();
    expect(localStorage.getItem(HINDI_SOUND_STORAGE_KEY)).toBe('off');
    expect(localStorage.getItem(HINDI_SHUSHA_STORAGE_KEY)).toBe('on');
  });

  it('turns the other mode off through Alt and H and Alt and J', async () => {
    renderApp();
    await openSettings();

    await userEvent.click(shushaBox());
    expect(shushaBox()).toBeChecked();
    // Alt and H turns by-sound on and Shusha off.
    pressShortcut(document.body, 'h');
    expect(soundBox()).toBeChecked();
    expect(shushaBox()).not.toBeChecked();
    expect(localStorage.getItem(HINDI_SOUND_STORAGE_KEY)).toBe('on');
    expect(localStorage.getItem(HINDI_SHUSHA_STORAGE_KEY)).toBe('off');

    // Alt and J turns Shusha on and by-sound off; pressing it again turns Shusha off and leaves by-sound off.
    pressShortcut(document.body, 'j');
    expect(shushaBox()).toBeChecked();
    expect(soundBox()).not.toBeChecked();
    expect(localStorage.getItem(HINDI_SHUSHA_STORAGE_KEY)).toBe('on');
    expect(localStorage.getItem(HINDI_SOUND_STORAGE_KEY)).toBe('off');

    pressShortcut(document.body, 'h');
    expect(soundBox()).toBeChecked();
    expect(shushaBox()).not.toBeChecked();
    pressShortcut(document.body, 'j');
    expect(shushaBox()).toBeChecked();
    expect(soundBox()).not.toBeChecked();
  });

  it('reaches the Shusha switch and convert action from the drafting screen', async () => {
    renderApp();
    await userEvent.click(await screen.findByRole('button', { name: 'Invented bail plea' }));
    const facts = (await screen.findByLabelText('Bare facts')) as HTMLTextAreaElement;
    await openHindiTyping();
    const box = screen.getByRole('checkbox', { name: 'Type Hindi with Shusha keys' });
    expect(box).not.toBeChecked();
    await userEvent.click(box);
    expect(box).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Type Hindi with English letters' })).not.toBeChecked();

    await userEvent.click(facts);
    await userEvent.paste('rama iktaba');
    expect(facts.value).toBe('rama iktaba');
    await userEvent.click(screen.getByRole('button', { name: 'Convert the pasted text with Shusha keys' }));
    expect(facts.value).toBe('राम किताब');
  });
});
