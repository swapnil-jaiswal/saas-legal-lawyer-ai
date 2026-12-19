// Review 6b (piece K1): a pop the hook caused itself is ignored only when it lands where it was sent, and the
// expectation lapses after a short time (opus m5); and while the app asks about unfinished work for a Back or Forward
// with a VIEW in front, the address is held on that view, so both answers keep the Forward trail (opus N1, sol Major 1).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { IGNORE_POP_MS, useNavHistory, type NavPlace } from './navHistory';

const VIEWS = ['due', 'drafts', 'backup', 'settings', 'credits'] as const;
const TABS = ['brief', 'draft', 'authorities', 'check'] as const;

const PLACE_DUE: NavPlace = { view: 'due', draft: null, tab: null };
const PLACE_DRAFTS: NavPlace = { view: 'drafts', draft: null, tab: null };
const PLACE_SETTINGS: NavPlace = { view: 'settings', draft: null, tab: null };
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

// B(0) -> Drafts(1) -> A(2) -> Due(3), every entry pushed by the hook.
const setupTrail = () => {
  const onPlace = vi.fn();
  window.history.replaceState(null, '', '#/draft/draft_B/brief');
  const hook = renderHook(
    ({ place }: { place: NavPlace }) => useNavHistory(place, onPlace, VIEWS, TABS),
    { initialProps: { place: PLACE_B } },
  );
  hook.rerender({ place: PLACE_DRAFTS });
  hook.rerender({ place: PLACE_A });
  hook.rerender({ place: PLACE_DUE });
  expect(window.location.hash).toBe('#/due');
  return { onPlace, ...hook };
};

describe('only the pop that lands on the expected position is ignored (opus m5)', () => {
  it('a go() the browser did not carry out does not swallow the next real Back', async () => {
    const { onPlace, result } = setupTrail();
    await goHistory(() => window.history.back());
    expect(onPlace).toHaveBeenLastCalledWith(PLACE_A);
    // The app refuses; the browser's go() does nothing (an entry not pushed by the hook, say).
    const go = vi.spyOn(window.history, 'go').mockImplementation(() => undefined);
    act(() => result.current.returnToShown());
    expect(go).toHaveBeenCalledWith(1);
    go.mockRestore();
    onPlace.mockClear();
    // The advocate's own Back lands at position 1, not the expected 3: it is handed to the app.
    await goHistory(() => window.history.back());
    expect(window.location.hash).toBe('#/drafts');
    expect(onPlace).toHaveBeenCalledWith(PLACE_DRAFTS);
  });

  it('the expectation lapses after a short time, so a later pop on that very position is the advocate\'s', async () => {
    const { onPlace, result } = setupTrail();
    await goHistory(() => window.history.back());
    const go = vi.spyOn(window.history, 'go').mockImplementation(() => undefined);
    act(() => result.current.returnToShown());
    go.mockRestore();
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, IGNORE_POP_MS + 50)); });
    onPlace.mockClear();
    // Forward lands on Due (position 3), the position the lapsed go() aimed at: it is the advocate's own move.
    await goHistory(() => window.history.forward());
    expect(window.location.hash).toBe('#/due');
    expect(onPlace).toHaveBeenCalledWith(PLACE_DUE);
  });

  it('goAgain resolves even when its go() never lands', async () => {
    const { result } = setupTrail();
    await goHistory(() => window.history.back());
    await goHistory(() => result.current.returnToShown());
    const go = vi.spyOn(window.history, 'go').mockImplementation(() => undefined);
    let done = false;
    await act(async () => {
      await result.current.goAgain().then(() => { done = true; });
    });
    expect(go).toHaveBeenCalledWith(-1);
    expect(done).toBe(true);
  });
});

describe('a question about unfinished work with a view in front keeps the trail (opus N1, sol Major 1)', () => {
  // The app's sequence: Back pops to B's entry while Due is in front; the place stays held on Due while the draft
  // comes in front to show the choice; the browser returns to Due's entry first.
  const askOnPop = async (hook: ReturnType<typeof setupTrail>) => {
    await goHistory(() => window.history.back());
    await goHistory(() => window.history.back());
    await goHistory(() => window.history.back());
    expect(hook.onPlace).toHaveBeenLastCalledWith(PLACE_B);
    expect(window.location.hash).toBe('#/draft/draft_B/brief');
    await goHistory(() => hook.result.current.returnToShown());
    // The held place re-renders unchanged: nothing is written.
    hook.rerender({ place: PLACE_DUE });
    expect(window.location.hash).toBe('#/due');
  };

  it('Keep editing: Due is still shown on its own entry and Back and Forward reach every place', async () => {
    const hook = setupTrail();
    const push = vi.spyOn(window.history, 'pushState');
    const replace = vi.spyOn(window.history, 'replaceState');
    await askOnPop(hook);
    hook.rerender({ place: PLACE_DUE });
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    await goHistory(() => window.history.back());
    expect(window.location.hash).toBe('#/draft/draft_A/brief');
    await goHistory(() => window.history.back());
    expect(window.location.hash).toBe('#/drafts');
    await goHistory(() => window.history.forward());
    await goHistory(() => window.history.forward());
    expect(window.location.hash).toBe('#/due');
  });

  it('Save or Discard: goAgain reaches B\'s own entry and the move writes nothing, so Forward still reaches Due', async () => {
    const hook = setupTrail();
    const push = vi.spyOn(window.history, 'pushState');
    const replace = vi.spyOn(window.history, 'replaceState');
    await askOnPop(hook);
    await act(async () => { await hook.result.current.goAgain(); });
    expect(window.location.hash).toBe('#/draft/draft_B/brief');
    hook.rerender({ place: PLACE_B });
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    await goHistory(() => window.history.forward());
    expect(window.location.hash).toBe('#/drafts');
    await goHistory(() => window.history.forward());
    expect(window.location.hash).toBe('#/draft/draft_A/brief');
    await goHistory(() => window.history.forward());
    expect(window.location.hash).toBe('#/due');
  });

  it('with Settings in front and Drafts asked for, Keep editing keeps Settings ahead of Drafts', async () => {
    const onPlace = vi.fn();
    window.history.replaceState(null, '', '#/drafts');
    const hook = renderHook(
      ({ place }: { place: NavPlace }) => useNavHistory(place, onPlace, VIEWS, TABS),
      { initialProps: { place: PLACE_DRAFTS } },
    );
    hook.rerender({ place: PLACE_A });
    hook.rerender({ place: PLACE_SETTINGS });
    await goHistory(() => window.history.back());
    expect(onPlace).toHaveBeenLastCalledWith(PLACE_A);
    await goHistory(() => hook.result.current.returnToShown());
    hook.rerender({ place: PLACE_SETTINGS });
    expect(window.location.hash).toBe('#/settings');
    await goHistory(() => window.history.back());
    await goHistory(() => window.history.back());
    expect(window.location.hash).toBe('#/drafts');
    await goHistory(() => window.history.forward());
    await goHistory(() => window.history.forward());
    expect(window.location.hash).toBe('#/settings');
  });
});
