// The list of every difference in the final Word file. Rules are tested in core. Invented words only.
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { compareFinalWord } from '@arzi/core/finalWordDiff';
import { FinalWordDiffList } from './FinalWordDiffList';
import { renderHindi } from '../../i18n/testing';

const PRODUCED = [
  'IN THE HIGH COURT OF MADHYA PRADESH AT INDORE',
  '1. The petitioner Meera Kulkarni runs a shop.',
  '2. The fee was kept in the treasury.',
].join('\n');

const WORD = [
  'IN THE HIGH COURT OF MADHYA PRADESH AT INDORE',
  '1. The petitioner Radhika Menon runs a shop.',
  '2. The fee was held in the treasury.',
].join('\n');

afterEach(cleanup);

describe('FinalWordDiffList', () => {
  it('says plainly when the file was not made by the app, in English and Hindi', () => {
    const report = compareFinalWord('', WORD, { facts: [] });
    render(<FinalWordDiffList report={report} />);
    expect(screen.getByText('This file was not made by the app, so there is nothing to compare it with.'))
      .toBeInTheDocument();
    cleanup();
    renderHindi(<FinalWordDiffList report={report} />);
    expect(screen.getByText(/यह फ़ाइल ऐप ने नहीं बनाई/)).toBeInTheDocument();
  });

  it('lists a check change with its line, and folds other changes', () => {
    const report = compareFinalWord(PRODUCED, WORD, { facts: [], names: ['Meera Kulkarni'] });
    const { container } = render(<FinalWordDiffList report={report} />);
    const items = screen.getAllByRole('listitem');
    expect(items.length).toBeGreaterThanOrEqual(1);
    const checkItem = items.find((item) => item.textContent?.includes('Radhika Menon'));
    expect(checkItem).toBeDefined();
    expect(within(checkItem!).getByText(/Not in your confirmed facts/)).toBeInTheDocument();
    expect(checkItem).toHaveTextContent('1. The petitioner Radhika Menon runs a shop.');
    const details = container.querySelector('details');
    expect(details).not.toBeNull();
    expect(details!.open).toBe(false);
    expect(within(details!).getByText('Other changes (1)')).toBeInTheDocument();
    expect(details).toHaveTextContent('held');
    expect(details).toHaveTextContent('2. The fee was held in the treasury.');
  });

  it('folds page-shaped paragraphs under the page group in English and Hindi', () => {
    const report = compareFinalWord('1. The order was passed.', '1. The order was passed.\nPage 2', { facts: [] });
    const { container } = render(<FinalWordDiffList report={report} />);
    const details = container.querySelector('details');
    expect(details).not.toBeNull();
    expect(details!.open).toBe(false);
    expect(within(details!).getByText('May be page lines (1)')).toBeInTheDocument();
    expect(details).toHaveTextContent('Page 2');
    cleanup();
    const { container: hiContainer } = renderHindi(<FinalWordDiffList report={report} />);
    const hiDetails = hiContainer.querySelector('details');
    expect(hiDetails).not.toBeNull();
    expect(within(hiDetails!).getByText('शायद पृष्ठ पंक्तियाँ (1)')).toBeInTheDocument();
    expect(hiDetails).toHaveTextContent('Page 2');
  });

  it('says when there is no difference', () => {
    const report = compareFinalWord(PRODUCED, PRODUCED, { facts: [] });
    render(<FinalWordDiffList report={report} />);
    expect(screen.getByText('No difference between the draft and the Word file was found.'))
      .toBeInTheDocument();
  });
});


describe('FinalWordDiffList: report with noDraft false', () => {
  it('shows the empty list instead of the no-draft message', () => {
    render(<FinalWordDiffList report={{ noDraft: false, differences: [], check: 0, other: 0, page: 0 }} />);
    expect(screen.getByText('No difference between the draft and the Word file was found.'))
      .toBeInTheDocument();
    expect(screen.queryByText(/was not made by the app/)).toBeNull();
  });

  it('lists the differences when noDraft is false', () => {
    render(
      <FinalWordDiffList
        report={{
          noDraft: false,
          differences: [
            {
              change: 'changed', group: 'check', reason: 'name',
              gone: 'Meera Kulkarni', added: 'Radhika Menon',
              line: '1. The petitioner Radhika Menon runs a shop.', notInFacts: false,
            },
          ],
          check: 1,
          other: 0,
          page: 0,
        }}
      />,
    );
    expect(screen.getByText('Changed: “Meera Kulkarni” → “Radhika Menon”')).toBeInTheDocument();
    expect(screen.queryByText(/was not made by the app/)).toBeNull();
  });
});
