import { useId, useState } from 'react';
import type { AppLayoutProps } from '../contract';
import './layout.css';

/**
 * The frame around every signed-in screen: header, navigation, banner slot and
 * the page body. Below 640px the navigation folds behind the Menu button.
 *
 * The button sits outside the navigation landmark: a landmark takes its name
 * from a label, so a toggle inside it would either steal the name or need a
 * second one, and aria-expanded belongs on the control that opens the region.
 */
export function AppLayout({ email, nav, current, onNavigate, onSignOut, banner, children }: AppLayoutProps) {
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
          Menu
        </button>
        <span className="app-layout__brand">Arzi</span>
        <div className="app-layout__actions">
          {email !== null ? <span className="app-layout__email">{email}</span> : null}
          <button type="button" className="app-layout__signout" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </header>
      <nav
        id={navId}
        aria-label="Main"
        className={menuOpen ? 'app-layout__nav app-layout__nav--open' : 'app-layout__nav'}
      >
        {nav.map((item) => (
          <button
            key={item.id}
            type="button"
            className="app-layout__nav-item"
            aria-current={item.id === current ? 'page' : undefined}
            onClick={() => select(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>
      {banner !== undefined && banner !== null ? <div className="app-layout__banner">{banner}</div> : null}
      <main className="app-layout__main">{children}</main>
    </div>
  );
}
