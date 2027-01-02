// A full-screen sheet's own history entry and the app's address (review item 15). Back from a sheet's entry closes the
// sheet and is never handed to the app as a move; a closed sheet's entry is stepped back over, and an address write
// that comes while that step is under way waits for it, so the new place is never carried away. A new place written
// while the browser is still on a sheet's entry takes that entry over, one step after the page behind it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { isSheetEntry, pushSheetEntry, sheetBackPending, useNavHistory, whenSheetClosed, type NavPlace } from './navHistory';

const VIEWS = ['due', 'drafts', 'backup', 'settings', 'credits'] as const;
const TABS = ['entry', 'preview', 'sections', 'questions', 'authorities', 'export'] as const;
const PLACE_DRAFTS: NavPlace = { view: 'drafts', draft: null, tab: null };
const PLACE_ENTRY: NavPlace = { view: 'drafts', draft: 'draft_A1', tab: 'entry' };
const PLACE_SECTIONS: NavPlace = { view: 'drafts', draft: 'draft_A1', tab: 'sections' };

const tick = (ms = 20): Promise<void> => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });

const goBack = async (): Promise<void> => {
  const fired = new Promise<void>((resolve) => {
    window.addEventListener('popstate', () => resolve(), { once: true });
  });
  window.history.back();
  await act(async () => { await fired; });
};

/** The app on the entry page with one move behind it, so Back has somewhere of ours to go. */
const mountOnEntry = () => {
  const onPlace = vi.fn();
  const hook = renderHook(
    ({ place }: { place: NavPlace }) => useNavHistory(place, onPlace, VIEWS, TABS),
    { initialProps: { place: PLACE_DRAFTS } },
  );
  hook.rerender({ place: PLACE_ENTRY });
  return { onPlace, ...hook };
};

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

afterEach(async () => {
  await waitFor(() => expect(sheetBackPending()).toBe(false));
  vi.restoreAllMocks();
});

