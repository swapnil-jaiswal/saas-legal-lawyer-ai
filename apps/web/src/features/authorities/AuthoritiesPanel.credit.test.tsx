// Where the credit stands on the authorities panel: once on top of the search results, once on top of the list when an
// entry came from Indian Kanoon, never once per row, and never for an empty list.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AuthoritiesPanelProps, CallResult } from '../../contract';
import type { IkSearchResponse } from '@arzi/core/api';
import type { AuthorityEntry } from '@arzi/core/citations';
import { AuthoritiesPanel } from './AuthoritiesPanel';

const attribution = { text: 'Results from a test source', url: 'https://example.com/terms' };
const hit = { docId: '1234', title: 'Quillfeather v. State', court: 'Test High Court', date: '2020-01-01', citation: null, snippet: 'about transfer' };
const okSearch = (): CallResult<IkSearchResponse> => ({ ok: true, data: { attribution, costMicroUsd: 0,
  permissions: { allowModelTransfer: true, allowSessionCache: true }, hits: [hit] } });
const entry = (id: string): AuthorityEntry => ({ source: 'search', addedAt: '2026-01-01T00:00:00.000Z', identity: 'found',
  passages: [], authority: { id, ikDocId: '99', title: `Tandakar case ${id}`, citation: 'Test citation', court: 'Test court',
    date: null, fetchedAt: '2026-01-01T00:00:00.000Z' } });

function setup(over: Partial<AuthoritiesPanelProps & { ikNotConnected?: boolean }> = {}) {
  const props: AuthoritiesPanelProps & { ikNotConnected?: boolean } = { entries: [], attribution: null,
    onSearch: vi.fn(async () => okSearch()), onAddHit: vi.fn(async () => {}),
    onAddLink: vi.fn(async () => ({ ok: true, message: '' })), onRemove: vi.fn(), onOpen: vi.fn(), ...over };
  const view = render(<AuthoritiesPanel {...props} />);
  return { props, view };
}

const grounds = (root: Element): Element[] => Array.from(root.querySelectorAll('.ik-credit-mark__ground'));

describe('AuthoritiesPanel: the credit above the search results', () => {
  it('stands once on top of the results, before the first hit in reading order', async () => {
    const { view } = setup();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search Indian Kanoon' }), { target: { value: 'transfer' } });
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    const results = await screen.findByRole('list', { name: 'Search results' });
    expect(grounds(view.container)).toHaveLength(1);
    const mark = grounds(view.container)[0] as Element;
    // Reading order: the logo comes before the first result, not after it and not inside a row.
    expect(mark.compareDocumentPosition(results) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(results.contains(mark)).toBe(false);
    expect(within(results).queryAllByRole('img')).toHaveLength(0);
  });

  it('shows the words the panel already prints once, and never the same link twice', async () => {
    setup();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search Indian Kanoon' }), { target: { value: 'transfer' } });
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await screen.findByRole('list', { name: 'Search results' });
    expect(screen.getAllByRole('link', { name: attribution.text })).toHaveLength(1);
  });
});

describe('AuthoritiesPanel: the credit above the list', () => {
  it('stands once on top of a list holding an entry from Indian Kanoon, before the entry', () => {
    const { view } = setup({ entries: [entry('a'), entry('b')], attribution });
    const list = screen.getByRole('list', { name: 'Authorities' });
    const shown = grounds(view.container);
    expect(shown).toHaveLength(1);
    expect((shown[0] as Element).compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(list).queryAllByRole('img')).toHaveLength(0);
  });

  it('shows nothing above an empty list: nothing of their data is on that panel', () => {
    const { view } = setup({ entries: [] });
    expect(grounds(view.container)).toHaveLength(0);
  });

  it('shows nothing when the service is not connected and the list is empty', () => {
    const { view } = setup({ entries: [], ikNotConnected: true });
    expect(grounds(view.container)).toHaveLength(0);
  });
});
