// Review 27 (sol major 1), at the hook: the entry a closed phone sheet leaves after its page shares that page's
// address and position. While a question holds the place shown, Forward onto it is handed to the app (its guard
// refuses it) instead of being dropped, and every step the hook asks of the browser counts that entry as a step of its
// own, so a replay reaches the captured entry by position and address from either side of it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { isSheetEntry, pushSheetEntry, sheetBackPending, useNavHistory, type NavPlace, type ReplayTarget }
  from './navHistory';

const VIEWS = ['due', 'drafts', 'backup', 'settings', 'credits'] as const;
const TABS = ['brief', 'draft', 'authorities', 'check'] as const;

const PLACE_DRAFTS: NavPlace = { view: 'drafts', draft: null, tab: null };
const PLACE_BRIEF: NavPlace = { view: 'drafts', draft: 'draft_A', tab: 'brief' };
const PLACE_DRAFT: NavPlace = { view: 'drafts', draft: 'draft_A', tab: 'draft' };

async function goHistory(action: () => void): Promise<void> {
  const fired = new Promise<void>((resolve) => {
    window.addEventListener('popstate', () => resolve(), { once: true });
  });
  await act(async () => {
    action();
    await fired;
  });
}
const position = (): unknown => (window.history.state as Record<string, unknown> | null)?.arziPos ?? 0;
const onSheetEntry = (): boolean => isSheetEntry(window.history.state);

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

afterEach(async () => {
  await waitFor(() => expect(sheetBackPending()).toBe(false));
  vi.restoreAllMocks();
});

// Drafts(0) -> Brief(1) -> Draft(2) -> a sheet opened and closed on Draft (its entry stays after Draft, position 2).
const setup = async (holding?: () => boolean) => {
  const onPlace = vi.fn();
  const hook = renderHook(
    ({ place }: { place: NavPlace }) => useNavHistory(place, onPlace, VIEWS, TABS, holding),
    { initialProps: { place: PLACE_DRAFTS } },
  );
  hook.rerender({ place: PLACE_BRIEF });
  hook.rerender({ place: PLACE_DRAFT });
  expect(position()).toBe(2);
  const release = pushSheetEntry(() => undefined);
  expect(onSheetEntry()).toBe(true);
  release();
  await waitFor(() => expect(onSheetEntry()).toBe(false));
  await waitFor(() => expect(sheetBackPending()).toBe(false));
  expect(position()).toBe(2);
  expect(onPlace).not.toHaveBeenCalled();
  return { onPlace, ...hook };
};

describe('Forward onto a closed sheet entry (review 27)', () => {
  it('is no move while no question holds the place', async () => {
    const { onPlace } = await setup(() => false);
    await goHistory(() => window.history.forward());
    expect(onSheetEntry()).toBe(true);
    expect(onPlace).not.toHaveBeenCalled();
  });

  it('is no move for a caller that hands no holding answer', async () => {
    const { onPlace } = await setup();
    await goHistory(() => window.history.forward());
    expect(onSheetEntry()).toBe(true);
    expect(onPlace).not.toHaveBeenCalled();
  });

  it('is handed to the app while a question holds the place, so its guard can refuse it', async () => {
    let holds = false;
    const { onPlace } = await setup(() => holds);
    holds = true;
    await goHistory(() => window.history.forward());
    expect(onSheetEntry()).toBe(true);
    expect(onPlace).toHaveBeenCalledTimes(1);
    expect(onPlace).toHaveBeenCalledWith(PLACE_DRAFT);
  });
});

describe('a replay counts a closed sheet entry as a step of its own (review 27)', () => {
  it('from the sheet entry, goAgain reaches the captured Brief entry by position and address', async () => {
    const { result } = await setup(() => true);
    // Back asks to go to Brief: the question captures it and the browser returns to Draft's entry.
    await goHistory(() => window.history.back());
    let target: ReplayTarget | null = null;
    await goHistory(() => { target = result.current.returnToShown(); });
    expect(target).toEqual({ delta: -1, hash: '#/draft/draft_A/brief', pos: 1 });
    expect(position()).toBe(2);
    // Forward onto the sheet entry; the refused move leaves the browser there (same place, same position).
    await goHistory(() => window.history.forward());
    expect(onSheetEntry()).toBe(true);
    expect(result.current.returnToShown(true)).toBeNull();
    const go = vi.spyOn(window.history, 'go');
    let arrived: boolean | null = null;
    await act(async () => { arrived = await result.current.goAgain(target); });
    // Two steps back, not one: one step would stop on Draft's own entry, which has the same position as the sheet's.
    expect(go).toHaveBeenCalledWith(-2);
    expect(arrived).toBe(true);
    expect(position()).toBe(1);
    expect(window.location.hash).toBe('#/draft/draft_A/brief');
    expect(onSheetEntry()).toBe(false);
  });

  it('a move onto the sheet entry from an earlier place is undone to the shown entry and replayed onto the sheet entry',
    async () => {
      const { onPlace, result, rerender } = await setup(() => false);
      // Back to Brief, which the app now shows.
      await goHistory(() => window.history.back());
      expect(onPlace).toHaveBeenLastCalledWith(PLACE_BRIEF);
      rerender({ place: PLACE_BRIEF });
      expect(position()).toBe(1);
      // Two forward, straight onto the closed sheet's entry: a move to Draft the app asks about.
      await goHistory(() => window.history.go(2));
      expect(onSheetEntry()).toBe(true);
      expect(onPlace).toHaveBeenLastCalledWith(PLACE_DRAFT);
      const go = vi.spyOn(window.history, 'go');
      let target: ReplayTarget | null = null;
      await goHistory(() => { target = result.current.returnToShown(); });
      // Back over the sheet entry and Draft's entry both, onto Brief's own entry.
      expect(go).toHaveBeenLastCalledWith(-2);
      expect(position()).toBe(1);
      expect(window.location.hash).toBe('#/draft/draft_A/brief');
      expect(target).toEqual({ delta: 1, hash: '#/draft/draft_A/draft', pos: 2, sheet: true });
      // The replay lands on the sheet entry itself, checked as such.
      let arrived: boolean | null = null;
      await act(async () => { arrived = await result.current.goAgain(target); });
      expect(go).toHaveBeenLastCalledWith(2);
      expect(arrived).toBe(true);
      expect(onSheetEntry()).toBe(true);
      expect(position()).toBe(2);
    });

  it('answers false when the browser lands on the page entry that shares the sheet entry\'s position', async () => {
    const { result, rerender } = await setup(() => false);
    await goHistory(() => window.history.back());
    rerender({ place: PLACE_BRIEF });
    await goHistory(() => window.history.go(2));
    let target: ReplayTarget | null = null;
    await goHistory(() => { target = result.current.returnToShown(); });
    const real = window.history.go.bind(window.history);
    // The browser goes one step only, onto Draft's own entry (same position and address, not the sheet entry).
    vi.spyOn(window.history, 'go').mockImplementation(() => { real(1); });
    let arrived: boolean | null = null;
    await act(async () => { arrived = await result.current.goAgain(target); });
    expect(position()).toBe(2);
    expect(onSheetEntry()).toBe(false);
    expect(arrived).toBe(false);
  });
});
