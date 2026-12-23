// Stopping the show of a damaged draft moves only the record whose file was saved: a key that has come to hold another
// record is left alone. Made-up names only.
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDrafts } from './useDrafts';
import { DEVICE, NOW, fakeStartSync, fakeStore, record } from './appFakes';

afterEach(cleanup);

const deviceIdFor = () => DEVICE;
const now = () => NOW;
const newId = () => 'new-1';
const damaged = (words: string) => ({ key: 'unreadable:x', title: null, updatedAt: null, record: { body: { words } } });

describe('useDrafts keepDamaged', () => {
  it('moves the record that was saved and not another one now under its key', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, { text: 'body' })]);
    const markUnreadableKept = vi.fn(async () => true);
    Object.assign(store, { unreadable: vi.fn(async () => [damaged('now')]), markUnreadableKept });
    const openStore = async () => store;
    const { startSync } = fakeStartSync();
    const hook = renderHook(() =>
      useDrafts({ accountKey: 'sub-0001', email: 'advocate@example.com', openStore, deviceIdFor, startSync, now, newId }),
    );
    await waitFor(() => expect(hook.result.current.damaged).toHaveLength(1));
    expect(await act(() => hook.result.current.keepDamaged(damaged('before')))).toBe(false);
    expect(markUnreadableKept).not.toHaveBeenCalled();
    expect(await act(() => hook.result.current.keepDamaged(damaged('now')))).toBe(true);
    expect(markUnreadableKept).toHaveBeenCalledWith('unreadable:x');
  });
});
