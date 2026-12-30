// Decision 11 with the REAL autosave hook: the badge never says Saved while an edit is waiting to be written or a
// write is in flight, and says Saved only once the write that carries the edit has resolved.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const TITLE = 'Invented pending writ';
// One stable function and one stable array, made once: a new one on every render would restart the workspace's effects.
const getIdToken = (): string => 'fake-id-token';
const noRelayCall = (): void => undefined;
const newId = (): string => 'id-1';
const now = (): string => NOW;
const noFetch = vi.fn() as unknown as typeof fetch;
const templates = [DEFAULT_TEMPLATE];

const mount = (store: ReturnType<typeof fakeStore>['store']) => render(
  <MatterWorkspace
    draftId="d1"
    store={store}
    deviceId={DEVICE}
    templates={templates}
    relayBaseUrl="https://relay.example.com"
    getIdToken={getIdToken}
    accountKey="sub-0001"
    fetchImpl={noFetch}
    now={now}
    newId={newId}
    onRelayCall={noRelayCall}
    onClose={() => undefined}
  />,
);

const tick = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

const header = (): HTMLElement => {
  const heading = screen.getByRole('heading', { level: 1, name: TITLE });
  const box = heading.closest('.draft-header');
  if (box === null) throw new Error('the title is not inside a draft header');
  return box as HTMLElement;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('MatterWorkspace: the save badge with the real autosave hook', () => {
  it('leaves Saved at the first keystroke and says Saved again only after the idle write resolves', async () => {
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    mount(store);
    await tick(10);
    expect(within(header()).getByText(/^Saved /)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: 'a word typed now' } });
    // Before the idle timer fires nothing has been written: the badge must not say Saved.
    expect(within(header()).queryByText(/^Saved/)).toBeNull();
    expect(within(header()).getByText('Saving')).toBeTruthy();
    await tick(500);
    expect(store.replaceIf).not.toHaveBeenCalled();
    expect(within(header()).queryByText(/^Saved/)).toBeNull();
    expect(within(header()).getByText('Saving')).toBeTruthy();

    // The idle write runs, and the badge says Saved only once it has resolved. The court the draft's template shows
    // is only shown, never typed, so it is not written to the meta (withoutShownDraftCourt): the save writes the
    // words once and adds no court patch beside them.
    await tick(700);
    type Written = [string, unknown, { body: { bareFacts?: string }; meta: { court?: string } }];
    const calls = store.replaceIf.mock.calls as unknown as Written[];
    expect(calls.filter((call) => call[2].body.bareFacts === 'a word typed now')).toHaveLength(1);
    expect(calls.filter((call) => call[2].meta.court !== undefined)).toHaveLength(0);
    expect(within(header()).getByText(/^Saved /)).toBeTruthy();
    expect(within(header()).queryByText('Saving')).toBeNull();
  });

  it('stays on Saving while the write that carries the edit is in flight', async () => {
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    let release: (stored: boolean) => void = () => undefined;
    const gate = new Promise<boolean>((resolve) => { release = resolve; });
    store.replaceIf.mockImplementationOnce(async () => gate);
    mount(store);
    await tick(10);

    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: 'a word in flight' } });
    await tick(1200);
    expect(store.replaceIf).toHaveBeenCalledTimes(1);
    // The write is under way and has not resolved: still never Saved.
    expect(within(header()).queryByText(/^Saved/)).toBeNull();
    expect(within(header()).getByText('Saving')).toBeTruthy();

    await act(async () => {
      release(true);
      await Promise.resolve();
    });
    await tick(10);
    expect(within(header()).getByText(/^Saved /)).toBeTruthy();
    expect(within(header()).queryByText('Saving')).toBeNull();
  });

  // Review 40b item 2: the store refuses the write. The autosave keeps a retry pending, and the badge must say
  // "Not saved, see why" (not stay on Saving), with the press leading to the notice that says why.
  it('says Not saved, see why after a refused write while a retry is still pending', async () => {
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    store.replaceIf.mockRejectedValueOnce(new Error('invented refusal'));
    mount(store);
    await tick(10);
    expect(within(header()).getByText(/^Saved /)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: 'words the store refuses' } });
    await tick(1200);
    expect(store.replaceIf).toHaveBeenCalledTimes(1);
    // The refusal left a retry pending: still never Saving, and never Saved.
    expect(within(header()).queryByText('Saving')).toBeNull();
    expect(within(header()).queryByText(/^Saved/)).toBeNull();
    const why = within(header()).getByRole('button', { name: 'Not saved, see why' });
    fireEvent.click(why);
    expect(document.activeElement).toBe(screen.getByRole('alert'));
  });
});
