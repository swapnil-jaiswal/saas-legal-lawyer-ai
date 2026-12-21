import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Meters } from './Meters';

const meters = {
  drafting: { used: 3_000_000, ceiling: 20_000_000 },
  ik: { used: 1_500_000, ceiling: 20_000_000 },
  dictation: { used: 300, ceiling: 12_000 },
};

describe('Meters', () => {
  it('shows all three meters, used against ceiling', () => {
    render(<Meters meters={meters} />);
    expect(screen.getByText('Drafting')).toBeInTheDocument();
    expect(screen.getByText('Indian Kanoon')).toBeInTheDocument();
    expect(screen.getByText('Dictation')).toBeInTheDocument();
    expect(screen.getByText('$3.00 of $20.00 this month')).toBeInTheDocument();
    expect(screen.queryByText('12,000 of 12,000 seconds today')).not.toBeInTheDocument();
    expect(screen.getByText('300 of 12,000 seconds today')).toBeInTheDocument();
    expect(screen.getByText('$1.50 of $20.00 this month')).toBeInTheDocument();
  });

  it('shows the drafting spend in dollars, never as a number of drafts', () => {
    const { container } = render(<Meters meters={{ ...meters, drafting: { used: 2_993_314, ceiling: 20_000_000 } }} />);
    expect(screen.getByTestId('meter-drafting')).toHaveTextContent('$2.99 of $20.00 this month');
    expect(screen.getByTestId('meter-drafting')).toHaveTextContent('15%');
    expect(screen.getByRole('progressbar', { name: 'Drafting' }))
      .toHaveAttribute('aria-valuetext', '$2.99 of $20.00 this month');
    expect(container).not.toHaveTextContent(/drafts|29,93,314/);
  });

  it('keeps a spend under one cent readable, like the rest of the page', () => {
    render(<Meters meters={{ ...meters, drafting: { used: 4_000, ceiling: 20_000_000 }, ik: { used: 0, ceiling: 20_000_000 } }} />);
    expect(screen.getByTestId('meter-drafting')).toHaveTextContent('$0.004 of $20.00 this month');
    expect(screen.getByTestId('meter-ik')).toHaveTextContent('$0.00 of $20.00 this month');
  });

  it('never draws a bar past full when used is above the ceiling', () => {
    const { container } = render(<Meters meters={{ drafting: { used: 25_000_000, ceiling: 20_000_000 },
      ik: { used: 0, ceiling: 0 }, dictation: { used: 0, ceiling: 12_000 } }} />);
    const bars = container.querySelectorAll('[role="progressbar"]');
    expect(bars).toHaveLength(3);
    for (const bar of bars) {
      const now = Number(bar.getAttribute('aria-valuenow'));
      const max = Number(bar.getAttribute('aria-valuemax'));
      expect(now).toBeLessThanOrEqual(max);
      expect(now).toBeGreaterThanOrEqual(0);
    }
  });

  it('marks a meter at or past its ceiling as full', () => {
    render(<Meters meters={{ ...meters, drafting: { used: 20_000_000, ceiling: 20_000_000 } }} />);
    expect(screen.getByTestId('meter-drafting').getAttribute('data-full')).toBe('true');
    expect(screen.getByTestId('meter-ik').getAttribute('data-full')).toBe('false');
  });
});
