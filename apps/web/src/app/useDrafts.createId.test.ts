// Stage 6 review: createDraft answers the id it wrote, so the app opens exactly that draft and never guesses one from
// the list; a write that failed answers null, so nothing stays armed to open the next draft that syncs in.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useDrafts } from './useDrafts';
import { DEVICE, NOW, fakeStartSync, fakeStore } from './appFakes';

// Every dependency is built once: useDrafts opens the store in an effect, so a new function on each render would
// reopen it for ever.
const openHook = (store = fakeStore().store) => {
  const sync = fakeStartSync();
  const openStore = async () => store;
  const deviceIdFor = () => DEVICE;
  const now = () => NOW;
  const newId = () => 'new-7';
  const hook = renderHook(() =>
    useDrafts({ accountKey: 'sub-0001', email: 'advocate@example.com', openStore, deviceIdFor, startSync: sync.startSync, now, newId }),
  );
  return { hook, store };
};

describe('useDrafts.createDraft answers the new id', () => {
  it('answers the id it wrote, once the list holds that draft', async () => {
    const { hook } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    let id: string | null = 'unset';
    await act(async () => {
      id = await hook.result.current.createDraft({ title: 'Invented writ', paperSize: 'A4' });
    });
    expect(id).toBe('new-7');
    expect(hook.result.current.drafts?.some((row) => row.id === 'new-7')).toBe(true);
  });

  it('answers null when the write fails', async () => {
    const { hook, store } = openHook();
    await waitFor(() => expect(hook.result.current.drafts).not.toBeNull());
    vi.mocked(store.put).mockRejectedValueOnce(new Error('disk full'));
    let id: string | null = 'unset';
    await act(async () => {
      id = await hook.result.current.createDraft({ title: 'Invented writ', paperSize: 'A4' });
    });
    expect(id).toBeNull();
  });
});
