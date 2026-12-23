// The spending tables: every text from the brief, empty data, 0 and the largest safe values, missing values, fewer
// than five drafts, the total row, and the sort of the first table column by column in both directions.
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SpendTable, type PaperSpend, type SpendRow } from './SpendTable';

/** Other addresses are joined by parts so no address besides the allowed sample appears whole in this file. */
const address = (who: string): string => [who, 'example.com'].join('@');
const ALLOWANCE = 50_000_000; // $50.00
const ADVOCATE = 'advocate@example.com';

const row = (over: Partial<SpendRow> & Pick<SpendRow, 'email'>): SpendRow => ({
  spentMicroUsd: 0,
  calls: 0,
  drafts: 0,
  daysSince: 0,
  daysUsed: 0,
  reached: null,
  allowanceMicroUsd: ALLOWANCE,
  averageMicroUsd: null,
  ...over,
});

const paper = (over: Partial<PaperSpend> & Pick<PaperSpend, 'name'>): PaperSpend => ({
  calls: 0,
  spentMicroUsd: 0,
  drafts: 0,
  ...over,
});

const renderTable = (props: { rows?: SpendRow[]; papers?: PaperSpend[]; heading?: boolean } = {}) =>
  render(
    <SpendTable
      rows={props.rows ?? []}
      papers={props.papers ?? []}
      {...(props.heading === undefined ? {} : { heading: props.heading })}
    />,
  );

const table = (caption: string): HTMLElement => screen.getByRole('table', { name: caption });

const cells = (tr: Element): string[] => Array.from(tr.children).map((cell) => (cell.textContent ?? '').trim());

const bodyRows = (caption: string): Element[] => Array.from(table(caption).querySelectorAll('tbody > tr'));

const firstRow = (caption: string): Element => {
  const tr = bodyRows(caption)[0];
  if (tr === undefined) throw new Error(`no body row in ${caption}`);
  return tr;
};

const column = (caption: string, index: number): string[] =>
  bodyRows(caption).map((tr) => cells(tr)[index] ?? '');

const headCells = (caption: string): Element[] => Array.from(table(caption).querySelectorAll('thead th'));

const headCell = (caption: string, index: number): Element => {
  const th = headCells(caption)[index];
  if (th === undefined) throw new Error(`no head ${index} in ${caption}`);
  return th;
};

const totalRow = (): Element => {
  const tr = table('By advocate').querySelector('tfoot > tr');
  if (tr === null) throw new Error('the total row is missing');
  return tr;
};

const sortButton = (name: string): HTMLElement => screen.getByRole('button', { name });

