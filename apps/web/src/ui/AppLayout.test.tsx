// Labels chosen for this test (not in the table): the navigation landmark is named "Main".
// The views are always in it: no button folds them away on any screen.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AppLayoutProps } from '../contract';
import { AppLayout } from './AppLayout';

const nav = [
  { id: 'due', label: 'Due' },
  { id: 'drafts', label: 'Drafts' },
  { id: 'backup', label: 'Backup' },
];

const renderLayout = (over: Partial<AppLayoutProps> = {}) => {
  const props: AppLayoutProps = {
    email: 'advocate@example.com',
    nav,
    current: 'drafts',
    onNavigate: vi.fn(),
    onSignOut: vi.fn(),
    children: <p>Page body</p>,
    ...over,
  };
  render(<AppLayout {...props} />);
  return props;
};

// The viewport query the frame reads, fixed for one test: a phone (false) or a wider screen (true).
const originalMatchMedia = window.matchMedia;
const setViewportMatches = (matches: boolean): void => {
  const query = {
    matches,
    media: '(min-width: 640px)',
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  };
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: () => query });
};

afterEach(() => {
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: originalMatchMedia });
});

describe('AppLayout', () => {
  it('renders one button per nav item and marks the current one', () => {
    renderLayout();
    const navigation = screen.getByRole('navigation', { name: 'Main' });
    const buttons = within(navigation).getAllByRole('button');
    expect(buttons).toHaveLength(3);
    expect(within(navigation).getByRole('button', { name: 'Drafts' })).toHaveAttribute('aria-current', 'page');
    expect(within(navigation).getByRole('button', { name: 'Due' })).not.toHaveAttribute('aria-current');
  });

  it('calls onNavigate with the item id', async () => {
    const props = renderLayout();
    await userEvent.click(screen.getByRole('button', { name: 'Backup' }));
    expect(props.onNavigate).toHaveBeenCalledWith('backup');
  });

  it('calls onSignOut from the Sign out button', async () => {
    const props = renderLayout();
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(props.onSignOut).toHaveBeenCalledTimes(1);
  });

  it('keeps every view in reach: nothing has to be opened first', async () => {
    const props = renderLayout();
    const navigation = screen.getByRole('navigation', { name: 'Main' });
    expect(screen.queryByRole('button', { name: 'Menu' })).toBeNull();
    for (const { id, label } of nav) {
      await userEvent.click(within(navigation).getByRole('button', { name: label }));
      expect(props.onNavigate).toHaveBeenLastCalledWith(id);
      expect(within(navigation).getAllByRole('button')).toHaveLength(nav.length);
    }
  });

  it('renders the banner above main', () => {
    renderLayout({ banner: <div>Banner text</div> });
    const banner = screen.getByText('Banner text');
    const main = screen.getByRole('main');
    expect(main).not.toContainElement(banner);
    expect(banner.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('marks the current item with the kind asked for: page by default, true for Drafts inside a draft', () => {
    const { unmount } = render(
      <AppLayout email="advocate@example.com" nav={nav} current="drafts" onNavigate={vi.fn()}
        onSignOut={vi.fn()}><p>Page body</p></AppLayout>,
    );
    const navigation = screen.getByRole('navigation', { name: 'Main' });
    expect(within(navigation).getByRole('button', { name: 'Drafts' })).toHaveAttribute('aria-current', 'page');
    unmount();

    render(
      <AppLayout email="advocate@example.com" nav={nav} current="drafts" currentKind="true" onNavigate={vi.fn()}
        onSignOut={vi.fn()}><p>Page body</p></AppLayout>,
    );
    const navInDraft = screen.getByRole('navigation', { name: 'Main' });
    expect(within(navInDraft).getByRole('button', { name: 'Drafts' })).toHaveAttribute('aria-current', 'true');
    expect(within(navInDraft).getByRole('button', { name: 'Drafts' })).not.toHaveAttribute('aria-current', 'page');
    expect(within(navInDraft).getByRole('button', { name: 'Due' })).not.toHaveAttribute('aria-current');
  });

  it('draws one polite live region, empty, for ui/announce.ts to write into', () => {
    const { container } = render(
      <AppLayout email="advocate@example.com" nav={nav} current="drafts" onNavigate={vi.fn()}
        onSignOut={vi.fn()} banner={<div>Banner text</div>}><p>Page body</p></AppLayout>,
    );
    const regions = container.querySelectorAll('#app-announcer');
    expect(regions).toHaveLength(1);
    const region = regions[0] as HTMLParagraphElement;
    expect(region.tagName).toBe('P');
    expect(region.className).toBe('visually-hidden');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region.textContent).toBe('');
  });

  it('keeps the bar before the page in code from 640 px, and the page before the bar on a phone', () => {
    setViewportMatches(true);
    const wide = render(
      <AppLayout email="advocate@example.com" nav={nav} current="drafts" onNavigate={vi.fn()}
        onSignOut={vi.fn()}><p>Page body</p></AppLayout>,
    );
    const wideNav = screen.getByRole('navigation', { name: 'Main' });
    const wideMain = screen.getByRole('main');
    expect(wideNav.compareDocumentPosition(wideMain) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    wide.unmount();

    setViewportMatches(false);
    render(
      <AppLayout email="advocate@example.com" nav={nav} current="drafts" onNavigate={vi.fn()}
        onSignOut={vi.fn()}><p>Page body</p></AppLayout>,
    );
    const phoneNav = screen.getByRole('navigation', { name: 'Main' });
    const phoneMain = screen.getByRole('main');
    expect(phoneMain.compareDocumentPosition(phoneNav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole('navigation')).toHaveLength(1);
    expect(within(phoneNav).getAllByRole('button')).toHaveLength(nav.length);
  });
});
