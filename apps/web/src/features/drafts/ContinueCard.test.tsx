// Decision 6.13 (item 13): the top of Due is one filled button, "Continue: <last draft>", with an outline
// "+ New draft" beside it; with no drafts there is one filled "Start your first draft" instead. Both buttons can
// wrap their words on a phone, so a long title never pushes the row sideways.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ContinueCard } from './ContinueCard';

const LAST = { id: 'd1', title: 'Invented bail plea' };

describe('ContinueCard', () => {
  it('offers a filled Continue button named with the last draft, and an outline "+ New draft" beside it', async () => {
    const onContinue = vi.fn();
    const onNew = vi.fn();
    render(<ContinueCard last={LAST} onContinue={onContinue} onNew={onNew} />);
    const go = screen.getByRole('button', { name: `Continue: ${LAST.title}` });
    expect(go.className).toContain('btn-primary');
    const fresh = screen.getByRole('button', { name: '+ New draft' });
    expect(fresh.className).not.toContain('btn-primary');
    // One filled button on the screen: the outline one is plainly the second choice.
    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(screen.getAllByRole('button').filter((button) => button.className.includes('btn-primary'))).toHaveLength(1);
    await userEvent.click(go);
    expect(onContinue).toHaveBeenCalledWith('d1');
    await userEvent.click(fresh);
    expect(onNew).toHaveBeenCalledTimes(1);
  });

  it('offers one filled "Start your first draft" when there are no drafts', async () => {
    const onNew = vi.fn();
    const onContinue = vi.fn();
    render(<ContinueCard last={null} onContinue={onContinue} onNew={onNew} />);
    const start = screen.getByRole('button', { name: 'Start your first draft' });
    expect(start.className).toContain('btn-primary');
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /New draft/ })).not.toBeInTheDocument();
    await userEvent.click(start);
    expect(onNew).toHaveBeenCalledTimes(1);
    expect(onContinue).not.toHaveBeenCalled();
  });

  it('lets a long title wrap inside its button, so the two buttons wrap at 375 px', () => {
    const longTitle = 'Invented writ petition of a very long name indeed for a phone screen';
    const { container } = render(<ContinueCard last={{ id: 'd1', title: longTitle }} onContinue={vi.fn()} onNew={vi.fn()} />);
    expect(container.querySelector('.continue-card')).not.toBeNull();
    for (const button of screen.getAllByRole('button')) {
      expect(button.style.whiteSpace).toBe('normal');
      expect(button.style.maxWidth).toBe('100%');
      expect(button.style.overflowWrap).toBe('anywhere');
    }
    expect(screen.getByRole('button', { name: `Continue: ${longTitle}` })).toBeInTheDocument();
  });

  // Phone round, item 9 (changed on purpose): no dates under the Continue card. The draft's row under Due says them
  // once; the card keeps its two buttons and the Urgent mark.
  it('says no date under the card, whatever dates the draft has, in words or as YYYY-MM-DD', () => {
    const { container } = render(<ContinueCard last={{ ...LAST, dueDate: '2027-01-20', nextDate: '2026-12-13' }} onContinue={vi.fn()} onNew={vi.fn()} />);
    expect(container.querySelector('.continue-card__event')).toBeNull();
    expect(container.textContent).not.toMatch(/2026|2027|December|January|hearing|Due/);
    // Still the same two buttons, one filled.
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });

  it('keeps the Urgent mark in red with its word, and still no date', () => {
    const { container } = render(
      <ContinueCard last={{ ...LAST, dueDate: '2026-12-26', nextDate: '2026-12-27', urgent: true }} onContinue={vi.fn()} onNew={vi.fn()} />,
    );
    expect(container.querySelectorAll('.continue-card__event')).toHaveLength(0);
    expect(container.textContent).not.toMatch(/December|2026/);
    expect(screen.getByText('Urgent')).toHaveClass('badge', 'badge--danger');
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });

  it('says no event line for a draft without dates', () => {
    const { container } = render(<ContinueCard last={LAST} onContinue={vi.fn()} onNew={vi.fn()} />);
    expect(container.querySelector('.continue-card__event')).toBeNull();
  });
});
