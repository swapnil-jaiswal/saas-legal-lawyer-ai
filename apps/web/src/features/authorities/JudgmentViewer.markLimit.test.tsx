// The marked-passage limit holds on every way of marking, including the keyboard Enter on the judgment text.
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Authority } from '@arzi/core/citations'
import { JudgmentViewer } from './JudgmentViewer'

const authority: Authority = {
  id: 'au-web17', ikDocId: '77', title: 'Quillfeather v. Tandakar', citation: 'Test citation',
  court: 'Test court', date: null, fetchedAt: '2026-01-01T00:00:00.000Z',
}
const text = 'The petitioner challenged the transfer order. The court held that the order was arbitrary.'
const baseProps = { authority, attribution: null, onMark: vi.fn(), onRemovePassage: vi.fn(), onRetry: vi.fn() }

function select(container: HTMLElement, part: string) {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const i = (n.textContent ?? '').indexOf(part)
    if (i >= 0) {
      const r = document.createRange()
      r.setStart(n, i)
      r.setEnd(n, i + part.length)
      const s = window.getSelection()!
      s.removeAllRanges()
      s.addRange(r)
      return
    }
  }
  throw new Error('text not found')
}

describe('JudgmentViewer mark limit', () => {
  it('does not add a 51st passage from the keyboard when the limit is reached', () => {
    const onMark = vi.fn()
    const passages = Array.from({ length: 50 }, (_, i) => ({ id: `p${i}`, start: 0, end: 5, sha256: 'ab'.repeat(32) }))
    render(<JudgmentViewer {...baseProps} onMark={onMark} text={text} status="ready" passages={passages} />)
    const region = screen.getByRole('region', { name: 'Judgment text' })
    expect(screen.getByRole('button', { name: 'Mark passage' })).toBeDisabled()
    select(region, 'transfer order')
    fireEvent.keyDown(region, { key: 'Enter' })
    expect(onMark).not.toHaveBeenCalled()
  })
})

describe('JudgmentViewer: a selection with no words in it', () => {
  it('marks nothing, so no empty passage is listed or cited', () => {
    const onMark = vi.fn();
    render(<JudgmentViewer authority={{ id: 'au1', ikDocId: '77', title: 'Quillfeather v. Tandakar', citation: 'Test citation',
      court: 'Test court', date: null, fetchedAt: '2026-01-01T00:00:00.000Z' }} text={'पहला अनुच्छेद।\n\n\u00a0 अंतिम।'} status="ready"
      passages={[]} attribution={null} onMark={onMark} onRemovePassage={vi.fn()} onRetry={vi.fn()} />);
    const node = screen.getByRole('region', { name: 'Judgment text' }).firstChild!;
    const range = document.createRange();
    range.setStart(node, 14);
    range.setEnd(node, 18);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    expect(range.toString().trim()).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Mark passage' }));
    expect(onMark).not.toHaveBeenCalled();
  });
});
