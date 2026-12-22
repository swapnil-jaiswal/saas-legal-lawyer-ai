// Deleting the open draft right after typing in it. The tab's own save is written first and the delete is checked
// against that save, so the typed words are not refused as a change. A change by another tab of this browser (same
// device id) or by another device still refuses the delete, and a flush that fails keeps the old check.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useDrafts } from './useDrafts';
import { DEVICE, NOW, fakeStartSync, fakeStore, record } from './appFakes';

const OTHER_DEVICE = 'device-test-2';
const DRAFT_CHANGED = 'This draft changed after you opened it. Look at the new version, then delete again.';

// Built once, outside the hook, so the options are the same on every render. The list is read while the row holds
// `listVersions`; then the row moves to `rowVersions`, as a save made after the list was read would move it.
const openHook = async (opts: {
  rowVersions: Record<string, number>;
  listVersions?: Record<string, number>;
  flush?: () => Promise<boolean>;
  own?: () => { id: string; versions: Record<string, number> } | null;
}) => {
  const shared = fakeStore([
    record({ id: 'd1', versions: opts.listVersions ?? opts.rowVersions }, { text: 'typed' }),
    record({ id: 'd2', versions: { [DEVICE]: 1 } }, { text: 'other' }),
  ]);
  const sync = fakeStartSync();
  const openStore = async () => shared.store;
  const deviceIdFor = () => DEVICE;
  const now = () => NOW;
  let seq = 0;
  const newId = () => `new-${++seq}`;
  const hook = renderHook(() =>
    useDrafts({
      accountKey: 'sub-0001',
      email: 'advocate@example.com',
      openStore,
      deviceIdFor,
      startSync: sync.startSync,
      now,
      newId,
      ...(opts.flush === undefined ? {} : { flushOpenDraft: opts.flush }),
      ...(opts.own === undefined ? {} : { ownSavedOpenDraft: opts.own }),
    }),
  );
  await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
  const row = shared.rows.get('d1');
  if (row === undefined) throw new Error('no row d1');
  shared.rows.set('d1', { ...row, meta: { ...row.meta, versions: opts.rowVersions } });
  act(() => hook.result.current.open('d1'));
  return { shared, hook };
};

describe('removeDraft on the open draft (scan3f)', () => {
  it('deletes a draft typed in and saved by this tab on the first press', async () => {
    // The store holds this tab's save (version 2); the list still holds the version it was read with (1).
    const flush = vi.fn(async () => true);
    const own = vi.fn(() => ({ id: 'd1', versions: { [DEVICE]: 2 } }));
    const { shared, hook } = await openHook({ rowVersions: { [DEVICE]: 2 }, listVersions: { [DEVICE]: 1 }, flush, own });

    await act(() => hook.result.current.removeDraft('d1'));

    expect(flush).toHaveBeenCalledTimes(1);
    expect(shared.rows.get('d1')?.meta.deleted).toBe(true);
    expect(hook.result.current.notice).toBeNull();
    expect(hook.result.current.openId).toBeNull();
  });

  it('refuses when another tab of this browser saved after this tab (same device id)', async () => {
    // This tab saved version 2; the other tab then saved version 3 under the same device id.
    const flush = vi.fn(async () => true);
    const own = vi.fn(() => ({ id: 'd1', versions: { [DEVICE]: 2 } }));
    const { shared, hook } = await openHook({ rowVersions: { [DEVICE]: 3 }, listVersions: { [DEVICE]: 2 }, flush, own });

    await act(() => hook.result.current.removeDraft('d1'));

    expect(shared.rows.get('d1')?.meta.deleted).toBe(false);
    expect(hook.result.current.notice).toBe(DRAFT_CHANGED);
  });

  it('refuses when another device saved after this tab', async () => {
    const flush = vi.fn(async () => true);
    const own = vi.fn(() => ({ id: 'd1', versions: { [DEVICE]: 2 } }));
    const { shared, hook } = await openHook({ rowVersions: { [DEVICE]: 2, [OTHER_DEVICE]: 1 },
      listVersions: { [DEVICE]: 2 }, flush, own });

    await act(() => hook.result.current.removeDraft('d1'));

    expect(shared.rows.get('d1')?.meta.deleted).toBe(false);
    expect(hook.result.current.notice).toBe(DRAFT_CHANGED);
  });

  it.each([
    ['another device', { [DEVICE]: 2, [OTHER_DEVICE]: 1 }],
    ['another tab of this browser, or a paper size kept here', { [DEVICE]: 3 }],
  ])('deletes on the second press, once the newer version of %s is shown', async (_label, rowVersions) => {
    const flush = vi.fn(async () => true);
    const own = vi.fn(() => ({ id: 'd1', versions: { [DEVICE]: 2 } }));
    const { shared, hook } = await openHook({ rowVersions, listVersions: { [DEVICE]: 1 }, flush, own });

    await act(() => hook.result.current.removeDraft('d1'));
    expect(shared.rows.get('d1')?.meta.deleted).toBe(false);

    await act(() => hook.result.current.removeDraft('d1'));
    expect(shared.rows.get('d1')?.meta.deleted).toBe(true);
    expect(hook.result.current.notice).toBeNull();
  });

  it('deletes a draft that is not open as before, without a flush', async () => {
    const flush = vi.fn(async () => true);
    const own = vi.fn(() => ({ id: 'd2', versions: { [DEVICE]: 9 } }));
    const { shared, hook } = await openHook({ rowVersions: { [DEVICE]: 1 }, flush, own });

    await act(() => hook.result.current.removeDraft('d2'));

    expect(flush).not.toHaveBeenCalled();
    expect(shared.rows.get('d2')?.meta.deleted).toBe(true);
    expect(hook.result.current.notice).toBeNull();
  });

  it.each([
    ['answers false', async () => false],
    ['rejects', async () => { throw new Error('store is down'); }],
  ])('keeps the old check when the flush %s: a change by another device is refused', async (_label, flush) => {
    const own = vi.fn(() => ({ id: 'd1', versions: { [DEVICE]: 2 } }));
    const { shared, hook } = await openHook({ rowVersions: { [DEVICE]: 2, [OTHER_DEVICE]: 1 },
      listVersions: { [DEVICE]: 1 }, flush, own });

    await act(() => hook.result.current.removeDraft('d1'));

    expect(own).not.toHaveBeenCalled();
    expect(shared.rows.get('d1')?.meta.deleted).toBe(false);
    expect(hook.result.current.notice).toBe(DRAFT_CHANGED);
  });
});
