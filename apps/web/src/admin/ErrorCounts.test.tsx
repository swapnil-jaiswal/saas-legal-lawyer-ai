// Admin page LATER item (9), piece AL-5. Contract tests (AL-0), red until AL-5 builds ErrorCounts.tsx.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ErrorCounts } from './ErrorCounts';

describe('ErrorCounts', () => {
  it('one row per day, newest first, each code with its count', () => {
    render(<ErrorCounts days={[
      { day: '2030-01-15', counts: { internal: 2, quota_exceeded: 5 } },
      { day: '2030-01-14', counts: { upstream_timeout: 1 } },
    ]} />);
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('15 Jan 2030');
    expect(rows[0]).toHaveTextContent('quota_exceeded × 5');
    expect(rows[0]).toHaveTextContent('internal × 2');
    expect(rows[1]).toHaveTextContent('upstream_timeout × 1');
  });

  it('says so when nothing is recorded', () => {
    render(<ErrorCounts days={[]} />);
    expect(screen.getByText('No errors recorded.')).toBeInTheDocument();
  });
});
