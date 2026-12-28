// Removing a marked passage takes its row, and the button on it, away: the keyboard goes to the judgment text.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { JudgmentViewer } from './JudgmentViewer';

describe('JudgmentViewer: the focus after Remove passage', () => {
  it('goes to the judgment text', async () => {
    const onRemovePassage = vi.fn();
    render(<JudgmentViewer authority={{ id: 'au1', ikDocId: '77', title: 'Quillfeather v. Tandakar', citation: 'Test citation',
      court: 'Test court', date: null, fetchedAt: '2026-01-01T00:00:00.000Z' }} text="The order was arbitrary." status="ready"
      passages={[{ id: 'p1', start: 0, end: 9, sha256: 'x' }]} attribution={{ text: 'Test source', url: 'https://example.com/t' }}
      onMark={vi.fn()} onRemovePassage={onRemovePassage} onRetry={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Remove passage' }));
    expect(onRemovePassage).toHaveBeenCalledWith('p1');
    expect(screen.getByRole('region', { name: 'Judgment text' })).toHaveFocus();
  });
});

describe('JudgmentViewer: the focus after Try again', () => {
  it('goes to the judgment heading, because the button goes away while it loads', async () => {
    const onRetry = vi.fn();
    render(<JudgmentViewer authority={{ id: 'au1', ikDocId: '77', title: 'Quillfeather v. Tandakar', citation: 'Test citation',
      court: 'Test court', date: null, fetchedAt: '2026-01-01T00:00:00.000Z' }} text={null} status="lookup_failed"
      passages={[]} attribution={null} onMark={vi.fn()} onRemovePassage={vi.fn()} onRetry={onRetry} />);
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Quillfeather v. Tandakar' })).toHaveFocus();
  });
});
