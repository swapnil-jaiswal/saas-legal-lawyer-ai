// Expects export JudgmentViewer: React component taking JudgmentViewerProps (apps/web/src/contract.ts) from './JudgmentViewer'.
// Labels: a heading with the authority title; status loading → "Loading judgment"; ready → a region "Judgment text"
// holding exactly the text, every passage in a <mark> element, and a button "Mark passage" that reports the current
// selection as offsets into the text; a list "Marked passages" with a "Remove passage" button per passage;
// lookup_failed → "Lookup failed" and a "Retry" button (never "Not found"); not_found → "Not found";
// not_permitted → "The terms do not permit showing this text" and no text; the attribution as a link to its url.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { JudgmentViewerProps } from '../../contract';
import type { Authority } from '@arzi/core/citations';

const modPath = './JudgmentViewer';
type ViewerWithBack = ComponentType<JudgmentViewerProps & { backTo?: { section: string; paragraph: number; onBack: () => void } }>;
const { JudgmentViewer } = (await import(/* @vite-ignore */ modPath)) as { JudgmentViewer: ViewerWithBack };

const authority: Authority = { id: 'au1', ikDocId: '77', title: 'Quillfeather v. Tandakar', citation: 'Test citation', court: 'Test court',
  date: null, fetchedAt: '2026-01-01T00:00:00.000Z' };
const text = 'The petitioner challenged the transfer order. The court held that the order was arbitrary.';
const attribution = { text: 'Text from a test source', url: 'https://example.com/terms' };

function setup(over: Partial<JudgmentViewerProps> = {}) {
  const props: JudgmentViewerProps = { authority, text, status: 'ready', passages: [], attribution, onMark: vi.fn(),
    onRemovePassage: vi.fn(), onRetry: vi.fn(), ...over };
  render(<JudgmentViewer {...props} />);
  return props;
}
function select(container: HTMLElement, part: string) {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const i = (n.textContent ?? '').indexOf(part);
    if (i >= 0) {
      const r = document.createRange();
      r.setStart(n, i); r.setEnd(n, i + part.length);
      const s = window.getSelection()!; s.removeAllRanges(); s.addRange(r);
      return;
    }
  }
  throw new Error('text not found');
}
afterEach(() => vi.restoreAllMocks());

describe('JudgmentViewer', () => {
  it('shows the plain marking helper and a back link only when the caller gives one', async () => {
    const onBack = vi.fn();
    render(
      <JudgmentViewer authority={authority} text={text} status="ready" passages={[]} attribution={attribution}
        onMark={vi.fn()} onRemovePassage={vi.fn()} onRetry={vi.fn()}
        backTo={{ section: 'Facts', paragraph: 1, onBack }} />,
    );
    expect(screen.getByText('Select words in the judgment, then press Mark passage.')).toBeInTheDocument();
    const back = screen.getByRole('button', { name: 'Back to Facts ¶1' });
    await userEvent.click(back);
    expect(onBack).toHaveBeenCalledTimes(1);
    // Above the judgment heading.
    const heading = screen.getByRole('heading', { name: 'Quillfeather v. Tandakar' });
    expect(back.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it('shows the text and the attribution', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Quillfeather v. Tandakar' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Judgment text' }).textContent).toBe(text);
    expect(screen.getByRole('link', { name: attribution.text })).toHaveAttribute('href', attribution.url);
  });

  it('marks the selected passage by offsets', () => {
    const p = setup();
    select(screen.getByRole('region', { name: 'Judgment text' }), 'the order was arbitrary');
    fireEvent.click(screen.getByRole('button', { name: 'Mark passage' }));   // a pointer click would clear the selection
    const start = text.indexOf('the order was arbitrary');
    expect(p.onMark).toHaveBeenCalledWith(start, start + 'the order was arbitrary'.length);
  });

  it('highlights marked passages and removes one', async () => {
    const s = text.indexOf('transfer order');
    const p = setup({ passages: [{ id: 'ps1', start: s, end: s + 'transfer order'.length, sha256: 'ab'.repeat(32) }] });
    const marks = screen.getByRole('region', { name: 'Judgment text' }).querySelectorAll('mark');
    expect([...marks].map((m) => m.textContent)).toEqual(['transfer order']);
    expect(screen.getByRole('region', { name: 'Judgment text' }).textContent).toBe(text);
    await userEvent.click(within(screen.getByRole('list', { name: 'Marked passages' })).getByRole('button', { name: 'Remove passage' }));
    expect(p.onRemovePassage).toHaveBeenCalledWith('ps1');
  });

  it('a failed lookup offers Retry and never says Not found', async () => {
    const p = setup({ status: 'lookup_failed', text: null });
    expect(screen.getByText('Lookup failed')).toBeInTheDocument();
    expect(screen.queryByText(/not found/i)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(p.onRetry).toHaveBeenCalledTimes(1);
  });

  it('says Not found for a missing judgment', () => {
    setup({ status: 'not_found', text: null });
    expect(screen.getByText('Not found')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('shows no text when the terms do not permit it', () => {
    setup({ status: 'not_permitted' });
    expect(screen.getByText('The terms do not permit showing this text')).toBeInTheDocument();
    expect(screen.queryByText(/transfer order/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark passage' })).not.toBeInTheDocument();
  });

  it('shows a loading state', () => {
    setup({ status: 'loading', text: null });
    expect(screen.getByText('Loading judgment')).toBeInTheDocument();
  });

  it('writes no text to browser storage', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem');
    setup();
    expect(spy).not.toHaveBeenCalled();
  });

  // The text region can take the focus, so a passage can be selected and marked by keyboard.
  it('the judgment text region can take the focus and is marked by the keyboard', async () => {
    const p = setup();
    const region = screen.getByRole('region', { name: 'Judgment text' });
    expect(region).toHaveAttribute('tabindex', '0');
    act(() => region.focus());
    expect(document.activeElement).toBe(region);
    // A selection made with the keyboard (Shift+Arrow) is the same range API as the mouse.
    select(region, 'transfer order');
    await userEvent.keyboard('{Enter}');
    const start = text.indexOf('transfer order');
    expect(p.onMark).toHaveBeenCalledWith(start, start + 'transfer order'.length);
    // The helper is now one plain sentence; the keyboard path stays: the region keeps focus and Enter marks.
    expect(screen.getByText('Select words in the judgment, then press Mark passage.')).toBeInTheDocument();
    expect(region).toHaveAttribute('tabindex', '0');
  });

  // Version 1.5: marking is the next step only while there is a passage to mark.
  it('marks Mark passage as the next step while a passage is selected, and not before', () => {
    setup();
    const region = screen.getByRole('region', { name: 'Judgment text' });
    const mark = (): HTMLElement => screen.getByRole('button', { name: 'Mark passage' });
    expect(mark().className).not.toContain('btn-primary');

    select(region, 'transfer order');
    act(() => {
      document.dispatchEvent(new Event('selectionchange'));
    });
    expect(mark().className).toContain('btn-primary');

    act(() => {
      window.getSelection()!.removeAllRanges();
      document.dispatchEvent(new Event('selectionchange'));
    });
    expect(mark().className).not.toContain('btn-primary');
  });
});
