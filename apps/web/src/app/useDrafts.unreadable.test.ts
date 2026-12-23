// The hook reads the stored drafts that cannot be read along with the list, through the account's store. A store that
// cannot say gives none, one that fails to gives null and the list still loads. Made-up names only.
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDrafts } from './useDrafts';
import { DEVICE, NOW, fakeStartSync, fakeStore, record } from './appFakes';

afterEach(cleanup);

const deviceIdFor = () => DEVICE;
const now = () => NOW;
const newId = () => 'new-1';
const DAMAGED = { key: 'unreadable:x', title: null, updatedAt: null, record: {} };

describe('useDrafts and the drafts that cannot be read', () => {
  it('answers the records the store gives and the list is still there', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, { text: 'body' })]);
    Object.assign(store, { unreadable: vi.fn(async () => [DAMAGED]) });
    const openStore = async () => store;
    const { startSync } = fakeStartSync();

    const hook = renderHook(() =>
      useDrafts({ accountKey: 'sub-0001', email: 'advocate@example.com', openStore, deviceIdFor, startSync, now, newId }),
    );
    await waitFor(() => expect(hook.result.current.drafts?.map((d) => d.id)).toEqual(['d1']));
    expect(hook.result.current.damaged).toEqual([DAMAGED]);
  });

  it('is empty when the store has no such method', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, { text: 'body' })]);
    const openStore = async () => store;
    const { startSync } = fakeStartSync();

    const hook = renderHook(() =>
      useDrafts({ accountKey: 'sub-0002', email: 'advocate@example.com', openStore, deviceIdFor, startSync, now, newId }),
    );
    await waitFor(() => expect(hook.result.current.drafts?.map((d) => d.id)).toEqual(['d1']));
    expect(hook.result.current.damaged).toEqual([]);
  });

  it('is null, never none, when the read fails and the list still loads', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, { text: 'body' })]);
    Object.assign(store, { unreadable: vi.fn(async () => { throw new Error('count failed'); }) });
    const openStore = async () => store;
    const { startSync } = fakeStartSync();

    const hook = renderHook(() =>
      useDrafts({ accountKey: 'sub-0003', email: 'advocate@example.com', openStore, deviceIdFor, startSync, now, newId }),
    );
    await waitFor(() => expect(hook.result.current.drafts?.map((d) => d.id)).toEqual(['d1']));
    expect(hook.result.current.damaged).toBeNull();
    expect(hook.result.current.notice).toBeNull();
  });

  it('reaches the account store used by the screen, so the backup can read it too', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, { text: 'body' })]);
    const unreadable = vi.fn(async () => [DAMAGED]);
    Object.assign(store, { unreadable });
    const openStore = async () => store;
    const { startSync } = fakeStartSync();

    const hook = renderHook(() =>
      useDrafts({ accountKey: 'sub-0004', email: 'advocate@example.com', openStore, deviceIdFor, startSync, now, newId }),
    );
    await waitFor(() => expect(hook.result.current.account).not.toBeNull());
    const counted = await act(async () => hook.result.current.account?.store.unreadable?.());
    expect(counted).toEqual([DAMAGED]);
    expect(unreadable).toHaveBeenCalled();
  });
});
