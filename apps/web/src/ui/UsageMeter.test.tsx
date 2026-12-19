import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { UsageSnapshot } from '@arzi/core/types';
import { UsageMeter } from './UsageMeter';

const snapshot = (draftsUsed: number, summariesUsed = 0): UsageSnapshot => ({
  month: '2026-12',
  drafts: { used: draftsUsed, limit: 10, remaining: 10 - draftsUsed },
  summaryReview: { used: summariesUsed, limit: 15, remaining: 15 - summariesUsed },
});

describe('UsageMeter', () => {
  it('shows drafts used and left', () => {
    render(<UsageMeter usage={snapshot(2)} loading={false} />);
    expect(screen.getByText(/2 of 10 drafts used, 8 left/)).toBeInTheDocument();
  });

  it('shows summaries and reviews used', () => {
    render(<UsageMeter usage={snapshot(2, 0)} loading={false} />);
    expect(screen.getByText(/0 of 15 summaries and reviews used/)).toBeInTheDocument();
  });

  it('raises an alert at the drafts limit', () => {
    render(<UsageMeter usage={snapshot(10)} loading={false} />);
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

  it('compact shows the same words without bars, and keeps the limit alert', () => {
    const { container, rerender } = render(<UsageMeter usage={snapshot(2, 3)} loading={false} compact />);
    expect(screen.getByText(/2 of 10 drafts used, 8 left/)).toBeInTheDocument();
    expect(screen.getByText(/3 of 15 summaries and reviews used/)).toBeInTheDocument();
    expect(container.querySelector('.usage-meter__track')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();

    rerender(<UsageMeter usage={snapshot(10, 15)} loading={false} compact />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(container.querySelector('.usage-meter__track')).toBeNull();
  });

  // Decision: the bare "minutes left today" line was confusing on the home page. The meter now holds only the
  // drafts and summary reviews words; the dictation minutes are shown beside the Dictate button.
  it('shows only drafts and summary reviews, never a dictation line', () => {
    const { container } = render(<UsageMeter usage={snapshot(2)} loading={false} />);
    expect(container.querySelectorAll('.usage-meter__item')).toHaveLength(2);
    expect(screen.queryByText(/left today/)).not.toBeInTheDocument();
  });

  it('keeps the meter to its own words on the loading, error and unavailable screens', () => {
    const { container, rerender } = render(<UsageMeter usage={null} loading={true} />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByText(/left today/)).not.toBeInTheDocument();
    rerender(<UsageMeter usage={null} loading={false} error="x" />);
    expect(screen.getByText('x')).toBeInTheDocument();
    expect(screen.queryByText(/left today/)).not.toBeInTheDocument();
    rerender(<UsageMeter usage={null} loading={false} />);
    expect(screen.queryByText(/left today/)).not.toBeInTheDocument();
    expect(container.querySelector('.usage-meter__item')).toBeNull();
  });
});
