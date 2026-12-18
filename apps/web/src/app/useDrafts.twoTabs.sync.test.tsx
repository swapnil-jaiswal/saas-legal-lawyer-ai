// Two tabs of one browser saving the same draft through useDrafts. The two hooks share one in-memory
// DraftStore (the same account's database), each holding its own loaded list of metas, as two real tabs do.
// What the code does: a save against stale versions is refused, the tab re-reads the fresh record and applies
// its own change to it; different fields merge, the same meta field is last-writer-wins, and a stale
// full-record (body) write is refused, never written over the saved one.
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { bumpVersion } from '@arzi/core/drafts';
import type { DraftRecord } from '@arzi/core/types';
import { useDrafts } from './useDrafts';
import { DEVICE, NOW, fakeStartSync, fakeStore, record } from './appFakes';

afterEach(cleanup);

const openTwoTabs = (initial: DraftRecord[]) => {
  const shared = fakeStore(initial);
  const openStore = async () => shared.store;
  const deviceIdFor = () => DEVICE;
  const now = () => NOW;
  const startA = fakeStartSync();
  const startB = fakeStartSync();
  let seq = 0;
  const newId = () => `new-${++seq}`;

  const tabA = renderHook(() =>
    useDrafts({
      accountKey: 'sub-0001',
      email: 'advocate@example.com',
      openStore,
      deviceIdFor,
      startSync: startA.startSync,
      now,
      newId,
    }),
  );
  const tabB = renderHook(() =>
    useDrafts({
      accountKey: 'sub-0001',
      email: 'advocate@example.com',
      openStore,
      deviceIdFor,
      startSync: startB.startSync,
      now,
      newId,
    }),
  );
  return { shared, tabA, tabB };
};

const ready = async (tab: { result: { current: { drafts: unknown } } }) => {
  await waitFor(() => expect(tab.result.current.drafts).not.toBeNull());
};

describe('two tabs saving the same draft (useDrafts)', () => {
  it('keeps both changes when the tabs edit different fields of one draft', async () => {
    const { shared, tabA, tabB } = openTwoTabs([record({ id: 'd1', versions: { [DEVICE]: 1 } }, { text: 'base' })]);
    await ready(tabA);
    await ready(tabB);

    await act(() => tabA.result.current.updateMeta('d1', { status: 'ready' }));
    // Tab B still holds the versions it loaded before A's save: its write is refused, re-read and re-applied.
    await act(() => tabB.result.current.updateMeta('d1', { urgent: true }));

    const stored = shared.rows.get('d1');
    expect(stored?.meta.status).toBe('ready');
    expect(stored?.meta.urgent).toBe(true);
    expect(stored?.meta.versions[DEVICE]).toBe(3);
    expect(tabA.result.current.notice).toBeNull();
    expect(tabB.result.current.notice).toBeNull();
    expect(shared.rows.size).toBe(1);
    expect(tabB.result.current.drafts?.[0]).toMatchObject({ status: 'ready', urgent: true });
    await act(() => tabA.result.current.reload());
    expect(tabA.result.current.drafts?.[0]).toMatchObject({ status: 'ready', urgent: true });
  });

  it('on the same field (status) the last writer wins, with one record and no conflict copy', async () => {
    const { shared, tabA, tabB } = openTwoTabs([
      record({ id: 'd1', status: 'in_progress', versions: { [DEVICE]: 1 } }, { text: 'base' }),
    ]);
    await ready(tabA);
    await ready(tabB);

    await act(() => tabA.result.current.updateMeta('d1', { status: 'ready' }));
    // Tab B saved against the versions from before A's change: the code refuses it, re-reads the fresh
    // record and writes its own status on top. There is no conflict copy for a meta field.
    await act(() => tabB.result.current.updateMeta('d1', { status: 'filed' }));

    expect(shared.rows.size).toBe(1);
    expect(shared.rows.get('d1')?.meta.status).toBe('filed');
    expect(shared.rows.get('d1')?.meta.versions[DEVICE]).toBe(3);
    // Tab A's own list is refreshed on its next reload and then shows the last writer's status.
    await act(() => tabA.result.current.reload());
    expect(tabA.result.current.drafts?.[0]?.status).toBe('filed');
    expect(tabB.result.current.drafts?.[0]?.status).toBe('filed');
  });

  it('refuses a second tab body write made against stale versions; it never overwrites the saved body', async () => {
    const base = record({ id: 'd1', versions: { [DEVICE]: 1 } }, { text: 'saved first' });
    const shared = fakeStore([base]);
    const fromTabA: DraftRecord = {
      ...base,
      meta: bumpVersion({ ...base.meta }, DEVICE, NOW),
      body: { text: 'typed in the first tab' },
    };
    const fromTabB: DraftRecord = {
      ...base,
      meta: bumpVersion({ ...base.meta }, DEVICE, NOW),
      body: { text: 'typed in the second tab' },
    };

    // Tab A saved first.
    await expect(shared.store.replaceIf('d1', { [DEVICE]: 1 }, fromTabA)).resolves.toBe(true);
    // Tab B still expects the versions it loaded: refused, nothing written.
    await expect(shared.store.replaceIf('d1', { [DEVICE]: 1 }, fromTabB)).resolves.toBe(false);
    expect(shared.rows.get('d1')?.body).toEqual({ text: 'typed in the first tab' });
    // The refused text is not stored anywhere by the refused write itself: the editor keeps it and stores
    // it as one conflict copy under a new id, so nothing is silently lost.
    expect([...shared.rows.values()].every((r) => JSON.stringify(r.body) !== JSON.stringify(fromTabB.body))).toBe(true);
  });

  it('a change in a tab after the other tab deleted the draft says so and does not bring it back', async () => {
    const { shared, tabA, tabB } = openTwoTabs([
      record({ id: 'd1', title: 'Kept title', versions: { [DEVICE]: 1 } }, { text: 'body' }),
    ]);
    await ready(tabA);
    await ready(tabB);

    await act(() => tabB.result.current.removeDraft('d1'));
    await act(() => tabA.result.current.updateMeta('d1', { status: 'ready' }));

    expect(tabA.result.current.notice).toBe('This draft was deleted in another tab. Your change was not saved.');
    // The list keeps tombstones; no live row for d1 is left.
    expect(tabA.result.current.drafts?.filter((d) => d.id === 'd1' && !d.deleted)).toEqual([]);
    expect(tabA.result.current.drafts?.[0]?.deleted).toBe(true);
    expect(shared.rows.get('d1')?.meta.deleted).toBe(true);
    expect(shared.rows.get('d1')?.meta.status).toBe('in_progress');
  });
});
