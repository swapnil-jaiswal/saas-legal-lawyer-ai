// The could-not-be-read line for the draft list. What the code should do: a read that works clears that line and
// only that line; any other notice stays; a read for an account that is no longer open sets no notice.
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useDrafts } from './useDrafts';
import { DEVICE, NOW, fakeStartSync, fakeStore, record } from './appFakes';

afterEach(cleanup);

const LIST_UNREADABLE = 'The drafts on this device could not be read. Try again.';
const DRAFT_DELETED_ELSEWHERE = 'This draft was deleted in another tab or on another device. Your change was not saved.';

const deviceIdFor = () => DEVICE;
const now = () => NOW;

describe('useDrafts and the could-not-be-read line', () => {
  it('a read that works after a failed one removes the could-not-be-read line and shows the drafts', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, { text: 'body' })]);
    // The first read, the one the account opens with, fails; the next read works.
    store.list.mockRejectedValueOnce(new Error('unreadable'));
    const openStore = async () => store;
    const startSync = fakeStartSync().startSync;
    const newId = () => 'new-1';

    const hook = renderHook(() =>
      useDrafts({ accountKey: 'sub-0001', email: 'advocate@example.com', openStore, deviceIdFor, startSync, now, newId }),
    );
    await waitFor(() => expect(hook.result.current.notice).toBe(LIST_UNREADABLE));

    await act(() => hook.result.current.reload());

    expect(hook.result.current.drafts?.map((d) => d.id)).toEqual(['d1']);
    expect(hook.result.current.notice).toBeNull();
  });

  it('a read that works keeps another notice that is on screen', async () => {
    const shared = fakeStore([record({ id: 'd1', versions: { [DEVICE]: 1 } }, { text: 'body' })]);
    const openStore = async () => shared.store;
    const startA = fakeStartSync();
    const startB = fakeStartSync();
    let seq = 0;
    const newId = () => `new-${++seq}`;

    const tabA = renderHook(() =>
      useDrafts({ accountKey: 'sub-0001', email: 'advocate@example.com', openStore, deviceIdFor, startSync: startA.startSync, now, newId }),
    );
    const tabB = renderHook(() =>
      useDrafts({ accountKey: 'sub-0001', email: 'advocate@example.com', openStore, deviceIdFor, startSync: startB.startSync, now, newId }),
    );
    await waitFor(() => expect(tabA.result.current.drafts).not.toBeNull());
    await waitFor(() => expect(tabB.result.current.drafts).not.toBeNull());

    // Tab B deletes the draft; tab A's change then meets the tombstone and says so.
    await act(() => tabB.result.current.removeDraft('d1'));
    await act(() => tabA.result.current.updateMeta('d1', { status: 'ready' }));
    expect(tabA.result.current.notice).toBe(DRAFT_DELETED_ELSEWHERE);

    await act(() => tabA.result.current.reload());

    expect(tabA.result.current.drafts?.[0]?.deleted).toBe(true);
    expect(tabA.result.current.notice).toBe(DRAFT_DELETED_ELSEWHERE);
  });

  it('a failed read for an account that is no longer open sets no notice', async () => {
    const storeA = fakeStore([record({ id: 'a1' }, { text: 'a' })]);
    const storeB = fakeStore([record({ id: 'b1' }, { text: 'b' })]);
    const openStore = async (key: string) => (key === 'sub-0001' ? storeA.store : storeB.store);
    const startSync = fakeStartSync().startSync;
    const newId = () => 'new-1';

    const hook = renderHook(
      ({ accountKey }: { accountKey: string }) =>
        useDrafts({ accountKey, email: 'advocate@example.com', openStore, deviceIdFor, startSync, now, newId }),
      { initialProps: { accountKey: 'sub-0001' } },
    );
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());

    // A read for account A is still pending when the advocate moves to account B.
    let failRead: (reason: Error) => void = () => undefined;
    storeA.store.list.mockImplementationOnce(
      () => new Promise<never>((_resolve, reject) => {
        failRead = reject;
      }),
    );
    const pending = hook.result.current.reload();
    hook.rerender({ accountKey: 'sub-0002' });
    await waitFor(() => expect(hook.result.current.drafts?.map((d) => d.id)).toEqual(['b1']));

    await act(async () => {
      failRead(new Error('unreadable'));
      await pending;
    });

    expect(hook.result.current.notice).toBeNull();
    expect(hook.result.current.drafts?.map((d) => d.id)).toEqual(['b1']);
  });
});
