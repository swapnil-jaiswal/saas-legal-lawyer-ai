// Piece 30 with the REAL autosave hook: after a conflict copy the save badge follows the latest save. The copy line stays
// on screen, a later change says Saving while it waits or is written, and once it is stored the badge says Saved with
// that save's time. A second conflict, or a later save that is refused, says Not saved, see why again.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import { withDraftCourt } from '@arzi/core/draftCourt';
import type { DraftRecord } from '@arzi/core/types';
import { DEVICE, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const TITLE = 'Invented copy badge writ';
const OTHER = 'device-other';
// The time of the later save: 12:00 in UTC is half past five in the afternoon in India.
const LATER = '2026-12-01T12:00:00.000Z';
// One stable function set, made once: a new one on every render would restart the workspace's effects.
const getIdToken = (): string => 'fake-id-token';
const noRelayCall = (): void => undefined;
const now = (): string => LATER;
const noFetch = vi.fn() as unknown as typeof fetch;
const templates = [DEFAULT_TEMPLATE];
// Each conflict copy gets its own id, so a second copy does not land on the first one.
let copyCount = 0;
const newId = (): string => {
  copyCount += 1;
  return `copy-${copyCount}`;
};

const view = (store: ReturnType<typeof fakeStore>['store'], storedVersions?: string) => (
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
    {...(storedVersions === undefined ? {} : { storedVersions })}
  />
);

const mount = (store: ReturnType<typeof fakeStore>['store'], storedVersions?: string) => render(view(store, storedVersions));

const tick = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

// A saved body carries the court and bench of its draft's template once it is saved (withDraftCourt, b8a7bb8a): the
// other device's saved words hold them too, as the workspace's own edit does when the draft is saved.
const body = (bareFacts: string): Record<string, unknown> => ({ ...withDraftCourt({ ...emptyMatter(), bareFacts }) });

/** Another device stores its own words, with its own version counts, so this editor's next write is refused. */
const otherDeviceStores = (rows: Map<string, DraftRecord>, bareFacts: string, versions: Record<string, number>) => {
  rows.set('d1', record({ id: 'd1', title: TITLE, versions, revision: Object.values(versions).reduce((a, b) => a + b, 0),
    updatedAt: '2026-12-01T11:00:00.000Z' }, body(bareFacts)));
};

const typeWords = (words: string) => {
  fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: words } });
};

const header = (): HTMLElement => {
  const heading = screen.getByRole('heading', { level: 1, name: TITLE });
  const box = heading.closest('.draft-header');
  if (box === null) throw new Error('the title is not inside a draft header');
  return box as HTMLElement;
};

const copyLine = (): HTMLElement => screen.getByText(/changed elsewhere/i);

/** Mounts the draft, has another device store its words, and types here until the write makes a conflict copy. */
const makeConflictCopy = async (store: ReturnType<typeof fakeStore>['store'], rows: Map<string, DraftRecord>) => {
  mount(store);
  await tick(10);
  otherDeviceStores(rows, 'their words', { [DEVICE]: 1, [OTHER]: 1 });
  typeWords('typed words here');
  await tick(1500);
  await tick(10);
  expect(copyLine()).toBeTruthy();
};

