import { expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SpendTable, type SpendRow } from './SpendTable';

const row = (over: Partial<SpendRow> & Pick<SpendRow, 'email'>): SpendRow => ({
  spentMicroUsd: 0,
  calls: 0,
  drafts: 0,
  daysSince: 0,
  daysUsed: 0,
  reached: null,
  allowanceMicroUsd: 50_000_000,
  averageMicroUsd: null,
  ...over,
});

it('totals leave out rows whose own cell shows a dash', () => {
  render(
    <SpendTable
      rows={[
        row({ email: 'advocate@example.com', spentMicroUsd: 5_000_000, calls: 3, drafts: 2 }),
        row({ email: 'advocate@example.com', spentMicroUsd: -2_000_000, calls: -1, drafts: -4 }),
      ]}
      papers={[]}
    />,
  );
  const total = screen.getByRole('table', { name: 'By advocate' }).querySelector('tfoot > tr');
  const cells = Array.from(total!.children).map((c) => (c.textContent ?? '').trim());
  expect(cells[1]).toBe('$5.00');
  expect(cells[2]).toBe('3');
  expect(cells[3]).toBe('2');
});
