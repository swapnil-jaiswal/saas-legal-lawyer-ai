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
   * Answers the move it undid (the replay target), for a question that owns it to hand to goAgain later.
   * `keepReplay`: a move refused while another question is open; the replay target kept for that question stays as it
   * is, so the refused move can never become what goAgain replays (review 23).
   */
  returnToShown(keepReplay?: boolean): ReplayTarget | null;
  /**
   * After returnToShown, once the advocate accepts the move after all: moves the browser forward (or back) to the entry
   * that was asked for, again without rewriting any entry. A `target` handed in (the one the question captured when it
   * opened) is replayed instead of the last one kept, so a later refused move cannot change where the first question's
   * answer goes. The entry is reached by its own position in the trail, never by a step count from wherever the
   * browser happens to be (review 25). Resolves true once the browser is on that entry (its position and its address
   * both checked: two entries may share an address), true at once when nothing was returned, and false when the
   * browser went anywhere else or did not move in time: the caller then leaves the move undone.
   */
  goAgain(target?: ReplayTarget | null): Promise<boolean>;
  /**
   * Runs `run` once a move returnToShown started has landed (or its wait has lapsed), at once when none is under way.
   * A question about a refused move opens through this, so the address and the browser's entry agree with the place
   * shown before the advocate can answer.
   */
  whenSettled(run: () => void): void;
}

/**
 * A move returnToShown undid: how far it went, the address it reached and the position of that entry in the trail.
 * goAgain goes back to `pos`; `delta` says only how far the undone move went. `sheet` is set when that entry was a
 * closed sheet's own entry, which shares its page's address and position one step after it.
 */
export interface ReplayTarget { readonly delta: number; readonly hash: string; readonly pos: number; readonly sheet?: true }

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

// ---- A full-screen sheet's own history entry -----------------------------------------------------------------------
// Below 1024 px a side sheet covers the whole screen, so the phone's Back is the way out of it. Opening such a sheet
// adds one entry at the same address (the same place, the same position); Back from it closes the sheet and the page
// behind stays as it was: the pop is never handed to the app as a move. A sheet closed by its own buttons steps back
// over its entry, so the trail holds no dead step.

const SHEET_FIELD = 'arziSheet';
/** How long the step back over a closed sheet's entry is waited for before the trail is taken as settled. */
export const SHEET_BACK_MS = 1000;

const sheetIdOf = (state: unknown): number | null => {
  if (typeof state !== 'object' || state === null) return null;
  const value = (state as Record<string, unknown>)[SHEET_FIELD];
  return typeof value === 'number' ? value : null;
};

/** Whether the entry the browser is on is a sheet's own entry. */
export const isSheetEntry = (state: unknown): boolean => sheetIdOf(state) !== null;

// `href` is null once a new place was written over the sheet's entry: then no pop is the sheet's alone.
interface OpenSheet { id: number; href: string | null; onBack: () => void }
let sheetSeq = 0;
// The sheet whose entry is in the trail, while it is open.
let openSheet: OpenSheet | null = null;
// A closed sheet whose entry waits to be stepped back over (a sheet opened at once after it takes the entry instead).
let releasing: { id: number; timer: ReturnType<typeof setTimeout> } | null = null;
// The step back over a closed sheet's entry, once asked of the browser: its pop is not a move of the advocate.
let backPending: { href: string; timer: ReturnType<typeof setTimeout> } | null = null;
// Work that waits for that step back to land: a sheet opened meanwhile, an address write of the app.
const afterBack: Array<() => void> = [];
let lastPop: { event: Event; took: boolean } | null = null;
let sheetListening = false;
// The address of the sheet entry the browser is on (open or already closed), or null on any other entry.
let sheetHere: string | null = null;

const flushAfterBack = (): void => {
  for (const run of afterBack.splice(0)) run();
};

const settleBack = (): void => {
  if (backPending !== null) clearTimeout(backPending.timer);
  backPending = null;
  flushAfterBack();
};

/**
 * Whether this pop belongs to a sheet and not to the app: the step back over a closed sheet's entry, or the Back that
 * leaves an open sheet's entry for the page behind it (the sheet is closed here). Asked by every popstate listener, it
 * answers each event once and gives the same answer again to the next listener.
 */
