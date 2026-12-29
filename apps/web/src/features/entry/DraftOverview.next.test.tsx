// The Overview's main next step is Draft once the needed steps are done; open questions stand as a smaller
// second choice beside it, never as the main next step.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DraftOverview } from './DraftOverview';

const base = {
  title: 'Invented writ', typeName: 'Writ', court: 'High Court', partiesLine: null, nextDate: null,
  sectionsDrafted: 0, sectionsTotal: 3, empty: false,
  continueTo: { kind: 'stage' as const, stage: 'draft' as const }, onContinue: vi.fn(),
};

describe('DraftOverview after all facts are confirmed', () => {
  it('keeps Draft as the filled next step and offers open questions as a quiet second choice', async () => {
    const onQuestions = vi.fn();
    render(<DraftOverview {...base} openQuestions={2} onQuestions={onQuestions} />);
    expect(screen.getByRole('button', { name: 'Continue: Draft' })).toHaveClass('btn-primary');
    const questions = screen.getByRole('button', { name: 'Questions about the case' });
    expect(questions).not.toHaveClass('btn-primary');
    expect(screen.queryByRole('button', { name: /Continue: Questions about the case/ })).not.toBeInTheDocument();
    await userEvent.click(questions);
    expect(onQuestions).toHaveBeenCalledTimes(1);
  });

  it('offers no second choice when no question is open', () => {
    render(<DraftOverview {...base} openQuestions={0} onQuestions={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Questions about the case' })).not.toBeInTheDocument();
  });
});
