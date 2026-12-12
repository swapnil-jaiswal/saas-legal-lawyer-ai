// Labels chosen for this test (not in the table): the navigation landmark is named "Main";
// the menu toggle is a button "Menu" outside the navigation landmark that controls it
// (aria-controls) and carries aria-expanded, which is where ARIA allows that attribute.
import { describe, expect, it, vi } from 'vitest';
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

  it('expands the navigation from the Menu button', async () => {
    renderLayout();
    const menu = screen.getByRole('button', { name: 'Menu' });
    expect(menu).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(menu);
    expect(menu).toHaveAttribute('aria-expanded', 'true');
    const navigation = screen.getByRole('navigation', { name: 'Main' });
    expect(menu).toHaveAttribute('aria-controls', navigation.id);
  });

  it('renders the banner above main', () => {
    renderLayout({ banner: <div>Banner text</div> });
    const banner = screen.getByText('Banner text');
    const main = screen.getByRole('main');
    expect(main).not.toContainElement(banner);
    expect(banner.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
