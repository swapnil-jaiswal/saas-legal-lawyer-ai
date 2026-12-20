// Phone round, item 8: while a draft is the page in front the frame carries app-layout--draft-front, and layout.css
// leaves the "Arzi / Sign out" bar out below 640 px only. The bar stays in the code (a laptop draws it), the views and
// the page are untouched, and the class goes when the draft leaves the front.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AppLayout } from './AppLayout';

const nav = [
  { id: 'due', label: 'Due' },
  { id: 'drafts', label: 'Drafts' },
];
const onNavigate = vi.fn();
const onSignOut = vi.fn();

const draw = (draftFront?: boolean, railCompact = false) => (
  <AppLayout email="advocate@example.com" nav={nav} current="drafts" onNavigate={onNavigate} onSignOut={onSignOut}
    railCompact={railCompact} {...(draftFront === undefined ? {} : { draftFront })}>
    <p>Page body</p>
  </AppLayout>
);

describe('AppLayout: the draft in front', () => {
  it('adds no class by default, and app-layout--draft-front when a draft is in front', () => {
    const { container, rerender } = render(draw());
    expect(container.querySelector('.app-layout')?.className).toBe('app-layout');
    rerender(draw(true, true));
    expect(container.querySelector('.app-layout')?.className).toBe('app-layout app-layout--rail-compact app-layout--draft-front');
    rerender(draw(false, true));
    expect(container.querySelector('.app-layout')?.className).toBe('app-layout app-layout--rail-compact');
  });

  it('keeps the bar with Sign out in the code, so a laptop still draws it', () => {
    const { container } = render(draw(true, true));
    expect(container.querySelector('.app-layout__header')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(screen.getByText('Page body')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
  });
});
