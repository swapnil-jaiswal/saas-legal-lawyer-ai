// Automatic Drive saving after local changes: every successful write through the account's store marks the sync
// session, the run's own raw store does not, and only a redirect session with the grant marks at all.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useDrafts } from './useDrafts';
import { DEVICE, NOW, fakeStartSync, fakeStore, record } from './appFakes';

const openHook = (autoConnectDrive: boolean) => {
  const store = fakeStore([record({})]);
  const sync = fakeStartSync();
  const openStore = async () => store.store;
  const deviceIdFor = () => DEVICE;
  const now = () => NOW;
  const newId = () => 'new-1';
  const hook = renderHook(() =>
    useDrafts({
      accountKey: 'sub-0001',
      email: 'advocate@example.com',
      openStore,
      deviceIdFor,
      startSync: sync.startSync,
      now,
      newId,
      autoConnectDrive,
    }),
  );
  return { hook, store, sync };
};

describe('useDrafts marks the sync session after every successful local write', () => {
  it('marks on create, update and delete, and never for the store the sync run holds', async () => {
    const { hook, sync } = openHook(true);
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    const note = sync.last().session.noteLocalChange;

    await act(() => hook.result.current.createDraft({ title: 'Invented plea', paperSize: 'A4' }));
    expect(note).toHaveBeenCalledTimes(1);

    await act(() => hook.result.current.updateMeta('d1', { status: 'ready' }));
    expect(note).toHaveBeenCalledTimes(2);

    await act(() => hook.result.current.removeDraft('d1'));
    expect(note).toHaveBeenCalledTimes(3);

    // The sync session got the raw store: its own writes never mark a change, so there is no loop.
    const raw = sync.last().opts.store;
    expect(raw).not.toBe(hook.result.current.account?.store);
    await act(async () => {
      await raw.put(record({ id: 'sync-made' }, {}));
    });
    expect(note).toHaveBeenCalledTimes(3);

    // A refused write marks nothing either.
    const current = hook.result.current.account?.store;
    if (current === undefined) throw new Error('no account was opened');
    await expect(current.replaceIf('missing', null, record({ id: 'x' }))).resolves.toBe(true);
    expect(note).toHaveBeenCalledTimes(4);
    await expect(current.put(record({}, {}))).rejects.toThrow();
    expect(note).toHaveBeenCalledTimes(4);
  });

  it('marks nothing in button mode or without the Drive grant', async () => {
    const { hook, sync } = openHook(false);
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    const note = sync.last().session.noteLocalChange;

    await act(() => hook.result.current.createDraft({ title: 'Invented plea', paperSize: 'A4' }));
    expect(note).not.toHaveBeenCalled();
  });

  it('stops the session on a confirmed Disconnect, says device only and marks nothing after', async () => {
    const { hook, sync } = openHook(true);
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    const note = sync.last().session.noteLocalChange;

    await act(async () => {
      hook.result.current.driveDisconnected();
    });
    expect(sync.last().session.stop).toHaveBeenCalled();
    expect(hook.result.current.sync).toMatchObject({ state: 'not_connected', lastSyncedAt: null });

    await act(() => hook.result.current.createDraft({ title: 'Invented later plea', paperSize: 'A4' }));
    expect(note).not.toHaveBeenCalled();
  });
});
