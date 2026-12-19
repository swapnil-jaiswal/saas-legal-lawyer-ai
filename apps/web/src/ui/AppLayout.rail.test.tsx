// Final polish: while a draft is open the laptop rail shrinks to a 64 px column of icons with 11 px words. The frame
// marks that with one class; every view keeps its word (its name) and its place, and nothing else changes.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { AppLayout } from './AppLayout';

const nav = [
  { id: 'due', label: 'Due' },
  { id: 'drafts', label: 'Drafts' },
  { id: 'backup', label: 'Backup' },
  { id: 'settings', label: 'Settings' },
];
const onNavigate = vi.fn();
const onSignOut = vi.fn();

const draw = (railCompact?: boolean) => render(
  <AppLayout email="advocate@example.com" nav={nav} current="drafts" onNavigate={onNavigate} onSignOut={onSignOut}
    currentKind={railCompact === true ? 'true' : 'page'} {...(railCompact === undefined ? {} : { railCompact })}>
    <p>Page body</p>
  </AppLayout>,
);

describe('AppLayout: the compact rail inside an open draft', () => {
  it('keeps the full rail by default and marks the compact one with its class', () => {
    const full = draw();
    expect(full.container.querySelector('.app-layout')?.className).toBe('app-layout');
    full.unmount();
    const compact = draw(true);
    expect(compact.container.querySelector('.app-layout')?.className).toBe('app-layout app-layout--rail-compact');
  });

  it('keeps every view named by its word, in its own span under the icon', () => {
    draw(true);
    const navigation = screen.getByRole('navigation', { name: 'Main' });
    for (const item of nav) {
      const button = within(navigation).getByRole('button', { name: item.label });
      expect(button.querySelector('svg')).not.toBeNull();
      expect(button.querySelector('.app-layout__nav-word')?.textContent).toBe(item.label);
    }
    expect(within(navigation).getByRole('button', { name: 'Drafts' })).toHaveAttribute('aria-current', 'true');
  });
});
