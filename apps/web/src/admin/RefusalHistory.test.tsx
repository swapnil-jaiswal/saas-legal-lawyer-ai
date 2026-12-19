// Admin page LATER item (15), piece AL-5. Contract tests (AL-0), red until AL-5 builds RefusalHistory.tsx.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RefusalHistory } from './RefusalHistory';

describe('RefusalHistory', () => {
  it('a heading, one line per day and code with its count and plain cause', () => {
    render(<RefusalHistory days={[
      { day: '2030-01-15', counts: { quota_exceeded: 3 } },
      { day: '2030-01-12', counts: { service_paused: 1, ik_cap_reached: 2 } },
    ]} />);
    expect(screen.getByRole('heading', { name: 'Refusals' })).toBeInTheDocument();
    expect(screen.getByText(/quota_exceeded × 3/)).toBeInTheDocument();
    expect(screen.getByText(/service_paused × 1/)).toBeInTheDocument();
    expect(screen.getByText(/ik_cap_reached × 2/)).toBeInTheDocument();
    expect(screen.getByText('15 Jan 2030')).toBeInTheDocument();
    expect(screen.getByText('12 Jan 2030')).toBeInTheDocument();
  });

  it('says so when there is none', () => {
    render(<RefusalHistory days={[]} />);
    expect(screen.getByText('No refusals in the last 14 days.')).toBeInTheDocument();
  });
});
