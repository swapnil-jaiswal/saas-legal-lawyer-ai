// Back and Forward of the browser inside the app. The address holds only the view, the tab and the draft's own random
// id, never a title, a name or any text of the draft. Contract written first; piece N builds it and its tests. The
// exported names and types must not change; piece A wires them into App.tsx.
import { useEffect, useRef, useState } from 'react';

export interface NavPlace {
  view: string;
  /** The open draft's id, or null when no draft is in front. */
  draft: string | null;
  /** The workspace tab, only when a draft is in front. */
  tab: string | null;
}

// A view name, a tab name and a draft id are all plain: ASCII letters, digits, underscore and hyphen, 1 to 64 long.
// Anything else (a space, a dot, a slash, a percent sign, a fragment or a question mark) is refused, so a name or
// any text of a draft can never reach the address.
const SAFE_TOKEN = /^[A-Za-z0-9_-]{1,64}$/;

// The view that holds an open draft. Its hash is "#/draft/<id>/<tab>", as the contract's example shows.
const DRAFT_VIEW = 'drafts';

const isSafeToken = (value: unknown): value is string => typeof value === 'string' && SAFE_TOKEN.test(value);

/** The hash for a place, e.g. "#/drafts" or "#/draft/<id>/sections". */
export const placeToHash = (place: NavPlace): string => {
  if (!isSafeToken(place.view)) throw new RangeError('nav: the view is not a plain name');
  if (place.draft === null) {
    if (place.tab !== null) throw new RangeError('nav: a tab needs an open draft');
    return `#/${place.view}`;
  }
  if (!isSafeToken(place.draft)) throw new RangeError('nav: the draft id is not plain');
  if (!isSafeToken(place.tab)) throw new RangeError('nav: the tab is not a plain name');
  return `#/draft/${place.draft}/${place.tab}`;
};

/** The place in a hash, or null when the hash is not one of ours or names an unknown view or tab. */
export const hashToPlace = (hash: string, views: readonly string[], tabs: readonly string[]): NavPlace | null => {
  if (typeof hash !== 'string' || hash.length < 3 || !hash.startsWith('#/')) return null;
  const parts = hash.slice(2).split('/');
  if (parts.length === 1) {
    const [view] = parts;
    if (!isSafeToken(view) || !views.includes(view)) return null;
    return { view, draft: null, tab: null };
  }
  if (parts.length === 3 && parts[0] === 'draft') {
    const [, draft, tab] = parts;
    if (!isSafeToken(draft) || !isSafeToken(tab)) return null;
    if (!views.includes(DRAFT_VIEW) || !tabs.includes(tab)) return null;
    return { view: DRAFT_VIEW, draft, tab };
  }
  return null;
};

/** The handles App may call on the address: replacing the next entry, and putting a restored place back in the address. */
export interface NavHistoryHandle {
  /** The next address write replaces the current history entry instead of pushing a new one. */
  replaceNext(): void;
  /** Writes the place currently shown into the address, replacing what Back or Forward left there. */
  syncAddress(): void;
  /**
   * After a refused Back or Forward: moves the browser back to the entry of the place still shown, without rewriting
   * any entry, so the trail on both sides stays. When that entry's position is not known, falls back to syncAddress.
   */
  returnToShown(): void;
  /**
   * After returnToShown, once the advocate accepts the move after all: moves the browser forward (or back) to the entry
   * that was asked for, again without rewriting any entry. Resolves once the browser is there (at once when nothing
   * was returned).
   */
  goAgain(): Promise<void>;
}

// Each entry this hook pushes carries its position in the history state; the page's first entry (no state) is 0. A
// refused move can then go back exactly as many entries as it came, instead of overwriting the one it reached.
const POS_FIELD = 'arziPos';
/** How long a pop the hook caused itself is waited for before a pop is again the advocate's own. */
export const IGNORE_POP_MS = 1000;
const posOf = (state: unknown): number => {
  if (typeof state !== 'object' || state === null) return 0;
  const value = (state as Record<string, unknown>)[POS_FIELD];
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
};

/**
 * Keeps the address in step with the place shown: a new place pushes one history entry (the first one replaces), and
 * Back or Forward calls onPlace with the place of that entry. Same place twice pushes nothing.
 */
