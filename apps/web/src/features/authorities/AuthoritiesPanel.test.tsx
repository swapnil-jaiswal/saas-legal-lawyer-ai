// Expects export AuthoritiesPanel: React component taking AuthoritiesPanelProps (apps/web/src/contract.ts) from './AuthoritiesPanel'.
// Labels: a search box "Search Indian Kanoon" with a button "Search" (page 0) and, after results, "Next page"; a list
// "Search results" with an "Add" button per hit; the attribution text of the response (a link to its url) wherever
// results appear, and the attribution prop beside the list; with permissions.allowModelTransfer false the text "Text
// may not be sent to the model"; a refused search with code unmasked_name shows an alert "Remove party names from the
// search"; a text box "Indian Kanoon link" with a button "Add link" whose returned message shows as an alert when ok is
// false; a list "Authorities" with one item per entry showing its title, an identity badge ("Checking", "Found",
// "Details differ", "Not found", "Lookup failed" plus a "Retry" button) and buttons "Open" and "Remove".
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { AuthoritiesPanelProps, CallResult } from '../../contract';
import type { IkSearchResponse } from '@arzi/core/api';
import type { AuthorityEntry } from '@arzi/core/citations';

const modPath = './AuthoritiesPanel';
const { AuthoritiesPanel } = (await import(/* @vite-ignore */ modPath)) as { AuthoritiesPanel: ComponentType<AuthoritiesPanelProps> };

const attribution = { text: 'Results from a test source', url: 'https://example.com/terms' };
const hit = { docId: '1234', title: 'Quillfeather v. State', court: 'Test High Court', date: '2020-01-01', citation: null, snippet: 'about transfer' };
const okSearch = (allowModelTransfer = true): CallResult<IkSearchResponse> => ({ ok: true, data: { attribution, costMicroUsd: 0,
  permissions: { allowModelTransfer, allowSessionCache: true }, hits: [hit] } });
const entry = (id: string, identity: AuthorityEntry['identity']): AuthorityEntry => ({ source: 'search', addedAt: '2026-01-01T00:00:00.000Z',
  identity, passages: [], authority: { id, ikDocId: '99', title: `Tandakar case ${id}`, citation: 'Test citation', court: 'Test court', date: null, fetchedAt: '2026-01-01T00:00:00.000Z' } });

function setup(over: Partial<AuthoritiesPanelProps> = {}) {
  const props: AuthoritiesPanelProps = { entries: [], attribution: null, onSearch: vi.fn(async () => okSearch()), onAddHit: vi.fn(async () => {}),
    onAddLink: vi.fn(async () => ({ ok: true, message: '' })), onRemove: vi.fn(), onOpen: vi.fn(), ...over };
  render(<AuthoritiesPanel {...props} />);
  return props;
}
async function search(text = 'transfer') {
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search Indian Kanoon' }), { target: { value: text } });
  await userEvent.click(screen.getByRole('button', { name: 'Search' }));
}
const authItem = (i: number) => within(within(screen.getByRole('list', { name: 'Authorities' })).getAllByRole('listitem')[i]!);

