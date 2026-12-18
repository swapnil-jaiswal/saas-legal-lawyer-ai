import { useEffect, useRef } from 'react';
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

/**
 * The frame around every signed-in screen: header, navigation, banner slot and
 * the page body. The views are always in sight: a bar at the foot of a phone, a
 * row under the header on a wider screen and a rail on the left of a laptop.
 * It is one list of buttons in one place in the page, and only layout.css moves it.
 */
export function AppLayout({ email, nav, current, onNavigate, onSignOut, banner, children }: AppLayoutProps) {
  const t = useT();
  const navRef = useRef<HTMLElement>(null);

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
      const under = box.bottom - barTop + 8;
      if (under > 0) window.scrollBy(0, under);
    };
    document.addEventListener('focusin', clear);
    return () => document.removeEventListener('focusin', clear);
  }, []);

  return (
    <div className="app-layout">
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
      {/* The landmark's name is a catalogue word: English reads "Main", so the screens that go from one page to
          another and the tests that pin that name find it. It is not a button and not a word the advocate reads. */}
      <nav ref={navRef} aria-label={t('workspace.nav.main')} className="app-layout__nav">
        {nav.map((item) => {
          const iconName = Object.prototype.hasOwnProperty.call(NAV_ICONS, item.id) ? NAV_ICONS[item.id] : undefined;
          return (
            <button
              key={item.id}
              type="button"
              className="app-layout__nav-item"
              aria-current={item.id === current ? 'page' : undefined}
              onClick={() => onNavigate(item.id)}
            >
              {iconName !== undefined ? <Icon name={iconName} size={20} /> : null}
              {item.label}
            </button>
          );
        })}
      </nav>
      {banner !== undefined && banner !== null ? <div className="app-layout__banner">{banner}</div> : null}
      <main className="app-layout__main">{children}</main>
    </div>
  );
}
