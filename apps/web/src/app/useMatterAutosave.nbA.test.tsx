// NB-A: the bounded unmounted retries stop at the bound, and the last failed try reports the lost change once,
// carrying only the store it was about (never draft text, titles or names).
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { subscribeAutosaveLost, subscribeAutosaveSaved, useMatterAutosave } from './useMatterAutosave';

const body = (over: Record<string, unknown> = {}): Record<string, unknown> => ({ ...emptyMatter(), ...over });
const matterOf = (over: Record<string, unknown> = {}) => ({ ...emptyMatter(), ...over });
const initial = (): DraftRecord => record({}, body());
// Stable across renders, so a re-render does not change flush's identity and run its cleanup mid-test.
const NOW_FN = () => NOW;
const NEW_ID = () => 'copy-1';

const mount = (store: Parameters<typeof useMatterAutosave>[0]['store'], opening: DraftRecord,
  retryMs: number) =>
  renderHook(() => useMatterAutosave({
    store, deviceId: DEVICE, draftId: 'd1', initial: opening, now: NOW_FN, newId: NEW_ID, retryMs,
  }));

afterEach(cleanup);

describe('bounded unmounted retries', () => {
  it('stop at the bound and report the lost change once with the store, draft id and title', async () => {
    const fake = fakeStore([initial()]);
    fake.store.replaceIf.mockRejectedValue(new Error('invented write failure'));
    const seen: unknown[] = [];
    const stop = subscribeAutosaveLost((event) => seen.push(event));
    try {
      const h = mount(fake.store, fake.rows.get('d1') as DraftRecord, 10);
      act(() => h.result.current.edit(matterOf({ bareFacts: 'invented words' })));
      h.unmount();
      await waitFor(() => expect(seen).toEqual([{
        store: fake.store, draftId: 'd1', title: 'Invented bail plea',
      }]), { timeout: 2000 });
      // One flush on unmount and the five bounded retries, and no more after the last one.
      expect(fake.store.replaceIf).toHaveBeenCalledTimes(6);
      await new Promise((resolve) => setTimeout(resolve, 120));
      expect(fake.store.replaceIf).toHaveBeenCalledTimes(6);
      expect(seen).toEqual([{ store: fake.store, draftId: 'd1', title: 'Invented bail plea' }]);
    } finally {
      stop();
    }
  });

  it('reports a stored save with the store and draft id, so an earlier not-saved notice can clear', async () => {
    const fake = fakeStore([initial()]);
    const seen: unknown[] = [];
    const stop = subscribeAutosaveSaved((event) => seen.push(event));
    try {
      const h = mount(fake.store, fake.rows.get('d1') as DraftRecord, 10);
      act(() => h.result.current.edit(matterOf({ bareFacts: 'stored words' })));
      await act(async () => { expect(await h.result.current.flush()).toBe(true); });
      expect(seen).toEqual([{ store: fake.store, draftId: 'd1' }]);
    } finally {
      stop();
    }
  });
});