describe('AuthoritiesPanel', () => {
  it('searches page 0, shows hits with the attribution', async () => {
    const p = setup();
    await search();
    expect(p.onSearch).toHaveBeenCalledWith('transfer', 0);
    expect(await screen.findByRole('list', { name: 'Search results' })).toHaveTextContent('Quillfeather v. State');
    expect(screen.getByRole('link', { name: attribution.text })).toHaveAttribute('href', attribution.url);
  });

  it('shows the permissions with results', async () => {
    setup({ onSearch: vi.fn(async () => okSearch(false)) });
    await search();
    expect(await screen.findByText(/text may not be sent to the model/i)).toBeInTheDocument();
  });

  it('asks for the next page', async () => {
    const p = setup();
    await search();
    await userEvent.click(await screen.findByRole('button', { name: 'Next page' }));
    expect(p.onSearch).toHaveBeenLastCalledWith('transfer', 1);
  });

  it('adds a hit', async () => {
    const p = setup();
    await search();
    const results = within(await screen.findByRole('list', { name: 'Search results' }));
    await userEvent.click(results.getByRole('button', { name: 'Add' }));
    expect(p.onAddHit).toHaveBeenCalledWith(hit);
  });

  it('an unmasked name in the query shows the remove-names message', async () => {
    setup({ onSearch: vi.fn(async (): Promise<CallResult<IkSearchResponse>> =>
      ({ ok: false, status: 0, code: 'unmasked_name', message: 'refused', retryable: false })) });
    await search('Zorvan Quillfeather transfer');
    expect(await screen.findByRole('alert')).toHaveTextContent('Remove party names from the search');
  });

  it('shows the message for an invalid link', async () => {
    const p = setup({ onAddLink: vi.fn(async () => ({ ok: false, message: 'Not an Indian Kanoon link' })) });
    fireEvent.change(screen.getByRole('textbox', { name: 'Indian Kanoon link' }), { target: { value: 'https://example.com/x' } });
    await userEvent.click(screen.getByRole('button', { name: 'Add link' }));
    expect(p.onAddLink).toHaveBeenCalledWith('https://example.com/x');
    expect(await screen.findByRole('alert')).toHaveTextContent('Not an Indian Kanoon link');
  });

  // N5: a refused search is told in the advocate's words, from its code, with Try again only where a press can help.
  it('a busy search is told in the advocate\'s words, and Try again searches the same words again', async () => {
    const onSearch = vi.fn(async (): Promise<CallResult<IkSearchResponse>> =>
      ({ ok: false, status: 503, code: 'upstream_unavailable', message: 'Owner: Indian Kanoon is busy', retryable: true }));
    setup({ onSearch });
    await search('dismissal');
    expect(await screen.findByText('The service is busy at the moment, so it did not take this call.')).toBeInTheDocument();
    expect(screen.queryByText('Owner: Indian Kanoon is busy')).not.toBeInTheDocument();
    expect(screen.getByText('This did not use one of your research searches.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onSearch).toHaveBeenCalledTimes(2);
    expect(onSearch).toHaveBeenLastCalledWith('dismissal', 0);
  });

  it('a refused link lookup with a code is told in the advocate\'s words, never the relay\'s', async () => {
    setup({ onAddLink: vi.fn(async () => ({ ok: false, message: 'Owner: provider timed out', code: 'upstream_timeout' as const })) });
    fireEvent.change(screen.getByRole('textbox', { name: 'Indian Kanoon link' }), { target: { value: 'https://example.com/x' } });
    await userEvent.click(screen.getByRole('button', { name: 'Add link' }));
    expect(await screen.findByText('The service took too long to answer, so this call was stopped.')).toBeInTheDocument();
    expect(screen.queryByText('Owner: provider timed out')).not.toBeInTheDocument();
  });

  it('shows five identity badges, with Retry only on a failed lookup', () => {
    setup({ entries: [entry('a', 'pending'), entry('b', 'found'), entry('c', 'details_differ'), entry('d', 'not_found'), entry('e', 'lookup_failed')],
      attribution });
    ['Checking', 'Found', 'Details differ', 'Not found', 'Lookup failed'].forEach((b, i) => expect(authItem(i).getByText(b)).toBeInTheDocument());
    expect(authItem(4).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(authItem(4).queryByText('Not found')).not.toBeInTheDocument();
    expect(authItem(3).queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: attribution.text })).toBeInTheDocument();
  });

  it('opens and removes an authority by id', async () => {
    const p = setup({ entries: [entry('a', 'found')] });
    await userEvent.click(authItem(0).getByRole('button', { name: 'Open' }));
    expect(p.onOpen).toHaveBeenCalledWith('a');
    await userEvent.click(authItem(0).getByRole('button', { name: 'Remove' }));
    expect(p.onRemove).toHaveBeenCalledWith('a');
    expect(p.onRemove).toHaveBeenCalledTimes(1);
  });

  // Version 1.5: one clear next step, and room above each heading a reader moves to.
  it('marks Search as the one next step and leaves Add link, Add and Next page plain', async () => {
    setup({ entries: [entry('a', 'found')] });
    expect((screen.getByRole('button', { name: 'Search' }) as HTMLElement).className).toContain('btn-primary');
    expect((screen.getByRole('button', { name: 'Add link' }) as HTMLElement).className).not.toContain('btn-primary');
    await search();
    const results = within(await screen.findByRole('list', { name: 'Search results' }));
    expect((results.getByRole('button', { name: 'Add' }) as HTMLElement).className).not.toContain('btn-primary');
    expect((screen.getByRole('button', { name: 'Next page' }) as HTMLElement).className).not.toContain('btn-primary');
  });

  it('gives the three headings of the panel twenty pixels of room above', async () => {
    setup({ entries: [entry('a', 'found')] });
    const room = (name: string): number =>
      Number.parseFloat((screen.getByRole('heading', { name }) as HTMLElement).style.marginTop || '0');
    expect(room('Add from a link')).toBeGreaterThanOrEqual(20);
    expect(room('Authorities')).toBeGreaterThanOrEqual(20);
    await search();
    expect(room('Search results')).toBeGreaterThanOrEqual(20);
  });
});
