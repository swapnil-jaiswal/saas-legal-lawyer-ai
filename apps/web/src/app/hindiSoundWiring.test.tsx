// Piece S4B-4-WIRING: the switch and the one listener as the real screens of the app meet them — the settings screen,
// the open draft, the app's own key handler and the browser's own store. The brief's browser test cannot get back into
// the draft after it visits the settings screen (see the progress file), so the steps after that point are proved here,
// against the same app and the same store.
import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA } from './appFakes';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { HINDI_SOUND_STORAGE_KEY } from '../contractHindiSound';

/** A network that refuses every call: nothing in this file sends a draft anywhere. */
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

/** The settings screen, opened from the navigation, and the one switch on it. */
const settingsBox = async (): Promise<HTMLElement> => {
  const nav = await screen.findByRole('navigation', { name: 'Main' });
  await userEvent.click(within(nav).getByRole('button', { name: 'Settings' }));
  await openHindiTyping();
  return screen.getByRole('checkbox', { name: 'Type Hindi with English letters' });
};

/** Opens the quiet "Typing in Hindi" line when it is still closed for this account. */
const openHindiTyping = async (): Promise<void> => {
  const button = screen.getByRole('button', { name: 'Typing in Hindi' });
  if (button.getAttribute('aria-expanded') === 'false') await userEvent.click(button);
};

const openDraft = async (): Promise<void> => {
  fireEvent.click(await screen.findByRole('button', { name: 'Invented bail plea' }));
};

/** Inserts text in one typing step; the hook sees each step as the field's owner does. */
const insertText = (field: HTMLTextAreaElement, text: string): void => {
  const native = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  native?.call(field, `${field.value}${text}`);
  field.setSelectionRange(field.value.length, field.value.length);
  fireEvent.input(field, { inputType: 'insertText' });
};

/** A press of Alt and H on an element, as the browser delivers it: it bubbles up to the one document listener. */
const pressAltH = (target: EventTarget): void => {
  // In a browser the press and the render it causes happen in one step; act() says the same to React here.
  act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', altKey: true, bubbles: true, cancelable: true }));
  });
};

describe('the Hindi by sound switch on the screens of the app', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
    // The first load reads the address, so each test starts with a clean one.
    window.history.replaceState(null, '', '/');
  });

  it('is off at first, and the settings screen holds one box that turns it on', async () => {
    renderApp();
    const box = await settingsBox();
    expect(screen.getAllByRole('checkbox', { name: 'Type Hindi with English letters' })).toHaveLength(1);
    expect(box).not.toBeChecked();
    expect(screen.getByText('Off', { exact: true })).toBeInTheDocument();
    await userEvent.click(box);
    expect(box).toBeChecked();
    expect(screen.getByText('On', { exact: true })).toBeInTheDocument();
    expect(localStorage.getItem(HINDI_SOUND_STORAGE_KEY)).toBe('on');
  });

  it('answers Alt and H with no field in focus, and a second press turns it back', async () => {
    renderApp();
    const box = await settingsBox();
    expect(box).not.toBeChecked();
    // Nothing has the focus: the press is delivered on the body and bubbles to the document listener.
    pressAltH(document.body);
    expect(box).toBeChecked();
    pressAltH(document.body);
    expect(box).not.toBeChecked();
  });

  it('leaves a press that lands on a select or a date field to that field', async () => {
    renderApp();
    const box = await settingsBox();
    const select = document.createElement('select');
    const date = document.createElement('input');
    date.type = 'date';
    const text = document.createElement('input');
    text.type = 'text';
    document.body.append(select, date, text);
    pressAltH(select);
    expect(box).not.toBeChecked();
    pressAltH(date);
    expect(box).not.toBeChecked();
    // A plain text field is not one of those: there the press is the shortcut.
    pressAltH(text);
    expect(box).toBeChecked();
    select.remove();
    date.remove();
    text.remove();
  });

  it('turns the words of the open draft into Devanagari, and the settings screen shows the same state', async () => {
    renderApp();
    await openDraft();
    const facts = (await screen.findByLabelText('Bare facts')) as HTMLTextAreaElement;

    // Off: the letters stay as they were typed.
    act(() => facts.focus());
    insertText(facts, 'nyayalaya kal ');
    expect(facts.value).toBe('nyayalaya kal ');

    // On, from the shortcut, in the field the advocate is in.
    pressAltH(facts);
    const native = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    native?.call(facts, '');
    facts.setSelectionRange(0, 0);
    fireEvent.input(facts, { inputType: 'deleteContentBackward' });
    // A half-typed word stays as it is, and the space finishes it (each step is one keyboard input).
    insertText(facts, 'nyayalaya');
    expect(facts.value).toBe('nyayalaya');
    // The space finishes the half-typed word; a mask is never a word, even beside the words that are.
    insertText(facts, ' kal [[PARTY_1]] ');
    expect(facts.value).toBe('न्यायालय कल [[PARTY_1]] ');
    // A paste is not converted until the advocate asks for it with the switch's own button.
    const pasted = `${facts.value}aadesh `;
    native?.call(facts, pasted);
    facts.setSelectionRange(pasted.length, pasted.length);
    fireEvent.input(facts, { inputType: 'insertFromPaste' });
    expect(facts.value).toBe('न्यायालय कल [[PARTY_1]] aadesh ');
    // The convert button folds behind the Brief's "How it works" disclosure (final design check, item 6).
    await openHindiTyping();
    fireEvent.click(screen.getByRole('button', { name: 'How it works' }));
    fireEvent.click(screen.getByRole('button', { name: 'Convert the pasted text' }));
    expect(facts.value).toBe('न्यायालय कल [[PARTY_1]] आदेश ');

    // The settings screen reads the same switch, not a copy of it.
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Settings' }));
    await openHindiTyping();
    expect(screen.getByRole('checkbox', { name: 'Type Hindi with English letters' })).toBeChecked();
  });

  it('keeps the choice when the page is opened again', async () => {
    const first = renderApp();
    const box = await settingsBox();
    await userEvent.click(box);
    expect(box).toBeChecked();
    // A reload: the app is built again from nothing, and the store reads this browser.
    first.unmount();
    renderApp();
    expect(await settingsBox()).toBeChecked();
  });
});
