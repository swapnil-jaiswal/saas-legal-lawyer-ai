// Saving when the connection drops or the page is closing: words typed stay on screen, the advocate is told the
// change was not saved while it waits, the notice clears when a later try stores them, and the browser asks before
// closing only while words are still not stored.
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DraftRecord } from '@arzi/core/types';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { AUTOSAVE_FAILED, useMatterAutosave } from './useMatterAutosave';

const body = (bareFacts: string): Record<string, unknown> => ({ ...emptyMatter(), bareFacts });
const matterOf = (bareFacts: string) => ({ ...emptyMatter(), bareFacts });
const NOW_FN = () => NOW;
const NEW_ID = () => 'copy-1';

const mount = (store: Parameters<typeof useMatterAutosave>[0]['store'], opening: DraftRecord) =>
  renderHook(() => useMatterAutosave({
    store, deviceId: DEVICE, draftId: 'd1', initial: opening, now: NOW_FN, newId: NEW_ID, retryMs: 100_000,
  }));

afterEach(cleanup);

describe('a connection that drops while typing', () => {
  it('keeps the typed words on screen, tells the advocate, and clears the line when a later try stores them',
    async () => {
      const opening = record({}, body('words already stored'));
      const fake = fakeStore([opening]);
      fake.store.replaceIf.mockRejectedValueOnce(new Error('invented connection failure'));
      const h = mount(fake.store, opening);

      act(() => h.result.current.edit(matterOf('typed while the connection dropped')));
      expect(await act(async () => h.result.current.flush())).toBe(false);

      expect(h.result.current.matter.bareFacts).toBe('typed while the connection dropped');
      expect(h.result.current.pending).toBe(true);
      expect(h.result.current.notice).toBe(AUTOSAVE_FAILED);
      expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('words already stored');

      expect(await act(async () => h.result.current.flush())).toBe(true);
      expect(h.result.current.pending).toBe(false);
      expect(h.result.current.notice).toBeNull();
      expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('typed while the connection dropped');
    });
});

describe('closing the tab with unsaved words', () => {
  it('asks before closing while words wait, starts their save, and is quiet once they are stored', async () => {
    const opening = record({}, body('start'));
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);
    act(() => h.result.current.edit(matterOf('typed before the tab closes')));

    const asked = new Event('beforeunload', { cancelable: true });
    act(() => { window.dispatchEvent(asked); });
    expect(asked.defaultPrevented).toBe(true);
    await waitFor(() => expect((fake.rows.get('d1') as DraftRecord).body.bareFacts).toBe('typed before the tab closes'));

    const quiet = new Event('beforeunload', { cancelable: true });
    act(() => { window.dispatchEvent(quiet); });
    expect(quiet.defaultPrevented).toBe(false);
  });

  it('stays quiet when the typed words were edited back to the stored text', () => {
    const opening = record({}, body('words already stored'));
    const fake = fakeStore([opening]);
    const h = mount(fake.store, opening);
    // The advocate types a letter and deletes it again, so the body on screen equals the stored one.
    act(() => h.result.current.edit(matterOf('words already stored')));

    const quiet = new Event('beforeunload', { cancelable: true });
    act(() => { window.dispatchEvent(quiet); });
    expect(quiet.defaultPrevented).toBe(false);
  });
});
