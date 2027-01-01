// The Overview, the first screen of every open draft (decision 6.2): the title, what the draft is, where it
// stands, and one filled button to the next step or stage. An empty draft shows the three start lines instead.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DraftOverview } from './DraftOverview';
import type { DraftOverviewProps } from './DraftOverview';

const filled: DraftOverviewProps = {
  title: 'Invented land matter',
  typeName: 'Writ petition',
  court: 'Allahabad High Court',
  partiesLine: 'Zorvan Quillfeather versus Mirel Tandakar',
  nextDate: '2027-02-10',
  sectionsDrafted: 3,
  sectionsTotal: 7,
  empty: false,
  continueTo: { kind: 'step', step: 'parties' },
};

describe('DraftOverview', () => {
  it('leaves the cause title to the header and shows the type and court, the parties, the next date and the count', () => {
    render(<DraftOverview {...filled} />);
    // Final polish: the cause title shows in the header alone, never a third time here, and no heading competes.
    expect(screen.queryByText('Invented land matter')).not.toBeInTheDocument();
    expect(screen.queryAllByRole('heading')).toHaveLength(0);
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

  it('has no Continue or Next button of its own: the next step lives in the header', () => {
    render(<DraftOverview {...filled} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('names no stage and offers no next step for a completed brief either', () => {
    render(<DraftOverview {...filled} continueTo={{ kind: 'stage', stage: 'draft' }} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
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
    expect(screen.queryByText('Invented land matter')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('offers no navy "Add order and facts" button when the order is next', () => {
    render(<DraftOverview {...filled} empty continueTo={{ kind: 'step', step: 'order' }} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('on return with facts waiting says so and offers no "Review Facts" button', () => {
    render(<DraftOverview {...filled} continueTo={{ kind: 'step', step: 'facts' }} />);
    expect(screen.getByText('Facts drafted · Awaiting review')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
