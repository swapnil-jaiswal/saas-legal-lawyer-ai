// The limits reached list: every text from the brief, the row label from its own dry flag, ruleOn only for the
// line under the heading, all seven limit names, India time, newest first then by email, the empty state and
// damaged rows skipped.
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { formatIst } from './AuditStrip';
import { LimitHits, sortLimitHits, type LimitHit } from './LimitHits';

/** Other addresses are joined by parts so no address besides the allowed sample appears whole in this file. */
const address = (who: string): string => [who, 'example.com'].join('@');
const ADVOCATE = 'advocate@example.com';
const AT = Date.UTC(2026, 11, 19, 10, 0); // 19 Dec 2026, 3:30 pm IST

const hit = (over: Partial<LimitHit> & Pick<LimitHit, 'email'>): LimitHit => ({
  limit: 'day_drafts',
  count: 4,
  lastMs: AT,
  dry: false,
  ...over,
});

const table = (): HTMLElement => screen.getByRole('table', { name: 'By advocate and limit' });

const bodyRows = (): HTMLElement[] => within(table()).getAllByRole('row').slice(1);

const cells = (row: HTMLElement): string[] =>
  within(row).getAllByRole('cell').map((cell) => (cell.textContent ?? '').trim());

describe('LimitHits: headings and caption', () => {
  it('shows the heading, a real table with a caption, and scoped column heads', () => {
    render(<LimitHits rows={[hit({ email: ADVOCATE })]} ruleOn />);
    expect(screen.getByRole('heading', { name: 'Limits reached' })).toBeInTheDocument();
    const heads = within(table()).getAllByRole('columnheader');
    expect(heads.map((head) => (head.textContent ?? '').trim())).toEqual([
      'Advocate', 'Limit', 'Count', 'Last time', 'Result',
    ]);
    for (const head of heads) expect(head).toHaveAttribute('scope', 'col');
    expect(within(table()).getByRole('rowheader', { name: ADVOCATE })).toHaveAttribute('scope', 'row');
  });
});

describe('LimitHits: the line under the heading and the row label', () => {
  it('when ruleOn is false and one row was really stopped, says the rule is off now instead of nobody was stopped', () => {
    render(
      <LimitHits
        rows={[hit({ email: ADVOCATE, dry: true }), hit({ email: address('other'), dry: false })]}
        ruleOn={false}
      />,
    );
    expect(screen.queryByText('Only a trial count: nobody was stopped.')).not.toBeInTheDocument();
    expect(screen.getByText('The rule is off now: counts from now on are only a trial.')).toBeInTheDocument();
    const rows = bodyRows();
    expect(cells(rows[0] as HTMLElement)[3]).toBe('Would have stopped');
    expect(cells(rows[1] as HTMLElement)[3]).toBe('Stopped');
  });

  it('when ruleOn is false and every row is a trial, keeps the trial line and each row reads Would have stopped', () => {
    render(
      <LimitHits
        rows={[hit({ email: ADVOCATE, dry: true }), hit({ email: address('other'), dry: true })]}
        ruleOn={false}
      />,
    );
    expect(screen.getByText('Only a trial count: nobody was stopped.')).toBeInTheDocument();
    for (const row of bodyRows()) expect(cells(row)[3]).toBe('Would have stopped');
  });

  it('when ruleOn is true shows no trial line, and a dry row still reads Would have stopped', () => {
    render(
      <LimitHits
        rows={[hit({ email: ADVOCATE, dry: true }), hit({ email: address('other'), dry: false })]}
        ruleOn
      />,
    );
    expect(screen.queryByText('Only a trial count: nobody was stopped.')).not.toBeInTheDocument();
    expect(screen.getByText('Would have stopped')).toBeInTheDocument();
    expect(screen.getByText('Stopped')).toBeInTheDocument();
  });

  it('names every limit in plain words', () => {
    const limits: LimitHit['limit'][] = [
      'period_dollars', 'period_drafts', 'period_days', 'paper_dollars', 'hour_dollars', 'day_dollars', 'day_drafts',
    ];
    render(
      <LimitHits
        rows={limits.map((limit, index) => hit({ email: address(`a${String(index)}`), limit, lastMs: AT + index }))}
        ruleOn
      />,
    );
    expect(screen.getByText('Dollars of the allowance')).toBeInTheDocument();
    expect(screen.getByText('Drafts of the allowance')).toBeInTheDocument();
    expect(screen.getByText('Days of the allowance')).toBeInTheDocument();
    expect(screen.getByText('Dollars on one document')).toBeInTheDocument();
    expect(screen.getByText('Dollars in one hour')).toBeInTheDocument();
    expect(screen.getByText('Dollars in one day')).toBeInTheDocument();
    expect(screen.getByText('Drafts in one day')).toBeInTheDocument();
  });
});

