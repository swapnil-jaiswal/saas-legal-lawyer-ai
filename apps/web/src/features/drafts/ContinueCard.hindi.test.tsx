// Decision 6.13 (item 13) in Hindi: "जारी रखें: <मसौदा>" and "+ नया मसौदा" beside it, or "अपना पहला मसौदा बनाएँ"
// when there are no drafts. The draft's title stays as the advocate wrote it; the same presses reach the caller.
import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { ContinueCard } from './ContinueCard';

const TITLE = 'Zorvan Quillfeather bail plea';

describe('ContinueCard in Hindi', () => {
  it('names the buttons in Hindi and leaves no English on the card', async () => {
    const onContinue = vi.fn();
    const onNew = vi.fn();
    const { container } = renderHindi(<ContinueCard last={{ id: 'd1', title: TITLE }} onContinue={onContinue} onNew={onNew} />);
    const go = screen.getByRole('button', { name: `जारी रखें: ${TITLE}` });
    expect(go.className).toContain('btn-primary');
    expect(screen.getByRole('button', { name: '+ नया मसौदा' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Continue/ })).not.toBeInTheDocument();
    expect(englishLeft(container, [TITLE])).toEqual([]);
    await userEvent.click(go);
    expect(onContinue).toHaveBeenCalledWith('d1');
    await userEvent.click(screen.getByRole('button', { name: '+ नया मसौदा' }));
    expect(onNew).toHaveBeenCalledTimes(1);
  });

  it('says "अपना पहला मसौदा बनाएँ" in Hindi when there are no drafts', async () => {
    const onNew = vi.fn();
    const { container } = renderHindi(<ContinueCard last={null} onContinue={vi.fn()} onNew={onNew} />);
    const start = screen.getByRole('button', { name: 'अपना पहला मसौदा बनाएँ' });
    expect(start.className).toContain('btn-primary');
    expect(englishLeft(container)).toEqual([]);
    await userEvent.click(start);
    expect(onNew).toHaveBeenCalledTimes(1);
  });
});
