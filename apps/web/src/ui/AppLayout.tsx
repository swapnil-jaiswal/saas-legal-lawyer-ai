import { useId, useState } from 'react';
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
 * the page body. Below 640px the navigation folds behind the Menu button.
 *
 * The button sits outside the navigation landmark: a landmark takes its name
 * from a label, so a toggle inside it would either steal the name or need a
 * second one, and aria-expanded belongs on the control that opens the region.
 */
export function AppLayout({ email, nav, current, onNavigate, onSignOut, banner, children }: AppLayoutProps) {
  const t = useT();
  const [menuOpen, setMenuOpen] = useState(false);
  const navId = useId();

  const select = (id: string) => {
    // Picking a destination means the menu has done its job on a phone.
    setMenuOpen(false);
    onNavigate(id);
  };

  return (
    <div className="app-layout">
      <header className="app-layout__header">
        <button
          type="button"
          className="app-layout__menu"
          aria-expanded={menuOpen}
          aria-controls={navId}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <Icon name="menu" size={18} />
          {t('frame.layout.menu')}
        </button>
        <span className="app-layout__brand">Arzi</span>
        <div className="app-layout__actions">
          {email !== null ? (
            <span className="app-layout__email muted" style={{ fontSize: '0.9375rem' }}>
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
      <nav
        id={navId}
        aria-label={t('workspace.nav.main')}
        className={menuOpen ? 'app-layout__nav app-layout__nav--open' : 'app-layout__nav'}
      >
        {nav.map((item) => {
          const iconName = Object.prototype.hasOwnProperty.call(NAV_ICONS, item.id) ? NAV_ICONS[item.id] : undefined;
          return (
            <button
              key={item.id}
              type="button"
              className="app-layout__nav-item"
              aria-current={item.id === current ? 'page' : undefined}
              onClick={() => select(item.id)}
            >
              {iconName !== undefined ? <Icon name={iconName} size={18} /> : null}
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
