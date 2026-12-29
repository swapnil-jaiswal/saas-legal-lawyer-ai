// The Overview's main next step is Draft once the needed steps are done; open questions stand as a smaller
// second choice beside it, never as the main next step.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DraftOverview } from './DraftOverview';

const base = {
  title: 'Invented writ', typeName: 'Writ', court: 'High Court', partiesLine: null, nextDate: null,
  sectionsDrafted: 0, sectionsTotal: 3, empty: false,
  continueTo: { kind: 'stage' as const, stage: 'draft' as const },
};

describe('DraftOverview after all facts are confirmed', () => {
  it('has no Continue button of its own and offers open questions as a quiet second choice', async () => {
    const onQuestions = vi.fn();
    render(<DraftOverview {...base} openQuestions={2} onQuestions={onQuestions} />);
    // The one next step is the header's next line now (gf77 point 3): the overview carries no Continue button.
    expect(screen.queryByRole('button', { name: /Continue: / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next: Draft' })).not.toBeInTheDocument();
    const questions = screen.getByRole('button', { name: 'Questions about the case' });
    expect(questions).not.toHaveClass('btn-primary');
    await userEvent.click(questions);
    expect(onQuestions).toHaveBeenCalledTimes(1);
  });

  it('offers no second choice when no question is open', () => {
    render(<DraftOverview {...base} openQuestions={0} onQuestions={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Questions about the case' })).not.toBeInTheDocument();
  });
});