export const takeSheetPop = (event: Event): boolean => {
  if (lastPop !== null && lastPop.event === event) return lastPop.took;
  const was = sheetHere;
  const href = window.location.href;
  sheetHere = isSheetEntry(window.history.state) ? href : null;
  let took = false;
  if (backPending !== null) {
    took = href === backPending.href;
    settleBack();
  } else if (openSheet !== null && sheetIdOf(window.history.state) !== openSheet.id) {
    const sheet = openSheet;
    openSheet = null;
    took = href === sheet.href;
    sheet.onBack();
  } else if (was !== null && was === href) {
    // Back from the entry of a sheet already closed, to the page it stood on: the place does not change.
    took = true;
  }
  lastPop = { event, took };
  return took;
};

/** Runs once the step back over a closed sheet's entry has landed, or at once when none is under way. */
export const whenSheetSettled = (run: () => void): void => {
  if (backPending === null) run();
  else afterBack.push(run);
};

/** Whether a step back over a closed sheet's entry is under way. */
export const sheetBackPending = (): boolean => backPending !== null;

/** Whether a closed sheet's step back over its entry is due (waiting its turn) or under way. */
export const sheetStepPending = (): boolean => releasing !== null || backPending !== null;

/**
 * Runs `run` once no closed sheet's step back over its entry is left in the way: after that step's popstate has
 * landed, or at once when none is due (a wide screen, or an entry an address write took over).
 */
export const whenSheetClosed = (run: () => void): void => {
  if (!sheetStepPending()) run();
  else afterBack.push(run);
};

/**
 * The app wrote a new place over a sheet's entry: that entry is gone, so nothing steps back over it. A sheet still open
 * (the "More" menu, left open while a tab was chosen by keyboard) still closes on the next Back, but that Back is the
 * app's own move too: it leads to another place, which the screen has to show.
 */
export const sheetEntryOverwritten = (): void => {
  if (openSheet !== null) openSheet.href = null;
  const stepDue = releasing !== null;
  if (releasing !== null) clearTimeout(releasing.timer);
  releasing = null;
  sheetHere = null;
  // No step back over the closed sheet's entry is due any more: nothing is left to wait for.
  if (stepDue) flushAfterBack();
};

const stepBackOver = (id: number): void => {
  releasing = null;
  if (sheetIdOf(window.history.state) !== id) {
    // The entry is gone (taken over while the step waited its turn): no step is due, nothing is left to wait for.
    flushAfterBack();
    return;
  }
  backPending = { href: window.location.href, timer: setTimeout(settleBack, SHEET_BACK_MS) };
  window.history.back();
};

/**
 * Adds one history entry for a full-screen sheet at the address shown. Back from it calls onBack (the sheet's close)
 * and changes nothing else. The answer releases the entry when the sheet closes in any other way: the browser then
 * steps back over it, unless a sheet opened at once after takes it, or the app wrote a new place over it.
 */
export const pushSheetEntry = (onBack: () => void): (() => void) => {
  if (!sheetListening) {
    sheetListening = true;
    window.addEventListener('popstate', (event) => { takeSheetPop(event); });
  }
  const id = ++sheetSeq;
  let live = true;
  const claim = (): void => {
    if (!live) return;
    const state: unknown = window.history.state;
    const base = typeof state === 'object' && state !== null ? state as Record<string, unknown> : {};
    const entry = { ...base, [SHEET_FIELD]: id };
    if (releasing !== null && sheetIdOf(state) === releasing.id) {
      // The entry of a sheet that has just closed is still in the trail: this sheet takes it over.
      clearTimeout(releasing.timer);
      releasing = null;
      window.history.replaceState(entry, '', window.location.href);
      openSheet = { id, href: window.location.href, onBack };
      sheetHere = window.location.href;
      // No step back over the closed sheet's entry is due any more: nothing is left to wait for.
      flushAfterBack();
      return;
    }
    window.history.pushState(entry, '', window.location.href);
    openSheet = { id, href: window.location.href, onBack };
    sheetHere = window.location.href;
  };
  whenSheetSettled(claim);
  return () => {
    live = false;
    if (openSheet === null || openSheet.id !== id) return;
    openSheet = null;
    if (releasing !== null) clearTimeout(releasing.timer);
    // The step back waits a turn, so an address write or a sheet that opens in the same render goes first.
    releasing = { id, timer: setTimeout(() => stepBackOver(id), 0) };
  };
};

