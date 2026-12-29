// The Overview has no next-step button of its own: the one next step (and the quiet questions choice) lives in
// the header's next line, so no second hint says the same on the same screen.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DraftOverview } from './DraftOverview';

const base = {
  title: 'Invented writ', typeName: 'Writ', court: 'High Court', partiesLine: null, nextDate: null,
  sectionsDrafted: 0, sectionsTotal: 3, empty: false,
  continueTo: { kind: 'stage' as const, stage: 'draft' as const },
};

describe('DraftOverview after all facts are confirmed', () => {
  it('has no Continue, Next or Questions button of its own', () => {
    render(<DraftOverview {...base} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('still says when facts wait to be checked', () => {
    render(<DraftOverview {...base} continueTo={{ kind: 'step', step: 'facts' }} />);
    expect(screen.getByText('Facts drafted · Awaiting review')).toBeInTheDocument();
  });
});
