// Piece N: the address carries only the view, the workspace tab and the draft's random id, and browser Back and
// Forward move inside the app across views, the open draft and its tabs.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { hashToPlace, placeToHash, useNavHistory, type NavPlace } from './navHistory';

const VIEWS = ['due', 'drafts', 'backup', 'settings', 'credits'] as const;
const TABS = ['entry', 'preview', 'sections', 'questions', 'authorities', 'export'] as const;

const PLACE_DUE: NavPlace = { view: 'due', draft: null, tab: null };
const PLACE_DRAFTS: NavPlace = { view: 'drafts', draft: null, tab: null };
const PLACE_ENTRY: NavPlace = { view: 'drafts', draft: 'draft_A1', tab: 'entry' };
const PLACE_SECTIONS: NavPlace = { view: 'drafts', draft: 'draft_A1', tab: 'sections' };
const PLACE_EXPORT: NavPlace = { view: 'drafts', draft: 'draft_A1', tab: 'export' };

const setHash = (hash: string): void => {
  window.history.replaceState(null, '', hash);
};

const dispatchPopstate = (): void => {
  window.dispatchEvent(new PopStateEvent('popstate'));
};

async function goHistory(action: () => void): Promise<void> {
  const fired = new Promise<void>((resolve) => {
    window.addEventListener('popstate', () => resolve(), { once: true });
  });
  action();
  await fired;
}

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('placeToHash', () => {
  it('writes a view without a draft as #/<view>', () => {
    expect(placeToHash(PLACE_DUE)).toBe('#/due');
    expect(placeToHash(PLACE_DRAFTS)).toBe('#/drafts');
  });

  it('writes an open draft and its tab as #/draft/<id>/<tab>', () => {
    expect(placeToHash(PLACE_ENTRY)).toBe('#/draft/draft_A1/entry');
    expect(placeToHash(PLACE_SECTIONS)).toBe('#/draft/draft_A1/sections');
  });

  it('holds no title, name or text: anything not plain is refused', () => {
    const id = 'draft_A1';
    const hash = placeToHash({ view: 'drafts', draft: id, tab: 'sections' });
    expect(hash).toBe(`#/draft/${id}/sections`);
    expect(hash.split('/')).toHaveLength(4);
    const hostile = [
      'Ramesh Kumar', 'a b', 'a.b', '../draft', 'a/b', 'a%2Fb', 'a?x=1', 'a#x', 'a&b', '',
      'x'.repeat(65), 'नमस्ते', 'id\n', ' id', 'id ',
    ];
    for (const bad of hostile) {
      expect(() => placeToHash({ view: 'drafts', draft: bad, tab: 'sections' })).toThrow();
    }
  });

  it('refuses a tab without an open draft and unsafe view or tab names', () => {
    expect(() => placeToHash({ view: 'drafts', draft: null, tab: 'entry' })).toThrow();
    expect(() => placeToHash({ view: 'dr fts', draft: null, tab: null })).toThrow();
    expect(() => placeToHash({ view: '', draft: null, tab: null })).toThrow();
    expect(() => placeToHash({ view: 'drafts', draft: 'draft_A1', tab: 'sec tions' })).toThrow();
    expect(() => placeToHash({ view: 'drafts', draft: 'draft_A1', tab: null })).toThrow();
  });
});