beforeEach(() => {
  copyCount = 0;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('MatterWorkspace: the save badge after a conflict copy', () => {
  it('says Not saved, see why right after the conflict copy and the press focuses the conflict line', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    await makeConflictCopy(store, rows);
    expect(within(header()).queryByText(/^Saved/)).toBeNull();
    fireEvent.click(within(header()).getByRole('button', { name: 'Not saved, see why' }));
    expect(document.activeElement).toBe(copyLine());
  });

  it('says Saved with the time of a later change once that change is stored, and the copy line stays', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    await makeConflictCopy(store, rows);

    typeWords('later words');
    await tick(1200);
    // The later change is stored, so the badge no longer says Not saved; it says Saved with that save's time.
    expect(within(header()).queryByRole('button', { name: 'Not saved, see why' })).toBeNull();
    expect(within(header()).getByText('Saved 5:30 pm')).toBeTruthy();
    expect(copyLine()).toBeTruthy();
  });

  it('says Saving, and never Saved, while a later change waits to be written after a conflict copy', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    await makeConflictCopy(store, rows);

    typeWords('later words');
    await tick(100);
    // The later change is waiting: it says what it says for a pending save, not Not saved.
    expect(within(header()).queryByRole('button', { name: 'Not saved, see why' })).toBeNull();
    expect(within(header()).getByText('Saving')).toBeTruthy();
    expect(within(header()).queryByText(/^Saved/)).toBeNull();
    expect(copyLine()).toBeTruthy();
  });

  it('says Not saved, see why when a later save after the copy is refused', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    await makeConflictCopy(store, rows);

    store.replaceIf.mockRejectedValueOnce(new Error('invented refusal'));
    typeWords('later words the store refuses');
    // Before the retry waits out its two seconds, the refusal is what the badge shows.
    await tick(1200);
    expect(within(header()).queryByText(/^Saved/)).toBeNull();
    expect(within(header()).getByRole('button', { name: 'Not saved, see why' })).toBeTruthy();
  });

  it('says Not saved, see why again after a second conflict copy', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    await makeConflictCopy(store, rows);

    // A later change is stored first, so the next conflict comes after that save.
    typeWords('later words');
    await tick(1200);

    otherDeviceStores(rows, 'their second words', { [DEVICE]: 2, [OTHER]: 2 });
    typeWords('second typed words');
    await tick(1500);
    await tick(10);
    expect(within(header()).queryByText(/^Saved/)).toBeNull();
    expect(within(header()).getByRole('button', { name: 'Not saved, see why' })).toBeTruthy();
    expect(copyLine()).toBeTruthy();
  });

  // Bug 30: the copy's unsaved flag belongs to the words this editor wrote, not to words it never typed. When another
  // device's newer words are taken up after a copy, nothing on screen is unsaved, so the badge must not say it is.
  it('does not say Not saved once a reload takes up another device\'s newer words after a conflict copy', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    const shown = mount(store, JSON.stringify({ [DEVICE]: 1 }));
    await tick(10);
    otherDeviceStores(rows, 'their words', { [DEVICE]: 1, [OTHER]: 1 });
    typeWords('typed words here');
    await tick(1500);
    await tick(10);
    expect(copyLine()).toBeTruthy();
    expect(within(header()).getByRole('button', { name: 'Not saved, see why' })).toBeTruthy();

    // The other device stores newer words, and the drafts list reports them, so the workspace reloads.
    otherDeviceStores(rows, 'their later words', { [DEVICE]: 1, [OTHER]: 2 });
    const stored = rows.get('d1')!;
    shown.rerender(view(store, JSON.stringify(stored.meta.versions)));
    await tick(10);
    await tick(10);

    expect((screen.getByLabelText('Bare facts') as HTMLInputElement).value).toBe('their later words');
    expect(within(header()).queryByRole('button', { name: 'Not saved, see why' })).toBeNull();
  });

  // Bug 30, the adopt route: a later save is refused and its own words equal what the store now holds, so the editor
  // takes that record up. Again nothing is left unsaved, so the badge must not keep saying it is.
  it('does not say Not saved once a refused save adopts the words already stored after a conflict copy', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    await makeConflictCopy(store, rows);

    otherDeviceStores(rows, 'their later words', { [DEVICE]: 1, [OTHER]: 2 });
    typeWords('their later words');
    await tick(1500);
    await tick(10);

    expect((screen.getByLabelText('Bare facts') as HTMLInputElement).value).toBe('their later words');
    expect(within(header()).queryByRole('button', { name: 'Not saved, see why' })).toBeNull();
  });
});
