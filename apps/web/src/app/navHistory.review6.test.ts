// Stage 6 review: a refused Back or Forward goes back to the entry of the place still shown without rewriting any
// entry, and accepting it later goes to the entry asked for, so the trail on both sides stays (Forward is not lost).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useNavHistory, type NavPlace } from './navHistory';

const VIEWS = ['due', 'drafts', 'backup', 'settings', 'credits'] as const;
const TABS = ['brief', 'draft', 'authorities', 'check'] as const;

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

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.restoreAllMocks();
});

const setupTrail = () => {
  const onPlace = vi.fn();
  window.history.replaceState(null, '', '#/draft/draft_A/brief');
  const hook = renderHook(
    ({ place }: { place: NavPlace }) => useNavHistory(place, onPlace, VIEWS, TABS),
    { initialProps: { place: PLACE_A } },
  );
  hook.rerender({ place: PLACE_DRAFTS });
  hook.rerender({ place: PLACE_B });
  expect(window.location.hash).toBe('#/draft/draft_B/brief');
  return { onPlace, ...hook };
};

describe('a refused move keeps the history trail', () => {
  it('returns to the shown entry without rewriting, so Back and Forward still reach every place', async () => {
    const { onPlace, result } = setupTrail();
    const replace = vi.spyOn(window.history, 'replaceState');
    const push = vi.spyOn(window.history, 'pushState');
    await goHistory(() => window.history.back());
    expect(onPlace).toHaveBeenLastCalledWith(PLACE_DRAFTS);
    // The app refuses (an unsaved edit kept): the browser goes back to B's entry, and the app is not told again.
    onPlace.mockClear();
    await goHistory(() => result.current.returnToShown());
    expect(window.location.hash).toBe('#/draft/draft_B/brief');
    expect(onPlace).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    // The whole trail is still there.
    await goHistory(() => window.history.back());
    expect(window.location.hash).toBe('#/drafts');
    await goHistory(() => window.history.back());
    expect(window.location.hash).toBe('#/draft/draft_A/brief');
    await goHistory(() => window.history.forward());
    await goHistory(() => window.history.forward());
    expect(window.location.hash).toBe('#/draft/draft_B/brief');
  });

  it('accepting after a return goes to the entry asked for and keeps Forward', async () => {
    const { onPlace, result, rerender } = setupTrail();
    // Back to Drafts is shown; Back again names draft A and is held by a question (the place shown stays Drafts).
    await goHistory(() => window.history.back());
    rerender({ place: PLACE_DRAFTS });
    await goHistory(() => window.history.back());
    expect(onPlace).toHaveBeenLastCalledWith(PLACE_A);
    await goHistory(() => result.current.returnToShown());
    expect(window.location.hash).toBe('#/drafts');
    const push = vi.spyOn(window.history, 'pushState');
    const replace = vi.spyOn(window.history, 'replaceState');
    let reached = false;
    await goHistory(() => { void result.current.goAgain().then(() => { reached = true; }); });
    expect(reached).toBe(true);
    expect(window.location.hash).toBe('#/draft/draft_A/brief');
    rerender({ place: PLACE_A });
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    // Forward still reaches Drafts and then B.
    await goHistory(() => window.history.forward());
    expect(window.location.hash).toBe('#/drafts');
    await goHistory(() => window.history.forward());
    expect(window.location.hash).toBe('#/draft/draft_B/brief');
    expect(onPlace).toHaveBeenLastCalledWith(PLACE_B);
  });

  it('falls back to writing the shown place when no move is known', () => {
    const onPlace = vi.fn();
    const { result } = renderHook(() => useNavHistory(PLACE_A, onPlace, VIEWS, TABS));
    window.history.replaceState(null, '', '#/drafts');
    act(() => { result.current.returnToShown(); });
    expect(window.location.hash).toBe('#/draft/draft_A/brief');
  });
});
