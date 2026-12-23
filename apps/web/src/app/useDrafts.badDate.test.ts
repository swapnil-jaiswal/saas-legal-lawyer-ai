// Saving a date the app cannot store is refused: the old value stays and the notice says what a real date is, in
// English and in Hindi. Made-up names only.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import type { DraftRecord } from '@arzi/core/types';
import { useDrafts } from './useDrafts';
import { DEVICE, NOW, fakeStartSync, fakeStore, record } from './appFakes';

const openHook = () => {
  const store = fakeStore([record({ id: 'd1', title: 'Invented plea', dueDate: '2026-12-20' })]);
  const sync = fakeStartSync();
  const openStore = async () => store.store;
  const deviceIdFor = () => DEVICE;
  const now = () => NOW;
  const newId = () => 'new-1';
  const hook = renderHook(() =>
    useDrafts({
      accountKey: 'sub-0001',
      email: 'advocate@example.com',
      openStore,
      deviceIdFor,
      startSync: sync.startSync,
      now,
      newId,
    }),
  );
  return { hook, store };
};

describe('useDrafts refuses a bad date on save', () => {
  it('refuses a five-digit year, keeps the old date and says what a real date is', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());

    let saved = true;
    await act(async () => {
      saved = await hook.result.current.updateMeta('d1', { dueDate: '20266-01-05' as never });
    });

    expect(saved).toBe(false);
    expect(store.rows.get('d1')?.meta.dueDate).toBe('2026-12-20');
    expect(hook.result.current.notice).toBe(translate('en', 'date.not_a_date'));
    expect(translate('hi', 'date.not_a_date')).not.toBe(translate('en', 'date.not_a_date'));
  });

  it('refuses a date before 1000-01-01 too, as the form does, and keeps the old one', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());

    let saved = true;
    await act(async () => {
      saved = await hook.result.current.updateMeta('d1', { dueDate: '0002-12-12' });
    });

    expect(saved).toBe(false);
    expect(store.rows.get('d1')?.meta.dueDate).toBe('2026-12-20');
    expect(hook.result.current.notice).toBe(translate('en', 'date.not_a_date'));
  });

  it('refuses a bad next date too and keeps the old one', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());

    let saved = true;
    await act(async () => {
      saved = await hook.result.current.updateMeta('d1', { nextDate: '2026-02-31' as never, nextDateFrom: 'advocate' });
    });

    expect(saved).toBe(false);
    expect(store.rows.get('d1')?.meta.nextDate).toBeNull();
  });
});

describe('useDrafts queues overlapping date saves', () => {
  it('writes only the latest date after the one in flight on a slow store', async () => {
    // Decision of NB3-D (Fable LOW): date saves per draft are queued, so an earlier send never lands last.
    const base = fakeStore([record({ id: 'd1', title: 'Invented plea', dueDate: '2026-12-20' })]);
    const gates: (() => void)[] = [];
    const write = base.store.replaceIf;
    base.store.replaceIf = vi.fn((id: string, expected: Record<string, number> | null, next: DraftRecord) =>
      new Promise<boolean>((resolve) => {
        gates.push(() => resolve(write(id, expected, next)));
      }));
    const sync = fakeStartSync();
    const openStore = async () => base.store;
    const deviceIdFor = () => DEVICE;
    const now = () => NOW;
    const newId = () => 'new-1';
    const hook = renderHook(() =>
      useDrafts({
        accountKey: 'sub-0001',
        email: 'advocate@example.com',
        openStore,
        deviceIdFor,
        startSync: sync.startSync,
        now,
        newId,
      }),
    );
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());

    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    let third!: Promise<boolean>;
    act(() => {
      first = hook.result.current.updateMeta('d1', { dueDate: '2027-01-01' });
      second = hook.result.current.updateMeta('d1', { dueDate: '2027-02-02' });
      third = hook.result.current.updateMeta('d1', { dueDate: '2027-03-03' });
    });
    await waitFor(() => expect(gates).toHaveLength(1));
    expect(base.store.replaceIf).toHaveBeenCalledTimes(1);

    await act(async () => {
      gates[0]!();
      await Promise.resolve();
      await Promise.resolve();
    });
    await waitFor(() => expect(gates).toHaveLength(2));
    expect(base.store.replaceIf).toHaveBeenCalledTimes(2);
    await act(async () => {
      gates[1]!();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(base.rows.get('d1')?.meta.dueDate).toBe('2027-03-03');
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(await third).toBe(true);
    expect(hook.result.current.notice).toBeNull();
  });
});
