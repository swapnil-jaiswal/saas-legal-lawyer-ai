// Saving a date the app cannot store is refused: the old value stays and the notice says what a real date is, in
// English and in Hindi. Made-up names only.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { translate } from '@arzi/core/i18n';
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
