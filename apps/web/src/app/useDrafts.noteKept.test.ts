// A note that the device would not store stays on screen to be copied. Made-up names only.
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDrafts } from './useDrafts';
import { DEVICE, NOW, fakeStartSync, fakeStore, record } from './appFakes';

afterEach(cleanup);

const deviceIdFor = () => DEVICE;
const now = () => NOW;
const newId = () => 'new-1';

describe('useDrafts, a note on a full disk', () => {
  it('keeps the typed note to be copied, also after another field is changed', async () => {
    const { store } = fakeStore([record({ id: 'd1' }, {}), record({ id: 'd2' }, {})]);
    const full = vi.fn(async (): Promise<boolean> => { throw new DOMException('full', 'QuotaExceededError'); });
    const working = store.replaceIf;
    store.replaceIf = full;
    const openStore = async () => store;
    const { startSync } = fakeStartSync();
    const hook = renderHook(() =>
      useDrafts({ accountKey: 'sub-0001', email: 'advocate@example.com', openStore, deviceIdFor, startSync, now, newId }),
    );
    await waitFor(() => expect(hook.result.current.drafts).toHaveLength(2));
    const note = 'अगली तारीख पर जवाब दाखिल करना है';
    expect(await act(() => hook.result.current.updateMeta('d1', { orderNote: note }))).toBe(false);
    expect(hook.result.current.unsaved).toEqual({ label: 'Note', text: note });

    store.replaceIf = working;
    expect(await act(() => hook.result.current.updateMeta('d1', { urgent: true }))).toBe(true);
    expect(await act(() => hook.result.current.updateMeta('d2', { orderNote: 'Another draft' }))).toBe(true);
    expect(hook.result.current.unsaved).toEqual({ label: 'Note', text: note });

    expect(await act(() => hook.result.current.updateMeta('d1', { orderNote: note }))).toBe(true);
    expect(hook.result.current.unsaved).toBeNull();
  });
});
