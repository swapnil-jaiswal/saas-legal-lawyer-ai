import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Meters } from './Meters';

const meters = {
  drafting: { used: 3, ceiling: 20 },
  ik: { used: 1_500_000, ceiling: 20_000_000 },
  dictation: { used: 300, ceiling: 12_000 },
};

describe('Meters', () => {
  it('shows all three meters, used against ceiling', () => {
    render(<Meters meters={meters} />);
    expect(screen.getByText('Drafting')).toBeInTheDocument();
    expect(screen.getByText('Indian Kanoon')).toBeInTheDocument();
    expect(screen.getByText('Dictation')).toBeInTheDocument();
    expect(screen.getByText('3 of 20 drafts this month')).toBeInTheDocument();
    expect(screen.queryByText('12,000 of 12,000 seconds today')).not.toBeInTheDocument();
    expect(screen.getByText('300 of 12,000 seconds today')).toBeInTheDocument();
    expect(screen.getByText('$1.50 of $20.00 this month')).toBeInTheDocument();
  });

  it('never draws a bar past full when used is above the ceiling', () => {
    const { container } = render(<Meters meters={{ drafting: { used: 25, ceiling: 20 },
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
    render(<Meters meters={{ ...meters, drafting: { used: 20, ceiling: 20 } }} />);
    expect(screen.getByTestId('meter-drafting').getAttribute('data-full')).toBe('true');
    expect(screen.getByTestId('meter-ik').getAttribute('data-full')).toBe('false');
  });
});