export const useNavHistory = (place: NavPlace, onPlace: (place: NavPlace) => void,
  views: readonly string[], tabs: readonly string[]): NavHistoryHandle => {
  // The caller may make onPlace, views or tabs anew on every render; keep the latest in refs so that the listener is
  // attached once and no effect re-runs on their identity.
  const onPlaceRef = useRef(onPlace);
  const viewsRef = useRef(views);
  const tabsRef = useRef(tabs);
  const lastHashRef = useRef<string | null>(null);
  // The place the address named when the page loaded, until the app shows it: the default place must not be written
  // over it in the meantime. Null once the address and the place agree again.
  const firstHashRef = useRef<string | null>(null);
  const readFirstHashRef = useRef(false);
  // Set by the app when the place it shows was reached by a fallback (a ghost draft entry): the address it came from is
  // replaced rather than pushed, so Back leaves instead of bouncing onto the same ghost entry again.
  const replaceNextRef = useRef(false);
  // The address the page opened on when it named no place of ours, and the place first shown for it: Back to that
  // address shows that place again. Null once a hash of ours was read on load.
  const foreignStartRef = useRef<string | null>(null);
  const startPlaceRef = useRef<NavPlace | null>(null);
  // Bumped by replaceNext so the write effect runs even when the place itself did not change (a ghost entry reached
  // while the place already shown is the same one).
  const [writeTick, setWriteTick] = useState(0);
  // The position of the entry the browser is on, and of the entry of the place shown. They differ only between a Back
  // or Forward and the app's answer to it. A pop the hook caused itself (returnToShown) is not handed to the app.
  const posRef = useRef<number | null>(null);
  const shownPosRef = useRef<number | null>(null);
  // The position a pop the hook caused itself is expected to land on. Only a pop that lands there is ignored, and the
  // expectation lapses after a short time, so a go() the browser did not carry out never swallows a real Back.
  const ignorePopRef = useRef<number | null>(null);
  const ignoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settle = (): void => {
    const done = settleRef.current;
    settleRef.current = null;
    done?.();
  };
  const expectPop = (at: number): void => {
    ignorePopRef.current = at;
    if (ignoreTimerRef.current !== null) clearTimeout(ignoreTimerRef.current);
    ignoreTimerRef.current = setTimeout(() => {
      ignoreTimerRef.current = null;
      ignorePopRef.current = null;
      settle();
    }, IGNORE_POP_MS);
  };
  // The move returnToShown undid: how far it went and the address it reached, for goAgain.
  const undoneRef = useRef<{ delta: number; hash: string } | null>(null);
  const settleRef = useRef<(() => void) | null>(null);
  const currentPos = (): number => {
    if (posRef.current === null) posRef.current = posOf(window.history.state);
    return posRef.current;
  };
  const placeRef = useRef(place);
  placeRef.current = place;
  const handleRef = useRef<NavHistoryHandle | null>(null);
  if (handleRef.current === null) {
    handleRef.current = {
      replaceNext: () => {
        replaceNextRef.current = true;
        setWriteTick((tick) => tick + 1);
      },
      syncAddress: () => {
        let hash: string;
        try {
          hash = placeToHash(placeRef.current);
        } catch {
          return;
        }
        firstHashRef.current = null;
        shownPosRef.current = currentPos();
        if (window.location.hash === hash) {
          lastHashRef.current = hash;
          return;
        }
        window.history.replaceState(window.history.state, '', hash);
        lastHashRef.current = hash;
      },
      returnToShown: () => {
        const here = currentPos();
        const shown = shownPosRef.current;
        undoneRef.current = null;
        if (shown === null || shown === here) {
          handleRef.current?.syncAddress();
          return;
        }
        let hash: string;
        try {
          hash = placeToHash(placeRef.current);
        } catch {
          return;
        }
        undoneRef.current = { delta: here - shown, hash: window.location.hash };
        expectPop(shown);
        lastHashRef.current = hash;
        firstHashRef.current = null;
        window.history.go(shown - here);
      },
      goAgain: () => {
        const undone = undoneRef.current;
        undoneRef.current = null;
        if (undone === null) return Promise.resolve();
        return new Promise<void>((resolve) => {
          settleRef.current?.();
          settleRef.current = resolve;
          expectPop(currentPos() + undone.delta);
          lastHashRef.current = undone.hash;
          firstHashRef.current = null;
          window.history.go(undone.delta);
        });
      },
    };
  }

  useEffect(() => {
    onPlaceRef.current = onPlace;
    viewsRef.current = views;
    tabsRef.current = tabs;
  });

  const { view, draft, tab } = place;

  // On first load the address is read once: a hash of ours opens that place (a view, or a draft and its tab) instead
  // of being replaced by the default view. A hash we cannot read is left to the place effect below.
  useEffect(() => {
    if (readFirstHashRef.current) return;
    readFirstHashRef.current = true;
    const parsed = hashToPlace(window.location.hash, viewsRef.current, tabsRef.current);
    if (parsed === null) {
      // The page's own address (none, or a hash that is not ours, such as one the sign-in return keeps) is left as it
      // is: the place shown first is remembered for it, and only a later move writes an address of ours.
      foreignStartRef.current = window.location.href;
      return;
    }
    let hash: string;
    try {
      hash = placeToHash(parsed);
    } catch {
      return;
    }
    lastHashRef.current = hash;
    firstHashRef.current = hash;
    onPlaceRef.current(parsed);
  }, []);

  useEffect(() => {
    let hash: string;
    try {
      hash = placeToHash({ view, draft, tab });
    } catch {
      // A place that cannot be written safely (an id that is not plain) leaves the address alone.
      return;
    }
    if (firstHashRef.current !== null) {
      // The place the address named waits for the app to show it: nothing is written over it until then.
      if (hash !== firstHashRef.current) return;
      firstHashRef.current = null;
      replaceNextRef.current = false;
      shownPosRef.current = currentPos();
      return;
    }
    if (hash === lastHashRef.current) {
      replaceNextRef.current = false;
      shownPosRef.current = currentPos();
      return;
    }
    if (lastHashRef.current === null && foreignStartRef.current !== null && !replaceNextRef.current) {
      // The first place on an address that is not ours: keep the page's own address and remember the place for it.
      startPlaceRef.current = { view, draft, tab };
      lastHashRef.current = hash;
      shownPosRef.current = currentPos();
      return;
    }
    if (lastHashRef.current === null || replaceNextRef.current) {
      window.history.replaceState(window.history.state, '', hash);
    } else {
      const next = currentPos() + 1;
      window.history.pushState({ [POS_FIELD]: next }, '', hash);
      posRef.current = next;
    }
    replaceNextRef.current = false;
    lastHashRef.current = hash;
    shownPosRef.current = currentPos();
    undoneRef.current = null;
  }, [view, draft, tab, writeTick]);

  useEffect(() => {
    const onPop = (): void => {
      posRef.current = posOf(window.history.state);
      const expected = ignorePopRef.current;
      if (expected !== null) {
        ignorePopRef.current = null;
        if (ignoreTimerRef.current !== null) clearTimeout(ignoreTimerRef.current);
        ignoreTimerRef.current = null;
        settle();
        // The hook's own move (returnToShown or goAgain) landed where it was sent: the app already shows that place
        // or is about to. A pop anywhere else is the advocate's own and is handled below.
        if (posRef.current === expected) return;
      }
      undoneRef.current = null;
      const read = hashToPlace(window.location.hash, viewsRef.current, tabsRef.current);
      // Back to the page's own first address shows the place first shown there; any other hash we cannot read changes
      // nothing.
      const parsed = read ?? (window.location.href === foreignStartRef.current ? startPlaceRef.current : null);
      if (parsed === null) return;
      let hash: string;
      try {
        hash = placeToHash(parsed);
      } catch {
        return;
      }
      // Remember the entry we are now on so the effect above does not push it again.
      firstHashRef.current = null;
      lastHashRef.current = hash;
      onPlaceRef.current(parsed);
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (ignoreTimerRef.current !== null) clearTimeout(ignoreTimerRef.current);
    };
  }, []);

  return handleRef.current;
};
