// A meta change made for an account that is no longer open is refused and never touches the next account's draft
// or screen. Made-up names and text only.
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { useDrafts } from './useDrafts';
import { DEVICE, NOW, fakeStartSync, fakeStore, record } from './appFakes';

afterEach(cleanup);

const { startSync } = fakeStartSync();
const deviceIdFor = () => DEVICE;
const now = () => NOW;
const newId = () => 'new-1';

const setup = (bHasDraft: boolean) => {
  const a = fakeStore([record({ id: 'd1', orderNote: '' })]);
  const gates: (() => void)[] = [];
  const write = a.store.replaceIf;
  a.store.replaceIf = vi.fn((id: string, expected: Record<string, number> | null, next: DraftRecord) =>
    new Promise<boolean>((resolve) => { gates.push(() => resolve(write(id, expected, next))); }));
  const b = fakeStore(bHasDraft ? [record({ id: 'd1', orderNote: 'B note' })] : []);
  const openStore = async (key: string) => (key === 'sub-A' ? a.store : b.store);
  const hook = renderHook(({ accountKey }: { accountKey: string }) =>
    useDrafts({ accountKey, email: 'advocate@example.com', openStore, deviceIdFor, startSync, now, newId }),
  { initialProps: { accountKey: 'sub-A' } });
  return { hook, a, b, gates };
};

describe('useDrafts.updateMeta across an account change', () => {
  it('writes a change made before the account render reaches the open account', async () => {
    const a = fakeStore([record({ id: 'd1', orderNote: '' })]);
    const sync = fakeStartSync();
    let beforeAccount: ReturnType<typeof useDrafts>['updateMeta'] | null = null;
    let saved: Promise<boolean> | null = null;
    const startSync = vi.fn((opts: Parameters<typeof sync.startSync>[0]) => {
      saved = beforeAccount!('d1', { orderNote: 'made-up note' });
      return sync.startSync(opts);
    });
    const openStore = async () => a.store;
    const hook = renderHook(() => useDrafts({ accountKey: 'sub-A', email: 'advocate@example.com', openStore, deviceIdFor, startSync, now, newId }));
    beforeAccount = hook.result.current.updateMeta;
    let ok = false;
    await act(async () => {
      await waitFor(() => expect(saved).not.toBeNull());
      ok = await saved!;
    });
    expect(ok).toBe(true);
    expect(a.rows.get('d1')?.meta.orderNote).toBe('made-up note');
  });

  it('refuses a pending change of the closed account and leaves the next account draft alone', async () => {
    const { hook, b, gates } = setup(true);
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());

    const oldUpdate = hook.result.current.updateMeta;
    let first!: Promise<boolean>;
    act(() => { first = oldUpdate('d1', { orderNote: 's' }); });
    await waitFor(() => expect(gates).toHaveLength(1));

    hook.rerender({ accountKey: 'sub-B' });
    await waitFor(() => expect(hook.result.current.account?.generation).toBe(2));
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());

    let late!: boolean;
    await act(async () => { late = await oldUpdate('d1', { orderNote: 'secret A' }); });
    expect(late).toBe(false);
    expect(b.rows.get('d1')?.meta.orderNote).toBe('B note');
    expect(hook.result.current.unsaved).toBeNull();
    expect(hook.result.current.notice).toBeNull();

    // The write already in flight when A closed still does not reach B's draft or screen.
    let settled!: boolean;
    await act(async () => {
      gates[0]!();
      settled = await first;
    });
    expect(settled).toBe(false);
    expect(b.rows.get('d1')?.meta.orderNote).toBe('B note');
    expect(hook.result.current.unsaved).toBeNull();
    expect(hook.result.current.notice).toBeNull();
  });

  it('refuses a pending change of the closed account when the next account has no such draft', async () => {
    const { hook, b, gates } = setup(false);
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());

    const oldUpdate = hook.result.current.updateMeta;
    let first!: Promise<boolean>;
    act(() => { first = oldUpdate('d1', { orderNote: 's' }); });
    await waitFor(() => expect(gates).toHaveLength(1));

    hook.rerender({ accountKey: 'sub-B' });
    await waitFor(() => expect(hook.result.current.account?.generation).toBe(2));
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());

    let late!: boolean;
    await act(async () => { late = await oldUpdate('d1', { orderNote: 'secret A' }); });
    expect(late).toBe(false);
    expect(b.rows.has('d1')).toBe(false);
    expect(hook.result.current.unsaved).toBeNull();
    expect(hook.result.current.notice).toBeNull();

    let settled!: boolean;
    await act(async () => {
      gates[0]!();
      settled = await first;
    });
    expect(settled).toBe(false);
    expect(b.rows.has('d1')).toBe(false);
    expect(hook.result.current.unsaved).toBeNull();
    expect(hook.result.current.notice).toBeNull();
  });
});
