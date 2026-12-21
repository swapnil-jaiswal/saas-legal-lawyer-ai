// Finding 5 (review 2), at the hook: a waiter left when the hook unmounts is settled (goAgain answers false and a
// queued question is dropped), never left hanging on a promise nobody can answer.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useNavHistory, type NavPlace, type ReplayTarget } from './navHistory';

const VIEWS = ['due', 'drafts', 'backup', 'settings', 'credits'] as const;
const TABS = ['brief', 'draft', 'authorities', 'check'] as const;

const PLACE_DRAFTS: NavPlace = { view: 'drafts', draft: null, tab: null };
const PLACE_B: NavPlace = { view: 'drafts', draft: 'draft_B', tab: 'brief' };
const PLACE_A: NavPlace = { view: 'drafts', draft: 'draft_A', tab: 'brief' };
const PLACE_DUE: NavPlace = { view: 'due', draft: null, tab: null };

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

// B(0) -> Drafts(1) -> A(2) -> Due(3), then Back lands on A (position 2) while the app still shows Due (position 3).
const setUpBackToA = async () => {
  const onPlace = vi.fn();
  window.history.replaceState(null, '', '#/draft/draft_B/brief');
  const hook = renderHook(
    ({ place }: { place: NavPlace }) => useNavHistory(place, onPlace, VIEWS, TABS),
    { initialProps: { place: PLACE_B } },
  );
  hook.rerender({ place: PLACE_DRAFTS });
  hook.rerender({ place: PLACE_A });
  hook.rerender({ place: PLACE_DUE });
  await goHistory(() => window.history.back());
  expect(position()).toBe(2);
  return hook;
};

describe('unmount settles every waiter (finding 5)', () => {
  it('a goAgain waiter resolves false and a queued question is dropped', async () => {
    const { result, unmount } = await setUpBackToA();
    // The move back to the shown entry is asked of the browser but never carried out, so it stays in flight.
    vi.spyOn(window.history, 'go').mockImplementation(() => undefined);
    let target: ReplayTarget | null = null;
    await act(async () => { target = result.current.returnToShown(); });
    expect(target).not.toBeNull();
    const question = vi.fn();
    let resolved: boolean | undefined;
    let promise!: Promise<boolean>;
    act(() => {
      result.current.whenSettled(question);
      promise = result.current.goAgain(target).then((value) => {
        resolved = value;
        return value;
      });
    });
    await act(async () => { unmount(); });
    const winner = await Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve('timeout'), 50))]);
    expect(winner).toBe(false);
    expect(resolved).toBe(false);
    expect(question).not.toHaveBeenCalled();
  });

  it('an in-flight goAgain settles false on unmount', async () => {
    const { result, unmount } = await setUpBackToA();
    // Land on Due with the real move first, so no expectation is in flight.
    let target: ReplayTarget | null = null;
    await goHistory(() => { target = result.current.returnToShown(); });
    expect(position()).toBe(3);
    expect(target).not.toBeNull();
    // A replay is asked of the browser but never carried out: it waits in the hook's settle slot.
    vi.spyOn(window.history, 'go').mockImplementation(() => undefined);
    let promise!: Promise<boolean>;
    act(() => { promise = result.current.goAgain(target); });
    await act(async () => { unmount(); });
    const winner = await Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve('timeout'), 50))]);
    expect(winner).toBe(false);
  });
});
