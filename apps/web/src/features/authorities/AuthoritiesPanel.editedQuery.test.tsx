// Next page and Try again belong to the search that was made, not to words typed since. Link box: words typed while a
// lookup runs are kept.
import { describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { CallResult } from '../../contract';
import type { IkSearchResponse } from '@arzi/core/api';
import { AuthoritiesPanel } from './AuthoritiesPanel';

const answer: CallResult<IkSearchResponse> = { ok: true, data: {
  attribution: { text: 'Results from a test source', url: 'https://example.com/terms' }, costMicroUsd: 0,
  permissions: { allowModelTransfer: true, allowSessionCache: true },
  hits: [{ docId: '1', title: 'Invented hit', court: 'Test Court', date: '2020-01-01', citation: null, snippet: 'x' }],
} };

const show = (onSearch: (q: string, page: number) => Promise<CallResult<IkSearchResponse>>) => {
  render(<AuthoritiesPanel entries={[]} attribution={null} onSearch={onSearch} onAddHit={vi.fn(async () => {})}
    onAddLink={vi.fn(async () => ({ ok: true, message: '' }))} onRemove={vi.fn()} onOpen={vi.fn()} />);
  return screen.getByRole('searchbox', { name: 'Search Indian Kanoon' });
};
const submit = async (input: HTMLElement, value: string) => {
  fireEvent.change(input, { target: { value } });
  await act(async () => { fireEvent.submit(input.closest('form') as HTMLFormElement); });
};

describe('AuthoritiesPanel: words typed after a search', () => {
  it('Next page asks for the next page of the search shown', async () => {
    const onSearch = vi.fn(async (_q: string, _page: number) => answer);
    const input = show(onSearch);
    await submit(input, 'boundary wall');
    fireEvent.change(input, { target: { value: 'tenancy' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Next page' })); });
    expect(onSearch.mock.lastCall?.slice(0, 3)).toEqual(['boundary wall', 1, undefined]);
    cleanup();
  });

  it('Try again after a failed new search asks for its first page', async () => {
    const onSearch = vi.fn(async (q: string, _page: number): Promise<CallResult<IkSearchResponse>> => (q === 'tenancy'
      ? { ok: false, status: 504, code: 'upstream_timeout', message: 'x', retryable: true } : answer));
    const input = show(onSearch);
    await submit(input, 'boundary wall');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Next page' })); });
    await submit(input, 'tenancy');
    fireEvent.change(input, { target: { value: 'tenancy of a sh' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /try again/i })); });
    expect(onSearch.mock.lastCall?.slice(0, 3)).toEqual(['tenancy', 0, undefined]);
    cleanup();
  });

  it('a held search goes on with the search function of the newest render', async () => {
    let again: (() => void) | undefined;
    const held = vi.fn(async (_q: string, _page: number, _ticket?: string, retry?: () => void) => {
      again = retry;
      return { ok: false as const, status: 0, code: 'unmasked_name' as const, message: '', retryable: true };
    });
    const newest = vi.fn(async () => answer);
    const panel = (onSearch: typeof held | typeof newest) => (
      <AuthoritiesPanel entries={[]} attribution={null} onSearch={onSearch} onAddHit={vi.fn(async () => {})}
        onAddLink={vi.fn(async () => ({ ok: true, message: '' }))} onRemove={vi.fn()} onOpen={vi.fn()} />);
    const view = render(panel(held));
    await submit(screen.getByRole('searchbox', { name: 'Search Indian Kanoon' }), 'boundary wall');
    view.rerender(panel(newest));
    await act(async () => { again?.(); });
    expect(held).toHaveBeenCalledTimes(1);
    expect(newest).toHaveBeenCalledTimes(1);
    cleanup();
  });
});
