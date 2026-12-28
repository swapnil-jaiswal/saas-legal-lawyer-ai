// A screen reader is told what a press did: the results, the added judgment and the marked passage.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { AuthoritiesPanel } from './AuthoritiesPanel';
import { JudgmentViewer } from './JudgmentViewer';
import { ANNOUNCER_ID } from '../../ui/announce';

let region: HTMLDivElement;
beforeEach(() => { region = document.body.appendChild(Object.assign(document.createElement('div'), { id: ANNOUNCER_ID })); });
afterEach(() => { region.remove(); window.getSelection()?.removeAllRanges(); });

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
const said = (words: string) => waitFor(() => expect(region.textContent).toBe(words));

describe('the announcer', () => {
  it('says how many results a search brought, then that the judgment was added', async () => {
    render(<AuthoritiesPanel {...panel([hit])} />);
    await search();
    await said('Search results: 1');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    await said('Authority added.');
  });
  it('says that a search found nothing', async () => {
    render(<AuthoritiesPanel {...panel([])} />);
    await search();
    await said('No judgment was found. Try fewer or other words.');
  });
  it('says that a passage was marked, and nothing on opening a judgment with marks', async () => {
    const view = (passages: { id: string; start: number; end: number; sha256: string }[], id = 'a1') => (
      <JudgmentViewer authority={{ id, ikDocId: '1', title: 'T', citation: 'C', court: 'X', date: null, fetchedAt: '2026-01-01T00:00:00.000Z' }}
        text="A dismissal without notice is void." status="ready" passages={passages} attribution={null}
        onMark={vi.fn()} onRemovePassage={vi.fn()} onRetry={vi.fn()} />);
    const mark = { id: 'p1', start: 0, end: 11, sha256: 'x' };
    const { rerender } = render(view([]));
    const range = document.createRange();
    range.selectNodeContents(screen.getByRole('region', { name: 'Judgment text' }));
    window.getSelection()!.addRange(range);
    fireEvent.click(screen.getByRole('button', { name: 'Mark passage' }));
    rerender(view([mark]));
    await said('Marked passages: 1');
    region.textContent = '';
    rerender(view([mark, { ...mark, id: 'p2' }], 'a2'));
    await new Promise((done) => setTimeout(done, 80));
    expect(region.textContent).toBe('');
  });
});
