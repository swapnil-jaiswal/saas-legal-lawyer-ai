// Two rules of the workspace that the autosave hook owns: a draft that cannot be read is shown,
// never edited, and Close waits for the flush and stays open when the flush answers false. The hook is stood in for
// here, so the workspace's own handling is what is tested.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';

import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

// The two builders of hidden words belong to the piece that builds them (V6A). Until it lands they are stood in for
// here, so this file proves the workspace's own wiring; nothing else of '@arzi/core/hiddenWords' is replaced.
vi.mock('@arzi/core/hiddenWords', async (importOriginal) => {
  const real = await importOriginal<typeof import('@arzi/core/hiddenWords')>();
  return {
    ...real,
    addHiddenWord: (parties: readonly { order: number; name: string; aliases: string[] }[], text: string,
      newId: () => string) => {
      const word = text.trim().replace(/\s+/g, ' ');
      const order = parties.reduce((top, party) => Math.max(top, party.order), 0) + 1;
      return { ok: true as const, parties: [...parties, {
        id: newId(), role: 'other_person' as const, order, name: word, aliases: [], description: '', hidden: true as const,
      }] };
    },
    suggestPlaces: (text: string): string[] =>
      [...text.matchAll(/(?:\p{Lu}[\p{L}]*\s+){1,3}(?:school|college|office|bank)/gu)].map((match) => match[0].trim()),
  };
});

const hook = vi.hoisted(() => ({
  unreadable: false,
  // One stable body and one stable set of functions: a new object on every render would restart the screens.
  matter: { kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'stored text',
    reliefSought: '', stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [],
    interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [] },
  flush: vi.fn(async (): Promise<unknown> => true),
  edit: vi.fn(),
  editWith: vi.fn(),
  reload: vi.fn(async () => undefined),
  dismissNotice: vi.fn(),
}));

vi.mock('./useMatterAutosave', () => ({
  useMatterAutosave: () => ({
    matter: hook.matter,
    saving: false,
    notice: null,
    conflictCopyId: null,
    unreadable: hook.unreadable,
    edit: hook.edit,
    editWith: hook.editWith,
    flush: hook.flush,
    reload: hook.reload,
    dismissNotice: hook.dismissNotice,
  }),
}));

const mount = (o: { store: ReturnType<typeof fakeStore>['store']; onClose?: () => void }) =>
  render(
    <MatterWorkspace
      draftId="d1"
      store={o.store}
      deviceId={DEVICE}
      templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com"
      getIdToken={() => 'fake-id-token'}
      accountKey="sub-0001"
      fetchImpl={vi.fn() as unknown as typeof fetch}
      now={() => NOW}
      newId={() => 'id-1'}
      onRelayCall={() => undefined}
      onClose={o.onClose ?? (() => undefined)}
    />,
  );

afterEach(() => {
  cleanup();
  hook.unreadable = false;
  hook.flush.mockReset();
  hook.flush.mockImplementation(async () => true);
  hook.edit.mockReset();
});

describe('MatterWorkspace: a draft it cannot read', () => {
  it('shows a plain message, no form, and changes nothing', async () => {
    hook.unreadable = true;
    const { store } = fakeStore([record({ id: 'd1' }, { kind: 'matter', version: 2 })]);
    mount({ store });
    await screen.findByRole('alert');
    // The body tells the workspace above it that there is no form, so one more turn settles the tab list.
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByRole('alert').textContent).toMatch(/cannot read/);
    expect(screen.queryByLabelText('Bare facts')).toBeNull();
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    expect(hook.edit).not.toHaveBeenCalled();
    expect(store.replaceIf).not.toHaveBeenCalled();
    expect(store.put).not.toHaveBeenCalled();
  });
});

describe('MatterWorkspace: Close and the flush', () => {
  it('stays open with a plain message when the flush answers false, and closes on the second choice', async () => {
    hook.flush.mockImplementation(async () => false);
    const { store } = fakeStore([record({ id: 'd1' }, {})]);
    const onClose = vi.fn();
    mount({ store, onClose });
    await screen.findByRole('button', { name: 'Back to drafts' });

    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    await screen.findByText(/not saved/i);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();

    // Trying again with a flush that works closes the workspace.
    hook.flush.mockImplementation(async () => true);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('button', { name: 'Back to drafts' });
    expect(onClose).toHaveBeenCalledTimes(1);

    // The other choice closes without saving.
    onClose.mockClear();
    hook.flush.mockImplementation(async () => false);
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    await screen.findByText(/not saved/i);
    fireEvent.click(screen.getByRole('button', { name: 'Close without saving the last change' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
