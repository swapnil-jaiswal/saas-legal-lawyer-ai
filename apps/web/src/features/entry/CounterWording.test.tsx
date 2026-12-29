// The counter affidavit answers a petition: its Brief rail and Overview use the petition and facts wording.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { renderHindi } from '../../i18n/testing';
import { DraftOverview } from './DraftOverview';
import { EntrySteps } from './EntrySteps';
import type { DraftOverviewProps } from './DraftOverview';
import type { EntryStepPane } from './EntrySteps';

const overview: DraftOverviewProps = {
  title: 'Invented counter matter',
  typeName: 'Counter affidavit',
  court: 'Invented High Court',
  partiesLine: null,
  nextDate: null,
  sectionsDrafted: 0,
  sectionsTotal: 3,
  empty: true,
  continueTo: { kind: 'step', step: 'order' },
  onContinue: vi.fn(),
};

function PaperProbe(_props: { paper?: string }) {
  return null;
}

const panes: readonly EntryStepPane[] = [
  { id: 'overview', status: { kind: 'not_started' }, content: <p>Invented overview</p> },
  { id: 'order', status: { kind: 'not_started' },
    content: <div><PaperProbe paper="counter_affidavit" /><p>Invented order</p></div> },
];

const steps = (wide: boolean) => (
  <EntrySteps steps={panes} step="overview" onStep={() => {}} wide={wide} onFinish={() => {}} finishLabel="Next: Draft" />
);

describe('the counter affidavit Brief wording', () => {
  it('uses the petition and facts wording on the Overview and its button in English', () => {
    render(<DraftOverview {...overview} paper="counter_affidavit" />);
    expect(screen.getByText('Give the petition and the facts.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add petition and facts' })).toBeInTheDocument();
  });

  it('uses the petition and facts wording on the Overview and its button in Hindi', () => {
    renderHindi(<DraftOverview {...overview} paper="counter_affidavit" />);
    expect(screen.getByText('याचिका और तथ्य दीजिए।')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'याचिका और तथ्य जोड़ें' })).toBeInTheDocument();
  });

  it('names the order step for the petition in the rail in English and Hindi', () => {
    const view = render(steps(true));
    expect(screen.getByRole('button', { name: /The petition and the facts/ })).toBeInTheDocument();
    view.unmount();
    renderHindi(steps(true));
    expect(screen.getByRole('button', { name: /याचिका और तथ्य/ })).toBeInTheDocument();
  });
});
