// The Overview, the first screen of every open draft (decision 6.2): the title, what the draft is, where it
// stands, and one filled button to the next step or stage. An empty draft shows the three start lines instead.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DraftOverview } from './DraftOverview';
import type { DraftOverviewProps } from './DraftOverview';

const filled: DraftOverviewProps = {
  title: 'Invented land matter',
  typeName: 'Writ petition',
  court: 'Allahabad High Court',
  partiesLine: 'Zorvan Quillfeather versus Mirel Tandakar',
  nextDate: '10 February 2027',
  sectionsDrafted: 3,
  sectionsTotal: 7,
  empty: false,
  continueTo: { kind: 'step', step: 'parties' },
  onContinue: vi.fn(),
};

describe('DraftOverview', () => {
  it('shows the title as a serif h2, the type and court, the parties, the next date and the count', () => {
    render(<DraftOverview {...filled} />);
    const title = screen.getByRole('heading', { level: 2, name: 'Invented land matter' });
    expect(title).toHaveClass('draft-overview__title');
    expect(title.getAttribute('style')).toContain('font-size: 1.75rem');
    expect(title.getAttribute('style')).toContain('font-family: var(--font-serif)');
    expect(screen.getByText('Writ petition · Allahabad High Court')).toBeInTheDocument();
    expect(screen.getByText('Zorvan Quillfeather versus Mirel Tandakar')).toBeInTheDocument();
    expect(screen.getByText('Next court date: 10 February 2027')).toBeInTheDocument();
    expect(screen.getByText('3 of 7 sections drafted')).toBeInTheDocument();
    expect(document.querySelector('.form-pane')).toHaveClass('draft-overview');
  });

  it('leaves out the next court date and the parties line when there are none', () => {
    render(<DraftOverview {...filled} partiesLine={null} nextDate={null} />);
    expect(screen.queryByText(/Next court date/)).not.toBeInTheDocument();
    expect(screen.queryByText('Zorvan Quillfeather versus Mirel Tandakar')).not.toBeInTheDocument();
    expect(screen.getByText('3 of 7 sections drafted')).toBeInTheDocument();
  });

  it('has one filled button that names the next step and passes continueTo to onContinue', async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    render(<DraftOverview {...filled} onContinue={onContinue} />);
    const button = screen.getByRole('button', { name: 'Continue: Parties' });
    expect(button).toHaveClass('btn-primary');
    expect(screen.getAllByRole('button')).toHaveLength(1);
    await user.click(button);
    expect(onContinue).toHaveBeenCalledWith({ kind: 'step', step: 'parties' });
  });

  it('names a stage when the next place is a stage', async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    const continueTo = { kind: 'stage', stage: 'draft' } as const;
    render(<DraftOverview {...filled} continueTo={continueTo} onContinue={onContinue} />);
    const button = screen.getByRole('button', { name: 'Continue: Draft' });
    await user.click(button);
    expect(onContinue).toHaveBeenCalledWith(continueTo);
  });

  it('when empty shows the three start lines as an ordered list in place of the figures', () => {
    render(<DraftOverview {...filled} empty sectionsDrafted={0} sectionsTotal={7} />);
    const list = screen.getByRole('list');
    expect(list.tagName).toBe('OL');
    const lines = Array.from(list.querySelectorAll('li')).map((item) => item.textContent);
    expect(lines).toEqual([
      'Give the order and the facts.',
      'Arzi drafts each section; you correct it.',
      'Download the Word file.',
    ]);
    expect(screen.queryByText(/sections drafted/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Next court date/)).not.toBeInTheDocument();
    expect(screen.queryByText('Writ petition · Allahabad High Court')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Invented land matter' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue: Parties' })).toBeInTheDocument();
  });
});
