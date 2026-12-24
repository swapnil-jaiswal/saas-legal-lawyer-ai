// The keyboard stays in the panel: Search is disabled while it runs, and Remove takes its own row away.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AuthorityEntry } from '@arzi/core/citations';
import { AuthoritiesPanel } from './AuthoritiesPanel';

afterEach(() => vi.unstubAllGlobals());

const entry: AuthorityEntry = { source: 'search', addedAt: '2026-01-01T00:00:00.000Z', identity: 'pending', passages: [],
  authority: { id: 'a1', ikDocId: '99', title: 'Tandakar case', citation: 'Test citation', court: 'Test court', date: null,
    fetchedAt: '2026-01-01T00:00:00.000Z' } };
const props = () => ({ entries: [entry], attribution: null, onSearch: vi.fn(() => new Promise<never>(() => {})),
  onAddHit: vi.fn(async () => {}), onAddLink: vi.fn(async () => ({ ok: true, message: '' })), onRemove: vi.fn(),
  onOpen: vi.fn() });

describe('AuthoritiesPanel: the focus', () => {
  it('stays out of the search box on a wide touch screen, where the keyboard would cover the results', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
    const user = userEvent.setup();
    render(<AuthoritiesPanel {...props()} />);
    const box = screen.getByRole('searchbox', { name: 'Search Indian Kanoon' });
    await user.type(box, 'transfer');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(box).not.toHaveFocus();
  });
  it('goes to the search box when the Search button is pressed on a laptop', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('min-width'), addEventListener: () => {}, removeEventListener: () => {} }));
    const user = userEvent.setup();
    render(<AuthoritiesPanel {...props()} />);
    const box = screen.getByRole('searchbox', { name: 'Search Indian Kanoon' });
    await user.type(box, 'transfer');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(box).toHaveFocus();
  });

  it('goes to the list heading when an authority is removed', async () => {
    const user = userEvent.setup();
    const given = props();
    render(<AuthoritiesPanel {...given} />);
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(given.onRemove).toHaveBeenCalledWith('a1');
    expect(screen.getByRole('heading', { level: 2, name: 'Authorities' })).toHaveFocus();
  });
});
