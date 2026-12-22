// The Overview read in Hindi: every word from the catalogue is Hindi, the next date is written out in Hindi, and the
// advocate's own title, names and court come through as they were given.
import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { englishLeft, renderHindi } from '../../i18n/testing';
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
  onContinue: vi.fn(),
};
const DATA = ['Invented land matter', 'Writ petition', 'Allahabad High Court',
  'Zorvan Quillfeather versus Mirel Tandakar', 'Arzi', 'Word'];

describe('DraftOverview in Hindi', () => {
  it('reads the figures, the next date and the continue button in Hindi', () => {
    const view = renderHindi(<DraftOverview {...filled} />);
    expect(screen.queryByText('Invented land matter')).not.toBeInTheDocument();
    expect(screen.getByText('7 में से 3 खंड तैयार')).toBeInTheDocument();
    expect(screen.getByText('अगली पेशी: 10 फरवरी 2027')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'आगे बढ़ें: पक्षकार' })).toBeInTheDocument();
    expect(englishLeft(view.container, DATA)).toEqual([]);
  });

  it('reads "Add order and facts" and the facts waiting line in Hindi', () => {
    const first = renderHindi(<DraftOverview {...filled} empty continueTo={{ kind: 'step', step: 'order' }} />);
    expect(screen.getByRole('button', { name: 'आदेश और तथ्य जोड़ें' })).toBeInTheDocument();
    first.unmount();
    const view = renderHindi(<DraftOverview {...filled} continueTo={{ kind: 'step', step: 'facts' }} />);
    expect(screen.getByText('तथ्य तैयार · जाँच बाकी')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'तथ्य जाँचें' })).toBeInTheDocument();
    expect(englishLeft(view.container, DATA)).toEqual([]);
  });

  it('reads the three start lines of an empty draft in Hindi', () => {
    const view = renderHindi(<DraftOverview {...filled} empty sectionsDrafted={0} />);
    expect(screen.getByRole('list').querySelectorAll('li')).toHaveLength(3);
    expect(screen.getByText('आदेश और तथ्य दीजिए।')).toBeInTheDocument();
    expect(screen.getByText('Arzi हर खंड तैयार करता है; आप सुधारते हैं।')).toBeInTheDocument();
    expect(screen.getByText('Word फ़ाइल डाउनलोड करें।')).toBeInTheDocument();
    expect(englishLeft(view.container, DATA)).toEqual([]);
  });
});