describe('hashToPlace', () => {
  it('reads our own hashes', () => {
    expect(hashToPlace('#/due', VIEWS, TABS)).toEqual(PLACE_DUE);
    expect(hashToPlace('#/drafts', VIEWS, TABS)).toEqual(PLACE_DRAFTS);
    expect(hashToPlace('#/draft/draft_A1/entry', VIEWS, TABS)).toEqual(PLACE_ENTRY);
    expect(hashToPlace('#/draft/draft_A1/sections', VIEWS, TABS)).toEqual(PLACE_SECTIONS);
  });

  it('rejects anything that is not of our shape', () => {
    const notOurs = [
      '', '#', '#/', 'drafts', '/drafts', '#drafts', '#/drafts/', '#/drafts/extra', ' #/drafts', '#/drafts ',
      '#/draft/draft_A1', '#/draft//entry', '#/draft/draft_A1/entry/', '#/draft/draft_A1/entry/extra',
      '#/Draft/draft_A1/entry', '#/draft/draft_A1/entry?x=1', '#/drafts?x=1', '#/drafts#x',
      '#/draft/draft_A1/entry%20', 'http://example.com/#/drafts',
    ];
    for (const bad of notOurs) {
      expect(hashToPlace(bad, VIEWS, TABS)).toBeNull();
    }
  });

  it('rejects unknown views and tabs', () => {
    expect(hashToPlace('#/admin', VIEWS, TABS)).toBeNull();
    expect(hashToPlace('#/draft/draft_A1/notes', VIEWS, TABS)).toBeNull();
    expect(hashToPlace('#/draft/draft_A1/constructor', VIEWS, TABS)).toBeNull();
    expect(hashToPlace('#/draft/draft_A1/entry', ['due', 'backup'], TABS)).toBeNull();
    expect(hashToPlace('#/draft/draft_A1/entry', VIEWS, [])).toBeNull();
  });

  it('rejects any draft id that is not plain [A-Za-z0-9_-]{1,64}', () => {
    const hostile = [
      '', '..', 'a b', 'a.b', 'a%2Fb', 'a%20b', 'a?x=1', 'a#x', 'a&b', '../etc', '<script>',
      'x'.repeat(65), 'नमस्ते', 'id\t', 'id\n',
    ];
    for (const bad of hostile) {
      expect(hashToPlace(`#/draft/${bad}/entry`, VIEWS, TABS)).toBeNull();
    }
    expect(hashToPlace('#/draft/..%2Fid/entry', VIEWS, TABS)).toBeNull();
    expect(hashToPlace(`#/draft/${'x'.repeat(64)}/entry`, VIEWS, TABS)).toEqual({
      view: 'drafts', draft: 'x'.repeat(64), tab: 'entry',
    });
  });

  it('round-trips every place it writes', () => {
    for (const place of [PLACE_DUE, PLACE_DRAFTS, PLACE_ENTRY, PLACE_SECTIONS, PLACE_EXPORT]) {
      expect(hashToPlace(placeToHash(place), VIEWS, TABS)).toEqual(place);
    }
  });
});