describe('LimitHits: times, counts and order', () => {
  it('shows the count and the last time in India time with formatIst', () => {
    render(<LimitHits rows={[hit({ email: ADVOCATE, count: 7, lastMs: AT })]} ruleOn />);
    const row = bodyRows()[0] as HTMLElement;
    expect(cells(row)).toEqual(['Drafts in one day', '7', formatIst(AT), 'Stopped']);
    expect(cells(row)[2]).toBe('19 Dec 2026, 3:30 pm');
  });

  it('sorts newest first, then by email', () => {
    const rows = [
      hit({ email: address('zeta'), lastMs: AT }),
      hit({ email: address('alpha'), lastMs: AT }),
      hit({ email: address('newer'), lastMs: AT + 60_000 }),
    ];
    render(<LimitHits rows={rows} ruleOn />);
    const emails = bodyRows().map((row) => (within(row).getByRole('rowheader').textContent ?? '').trim());
    expect(emails).toEqual([address('newer'), address('alpha'), address('zeta')]);
  });

  it('sortLimitHits leaves the caller array alone and keeps a full tie in the caller order', () => {
    const first = hit({ email: ADVOCATE, limit: 'day_drafts' });
    const second = hit({ email: ADVOCATE, limit: 'hour_dollars' });
    const rows = [first, second];
    const sorted = sortLimitHits(rows);
    expect(sorted.map((row) => row.limit)).toEqual(['day_drafts', 'hour_dollars']);
    expect(rows.map((row) => row.limit)).toEqual(['day_drafts', 'hour_dollars']);
  });
});

describe('LimitHits: empty and damaged rows', () => {
  it('says no limit has been reached when there are no rows', () => {
    render(<LimitHits rows={[]} ruleOn />);
    expect(screen.getByText('No limit has been reached.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('keeps the trial line with the empty message when ruleOn is false', () => {
    render(<LimitHits rows={[]} ruleOn={false} />);
    expect(screen.getByText('Only a trial count: nobody was stopped.')).toBeInTheDocument();
    expect(screen.getByText('No limit has been reached.')).toBeInTheDocument();
  });

  it('skips a row whose limit is unknown or whose numbers are damaged', () => {
    const bad = [
      { ...hit({ email: address('unknown') }), limit: 'mystery_limit' },
      { ...hit({ email: address('proto') }), limit: 'toString' },
      hit({ email: address('negative'), count: -1 }),
      hit({ email: address('fraction'), count: 1.5 }),
      hit({ email: address('nan'), count: Number.NaN }),
      hit({ email: address('inf'), lastMs: Number.POSITIVE_INFINITY }),
      hit({ email: address('old'), lastMs: -5 }),
      { ...hit({ email: address('nodry') }), dry: 'yes' },
      { ...hit({ email: '' }) },
    ] as unknown as LimitHit[];
    const good = hit({ email: ADVOCATE, count: 2, lastMs: AT });
    render(<LimitHits rows={[...bad, good]} ruleOn />);
    const rows = bodyRows();
    expect(rows).toHaveLength(1);
    expect(within(rows[0] as HTMLElement).getByRole('rowheader')).toHaveTextContent(ADVOCATE);
    expect(screen.queryByText('No limit has been reached.')).not.toBeInTheDocument();
  });

  it('shows the empty message when every row is damaged', () => {
    const bad = [{ ...hit({ email: ADVOCATE }), limit: 'mystery_limit' }] as unknown as LimitHit[];
    render(<LimitHits rows={bad} ruleOn />);
    expect(screen.getByText('No limit has been reached.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
