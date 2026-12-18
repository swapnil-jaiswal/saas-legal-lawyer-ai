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

  it('compact shows the dictation minutes too while dictation is on, and nothing while it is off', () => {
    const { rerender } = render(
      <UsageMeter usage={snapshot(2)} loading={false} compact dictation={{ enabled: true, secondsLeftToday: 185 }} />,
    );
    expect(screen.getByText('3 minutes left today')).toHaveClass('figures');
    rerender(
      <UsageMeter usage={snapshot(2)} loading={false} compact dictation={{ enabled: false, secondsLeftToday: 185 }} />,
    );
    expect(screen.queryByText(/left today/)).not.toBeInTheDocument();
  });

  it('shows the dictation minutes left today, rounded down, in the figures style', () => {
    render(
      <UsageMeter usage={snapshot(2)} loading={false} dictation={{ enabled: true, secondsLeftToday: 185 }} />,
    );
    const line = screen.getByText('3 minutes left today');
    expect(line).toBeInTheDocument();
    expect(line).toHaveClass('figures');
  });

  it('says one minute in the singular', () => {
    render(
      <UsageMeter usage={snapshot(2)} loading={false} dictation={{ enabled: true, secondsLeftToday: 60 }} />,
    );
    expect(screen.getByText('1 minute left today')).toBeInTheDocument();
  });

  it('says less than a minute below sixty seconds, with no number', () => {
    render(
      <UsageMeter usage={snapshot(2)} loading={false} dictation={{ enabled: true, secondsLeftToday: 59 }} />,
    );
    const line = screen.getByText('Less than a minute left today');
    expect(line).toBeInTheDocument();
    expect(line.textContent).not.toMatch(/\d/);
  });

  it('shows nothing at all for dictation while it is off or missing', () => {
    const { container, rerender } = render(
      <UsageMeter usage={snapshot(2)} loading={false} dictation={{ enabled: false, secondsLeftToday: 300 }} />,
    );
    expect(container.querySelectorAll('.usage-meter__item')).toHaveLength(2);
    expect(screen.queryByText(/minutes? left today/)).not.toBeInTheDocument();
    rerender(<UsageMeter usage={snapshot(2)} loading={false} />);
    expect(container.querySelectorAll('.usage-meter__item')).toHaveLength(2);
    expect(screen.queryByText(/minutes? left today/)).not.toBeInTheDocument();
  });

  it('keeps the dictation line out of the loading, error and unavailable screens', () => {
    const { container, rerender } = render(
      <UsageMeter usage={null} loading={true} dictation={{ enabled: true, secondsLeftToday: 300 }} />,
    );
    expect(screen.queryByText(/left today/)).not.toBeInTheDocument();
    rerender(<UsageMeter usage={null} loading={false} error="x" dictation={{ enabled: true, secondsLeftToday: 300 }} />);
    expect(screen.queryByText(/left today/)).not.toBeInTheDocument();
    rerender(<UsageMeter usage={null} loading={false} dictation={{ enabled: true, secondsLeftToday: 300 }} />);
    expect(screen.queryByText(/left today/)).not.toBeInTheDocument();
    expect(container.querySelector('.usage-meter__item')).toBeNull();
  });
});