describe('useNavHistory', () => {
  it('keeps the page\'s own address for the first place and writes nothing until a move', () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    const push = vi.spyOn(window.history, 'pushState');
    const onPlace = vi.fn();
    const before = window.history.length;
    const { rerender } = renderHook(
      ({ place }: { place: NavPlace }) => useNavHistory(place, onPlace, VIEWS, TABS),
      { initialProps: { place: PLACE_DRAFTS } },
    );
    // The page opened on an address that names no place of ours: it is left as it is for the first place shown.
    expect(window.location.hash).toBe('');
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(window.history.length).toBe(before);

    // Only a later move writes an address of ours, and it pushes one entry.
    rerender({ place: PLACE_ENTRY });
    expect(window.location.hash).toBe('#/draft/draft_A1/entry');
    expect(push).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
    expect(window.history.length).toBe(before + 1);
  });

  it('reads the hash of the first load once and opens that place instead of replacing it with the default', () => {
    setHash('#/drafts');
    const replace = vi.spyOn(window.history, 'replaceState');
    const push = vi.spyOn(window.history, 'pushState');
    const onPlace = vi.fn();
    const { rerender } = renderHook(
      ({ place }: { place: NavPlace }) => useNavHistory(place, onPlace, VIEWS, TABS),
      { initialProps: { place: PLACE_DUE } },
    );
    expect(onPlace).toHaveBeenCalledTimes(1);
    expect(onPlace).toHaveBeenCalledWith(PLACE_DRAFTS);
    expect(window.location.hash).toBe('#/drafts');
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();

    // Once the app shows the place the address named, nothing is written over it.
    rerender({ place: PLACE_DRAFTS });
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#/drafts');
    expect(onPlace).toHaveBeenCalledTimes(1);

    // A new place after that pushes one entry as usual.
    rerender({ place: PLACE_ENTRY });
    expect(push).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#/draft/draft_A1/entry');
  });

  it('reads a draft and its tab from the first load and waits for the app to show it before writing the default', () => {
    setHash('#/draft/draft_A1/sections');
    const replace = vi.spyOn(window.history, 'replaceState');
    const push = vi.spyOn(window.history, 'pushState');
    const onPlace = vi.fn();
    const { rerender } = renderHook(
      ({ place }: { place: NavPlace }) => useNavHistory(place, onPlace, VIEWS, TABS),
      { initialProps: { place: PLACE_DUE } },
    );
    expect(onPlace).toHaveBeenCalledTimes(1);
    expect(onPlace).toHaveBeenCalledWith(PLACE_SECTIONS);

    // The app still shows its default while it checks the list: the address keeps the place it loaded with.
    rerender({ place: PLACE_DUE });
    expect(window.location.hash).toBe('#/draft/draft_A1/sections');
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();

    // The app shows that place: no entry is written.
    rerender({ place: PLACE_SECTIONS });
    expect(window.location.hash).toBe('#/draft/draft_A1/sections');
    expect(push).not.toHaveBeenCalled();

    // A draft that is not there falls back to Drafts, and that address is pushed.
    rerender({ place: PLACE_DRAFTS });
    expect(push).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe('#/drafts');
    expect(replace).not.toHaveBeenCalled();
  });

  it('keeps an unknown first-load hash for the default place', () => {
    setHash('#/admin');
    const replace = vi.spyOn(window.history, 'replaceState');
    const push = vi.spyOn(window.history, 'pushState');
    const onPlace = vi.fn();
    const { rerender } = renderHook(
      ({ place }: { place: NavPlace }) => useNavHistory(place, onPlace, VIEWS, TABS),
      { initialProps: { place: PLACE_DUE } },
    );
    expect(onPlace).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#/admin');

    // The first move writes an address of ours and pushes it.
    rerender({ place: PLACE_DRAFTS });
    expect(window.location.hash).toBe('#/drafts');
    expect(push).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
  });

  it('pushes a new place and pushes nothing for the same place twice', () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    const push = vi.spyOn(window.history, 'pushState');
    const onPlace = vi.fn();
    const { rerender } = renderHook(
      ({ place }: { place: NavPlace }) => useNavHistory(place, onPlace, VIEWS, TABS),
      { initialProps: { place: PLACE_DRAFTS } },
    );
    // The first place on the page's own address writes nothing and adds no entry.
    expect(window.location.hash).toBe('');
    expect(replace).not.toHaveBeenCalled();
    const afterFirst = window.history.length;

    rerender({ place: PLACE_ENTRY });
    expect(window.location.hash).toBe('#/draft/draft_A1/entry');
    expect(push).toHaveBeenCalledTimes(1);
    expect(window.history.length).toBe(afterFirst + 1);

    rerender({ place: { ...PLACE_ENTRY } });
    rerender({ place: { ...PLACE_ENTRY } });
    expect(push).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
    expect(window.history.length).toBe(afterFirst + 1);

    rerender({ place: PLACE_SECTIONS });
    expect(push).toHaveBeenCalledTimes(2);
    expect(window.location.hash).toBe('#/draft/draft_A1/sections');
    expect(replace).not.toHaveBeenCalled();
  });

  it('calls onPlace with the parsed place on popstate and does not push it back', () => {
    const push = vi.spyOn(window.history, 'pushState');
    const onPlace = vi.fn();
    const { rerender } = renderHook(
      ({ place }: { place: NavPlace }) => useNavHistory(place, onPlace, VIEWS, TABS),
      { initialProps: { place: PLACE_ENTRY } },
    );
    setHash('#/due');
    dispatchPopstate();
    expect(onPlace).toHaveBeenCalledTimes(1);
    expect(onPlace).toHaveBeenLastCalledWith(PLACE_DUE);
    expect(push).not.toHaveBeenCalled();

    // The app now renders the place Back landed on: the address is already there, so nothing is pushed.
    rerender({ place: PLACE_DUE });
    expect(push).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#/due');
  });

  it('calls nothing for a hash we cannot read', () => {
    const onPlace = vi.fn();
    renderHook(() => useNavHistory(PLACE_DRAFTS, onPlace, VIEWS, TABS));
    const hostile = [
      '#/admin', '#/draft/..%2Fetc/entry', '#/draft/bad%20id/entry', '#/draft/a b/entry',
      '#/draft/draft_A1/notes', '#/draft/draft_A1', '#/not/ours', '#/drafts?title=Ramesh',
      '#/draft/Ramesh%20Kumar/entry', '#',
    ];
    for (const hash of hostile) {
      setHash(hash);
      const kept = window.location.hash;
      dispatchPopstate();
      expect(window.location.hash).toBe(kept);
    }
    expect(onPlace).not.toHaveBeenCalled();
  });

  it('works for Back and Forward after three moves', async () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    const push = vi.spyOn(window.history, 'pushState');
    const onPlace = vi.fn();
    const { rerender } = renderHook(
      ({ place }: { place: NavPlace }) => useNavHistory(place, onPlace, VIEWS, TABS),
      { initialProps: { place: PLACE_DUE } },
    );
    rerender({ place: PLACE_DRAFTS });
    rerender({ place: PLACE_ENTRY });
    rerender({ place: PLACE_SECTIONS });
    expect(window.location.hash).toBe('#/draft/draft_A1/sections');
    expect(replace).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledTimes(3);

    await goHistory(() => window.history.back());
    expect(window.location.hash).toBe('#/draft/draft_A1/entry');
    expect(onPlace).toHaveBeenLastCalledWith(PLACE_ENTRY);

    await goHistory(() => window.history.back());
    expect(window.location.hash).toBe('#/drafts');
    expect(onPlace).toHaveBeenLastCalledWith(PLACE_DRAFTS);

    // Back to the page's own first address shows the place first shown there.
    await goHistory(() => window.history.back());
    expect(window.location.hash).toBe('');
    expect(onPlace).toHaveBeenLastCalledWith(PLACE_DUE);
    expect(onPlace).toHaveBeenCalledTimes(3);

    await goHistory(() => window.history.forward());
    expect(window.location.hash).toBe('#/drafts');
    expect(onPlace).toHaveBeenLastCalledWith(PLACE_DRAFTS);

    await goHistory(() => window.history.forward());
    expect(window.location.hash).toBe('#/draft/draft_A1/entry');
    expect(onPlace).toHaveBeenLastCalledWith(PLACE_ENTRY);
    // Back and Forward never write history entries of their own.
    expect(push).toHaveBeenCalledTimes(3);
    expect(replace).not.toHaveBeenCalled();
  });

  it('shows the first place again when Back returns from the first pushed place to the page\'s own address', async () => {
    // The sign-in return keeps a foreign hash; it names no place of ours and is left as it is.
    setHash('#part');
    const replace = vi.spyOn(window.history, 'replaceState');
    const push = vi.spyOn(window.history, 'pushState');
    const onPlace = vi.fn();
    const { rerender } = renderHook(
      ({ place }: { place: NavPlace }) => useNavHistory(place, onPlace, VIEWS, TABS),
      { initialProps: { place: PLACE_DUE } },
    );
    expect(window.location.hash).toBe('#part');
    expect(onPlace).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();

    rerender({ place: PLACE_DRAFTS });
    expect(window.location.hash).toBe('#/drafts');
    expect(push).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();

    await goHistory(() => window.history.back());
    expect(window.location.hash).toBe('#part');
    expect(onPlace).toHaveBeenCalledTimes(1);
    expect(onPlace).toHaveBeenLastCalledWith(PLACE_DUE);
    expect(push).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
  });

  it('removes the listener on unmount', () => {
    const onPlace = vi.fn();
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = renderHook(() => useNavHistory(PLACE_DRAFTS, onPlace, VIEWS, TABS));
    unmount();
    expect(remove).toHaveBeenCalledWith('popstate', expect.any(Function));
    setHash('#/due');
    dispatchPopstate();
    expect(onPlace).not.toHaveBeenCalled();
  });

  it('stays stable when onPlace, views and tabs are new on every render', () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    const push = vi.spyOn(window.history, 'pushState');
    const first = vi.fn();
    const second = vi.fn();
    const add = vi.spyOn(window, 'addEventListener');
    const { rerender } = renderHook(
      ({ onPlace, views, tabs }: { onPlace: (p: NavPlace) => void; views: readonly string[]; tabs: readonly string[] }) =>
        useNavHistory(PLACE_DRAFTS, onPlace, views, tabs),
      { initialProps: { onPlace: first, views: [...VIEWS], tabs: [...TABS] } },
    );
    expect(add.mock.calls.filter(([name]) => name === 'popstate')).toHaveLength(1);

    for (let i = 0; i < 4; i += 1) {
      rerender({ onPlace: second, views: [...VIEWS], tabs: [...TABS] });
    }
    expect(add.mock.calls.filter(([name]) => name === 'popstate')).toHaveLength(1);
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();

    setHash('#/due');
    dispatchPopstate();
    expect(second).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledWith(PLACE_DUE);
    expect(first).not.toHaveBeenCalled();
  });

  it('leaves the address alone when the place carries an id that is not plain', () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    const push = vi.spyOn(window.history, 'pushState');
    setHash('#/due');
    replace.mockClear();
    const onPlace = vi.fn();
    renderHook(() => useNavHistory({ view: 'drafts', draft: 'Ramesh Kumar', tab: 'entry' }, onPlace, VIEWS, TABS));
    expect(window.location.hash).toBe('#/due');
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  // Review 40b item 3: Back onto a ghost draft entry makes the app fall back to Drafts. That fallback replaces the
  // ghost entry instead of pushing #/drafts, so Back can leave instead of bouncing onto the same entry again.
  it('replaces the entry instead of pushing when the app asks for the next write to replace', () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    const push = vi.spyOn(window.history, 'pushState');
    const onPlace = vi.fn();
    const { rerender, result } = renderHook(
      ({ place }: { place: NavPlace }) => useNavHistory(place, onPlace, VIEWS, TABS),
      { initialProps: { place: PLACE_ENTRY } },
    );
    // The first place kept the page's own address; a move to Drafts would normally push.
    expect(window.location.hash).toBe('');
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    result.current.replaceNext();
    rerender({ place: PLACE_DRAFTS });
    expect(window.location.hash).toBe('#/drafts');
    expect(push).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith(null, '', '#/drafts');

    // The flag is spent: the next new place pushes again.
    rerender({ place: PLACE_SECTIONS });
    expect(window.location.hash).toBe('#/draft/draft_A1/sections');
    expect(push).toHaveBeenCalledTimes(1);
  });

  // Review 40c item 3: the replacement applies even when the place shown does not change (a ghost entry reached while
  // that same place is already in front): the address is rewritten at once, and the flag is spent.
  it('replaces the entry at once when replaceNext is asked for and the place stays the same', () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    const push = vi.spyOn(window.history, 'pushState');
    const onPlace = vi.fn();
    const { rerender, result } = renderHook(
      ({ place }: { place: NavPlace }) => useNavHistory(place, onPlace, VIEWS, TABS),
      { initialProps: { place: PLACE_DRAFTS } },
    );
    replace.mockClear();
    // Back landed on a ghost draft entry: the address names the ghost while the place shown is still Drafts.
    setHash('#/draft/draft_A1/entry');
    dispatchPopstate();
    expect(onPlace).toHaveBeenLastCalledWith(PLACE_ENTRY);
    rerender({ place: PLACE_DRAFTS });
    act(() => {
      result.current.replaceNext();
    });
    expect(window.location.hash).toBe('#/drafts');
    expect(replace).toHaveBeenCalledWith(null, '', '#/drafts');
    expect(push).not.toHaveBeenCalled();

    // The flag is spent: the next new place pushes an entry again.
    rerender({ place: PLACE_SECTIONS });
    expect(push).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe('#/draft/draft_A1/sections');
  });

  // Review 40b item 1: a switch the app refused (a write the store refused) keeps the draft that is still shown, and
  // the address is put back on that place instead of staying on the place Back or Forward asked for.
  it('puts the shown place back into the address when the app restores it after a refused move', () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    const push = vi.spyOn(window.history, 'pushState');
    const onPlace = vi.fn();
    const { result } = renderHook(() => useNavHistory(PLACE_ENTRY, onPlace, VIEWS, TABS));
    replace.mockClear();
    setHash('#/due');
    dispatchPopstate();
    expect(onPlace).toHaveBeenLastCalledWith(PLACE_DUE);
    result.current.syncAddress();
    expect(window.location.hash).toBe('#/draft/draft_A1/entry');
    expect(replace).toHaveBeenLastCalledWith(null, '', '#/draft/draft_A1/entry');
    expect(push).not.toHaveBeenCalled();

    // The address and the shown place agree again, so a later Back is not pushed back by the effect.
    setHash('#/drafts');
    dispatchPopstate();
    expect(window.location.hash).toBe('#/drafts');
    expect(push).not.toHaveBeenCalled();
  });
});
