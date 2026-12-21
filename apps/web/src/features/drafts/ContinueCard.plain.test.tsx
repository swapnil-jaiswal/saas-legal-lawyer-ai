// Item 3: while a limit is in force the home banner offers the only filled button; "Start your first draft" becomes
// the plain kind. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ContinueCard } from './ContinueCard';

describe('ContinueCard while a limit is in force', () => {
  it('makes "Start your first draft" plain, not the filled primary', () => {
    render(<ContinueCard last={null} onContinue={vi.fn()} onNew={vi.fn()} plainStart />);
    const start = screen.getByRole('button', { name: 'Start your first draft' });
    expect(start.className).not.toContain('btn-primary');
  });

  it('stays filled when nothing stops drafting', () => {
    render(<ContinueCard last={null} onContinue={vi.fn()} onNew={vi.fn()} />);
    const start = screen.getByRole('button', { name: 'Start your first draft' });
    expect(start.className).toContain('btn-primary');
  });
});
