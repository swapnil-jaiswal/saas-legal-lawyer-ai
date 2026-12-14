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

  it('marks changes once the Drive permission comes while the same store stays open, and starts the sync session', async () => {
    const store = fakeStore([record({})]);
    const sync = fakeStartSync();
    const openStore = async () => store.store;
    const deviceIdFor = () => DEVICE;
    const now = () => NOW;
    let seq = 0;
    const newId = () => `new-${++seq}`;
    const hook = renderHook(
      ({ autoConnectDrive }: { autoConnectDrive: boolean }) =>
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
      { initialProps: { autoConnectDrive: false } },
    );
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    const note = sync.last().session.noteLocalChange;
    await act(() => hook.result.current.createDraft({ title: 'Invented device-only plea', paperSize: 'A4' }));
    expect(note).not.toHaveBeenCalled();
    expect(sync.last().session.connect).not.toHaveBeenCalled();

    hook.rerender({ autoConnectDrive: true });
    await waitFor(() => expect(sync.last().session.connect).toHaveBeenCalledTimes(1));
    expect(sync.last().session).toBe(sync.started[0]?.session);
    await act(() => hook.result.current.createDraft({ title: 'Invented Drive plea', paperSize: 'A4' }));
    expect(note).toHaveBeenCalledTimes(1);
    hook.rerender({ autoConnectDrive: true });
    await waitFor(() => expect(sync.last().session.connect).toHaveBeenCalledTimes(1));
    expect(sync.last().session.connect).toHaveBeenCalledTimes(1);
  });

  it('never marks another account session when a write of the old account finishes late', async () => {
    const a = fakeStore([record({ id: 'd1' }, { text: 'invented A' })]);
    const b = fakeStore([record({ id: 'd1' }, { text: 'invented B' })]);
    const stores: Record<string, typeof a.store> = { 'sub-0001': a.store, 'sub-0002': b.store };
    const sync = fakeStartSync();
    const openStore = async (key: string) => {
      const store = stores[key];
      if (store === undefined) throw new Error('no invented store');
      return store;
    };
    const deviceIdFor = () => DEVICE;
    const now = () => NOW;
    const newId = () => 'new-1';
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const putA = a.store.put.getMockImplementation();
    a.store.put.mockImplementation(async (r) => {
      await gate;
      await putA?.(r);
    });
    const hook = renderHook(
      ({ accountKey }: { accountKey: string }) =>
        useDrafts({
          accountKey,
          email: 'advocate@example.com',
          openStore,
          deviceIdFor,
          startSync: sync.startSync,
          now,
          newId,
          autoConnectDrive: true,
        }),
      { initialProps: { accountKey: 'sub-0001' } },
    );
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    const noteA = sync.last().session.noteLocalChange;
    const pendingCreate = hook.result.current.createDraft({ title: 'Invented late plea', paperSize: 'A4' });
    await Promise.resolve();
    hook.rerender({ accountKey: 'sub-0002' });
    await waitFor(() => expect(sync.started).toHaveLength(2));
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    const sessionB = sync.last().session;
    const noteB = sessionB.noteLocalChange;
    expect(sessionB).not.toBe(sync.started[0]?.session);
    release();
    await act(async () => { await pendingCreate; });
    expect(noteB).not.toHaveBeenCalled();
    expect(noteA).not.toHaveBeenCalled();
    expect(await a.store.get('new-1')).not.toBeNull();
    expect(await b.store.get('new-1')).toBeNull();
  });
});
