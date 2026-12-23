// Overlapping searches: only the latest search's answer is shown, never an older one that arrives later.
import { describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { CallResult } from '../../contract';
import type { IkSearchResponse } from '@arzi/core/api';
import { AuthoritiesPanel } from './AuthoritiesPanel';

describe('AuthoritiesPanel: overlapping searches', () => {
  it('shows the latest search answer when an older one resolves after it', async () => {
    let resolveFirst: (v: CallResult<IkSearchResponse>) => void = () => {};
    let resolveSecond: (v: CallResult<IkSearchResponse>) => void = () => {};
    const attribution = { text: 'Results from a test source', url: 'https://example.com/terms' };
    const mk = (title: string): CallResult<IkSearchResponse> => ({
      ok: true,
      data: {
        attribution, costMicroUsd: 0,
        permissions: { allowModelTransfer: true, allowSessionCache: true },
        hits: [{ docId: title, title, court: 'Test Court', date: '2020-01-01', citation: null, snippet: 'x' }],
      },
    });
    const onSearch = vi.fn((q: string) => new Promise<CallResult<IkSearchResponse>>((res) => {
      if (q === 'first') resolveFirst = res; else resolveSecond = res;
    }));
    render(
      <AuthoritiesPanel entries={[]} attribution={null} onSearch={onSearch} onAddHit={vi.fn(async () => {})}
        onAddLink={vi.fn(async () => ({ ok: true, message: '' }))} onRemove={vi.fn()} onOpen={vi.fn()} />,
    );
    const input = screen.getByRole('searchbox', { name: 'Search Indian Kanoon' });
    const form = input.closest('form');
    if (form === null) throw new Error('search form missing');
    fireEvent.change(input, { target: { value: 'first' } });
    fireEvent.submit(form);
    fireEvent.change(input, { target: { value: 'second' } });
    fireEvent.submit(form);
    expect(onSearch).toHaveBeenCalledTimes(2);
    await act(async () => { resolveSecond(mk('Second hit')); });
    await act(async () => { resolveFirst(mk('First hit')); });
    const list = screen.getByRole('list', { name: 'Search results' });
    const text = within(list).getAllByRole('listitem').map((x) => x.textContent).join(' ');
    expect(text).toContain('Second hit');
    expect(text).not.toContain('First hit');
    cleanup();
  });
});
