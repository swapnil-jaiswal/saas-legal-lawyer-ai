import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { UsageSnapshot } from '@arzi/core/types';
import { UsageMeter } from './UsageMeter';

const snapshot = (draftsUsed: number, summariesUsed = 0): UsageSnapshot => ({
  month: '2026-12',
  drafts: { used: draftsUsed, limit: 6, remaining: 6 - draftsUsed },
  summaryReview: { used: summariesUsed, limit: 15, remaining: 15 - summariesUsed },
});

describe('UsageMeter', () => {
  it('shows drafts used and left', () => {
    render(<UsageMeter usage={snapshot(2)} loading={false} />);
    expect(screen.getByText(/2 of 6 drafts used, 4 left/)).toBeInTheDocument();
  });

  it('shows summaries and reviews used', () => {
    render(<UsageMeter usage={snapshot(2, 0)} loading={false} />);
    expect(screen.getByText(/0 of 15 summaries and reviews used/)).toBeInTheDocument();
  });

  it('raises an alert at the drafts limit', () => {
    render(<UsageMeter usage={snapshot(6)} loading={false} />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('shows a status role while loading', () => {
    render(<UsageMeter usage={null} loading={true} />);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('shows the error text', () => {
    render(<UsageMeter usage={null} loading={false} error="x" />);
    expect(screen.getByText('x')).toBeInTheDocument();
  });
});
