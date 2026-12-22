// Close without saving: a change still waiting to be saved is dropped, so no retry, flush or unmount write stores it.
// An ordinary close still writes the last change, a failed save with the workspace open still retries, and after an
// unmount a failed save starts no retry. Waits are held with fake timers or short real waits, never with mocks of time.
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { emptyMatter } from '@arzi/core/matterOps';
import type { DraftStore } from '../contract';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { useMatterAutosave } from './useMatterAutosave';

const body = (over: Record<string, unknown> = {}): Record<string, unknown> => ({ ...emptyMatter(), ...over });
const matterOf = (over: Record<string, unknown> = {}) => ({ ...emptyMatter(), ...over });
const initial = (): DraftRecord => record({}, body());

const NOW_FN = () => NOW;
const NEW_ID = () => 'copy-1';
const RETRY_MS = 2000;
const Strict = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>;

const mount = (store: DraftStore, opening: DraftRecord, extra: { retryMs?: number; strict?: boolean } = {}) =>
  renderHook(() => useMatterAutosave({
    store,
    deviceId: DEVICE,
    draftId: 'd1',
    initial: opening,
    now: NOW_FN,
    newId: NEW_ID,
    retryMs: extra.retryMs,
  }), extra.strict ? { wrapper: Strict } : undefined);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('close without saving drops the unsaved change', () => {
  it('stores nothing after a failed save, even when the store works again after the retry time', async () => {
    vi.useFakeTimers();
    const fake = fakeStore([initial()]);
    fake.store.replaceIf.mockRejectedValueOnce(new Error('the store refused'));
    const h = mount(fake.store, fake.rows.get('d1') as DraftRecord, { retryMs: RETRY_MS });

    act(() => h.result.current.edit(matterOf({ bareFacts: 'the last change' })));
    await act(async () => {
      await h.result.current.flush();
    });
    // The failed save has set a retry timer. Close without saving drops the change and then unmounts.
    act(() => h.result.current.dropPending());
    h.unmount();
    // The store works again and the retry time passes: the dropped change is still not written.
    await act(async () => {
      vi.advanceTimersByTime(RETRY_MS * 10);
    });
    expect(fake.store.replaceIf).toHaveBeenCalledTimes(1);
    expect((fake.rows.get('d1') as DraftRecord).body).toEqual(body());
  });

  it('a change typed after the drop is saved as usual', async () => {
    const fake = fakeStore([initial()]);
    const h = mount(fake.store, fake.rows.get('d1') as DraftRecord);

    act(() => h.result.current.edit(matterOf({ bareFacts: 'dropped words' })));
    act(() => h.result.current.dropPending());
    act(() => h.result.current.edit(matterOf({ bareFacts: 'kept words' })));
    expect(await h.result.current.flush()).toBe(true);
    expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('kept words');
  });
});

describe('the ordinary close and retries are unchanged', () => {
  it('an ordinary close still writes the last change', async () => {
    const fake = fakeStore([initial()]);
    const h = mount(fake.store, fake.rows.get('d1') as DraftRecord);

    act(() => h.result.current.edit(matterOf({ bareFacts: 'typed just now' })));
    h.unmount();
    await waitFor(() => expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('typed just now'));
  });

  it('a failed save with the workspace open still retries, under strict mode mounts', async () => {
    const fake = fakeStore([initial()]);
    fake.store.replaceIf.mockRejectedValueOnce(new Error('the store refused'));
    const h = mount(fake.store, fake.rows.get('d1') as DraftRecord, { retryMs: 5, strict: true });

    act(() => h.result.current.edit(matterOf({ bareFacts: 'retried in strict mode' })));
    expect(await h.result.current.flush()).toBe(false);
    await waitFor(() => expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('retried in strict mode'),
      { timeout: 1000 });
  });

  it('after an ordinary unmount with a failing store, a bounded retry stores the words once the store recovers', async () => {
    // Decision: an unmount does not mean the words may be dropped. Only "close without saving" drops them. A failed
    // write after an unmount (sign-out, account switch, forced session expiry) retries a bounded number of times.
    const fake = fakeStore([initial()]);
    fake.store.replaceIf
      .mockRejectedValueOnce(new Error('the store refused'))
      .mockRejectedValueOnce(new Error('the store refused'));
    const h = mount(fake.store, fake.rows.get('d1') as DraftRecord, { retryMs: 20 });

    act(() => h.result.current.edit(matterOf({ bareFacts: 'still typed' })));
    expect(await h.result.current.flush()).toBe(false);
    // The unmount flush fails too, and the store works again after it: the bounded retry writes the words.
    h.unmount();
    await waitFor(() => expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('still typed'),
      { timeout: 1000 });
    expect(fake.store.replaceIf).toHaveBeenCalledTimes(3);
  });
});
