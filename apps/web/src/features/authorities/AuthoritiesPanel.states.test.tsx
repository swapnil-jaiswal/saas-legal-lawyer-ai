// Judgment search shows a clear state for an empty query, no results, a slow answer and a failed answer, and the
// citation copied from a search hit into the draft keeps the court's spacing. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentProps } from 'react';
import type { CallResult } from '../../contract';
import type { IkSearchResponse } from '@arzi/core/api';
import { buildSectionRequest } from '@arzi/core/sections';
import { emptyMatter } from '@arzi/core/matterOps';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { setup } from '../../app/useAuthorities.lookupHarness';
import { AuthoritiesPanel } from './AuthoritiesPanel';

const AT = '2031-03-01T10:00:00.000Z';
const attribution = { text: 'Results from a test source', url: 'https://example.com/terms' };
const hit = { docId: '1234', title: 'Quillfeather v. State', court: 'Test High Court', date: '2020-01-01',
  citation: null, snippet: 'about transfer' };
const okSearch = (hits: (typeof hit)[]): CallResult<IkSearchResponse> => ({ ok: true, data: { attribution,
  costMicroUsd: 0, hits, permissions: { allowModelTransfer: true, allowSessionCache: true } } });
const panel = (onSearch: (q: string, page: number) => Promise<CallResult<IkSearchResponse>>):
  ComponentProps<typeof AuthoritiesPanel> => ({ entries: [], attribution: null, registerHasParty: true,
  onSearch, onAddHit: vi.fn(async () => {}), onAddLink: vi.fn(async () => ({ ok: true, message: '' })),
  onRemove: vi.fn(), onOpen: vi.fn() });
const submit = (value: string) => {
  const box = screen.getByRole('searchbox', { name: 'Search Indian Kanoon' });
  fireEvent.change(box, { target: { value } });
  fireEvent.submit(box.closest('form') as HTMLFormElement);
};

describe('the states of a judgment search', () => {
  it('an empty query asks for words and runs no search', async () => {
    const onSearch = vi.fn(async () => okSearch([]));
    render(<AuthoritiesPanel {...panel(onSearch)} />);
    submit('');
    expect(await screen.findByRole('alert')).toHaveTextContent('Type words to search.');
    submit('   ');
    expect(await screen.findByRole('alert')).toHaveTextContent('Type words to search.');
    expect(onSearch).not.toHaveBeenCalled();
  });

  it('a slow answer says on the page that the search is running until the answer lands', async () => {
    let release: ((answer: CallResult<IkSearchResponse>) => void) | undefined;
    const onSearch = vi.fn(() => new Promise<CallResult<IkSearchResponse>>((resolve) => { release = resolve; }));
    const { container } = render(<AuthoritiesPanel {...panel(onSearch)} />);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search Indian Kanoon' }), { target: { value: 'transfer' } });
    fireEvent.submit(screen.getByRole('searchbox', { name: 'Search Indian Kanoon' }).closest('form') as HTMLFormElement);
    const status = container.querySelector('[data-search-results-status]');
    await waitFor(() => expect(status?.textContent).toBe('Searching…'));
    expect(status).not.toHaveClass('visually-hidden');
    await act(async () => { release?.(okSearch([hit])); });
    await waitFor(() => expect(status?.textContent).toBe('Search results: 1'));
  });

  it('no results shows the nothing found line on the page', async () => {
    render(<AuthoritiesPanel {...panel(vi.fn(async () => okSearch([])))} />);
    submit('unusual words');
    const line = await screen.findByText('No judgment was found. Try fewer or other words.');
    expect(line).not.toHaveClass('visually-hidden');
  });

  it('a failed answer shows the search failed line', async () => {
    render(<AuthoritiesPanel {...panel(vi.fn(async () => { throw new Error('offline'); }))} />);
    submit('transfer');
    expect(await screen.findByRole('alert')).toHaveTextContent('The search could not run. Try again.');
  });

  it('the citation of a search hit keeps the court spacing in the draft and its section request', async () => {
    const odd = '(2019)3 SCC 1';
    const s = setup([], async () => { throw new Error('no lookup'); });
    await act(async () => {
      await s.hook.result.current.addHit({ docId: '777', title: 'Invented report 777', court: 'Test Court',
        date: null, citation: odd, snippet: 'made up words' });
    });
    expect(s.saved().authorities[0]?.authority.citation).toBe(odd);
    const matter = { ...emptyMatter(), authorities: [{ authority: { id: 'a1', ikDocId: '777',
      title: 'Invented report 777', citation: odd, court: 'Test Court', date: null, fetchedAt: AT }, source: 'search',
      addedAt: AT, identity: 'not_checked', passages: [{ id: 'p1', start: 0, end: 5, sha256: 'a'.repeat(64) }] }] } as MatterBodyV1;
    const request = buildSectionRequest({ m: matter, matterId: 'm1', sectionId: 'grounds', instruction: null,
      requestId: 'r1', passageText: (_authority, passage) => (passage === 'p1' ? 'fetched passage' : null) });
    expect(request.authorities).toEqual([{ id: 'a1', title: 'Invented report 777', citation: odd,
      passages: [{ id: 'p1', text: 'fetched passage' }] }]);
  });
});
