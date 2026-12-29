// The search results summary is a polite live region on the page before and after every search.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { AuthoritiesPanel } from './AuthoritiesPanel';

const attribution = { text: 'Results from a test source', url: 'https://example.com/terms' };
const hit = { docId: '1234', title: 'Quillfeather v. State', court: 'Test High Court', date: '2020-01-01', citation: null, snippet: 'about transfer' };
const panel = (hits: (typeof hit)[]): ComponentProps<typeof AuthoritiesPanel> => ({ entries: [], attribution: null,
  onSearch: vi.fn(async () => ({ ok: true as const, data: { attribution, costMicroUsd: 0, hits,
    permissions: { allowModelTransfer: true, allowSessionCache: true } } })),
  onAddHit: vi.fn(async () => {}), onAddLink: vi.fn(async () => ({ ok: true, message: '' })), onRemove: vi.fn(), onOpen: vi.fn() });
const search = async () => {
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'transfer' } });
  await userEvent.click(screen.getByRole('button', { name: 'Search' }));
};

describe('the search results status line', () => {
  it('stands on the page as a polite status before any search, then gives the count', async () => {
    const { container } = render(<AuthoritiesPanel {...panel([hit])} />);
    const status = container.querySelector('[data-search-results-status]');
    expect(status).not.toBeNull();
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status?.textContent).toBe('');
    await search();
    await waitFor(() => expect(status?.textContent).toBe('Search results: 1'));
  });

  it('gives the nothing found line in the status region', async () => {
    const { container } = render(<AuthoritiesPanel {...panel([])} />);
    await search();
    const status = container.querySelector('[data-search-results-status]');
    await waitFor(() => expect(status?.textContent).toBe('No judgment was found. Try fewer or other words.'));
  });
});