describe('a sheet entry beside useNavHistory', () => {
  it('Back from an open sheet closes it and moves the app nowhere', async () => {
    const { onPlace } = mountOnEntry();
    const onBack = vi.fn();
    const release = pushSheetEntry(onBack);
    expect(isSheetEntry(window.history.state)).toBe(true);
    expect(window.location.hash).toBe('#/draft/draft_A1/entry');

    await goBack();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onPlace).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#/draft/draft_A1/entry');
    release();
    await tick();
    expect(window.location.hash).toBe('#/draft/draft_A1/entry');

    // The next Back is the app's own again.
    await goBack();
    expect(onPlace).toHaveBeenCalledTimes(1);
    expect(onPlace).toHaveBeenCalledWith(PLACE_DRAFTS);
  });

  it('a sheet closed by its button is stepped over, and the app is not told', async () => {
    const { onPlace } = mountOnEntry();
    const onBack = vi.fn();
    const release = pushSheetEntry(onBack);
    release();
    await waitFor(() => expect(isSheetEntry(window.history.state)).toBe(false));
    await waitFor(() => expect(sheetBackPending()).toBe(false));
    expect(onBack).not.toHaveBeenCalled();
    expect(onPlace).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#/draft/draft_A1/entry');

    await goBack();
    expect(onPlace).toHaveBeenCalledWith(PLACE_DRAFTS);
  });

  it('a place written in the same turn as the close takes the sheet entry over, and Back returns to the page', async () => {
    const { onPlace, rerender } = mountOnEntry();
    const push = vi.spyOn(window.history, 'pushState');
    const release = pushSheetEntry(vi.fn());
    push.mockClear();
    // Confirm and send: the sheet closes and the app moves to another tab in the same render.
    release();
    rerender({ place: PLACE_SECTIONS });
    expect(push).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#/draft/draft_A1/sections');
    expect(isSheetEntry(window.history.state)).toBe(false);
    await tick();
    // Nothing stepped back over the new place.
    expect(window.location.hash).toBe('#/draft/draft_A1/sections');
    expect(onPlace).not.toHaveBeenCalled();

    await goBack();
    expect(window.location.hash).toBe('#/draft/draft_A1/entry');
    expect(onPlace).toHaveBeenCalledWith(PLACE_ENTRY);
  });

  it('a place written while the step back is under way waits for it, then pushes', async () => {
    const { onPlace, rerender } = mountOnEntry();
    const release = pushSheetEntry(vi.fn());
    release();
    // Let the step back start, then move before it lands.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    const pending = sheetBackPending();
    rerender({ place: PLACE_SECTIONS });
    await waitFor(() => expect(window.location.hash).toBe('#/draft/draft_A1/sections'));
    await waitFor(() => expect(sheetBackPending()).toBe(false));
    await tick();
    expect(window.location.hash).toBe('#/draft/draft_A1/sections');
    expect(isSheetEntry(window.history.state)).toBe(false);
    expect(onPlace).not.toHaveBeenCalled();
    // Whichever way the race went, Back leads to the entry page.
    expect(typeof pending).toBe('boolean');
    await goBack();
    expect(window.location.hash).toBe('#/draft/draft_A1/entry');
    expect(onPlace).toHaveBeenCalledWith(PLACE_ENTRY);
  });

  it('a place written while the sheet stays open: the next Back closes it and shows the page behind', async () => {
    const { onPlace, rerender } = mountOnEntry();
    const onBack = vi.fn();
    const release = pushSheetEntry(onBack);
    // The "More" menu is left open and another tab is chosen by keyboard.
    rerender({ place: PLACE_SECTIONS });
    expect(isSheetEntry(window.history.state)).toBe(false);

    await goBack();
    expect(window.location.hash).toBe('#/draft/draft_A1/entry');
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onPlace).toHaveBeenCalledTimes(1);
    expect(onPlace).toHaveBeenCalledWith(PLACE_ENTRY);
    release();
    await tick();
    expect(window.location.hash).toBe('#/draft/draft_A1/entry');
  });

  it('Forward onto the entry a closed sheet left moves nothing', async () => {
    const { onPlace } = mountOnEntry();
    const onBack = vi.fn();
    const release = pushSheetEntry(onBack);
    await goBack();
    release();
    await tick();
    expect(onBack).toHaveBeenCalledTimes(1);
    const forward = new Promise<void>((resolve) => {
      window.addEventListener('popstate', () => resolve(), { once: true });
    });
    window.history.forward();
    await act(async () => { await forward; });
    expect(onPlace).not.toHaveBeenCalled();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe('#/draft/draft_A1/entry');
    // And Back from it to the page under it moves nothing either.
    await goBack();
    expect(onPlace).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#/draft/draft_A1/entry');
  });

  it('work asked for once a closed sheet is gone runs only after its step back has landed, and at once when none is due', async () => {
    const ranNow = vi.fn();
    whenSheetClosed(ranNow);
    expect(ranNow).toHaveBeenCalledTimes(1);

    const { onPlace } = mountOnEntry();
    const release = pushSheetEntry(vi.fn());
    const ran: Array<{ sheetEntry: boolean; pending: boolean }> = [];
    release();
    // The step back waits its turn; work asked for now waits for it to land.
    whenSheetClosed(() => { ran.push({ sheetEntry: isSheetEntry(window.history.state), pending: sheetBackPending() }); });
    expect(ran).toEqual([]);
    await waitFor(() => expect(isSheetEntry(window.history.state)).toBe(false));
    await waitFor(() => expect(ran).toHaveLength(1));
    expect(ran).toEqual([{ sheetEntry: false, pending: false }]);
    expect(onPlace).not.toHaveBeenCalled();
  });

  it('work asked for once a closed sheet is gone runs at once when an address write took the entry over', () => {
    const { rerender } = mountOnEntry();
    const release = pushSheetEntry(vi.fn());
    release();
    rerender({ place: PLACE_SECTIONS });
    const ran = vi.fn();
    whenSheetClosed(ran);
    expect(ran).toHaveBeenCalledTimes(1);
  });
});
