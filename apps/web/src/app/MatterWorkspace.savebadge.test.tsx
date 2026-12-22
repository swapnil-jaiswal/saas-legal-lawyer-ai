// The save badge of the draft header (decision 11, F-B): Saving while a write runs, Saved <time in India> otherwise,
// and "Not saved, see why" after a refusal, a conflict copy or an unreadable body, with the press putting the focus on
// the notice that says why. The autosave hook is stood in for, so every state is set exactly.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const hook = vi.hoisted(() => ({
  saving: false,
  pending: false,
  notice: null as string | null,
  conflictCopyId: null as string | null,
  copyUnsaved: false,
  unreadable: false,
  movedToCopy: false,
  // One stable body and one stable set of functions: a new object on every render would restart the screens.
  matter: { kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'stored text',
    reliefSought: '', stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [],
    interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [] },
  flush: vi.fn(async (): Promise<boolean> => true),
  edit: vi.fn(),
  editWith: vi.fn(),
  reload: vi.fn(async () => undefined),
  dismissNotice: vi.fn(),
  currentLine: () => 'd1',
  recordId: () => 'd1',
  editLine: vi.fn(async () => 'here' as const),
}));

vi.mock('./useMatterAutosave', () => ({
  useMatterAutosave: () => ({
    matter: hook.matter,
    saving: hook.saving,
    pending: hook.pending,
    notice: hook.notice,
    conflictCopyId: hook.conflictCopyId,
    copyUnsaved: hook.copyUnsaved,
    unreadable: hook.unreadable,
    movedToCopy: hook.movedToCopy,
    edit: hook.edit,
    editWith: hook.editWith,
    flush: hook.flush,
    reload: hook.reload,
    dismissNotice: hook.dismissNotice,
    currentLine: hook.currentLine,
    recordId: hook.recordId,
    editLine: hook.editLine,
  }),
}));

const TITLE = 'Invented badge writ';
const getIdToken = (): string => 'fake-id-token';
const noRelayCall = (): void => undefined;
const newId = (): string => 'id-1';
const now = (): string => NOW;
const noFetch = vi.fn() as unknown as typeof fetch;
const templates = [DEFAULT_TEMPLATE];

const mount = (o: { store: ReturnType<typeof fakeStore>['store']; headerActions?: ReactNode }) => render(
  <MatterWorkspace
    draftId="d1"
    store={o.store}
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
    {...(o.headerActions === undefined ? {} : { headerActions: o.headerActions })}
  />,
);

const reset = (): void => {
  hook.saving = false;
  hook.pending = false;
  hook.notice = null;
  hook.conflictCopyId = null;
  hook.copyUnsaved = false;
  hook.unreadable = false;
  hook.movedToCopy = false;
};

afterEach(() => {
  cleanup();
  reset();
});

describe('MatterWorkspace: the save badge', () => {
  it('says Saved with the last stored change on the clock in India', async () => {
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    mount({ store });
    await screen.findByRole('heading', { level: 1, name: TITLE });
    // The record was last stored at 10:00 UTC on 1 December 2026: half past three in the afternoon in India.
    expect(withinHeader().getByText('Saved 3:30 pm')).toBeTruthy();
  });

  it('says Saving while a write runs and never Saved at that moment', async () => {
    hook.saving = true;
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    mount({ store });
    await screen.findByRole('heading', { level: 1, name: TITLE });
    expect(withinHeader().getByText('Saving')).toBeTruthy();
    expect(withinHeader().queryByText(/^Saved/)).toBeNull();
  });

  it('says Saving while an edit is pending and never Saved at that moment', async () => {
    hook.pending = true;
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    mount({ store });
    await screen.findByRole('heading', { level: 1, name: TITLE });
    expect(withinHeader().getByText('Saving')).toBeTruthy();
    expect(withinHeader().queryByText(/^Saved/)).toBeNull();
  });

  it('says Not saved, see why after a refusal and the press focuses the notice that says why', async () => {
    hook.notice = 'Your change was not saved. Your draft is as it was before. Try again.';
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    mount({ store });
    await screen.findByRole('heading', { level: 1, name: TITLE });
    expect(withinHeader().queryByText(/^Saved/)).toBeNull();
    const why = withinHeader().getByRole('button', { name: 'Not saved, see why' });
    fireEvent.click(why);
    expect(document.activeElement).toBe(screen.getByRole('alert'));
  });

  it('says Not saved after a conflict copy and the press focuses the conflict line', async () => {
    hook.conflictCopyId = 'copy-1';
    hook.copyUnsaved = true;
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    mount({ store });
    await screen.findByRole('heading', { level: 1, name: TITLE });
    expect(withinHeader().queryByText(/^Saved/)).toBeNull();
    fireEvent.click(withinHeader().getByRole('button', { name: 'Not saved, see why' }));
    const line = screen.getByText(/changed elsewhere/i);
    expect(document.activeElement).toBe(line);
  });

  it('says Not saved on an unreadable body and the press focuses the alert', async () => {
    hook.unreadable = true;
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    mount({ store });
    await screen.findByRole('heading', { level: 1, name: TITLE });
    expect(withinHeader().queryByText(/^Saved/)).toBeNull();
    fireEvent.click(withinHeader().getByRole('button', { name: 'Not saved, see why' }));
    expect(document.activeElement).toBe(screen.getByRole('alert'));
  });

  // Review 40b item 2: a notice, conflict copy or unreadable body takes precedence over saving or pending, so a
  // refused write that still waits to be retried never hides "Not saved, see why" behind Saving.
  it('says Not saved, see why while a refused write still waits to be retried', async () => {
    hook.saving = true;
    hook.pending = true;
    hook.notice = 'Your change was not saved. Your draft is as it was before. Try again.';
    const { store } = fakeStore([record({ id: 'd1', title: TITLE }, {})]);
    mount({ store });
    await screen.findByRole('heading', { level: 1, name: TITLE });
    expect(withinHeader().queryByText('Saving')).toBeNull();
    expect(withinHeader().queryByText(/^Saved/)).toBeNull();
    expect(withinHeader().getByRole('button', { name: 'Not saved, see why' })).toBeTruthy();
  });
});

/** The draft header of the open draft: the box that holds the title and the save badge. */
function withinHeader(): ReturnType<typeof within> {
  const heading = screen.getByRole('heading', { level: 1, name: TITLE });
  const header = heading.closest('.draft-header');
  if (header === null) throw new Error('the title is not inside a draft header');
  return within(header as HTMLElement);
}
