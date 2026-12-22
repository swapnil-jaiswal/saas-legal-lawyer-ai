// The Overview's next court date: a stored date is written out in words in the screen's language, and a value that is
// not a real date shows no line rather than breaking the screen.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { renderHindi } from '../../i18n/testing';
import { DraftOverview } from './DraftOverview';
import type { DraftOverviewProps } from './DraftOverview';

const filled: DraftOverviewProps = {
  title: 'Invented land matter',
  typeName: 'Writ petition',
  court: 'Allahabad High Court',
  partiesLine: null,
  nextDate: '2026-12-24',
  sectionsDrafted: 3,
  sectionsTotal: 7,
  empty: false,
  continueTo: { kind: 'step', step: 'parties' },
  onContinue: vi.fn(),
};

describe('DraftOverview next date in words', () => {
  it('writes a stored next date in English words, not as YYYY-MM-DD', () => {
    render(<DraftOverview {...filled} />);
    expect(screen.getByText('Next court date: 24 December 2026')).toBeInTheDocument();
    expect(screen.queryByText(/2026-12-24/)).not.toBeInTheDocument();
  });

  it('writes the same stored date in Hindi words on the Hindi screen', () => {
    renderHindi(<DraftOverview {...filled} />);
    expect(screen.getByText('अगली पेशी: 24 दिसंबर 2026')).toBeInTheDocument();
    expect(screen.queryByText(/2026-12-24/)).not.toBeInTheDocument();
  });

  it('shows no next date line when the date is null', () => {
    render(<DraftOverview {...filled} nextDate={null} />);
    expect(screen.queryByText(/Next court date/)).not.toBeInTheDocument();
    expect(screen.getByText('3 of 7 sections drafted')).toBeInTheDocument();
  });

  it('shows no next date line and does not break on a value that is not a real date', () => {
    render(<DraftOverview {...filled} nextDate="2026-02-31" />);
    expect(screen.queryByText(/Next court date/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue: Parties' })).toBeInTheDocument();
  });
});
