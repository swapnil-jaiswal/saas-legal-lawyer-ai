// Another tab of one browser on the same account sees a draft created, changed or deleted here when the tab wakes.
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { useDrafts } from './useDrafts';
import { DEVICE, NOW, fakeStartSync, fakeStore, record } from './appFakes';

const CHANGED_KEY = 'arzi.drafts-changed:sub-0001';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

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
    useDrafts({ accountKey: 'sub-0001', email: 'advocate@example.com', openStore, deviceIdFor,
      startSync: startA.startSync, now, newId }),
  );
  const tabB = renderHook(() =>
    useDrafts({ accountKey: 'sub-0001', email: 'advocate@example.com', openStore, deviceIdFor,
      startSync: startB.startSync, now, newId }),
  );
  return { shared, tabA, tabB };
};

const ready = async (tab: { result: { current: { drafts: unknown } } }) => {
  await waitFor(() => expect(tab.result.current.drafts).not.toBeNull());
};

const tellOtherTab = (): void => {
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key: CHANGED_KEY, newValue: '1' }));
  });
};

describe('two tabs: a change in one reaches the list in the other', () => {
  it('shows a new draft created in the other tab', async () => {
    const { tabA, tabB } = openTwoTabs([record({ id: 'd1', versions: { [DEVICE]: 1 } }, { text: 'base' })]);
    await ready(tabA);
    await ready(tabB);

    await act(() => tabA.result.current.createDraft({ title: 'Invented second plea', paperSize: 'A4' }));
    expect(window.localStorage.getItem(CHANGED_KEY)).not.toBeNull();
    tellOtherTab();

    await waitFor(() => expect(tabB.result.current.drafts?.some((row) => row.id === 'new-1')).toBe(true));
  });

  it('shows a date changed in the other tab', async () => {
    const { tabA, tabB } = openTwoTabs([
      record({ id: 'd1', dueDate: null, versions: { [DEVICE]: 1 } }, { text: 'base' }),
    ]);
    await ready(tabA);
    await ready(tabB);

    await act(() => tabA.result.current.updateMeta('d1', { dueDate: '2027-01-05' }));
    tellOtherTab();

    await waitFor(() => expect(tabB.result.current.drafts?.find((row) => row.id === 'd1')?.dueDate)
      .toBe('2027-01-05'));
  });

  it('shows a delete made in the other tab', async () => {
    const { tabA, tabB } = openTwoTabs([record({ id: 'd1', versions: { [DEVICE]: 1 } }, { text: 'base' })]);
    await ready(tabA);
    await ready(tabB);

    await act(() => tabA.result.current.removeDraft('d1'));
    tellOtherTab();

    await waitFor(() => expect(tabB.result.current.drafts?.find((row) => row.id === 'd1')?.deleted).toBe(true));
  });
});