describe('SpendTable: heading, captions and heads', () => {
  const rows = [
    row({
      email: ADVOCATE,
      spentMicroUsd: 25_000_000,
      calls: 7,
      drafts: 10,
      averageMicroUsd: 2_500_000,
      daysSince: 12,
      daysUsed: 9,
      reached: 'Dollars used up',
    }),
  ];
  const papers = [paper({ name: 'Notice draft', calls: 4, spentMicroUsd: 25_000_000, drafts: 10 })];

  it('shows the heading and both real tables with their captions', () => {
    renderTable({ rows, papers });
    expect(screen.getByRole('heading', { level: 2, name: 'Spending' })).toBeInTheDocument();
    expect(table('By advocate').querySelector('caption')?.textContent).toBe('By advocate');
    expect(table('By paper').querySelector('caption')?.textContent).toBe('By paper');
  });

  it('leaves out its own heading when asked, without a second region named Spending', () => {
    const { unmount } = renderTable({ rows, papers, heading: false });
    expect(screen.queryByRole('heading', { level: 2, name: 'Spending' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Spending' })).toBeNull();
    unmount();
    renderTable({ heading: false });
    expect(screen.queryByRole('heading', { level: 2, name: 'Spending' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Spending' })).toBeNull();
    expect(screen.getByText('Nothing has been spent yet.')).toBeInTheDocument();
  });

  it('names every head of the first table, with the allowance in the projection head', () => {
    renderTable({ rows, papers });
    expect(headCells('By advocate').map((th) => (th.textContent ?? '').trim())).toEqual([
      'Advocate',
      'Spent this month',
      'Calls',
      'Drafts',
      'Average per draft',
      'Drafts per allowance',
      'Days',
      'Limit reached',
    ]);
  });

  it('gives every cell of an advocate row the brief texts', () => {
    renderTable({ rows, papers });
    expect(cells(firstRow('By advocate'))).toEqual([
      ADVOCATE,
      '$25.00',
      '7',
      '10',
      '$2.50',
      '20.0 drafts per $50.00, based on 10 drafts.',
      '12 days since the period began, used on 9 days.',
      'Dollars used up',
    ]);
  });

  it('puts a caption and a scope on every head and row head of both tables', () => {
    renderTable({ rows, papers });
    for (const caption of ['By advocate', 'By paper']) {
      expect(table(caption).querySelector('caption')?.textContent).toBe(caption);
      for (const th of headCells(caption)) expect(th).toHaveAttribute('scope', 'col');
      for (const th of Array.from(table(caption).querySelectorAll('tbody th'))) {
        expect(th).toHaveAttribute('scope', 'row');
      }
    }
  });

  it('labels every value cell for the phone card layout', () => {
    const { container } = renderTable({ rows, papers });
    expect(container.querySelector('.admin-spend')).not.toBeNull();
    const labels = (tr: Element): (string | null)[] =>
      Array.from(tr.querySelectorAll('td')).map((td) => td.getAttribute('data-label'));
    const firstLabels = ['Spent this month', 'Calls', 'Drafts', 'Average per draft', 'Drafts per allowance', 'Days', 'Limit reached'];
    expect(labels(firstRow('By advocate'))).toEqual(firstLabels);
    expect(labels(totalRow())).toEqual(firstLabels);
    expect(labels(firstRow('By paper'))).toEqual(['Calls', 'Spent', 'Per draft']);
  });
});

describe('SpendTable: fewer than five drafts', () => {
  it('says it is too early from 0 to 4 drafts', () => {
    renderTable({
      rows: [0, 1, 2, 3, 4].map((drafts) =>
        row({
          email: address(`w${String(drafts)}`),
          spentMicroUsd: 5_000_000,
          drafts,
          averageMicroUsd: drafts === 0 ? null : 5_000_000 / drafts,
        })),
    });
    expect(column('By advocate', 5)).toEqual([
      'Too early to say (0 of 5 drafts).',
      'Too early to say (1 of 5 drafts).',
      'Too early to say (2 of 5 drafts).',
      'Too early to say (3 of 5 drafts).',
      'Too early to say (4 of 5 drafts).',
    ]);
    // The average per draft is still shown from 1 draft up, and a dash at 0 drafts.
    expect(column('By advocate', 4)).toEqual(['—', '$5.00', '$2.50', '$1.67', '$1.25']);
  });

  it('starts to project at exactly five drafts', () => {
    renderTable({ rows: [row({ email: ADVOCATE, spentMicroUsd: 10_000_000, drafts: 5 })] });
    expect(column('By advocate', 5)).toEqual(['25.0 drafts per $50.00, based on 5 drafts.']);
  });

  it('rounds the projection to one decimal', () => {
    renderTable({ rows: [row({ email: ADVOCATE, spentMicroUsd: 14_000_000, drafts: 6 })] });
    expect(column('By advocate', 5)).toEqual(['21.4 drafts per $50.00, based on 6 drafts.']);
  });

  it('uses each row\'s allowance in its cell, and a dash at a zero or missing allowance', () => {
    const { unmount } = renderTable({
      rows: [row({ email: ADVOCATE, spentMicroUsd: 10_000_000, drafts: 5, allowanceMicroUsd: 20_000_000 })],
    });
    expect((headCell('By advocate', 5).textContent ?? '').trim()).toBe('Drafts per allowance');
    expect(column('By advocate', 5)).toEqual(['10.0 drafts per $20.00, based on 5 drafts.']);
    expect(sortButton('Drafts per allowance')).toBeInTheDocument();
    unmount();

    const zero = renderTable({
      rows: [row({ email: ADVOCATE, spentMicroUsd: 10_000_000, drafts: 5, allowanceMicroUsd: 0 })],
    });
    expect(column('By advocate', 5)).toEqual(['—']);
    zero.unmount();

    const missing = renderTable({
      rows: [row({ email: ADVOCATE, spentMicroUsd: 10_000_000, drafts: 5, allowanceMicroUsd: null })],
    });
    expect(column('By advocate', 5)).toEqual(['—']);
    missing.unmount();

    renderTable({
      rows: [row({ email: ADVOCATE, spentMicroUsd: 10_000_000, drafts: 5, allowanceMicroUsd: Number.NaN })],
    });
    expect(column('By advocate', 5)).toEqual(['—']);
  });

  it('uses each row\'s own allowance and shows no total projection when the allowances differ', () => {
    renderTable({
      rows: [
        row({ email: ADVOCATE, spentMicroUsd: 10_000_000, drafts: 5, allowanceMicroUsd: 25_000_000 }),
        row({ email: address('beta'), spentMicroUsd: 10_000_000, drafts: 5, allowanceMicroUsd: 50_000_000 }),
      ],
    });
    expect(column('By advocate', 5)).toEqual([
      '12.5 drafts per $25.00, based on 5 drafts.',
      '25.0 drafts per $50.00, based on 5 drafts.',
    ]);
    expect(cells(totalRow())[5]).toBe('—');
  });

  it('shows no total projection when a row with drafts has no allowance, even if others agree', () => {
    const { unmount } = renderTable({
      rows: [
        row({ email: ADVOCATE, spentMicroUsd: 10_000_000, drafts: 5, allowanceMicroUsd: 50_000_000 }),
        row({ email: address('beta'), spentMicroUsd: 0, drafts: 0, allowanceMicroUsd: null }),
      ],
    });
    expect(cells(totalRow())[5]).toBe('25.0 drafts per $50.00, based on 5 drafts.');
    unmount();
    renderTable({
      rows: [
        row({ email: address('one'), spentMicroUsd: 10_000_000, drafts: 3, allowanceMicroUsd: 50_000_000 }),
        row({ email: address('two'), spentMicroUsd: 10_000_000, drafts: 2, allowanceMicroUsd: null }),
      ],
    });
    expect(cells(totalRow())[5]).toBe('—');
  });
});

describe('SpendTable: days and missing values', () => {
  it('writes one day in the singular', () => {
    renderTable({ rows: [row({ email: ADVOCATE, daysSince: 1, daysUsed: 1 })] });
    expect(column('By advocate', 6)).toEqual(['1 day since the period began, used on 1 day.']);
  });

  it('says it began today on the first day, used or not', () => {
    const { unmount } = renderTable({ rows: [row({ email: ADVOCATE, daysSince: 0, daysUsed: 1 })] });
    expect(column('By advocate', 6)).toEqual(['Began today, used on 1 day.']);
    unmount();
    renderTable({ rows: [row({ email: ADVOCATE, daysSince: 0, daysUsed: 0 })] });
    expect(column('By advocate', 6)).toEqual(['Began today, not used yet.']);
  });

  it('writes zero days used as plural and keeps the days count', () => {
    renderTable({ rows: [row({ email: ADVOCATE, daysSince: 3, daysUsed: 0 })] });
    expect(column('By advocate', 6)).toEqual(['3 days since the period began, used on 0 days.']);
  });

  it('says no allowance started yet without a period and sorts it with the dashes', () => {
    renderTable({
      rows: [
        row({ email: ADVOCATE, daysSince: 2, daysUsed: 1 }),
        row({ email: address('beta'), daysSince: null, daysUsed: 0 }),
      ],
    });
    expect(column('By advocate', 6)).toEqual([
      '2 days since the period began, used on 1 day.', 'No allowance started yet.',
    ]);
    fireEvent.click(sortButton('Days'));
    expect(column('By advocate', 6)).toEqual([
      '2 days since the period began, used on 1 day.', 'No allowance started yet.',
    ]);
    fireEvent.click(sortButton('Days'));
    expect(column('By advocate', 6)).toEqual([
      '2 days since the period began, used on 1 day.', 'No allowance started yet.',
    ]);
  });

  it('shows a dash, never an empty cell, NaN or a minus sign', () => {
    renderTable({
      rows: [
        row({
          email: ADVOCATE,
          spentMicroUsd: Number.NaN,
          calls: -1,
          drafts: -2,
          daysSince: Number.NaN,
          daysUsed: 3,
          reached: null,
        }),
      ],
    });
    expect(cells(firstRow('By advocate'))).toEqual([
      ADVOCATE,
      '—',
      '—',
      '—',
      '—',
      '—',
      '—',
      '—',
    ]);
  });

  it('treats a blank limit-reached text as a dash and keeps the given words otherwise', () => {
    renderTable({
      rows: [
        row({ email: address('one'), spentMicroUsd: 2_000_000, reached: 'Drafts used up' }),
        row({ email: address('two'), spentMicroUsd: 1_000_000, reached: '   ' }),
      ],
    });
    expect(column('By advocate', 7)).toEqual(['Drafts used up', '—']);
  });

  it('mixes a missing day count with a good one on the same row', () => {
    renderTable({
      rows: [row({
        email: ADVOCATE, spentMicroUsd: 3_000_000, drafts: 6, averageMicroUsd: 500_000,
        daysSince: 4, daysUsed: Number.NaN,
      })],
    });
    expect(column('By advocate', 6)).toEqual(['—']);
    expect(column('By advocate', 4)).toEqual(['$0.50']);
  });
});

describe('SpendTable: money, zero and the largest values', () => {
  it('shows dollars with two decimals, zero as $0.00, and a dash for a negative or infinite spend', () => {
    renderTable({
      rows: [
        row({ email: address('round'), spentMicroUsd: 12_345_678 }),
        row({ email: address('half'), spentMicroUsd: 1_500_000 }),
        row({ email: address('tiny'), spentMicroUsd: 1 }),
        row({ email: address('zero'), spentMicroUsd: 0 }),
        row({ email: address('minus'), spentMicroUsd: -1_000_000 }),
        row({ email: address('infinite'), spentMicroUsd: Number.POSITIVE_INFINITY }),
      ],
    });
    // Default order: largest spend first; the rows whose spend cannot be read go last.
    expect(column('By advocate', 1)).toEqual(['$12.35', '$1.50', '$0.00', '$0.00', '—', '—']);
    expect(column('By advocate', 4)).toEqual(['—', '—', '—', '—', '—', '—']);
  });

  it('shows the largest safe values as plain digits and never as an exponent or Infinity', () => {
    renderTable({
      rows: [
        row({
          email: address('huge'),
          spentMicroUsd: Number.MAX_SAFE_INTEGER,
          calls: Number.MAX_SAFE_INTEGER,
          drafts: 6,
          daysSince: Number.MAX_SAFE_INTEGER,
          daysUsed: 2,
          reached: 'Dollars used up',
          allowanceMicroUsd: Number.MAX_SAFE_INTEGER,
          averageMicroUsd: Number.MAX_SAFE_INTEGER,
        }),
        row({
          email: address('overflow'),
          spentMicroUsd: 1,
          calls: 1,
          drafts: Number.MAX_SAFE_INTEGER,
          allowanceMicroUsd: Number.MAX_SAFE_INTEGER,
          averageMicroUsd: 1,
        }),
      ],
    });
    const huge = cells(firstRow('By advocate'));
    expect(huge).toEqual([
      address('huge'),
      '$9007199254.74',
      '9007199254740991',
      '6',
      '$9007199254.74',
      '6.0 drafts per $9007199254.74, based on 6 drafts.',
      '9007199254740991 days since the period began, used on 2 days.',
      'Dollars used up',
    ]);
    // The projection would be far beyond any plain number: a dash instead of an exponent.
    const overflow = cells(bodyRows('By advocate')[1] ?? firstRow('By advocate'));
    expect(overflow[5]).toBe('—');
    expect(huge.join(' ')).not.toMatch(/NaN|Infinity|e\+/);
  });

  it('adds the largest values on the total row without showing NaN', () => {
    renderTable({
      rows: [
        row({
          email: address('huge-a'), spentMicroUsd: Number.MAX_SAFE_INTEGER, calls: 1, drafts: 6,
          averageMicroUsd: Number.MAX_SAFE_INTEGER,
        }),
        row({
          email: address('huge-b'), spentMicroUsd: Number.MAX_SAFE_INTEGER, calls: 1, drafts: 6,
          averageMicroUsd: Number.MAX_SAFE_INTEGER,
        }),
      ],
    });
    expect(cells(totalRow())).toEqual([
      'All advocates',
      '$18014398509.48',
      '2',
      '12',
      '$9007199254.74',
      '0.0 drafts per $50.00, based on 12 drafts.',
      '—',
      '—',
    ]);
  });
});

describe('SpendTable: the total row', () => {
  it('adds up spend, calls and drafts and uses the draft-weighted average of each row', () => {
    renderTable({
      rows: [
        row({
          email: ADVOCATE, spentMicroUsd: 7_500_000, calls: 3, drafts: 3, averageMicroUsd: 3_000_000,
          daysSince: 12, daysUsed: 2, reached: 'Dollars used up',
        }),
        row({
          email: address('beta'), spentMicroUsd: 2_500_000, calls: 4, drafts: 2, averageMicroUsd: 500_000,
          daysSince: 12, daysUsed: 2, reached: null,
        }),
      ],
    });
    expect(cells(totalRow())).toEqual([
      'All advocates',
      '$10.00',
      '7',
      '5',
      '$2.00',
      '25.0 drafts per $50.00, based on 5 drafts.',
      '—',
      '—',
    ]);
  });

  it('keeps the average a dash when no row has one, and ignores rows without one', () => {
    const { unmount } = renderTable({
      rows: [
        row({ email: ADVOCATE, spentMicroUsd: 4_000_000, drafts: 2, averageMicroUsd: null }),
        row({ email: address('beta'), spentMicroUsd: 1_000_000, drafts: 1, averageMicroUsd: 2_000_000 }),
      ],
    });
    expect(cells(totalRow())[4]).toBe('$2.00');
    unmount();
    renderTable({
      rows: [
        row({ email: ADVOCATE, spentMicroUsd: 4_000_000, drafts: 2, averageMicroUsd: null }),
        row({ email: address('beta'), spentMicroUsd: 1_000_000, drafts: 1, averageMicroUsd: null }),
      ],
    });
    expect(cells(totalRow())[4]).toBe('—');
  });

  it('says it is too early on the total row below five drafts', () => {
    renderTable({
      rows: [
        row({ email: ADVOCATE, spentMicroUsd: 4_000_000, drafts: 2, averageMicroUsd: 1_666_667 }),
        row({ email: address('beta'), spentMicroUsd: 1_000_000, drafts: 1, averageMicroUsd: 1_666_667 }),
      ],
    });
    expect(cells(totalRow())).toEqual([
      'All advocates',
      '$5.00',
      '0',
      '3',
      '$1.67',
      'Too early to say (3 of 5 drafts).',
      '—',
      '—',
    ]);
  });

  it('leaves out a row with a figure that is not a number from the total row, which stays last', () => {
    renderTable({
      rows: [
        row({ email: ADVOCATE, spentMicroUsd: Number.NaN, calls: Number.NaN, drafts: 1 }),
        row({ email: address('beta'), spentMicroUsd: 2_000_000, calls: 2, drafts: 2 }),
      ],
    });
    // Decision: the total sums only the figures the cells show, and a cell shows a dash for a non-finite value.
    expect(cells(totalRow())).toEqual([
      'All advocates',
      '$2.00',
      '2',
      '3',
      '—',
      'Too early to say (3 of 5 drafts).',
      '—',
      '—',
    ]);
    expect(table('By advocate').lastElementChild?.tagName).toBe('TFOOT');
  });
});

describe('SpendTable: empty data', () => {
  it('says nothing has been spent yet when there is nothing to show', () => {
    renderTable();
    expect(screen.getByRole('heading', { level: 2, name: 'Spending' })).toBeInTheDocument();
    expect(screen.getByText('Nothing has been spent yet.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows only the by-advocate table when there are no papers', () => {
    renderTable({ rows: [row({ email: ADVOCATE, spentMicroUsd: 1_000_000 })] });
    expect(screen.getByRole('table', { name: 'By advocate' })).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'By paper' })).toBeNull();
    expect(screen.queryByText('Nothing has been spent yet.')).toBeNull();
  });

  it('shows only the by-paper table when there are no advocates', () => {
    renderTable({ papers: [paper({ name: 'Notice draft', calls: 2, spentMicroUsd: 2_000_000, drafts: 1 })] });
    expect(screen.getByRole('table', { name: 'By paper' })).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'By advocate' })).toBeNull();
    expect(screen.queryByText('Nothing has been spent yet.')).toBeNull();
  });

  it('shows the per-draft note only under the by-paper table', () => {
    const { unmount } = renderTable({ rows: [row({ email: ADVOCATE, spentMicroUsd: 1_000_000 })] });
    expect(screen.queryByText(/divides what the current allowances used/)).toBeNull();
    unmount();
    renderTable({ papers: [paper({ name: 'Notice draft', calls: 2, spentMicroUsd: 2_000_000, drafts: 1 })] });
    expect(screen.getByText(/divides what the current allowances used/)).toBeInTheDocument();
  });
});

describe('SpendTable: by paper', () => {
  it('shows the heads and the rows largest spend first, with a dash for no drafts', () => {
    renderTable({
      papers: [
        paper({ name: 'Summary note', calls: 3, spentMicroUsd: 4_000_000, drafts: 0 }),
        paper({ name: 'Notice draft', calls: 9, spentMicroUsd: 30_000_000, drafts: 12 }),
        paper({ name: 'Affidavit draft', calls: 5, spentMicroUsd: 10_000_000, drafts: 4 }),
      ],
    });
    expect(headCells('By paper').map((th) => (th.textContent ?? '').trim())).toEqual([
      'Paper',
      'Calls',
      'Spent',
      'Per draft',
    ]);
    expect(bodyRows('By paper').map(cells)).toEqual([
      ['Notice draft', '9', '$30.00', '$2.50'],
      ['Affidavit draft', '5', '$10.00', '$2.50'],
      ['Summary note', '3', '$4.00', '—'],
    ]);
    // The second table is not sorted by its heads: no buttons inside it.
    expect(Array.from(table('By paper').querySelectorAll('button'))).toHaveLength(0);
    expect(screen.getByText(/divides what the current allowances used on that paper by its drafts/)).toBeInTheDocument();
  });

  it('shows the drafting-only note under the advocate table', () => {
    renderTable({ rows: [row({ email: ADVOCATE, spentMicroUsd: 1_000_000 })] });
    expect(screen.getByText(
      'The average counts drafting only. Drafts per allowance counts everything the advocate used, also reading, summaries and reviews.',
    )).toBeInTheDocument();
  });

  it('shows a dash for Per draft on summary, review, reading and follow-up papers', () => {
    renderTable({
      papers: [
        paper({ name: 'Writ petition', calls: 4, spentMicroUsd: 8_000_000, drafts: 4, drafting: true }),
        paper({ name: 'Summary', calls: 2, spentMicroUsd: 2_000_000, drafts: 2, drafting: false }),
        paper({ name: 'Review', calls: 2, spentMicroUsd: 2_000_000, drafts: 2, drafting: false }),
        paper({ name: 'Reading', calls: 2, spentMicroUsd: 2_000_000, drafts: 2, drafting: false }),
        paper({ name: 'Follow-up', calls: 2, spentMicroUsd: 2_000_000, drafts: 2, drafting: false }),
      ],
    });
    expect(bodyRows('By paper').map(cells)).toEqual([
      ['Writ petition', '4', '$8.00', '$2.00'],
      ['Summary', '2', '$2.00', '—'],
      ['Review', '2', '$2.00', '—'],
      ['Reading', '2', '$2.00', '—'],
      ['Follow-up', '2', '$2.00', '—'],
    ]);
  });

  it('keeps the given order when two papers spent the same', () => {
    renderTable({
      papers: [
        paper({ name: 'First paper', spentMicroUsd: 5_000_000, drafts: 1 }),
        paper({ name: 'Second paper', spentMicroUsd: 5_000_000, drafts: 2 }),
      ],
    });
    expect(column('By paper', 0)).toEqual(['First paper', 'Second paper']);
  });

  it('puts a missing or bad spend last and shows a dash for it', () => {
    renderTable({
      papers: [
        paper({ name: 'Bad spend', calls: 4, spentMicroUsd: Number.NaN, drafts: 2 }),
        paper({ name: 'Good spend', calls: 2, spentMicroUsd: 1_000_000, drafts: 1 }),
        paper({ name: 'Negative spend', calls: 3, spentMicroUsd: -1_000_000, drafts: 1 }),
      ],
    });
    expect(bodyRows('By paper').map(cells)).toEqual([
      ['Good spend', '2', '$1.00', '$1.00'],
      ['Bad spend', '4', '—', '—'],
      ['Negative spend', '3', '—', '—'],
    ]);
  });
});

describe('SpendTable: sorting the first table', () => {
  const A = ADVOCATE;
  const B = address('beta');
  const C = address('alpha');
  const rows: SpendRow[] = [
    row({
      email: A, spentMicroUsd: 30_000_000, calls: 2, drafts: 10, averageMicroUsd: 3_000_000,
      daysSince: 20, daysUsed: 4, reached: 'Drafts used up',
    }),
    row({
      email: B, spentMicroUsd: 10_000_000, calls: 5, drafts: 2, averageMicroUsd: 5_000_000,
      daysSince: Number.NaN, daysUsed: 2, reached: null,
    }),
    row({
      email: C, spentMicroUsd: 20_000_000, calls: 1, drafts: 5, averageMicroUsd: 4_000_000,
      daysSince: 3, daysUsed: 1, reached: 'Dollars used up',
    }),
  ];

  const cases: { name: string; index: number; asc: string[]; desc: string[] }[] = [
    { name: 'Advocate', index: 0, asc: [A, C, B], desc: [B, C, A] },
    { name: 'Spent this month', index: 1, asc: [B, C, A], desc: [A, C, B] },
    { name: 'Calls', index: 2, asc: [C, A, B], desc: [B, A, C] },
    { name: 'Drafts', index: 3, asc: [B, C, A], desc: [A, C, B] },
    { name: 'Average per draft', index: 4, asc: [A, C, B], desc: [B, C, A] },
    { name: 'Drafts per allowance', index: 5, asc: [C, A, B], desc: [A, C, B] },
    { name: 'Days', index: 6, asc: [C, A, B], desc: [A, C, B] },
    { name: 'Limit reached', index: 7, asc: [C, A, B], desc: [A, C, B] },
  ];

  it('starts sorted by spend, largest first, with aria-sort on that head only', () => {
    renderTable({ rows });
    expect(column('By advocate', 0)).toEqual([A, C, B]);
    expect(headCell('By advocate', 1)).toHaveAttribute('aria-sort', 'descending');
    for (const index of [0, 2, 3, 4, 5, 6, 7]) {
      expect(headCell('By advocate', index)).not.toHaveAttribute('aria-sort');
    }
  });

  for (const testCase of cases) {
    it(`sorts by ${testCase.name} both ways, with aria-sort on the sorted head`, () => {
      renderTable({ rows });
      const button = sortButton(testCase.name);
      expect(button.tagName).toBe('BUTTON');
      expect(button).toHaveAttribute('type', 'button');

      fireEvent.click(button);
      expect(column('By advocate', 0)).toEqual(testCase.asc);
      expect(headCell('By advocate', testCase.index)).toHaveAttribute('aria-sort', 'ascending');
      expect(headCells('By advocate').filter((th) => th.hasAttribute('aria-sort'))).toEqual([
        headCell('By advocate', testCase.index),
      ]);

      fireEvent.click(sortButton(testCase.name));
      expect(column('By advocate', 0)).toEqual(testCase.desc);
      expect(headCell('By advocate', testCase.index)).toHaveAttribute('aria-sort', 'descending');
      expect(headCells('By advocate').filter((th) => th.hasAttribute('aria-sort'))).toEqual([
        headCell('By advocate', testCase.index),
      ]);
    });
  }

  it('keeps rows whose cell is a dash at the end both ways', () => {
    renderTable({ rows });
    fireEvent.click(sortButton('Days'));
    expect(column('By advocate', 6).map((text) => text.startsWith('—'))).toEqual([false, false, true]);
    fireEvent.click(sortButton('Days'));
    expect(column('By advocate', 6).map((text) => text.startsWith('—'))).toEqual([false, false, true]);
    fireEvent.click(sortButton('Limit reached'));
    expect(column('By advocate', 7)).toEqual(['Dollars used up', 'Drafts used up', '—']);
    fireEvent.click(sortButton('Limit reached'));
    expect(column('By advocate', 7)).toEqual(['Drafts used up', 'Dollars used up', '—']);
  });

  it('toggles back and forth on repeated clicks and leaves the total row last', () => {
    renderTable({ rows });
    const button = sortButton('Calls');
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(column('By advocate', 0)).toEqual([C, A, B]);
    expect(headCell('By advocate', 2)).toHaveAttribute('aria-sort', 'ascending');
    expect(cells(totalRow())).toEqual([
      'All advocates',
      '$60.00',
      '8',
      '17',
      '$3.53',
      '14.2 drafts per $50.00, based on 17 drafts.',
      '—',
      '—',
    ]);
    expect(table('By advocate').lastElementChild?.tagName).toBe('TFOOT');
  });

  it('sorts from the keyboard: each head is a plain button that takes focus', () => {
    renderTable({ rows });
    const button = sortButton('Advocate');
    button.focus();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    expect(headCell('By advocate', 0)).toHaveAttribute('aria-sort', 'ascending');
    expect(column('By advocate', 0)).toEqual([A, C, B]);
  });
});
