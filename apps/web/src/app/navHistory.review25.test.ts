// Review 25 (sol major 1), at the hook: the move a question captured is replayed to that entry's own position in the
// trail, never by a step count from wherever the browser is when the answer comes, and goAgain says whether the
// browser really arrived there (position and address), so the app runs the move only then.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useNavHistory, type NavPlace, type ReplayTarget } from './navHistory';

const VIEWS = ['due', 'drafts', 'backup', 'settings', 'credits'] as const;
const TABS = ['brief', 'draft', 'authorities', 'check'] as const;

const PLACE_DUE: NavPlace = { view: 'due', draft: null, tab: null };
const PLACE_DRAFTS: NavPlace = { view: 'drafts', draft: null, tab: null };
const PLACE_A: NavPlace = { view: 'drafts', draft: 'draft_A', tab: 'brief' };
const PLACE_B: NavPlace = { view: 'drafts', draft: 'draft_B', tab: 'brief' };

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

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.restoreAllMocks();
});

// B(0) -> Drafts(1) -> A(2) -> Due(3), every entry pushed by the hook; the app keeps showing Due while it asks.
const setupAsked = async () => {
  const onPlace = vi.fn();
  window.history.replaceState(null, '', '#/draft/draft_B/brief');
  const hook = renderHook(
    ({ place }: { place: NavPlace }) => useNavHistory(place, onPlace, VIEWS, TABS),
    { initialProps: { place: PLACE_B } },
  );
  hook.rerender({ place: PLACE_DRAFTS });
  hook.rerender({ place: PLACE_A });
  hook.rerender({ place: PLACE_DUE });
  // Back asks to go to A: the question captures that move and the browser returns to Due's entry.
  await goHistory(() => window.history.back());
  let target: ReplayTarget | null = null;
  await goHistory(() => { target = hook.result.current.returnToShown(); });
  expect(position()).toBe(3);
  expect(target).toMatchObject({ delta: -1, hash: '#/draft/draft_A/brief' });
  return { onPlace, target: target as ReplayTarget | null, ...hook };
};

describe('goAgain replays the captured entry by its position (review 25)', () => {
  it('lands on the captured entry even when the browser stands somewhere else when the answer comes', async () => {
    const { result, target } = await setupAsked();
    // The browser is two entries back (Drafts) when the answer comes: a step of -1 from there would reach B.
    await goHistory(() => window.history.go(-2));
    expect(position()).toBe(1);
    let arrived: boolean | null = null;
    await act(async () => { arrived = await result.current.goAgain(target); });
    expect(arrived).toBe(true);
    expect(position()).toBe(2);
    expect(window.location.hash).toBe('#/draft/draft_A/brief');
    // The captured move names its entry's own position.
    expect(target).toEqual({ delta: -1, hash: '#/draft/draft_A/brief', pos: 2 });
  });

  it('answers false when its go() never lands, and true when it does', async () => {
    const { result, target } = await setupAsked();
    const go = vi.spyOn(window.history, 'go').mockImplementation(() => undefined);
    let arrived: boolean | null = null;
    await act(async () => { arrived = await result.current.goAgain(target); });
    expect(go).toHaveBeenCalledWith(-1);
    expect(arrived).toBe(false);
    go.mockRestore();
    await act(async () => { arrived = await result.current.goAgain(target); });
    expect(arrived).toBe(true);
    expect(position()).toBe(2);
  });

  it('answers false when the browser lands on another entry, and that pop is handed to the app', async () => {
    const { onPlace, result, target } = await setupAsked();
    const real = window.history.go.bind(window.history);
    // The browser carries out a different move (two back, to Drafts) instead of the one asked for.
    vi.spyOn(window.history, 'go').mockImplementation(() => { real(-2); });
    onPlace.mockClear();
    let arrived: boolean | null = null;
    await act(async () => { arrived = await result.current.goAgain(target); });
    expect(arrived).toBe(false);
    expect(position()).toBe(1);
    expect(onPlace).toHaveBeenCalledWith(PLACE_DRAFTS);
  });

  it('answers true at once when nothing was captured', async () => {
    const { result } = await setupAsked();
    const go = vi.spyOn(window.history, 'go');
    let arrived: boolean | null = null;
    await act(async () => { arrived = await result.current.goAgain(null); });
    expect(arrived).toBe(true);
    expect(go).not.toHaveBeenCalled();
  });
});