/**
 * Keeps the address in step with the place shown: a new place pushes one history entry (the first one replaces), and
 * Back or Forward calls onPlace with the place of that entry. Same place twice pushes nothing.
 * `holding` answers whether a question holds the place shown (review 27): Forward onto the entry a closed sheet left,
 * which names the place still shown, is then handed to onPlace too, so the app's guard sees it and refuses it, instead
 * of the hook dropping it as no move.
 */
export const useNavHistory = (place: NavPlace, onPlace: (place: NavPlace) => void,
  views: readonly string[], tabs: readonly string[], holding?: () => boolean): NavHistoryHandle => {
  // The caller may make onPlace, views or tabs anew on every render; keep the latest in refs so that the listener is
  // attached once and no effect re-runs on their identity.
  const onPlaceRef = useRef(onPlace);
  const holdingRef = useRef(holding);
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
  // Ends a goAgain under way: it arrived only when a pop landed on its own entry, at that position and address.
  const settle = (popped = false): void => {
    const waiting = settleRef.current;
    settleRef.current = null;
    if (waiting === null) return;
    waiting.resolve(popped && posRef.current === waiting.pos && window.location.hash === waiting.hash
      && isSheetEntry(window.history.state) === waiting.sheet);
  };
  const expectPop = (at: number): void => {
    ignorePopRef.current = at;
    if (ignoreTimerRef.current !== null) clearTimeout(ignoreTimerRef.current);
    ignoreTimerRef.current = setTimeout(() => {
      ignoreTimerRef.current = null;
      settle();
      endExpect();
    }, IGNORE_POP_MS);
  };
  // The move returnToShown undid: how far it went and the address it reached, for goAgain.
  const undoneRef = useRef<ReplayTarget | null>(null);
  const settleRef = useRef<{ resolve: (arrived: boolean) => void; pos: number; hash: string; sheet: boolean } | null>(null);
  // Callers waiting for a pop the hook caused itself (returnToShown) to land before it can know where the browser is:
  // run once that move has landed or its wait has lapsed.
  // A waiter runs once the hook's own move has landed (or lapsed); `cancel` settles a waiting promise with false when
  // the hook goes away before that.
  const expectWaitersRef = useRef<Array<{ run: () => void; cancel?: () => void }>>([]);
  const endExpect = (): void => {
    ignorePopRef.current = null;
    if (ignoreTimerRef.current !== null) clearTimeout(ignoreTimerRef.current);
    ignoreTimerRef.current = null;
    for (const waiter of expectWaitersRef.current.splice(0)) waiter.run();
  };
  const currentPos = (): number => {
    if (posRef.current === null) posRef.current = posOf(window.history.state);
    return posRef.current;
  };
  // A sheet's entry shares the position of the page it stands on and sits one step after it (a new place written over
  // it takes the next position), so on a sheet's entry the browser stands one step further than its position says.
  // Every step the hook asks of the browser is counted this way, so the entry a closed sheet left can never make a
  // replay stop one entry short (review 27).
  const stepsTo = (pos: number, sheet: boolean): number =>
    pos + (sheet ? 1 : 0) - (currentPos() + (isSheetEntry(window.history.state) ? 1 : 0));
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
      returnToShown: (keepReplay = false) => {
        const here = currentPos();
        const shown = shownPosRef.current;
        if (!keepReplay) undoneRef.current = null;
        if (shown === null || shown === here) {
          handleRef.current?.syncAddress();
          return null;
        }
        let hash: string;
        try {
          hash = placeToHash(placeRef.current);
        } catch {
          return null;
        }
        // The browser may stand on a closed sheet's entry (one step after its page): that entry is the one undone.
        const onSheet = isSheetEntry(window.history.state);
        const undone: ReplayTarget = onSheet
          ? { delta: here - shown, hash: window.location.hash, pos: here, sheet: true }
          : { delta: here - shown, hash: window.location.hash, pos: here };
        if (!keepReplay) undoneRef.current = undone;
        expectPop(shown);
        lastHashRef.current = hash;
        firstHashRef.current = null;
        window.history.go(stepsTo(shown, false));
        return undone;
      },
      goAgain: (target) => {
        const undone = target === undefined ? undoneRef.current : target;
        undoneRef.current = null;
        if (undone === null) return Promise.resolve(true);
        const run = (): Promise<boolean> => {
          // The captured entry by its own position: a step count taken from wherever the browser is now would land
          // elsewhere once another move has shifted it (review 25).
          // A closed sheet's entry counts as one step of its own, on either side (review 27).
          const sheet = undone.sheet === true;
          const step = stepsTo(undone.pos, sheet);
          if (step === 0) {
            return Promise.resolve(window.location.hash === undone.hash && isSheetEntry(window.history.state) === sheet);
          }
          return new Promise<boolean>((resolve) => {
            settle();
            settleRef.current = { resolve, pos: undone.pos, hash: undone.hash, sheet };
            expectPop(undone.pos);
            lastHashRef.current = undone.hash;
            firstHashRef.current = null;
            window.history.go(step);
          });
        };
        // returnToShown's move back to the entry shown may still be on its way when the answer is given: counting a
        // step from the entry it is leaving would find no step left and write over the trail. Wait for it to land.
        const inFlight = ignorePopRef.current;
        if (inFlight !== null && inFlight !== currentPos()) {
          return new Promise<boolean>((resolve) => {
            expectWaitersRef.current.push({
              run: () => { void run().then(resolve); },
              cancel: () => { resolve(false); },
            });
          });
        }
        return run();
      },
      whenSettled: (run) => {
        const inFlight = ignorePopRef.current;
        if (inFlight === null || inFlight === currentPos()) run();
        else expectWaitersRef.current.push({ run });
      },
    };
  }

  useEffect(() => {
    onPlaceRef.current = onPlace;
    holdingRef.current = holding;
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
    if (sheetBackPending()) {
      // The browser is still stepping back over a closed sheet's entry: the new place is written once it has landed,
      // so the step back cannot carry the new entry away.
      whenSheetSettled(() => setWriteTick((tick) => tick + 1));
      return;
    }
    if (isSheetEntry(window.history.state)) {
      // A new place while the browser is on a sheet's entry takes that entry over, one step after the page behind it.
      const next = currentPos() + 1;
      window.history.replaceState({ [POS_FIELD]: next }, '', hash);
      posRef.current = next;
      sheetEntryOverwritten();
    } else if (lastHashRef.current === null || replaceNextRef.current) {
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
    const waiters = expectWaitersRef.current;
    const onPop = (event: PopStateEvent): void => {
      // A pop that closes a sheet, or steps over a closed sheet's entry, is not a move: the place shown stays.
      if (takeSheetPop(event)) {
        posRef.current = posOf(window.history.state);
        return;
      }
      posRef.current = posOf(window.history.state);
      const expected = ignorePopRef.current;
      if (expected !== null) {
        settle(true);
        endExpect();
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
      // Forward onto the entry a closed sheet left, at the place still shown: nothing moves. While a question holds the
      // place, the app is told all the same (review 27): its guard refuses the move, and the question's own replay
      // then counts from this entry.
      if (isSheetEntry(window.history.state) && hash === lastHashRef.current) {
        if (holdingRef.current?.() === true) onPlaceRef.current(parsed);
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
      if (ignoreTimerRef.current !== null) {
        clearTimeout(ignoreTimerRef.current);
        ignoreTimerRef.current = null;
      }
      ignorePopRef.current = null;
      // Every waiter is settled when the hook goes: a waiting move answers false, a queued question is dropped.
      settle(false);
      for (const waiter of waiters.splice(0)) waiter.cancel?.();
    };
  }, []);

  return handleRef.current;
};
