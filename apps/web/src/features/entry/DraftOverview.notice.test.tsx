// A notice is not addressed to a court and rests on no impugned order: its empty draft asks for the document and
// the facts, never for the order, in English and in Hindi.
import { describe, expect, it, vi } from 'vitest';
import { screen, render } from '@testing-library/react';
import { renderHindi } from '../../i18n/testing';
import { DraftOverview } from './DraftOverview';
import type { DraftOverviewProps } from './DraftOverview';

const filled: DraftOverviewProps = {
  title: 'Invented notice matter',
  typeName: 'Notice under section 138 of the Negotiable Instruments Act',
  court: '',
  partiesLine: null,
  nextDate: null,
  sectionsDrafted: 0,
  sectionsTotal: 2,
  empty: true,
  continueTo: { kind: 'step', step: 'order' },
  onContinue: vi.fn(),
};

const TITLES = {
  notice_ni_138: 'Notice under section 138 of the Negotiable Instruments Act',
  notice_tpa_106: 'Notice under section 106 of the Transfer of Property Act',
} as const;

describe('DraftOverview for a notice', () => {
  it.each(Object.keys(TITLES) as (keyof typeof TITLES)[])('%s offers the document and facts, never the order', (paper) => {
    render(<DraftOverview {...filled} typeName={TITLES[paper]} />);
    expect(screen.queryByRole('button', { name: 'Add order and facts' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add document and facts' })).toBeInTheDocument();
    const lines = Array.from(screen.getByRole('list').querySelectorAll('li')).map((item) => item.textContent);
    expect(lines[0]).toBe('Give the document and the facts.');
    expect(screen.queryByText(/order/i)).not.toBeInTheDocument();
  });

  it('reads the notice start line and button in Hindi', () => {
    renderHindi(<DraftOverview {...filled}
      typeName="परक्राम्य लिखत अधिनियम की धारा 138 का नोटिस (Notice under section 138 of the Negotiable Instruments Act)" />);
    expect(screen.getByRole('button', { name: 'दस्तावेज़ और तथ्य जोड़ें' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'आदेश और तथ्य जोड़ें' })).not.toBeInTheDocument();
    expect(screen.getByText('दस्तावेज़ और तथ्य दीजिए।')).toBeInTheDocument();
  });

  it('keeps the order line for a petition', () => {
    render(<DraftOverview {...filled} typeName="Writ petition" />);
    expect(screen.getByRole('button', { name: 'Add order and facts' })).toBeInTheDocument();
    expect(screen.getByText('Give the order and the facts.')).toBeInTheDocument();
  });
});
