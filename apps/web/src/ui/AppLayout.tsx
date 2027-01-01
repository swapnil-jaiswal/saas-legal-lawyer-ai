import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { AppLayoutProps } from '../contract';
import { useT } from '../i18n/language';
import { Icon } from './Icon';
import type { IconName } from './icons';
import './layout.css';

// A small mark before each destination word, matched by the destination id. Any other id keeps only its word.
const NAV_ICONS: Record<string, IconName> = {
  due: 'calendar-clock',
  drafts: 'files',
  backup: 'archive',
  settings: 'settings',
};

// From this width the view bar stands before the page in the page's code, as it does on the screen.
const WIDE_QUERY = '(min-width: 640px)';

// Every call makes its own query list when the platform gives one; a test DOM without matchMedia keeps the wide frame.
function wideQuery(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
  return window.matchMedia(WIDE_QUERY);
}

const subscribeWide = (onChange: () => void): (() => void) => {
  const query = wideQuery();
  if (query === null || typeof query.addEventListener !== 'function') return () => {};
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

const wideSnapshot = (): boolean => {
  const query = wideQuery();
  return query === null ? true : query.matches;
};

// The page body ends the code before the bar on a phone, so the keys reach the page first; the bar on a phone is drawn
// at its foot by layout.css alone. From 640 px the bar (or the rail) stands before the page in the code as before.
function useWideFrame(): boolean {
  return useSyncExternalStore(subscribeWide, wideSnapshot, () => true);
}

// DM-2: the foot bar reserves a centre cell only while the mic is actually in the cell. The mic
// (features/dictation/DictationMicButton) marks the body with data-dictate-cell="on" when a phone's bar is at its
// foot and the keyboard is closed; the layout reads that mark and adds the empty cell, no dictation state in the frame.
const readDictateCell = (): boolean =>
  typeof document !== 'undefined' && document.body.dataset.dictateCell === 'on';

function useDictateCell(): boolean {
  const [on, setOn] = useState<boolean>(readDictateCell);
  useEffect(() => {
    let seen = readDictateCell();
    setOn(seen);
    const watch =
      typeof MutationObserver === 'function'
        ? new MutationObserver(() => {
            const next = readDictateCell();
            if (next !== seen) {
              seen = next;
              setOn(next);
            }
          })
        : null;
    watch?.observe(document.body, { attributes: true, attributeFilter: ['data-dictate-cell'] });
    return () => watch?.disconnect();
  }, []);
  return on;
}

/** AppLayoutProps plus the aria-current value for the current item: 'page' by default, 'true' for Drafts inside a draft. */
export interface AppLayoutFrameProps extends AppLayoutProps {
  currentKind?: 'page' | 'true';
  /** While a draft is open the laptop rail shrinks to a 64 px column of icons with 11 px words under them. */
  railCompact?: boolean;
  /**
   * While a modal panel (New draft) is open the bar is inert. It is bound to that state here, where the bar renders,
   * so the bar the frame draws anew when the window crosses 640 px is inert too, not only the one there at opening.
   */
  navInert?: boolean;
  /**
   * Whether an open draft is the page in front. On a phone (below 640 px) the "Arzi / Sign out" bar is then not drawn:
   * the case header is the top of the screen, and Sign out stays in Settings, under Account. A laptop keeps its bar.
   */
  draftFront?: boolean;
}

/**
 * The frame around every signed-in screen: header, navigation, banner slot and
 * the page body. The views are always in sight: a bar at the foot of a phone, a
 * row under the header on a wider screen and a rail on the left of a laptop.
 * It is one list of buttons in one place in the page, and only layout.css moves it.
 * It also draws the one polite live region of the app (#app-announcer, ui/announce.ts writes into it).
 */
export function AppLayout({ email, nav, current, onNavigate, onSignOut, banner, children,
  currentKind = 'page', railCompact = false, navInert = false, draftFront = false }: AppLayoutFrameProps) {
  const t = useT();
  const navRef = useRef<HTMLElement>(null);
  const wide = useWideFrame();
  const dictateCellOn = useDictateCell();
  // A phone with the mic in the bar's centre cell: the bar keeps its four views and reserves the centre cell (third of five).
  const dictateCell = !wide && dictateCellOn;

  // On a phone the views stick to the foot of the window. A field that takes the focus behind them is moved up
  // until it stands clear; the browser alone does not do this for a bar that sticks.
  useEffect(() => {
    const clear = (event: FocusEvent) => {
      const bar = navRef.current;
      const target = event.target;
      if (bar === null || !(target instanceof HTMLElement) || bar.contains(target)) return;
      if (getComputedStyle(bar).position !== 'sticky' || getComputedStyle(bar).bottom === 'auto') return;
      // A field always; anything else only when the keyboard brought the focus, so a tapped list or text does not jump.
      // A browser that does not know :focus-visible treats every focus as from the keyboard.
      let keyboard = true;
      try {
        keyboard = target.matches(':focus-visible');
      } catch {
        // Older browser: keep the old behaviour.
      }
      if (!keyboard && !target.matches('input, select, textarea, [contenteditable="true"]')) return;
      const box = target.getBoundingClientRect();
      const barTop = bar.getBoundingClientRect().top;
      if (box.height > barTop - 16) return;
      // DM-2: while the foot mic is drawn it stands raised 12 px above the bar, so the field keeps 16 px from its rise.
      const clearance = document.body.dataset.dictationMic === 'on' ? 16 : 8;
      const under = box.bottom - barTop + clearance;
      if (under > 0) window.scrollBy(0, under);
    };
    document.addEventListener('focusin', clear);
    return () => document.removeEventListener('focusin', clear);
  }, []);

  // The bar's measured height, kept on the root as --phone-nav-h: a draft's next-line bar stacks above the bar and
  // the page's scroll padding clears both, however tall large text makes the bar. Crossing 640 px draws the bar at
  // another place in the page, so the effect runs again with the new element; a detached node reports 0 and is ignored.
  useEffect(() => {
    const bar = navRef.current;
    const root = document.documentElement;
    if (bar === null) return undefined;
    const write = (): void => {
      if (!bar.isConnected) return;
      root.style.setProperty('--phone-nav-h', `${Math.ceil(bar.getBoundingClientRect().height)}px`);
    };
    write();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(write);
    if (observer !== null) observer.observe(bar);
    return () => {
      observer?.disconnect();
      root.style.removeProperty('--phone-nav-h');
    };
  }, [wide]);

  // The landmark's name is a catalogue word: English reads "Main", so the screens that go from one page to
  // another and the tests that pin that name find it. It is not a button and not a word the advocate reads.
  const navElement = (
    <nav ref={navRef} aria-label={t('workspace.nav.main')} className="app-layout__nav" inert={navInert || undefined}>
      {nav.map((item, index) => {
        const iconName = Object.prototype.hasOwnProperty.call(NAV_ICONS, item.id) ? NAV_ICONS[item.id] : undefined;
        return (
          <Fragment key={item.id}>
            {dictateCell && index === Math.floor(nav.length / 2) ? (
              <span className="app-layout__nav-slot" data-dictate-cell="true" />
            ) : null}
            <button
              type="button"
              className="app-layout__nav-item"
              aria-current={item.id === current ? currentKind : undefined}
              onClick={() => onNavigate(item.id)}
            >
              {iconName !== undefined ? <Icon name={iconName} size={20} /> : null}
              <span className="app-layout__nav-word">{item.label}</span>
            </button>
          </Fragment>
        );
      })}
    </nav>
  );

  return (
    <div className={['app-layout', railCompact ? 'app-layout--rail-compact' : '', draftFront ? 'app-layout--draft-front' : '']
      .filter((name) => name !== '').join(' ')}>
      <header className="app-layout__header">
        <span className="app-layout__brand">Arzi</span>
        <div className="app-layout__actions">
          {email !== null ? (
            <span className="app-layout__email muted">
              {email}
            </span>
          ) : null}
          <button type="button" className="app-layout__signout" onClick={onSignOut}>
            <Icon name="log-out" size={18} />
            {t('frame.layout.sign_out')}
          </button>
        </div>
      </header>
      {wide ? navElement : null}
      {banner !== undefined && banner !== null ? <div className="app-layout__banner">{banner}</div> : null}
      <main className="app-layout__main">{children}</main>
      {wide ? null : navElement}
      <p id="app-announcer" className="visually-hidden" aria-live="polite" />
    </div>
  );
}
